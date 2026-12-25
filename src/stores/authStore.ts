import i18next from 'i18next'
import { create } from 'zustand'
import {
  applyAuthSession,
  clearAuthSession,
  scheduleAuthRefresh,
} from '@/api/auth/auth-state'
import {
  clearUserQueryCache,
  clearUserQueryCacheOnIdentityChange,
} from '@/lib/auth-query-cache'
import type {
  LoginPayload,
  LoginResponseData,
  LoginUser,
} from '@/shared/schemas'
import {
  type AuthPersistenceMode,
  getStoredUser,
  getToken,
  getTokenExpiresAt,
  setStoredUser,
} from '@/utils/storage'

type BeforeLogoutHook = () => Promise<void> | void

const beforeLogoutHooks = new Set<BeforeLogoutHook>()

/**
 * 注册登出前钩子（在 token 清除与服务端注销之前执行，供编辑锁释放等场景使用）。
 * 返回清理函数，供 useEffect 卸载时反注册。
 */
export function registerBeforeLogout(fn: BeforeLogoutHook): () => void {
  beforeLogoutHooks.add(fn)
  return () => {
    beforeLogoutHooks.delete(fn)
  }
}

async function runBeforeLogoutHooks(): Promise<void> {
  if (beforeLogoutHooks.size === 0) {
    return
  }
  const hooks = Array.from(beforeLogoutHooks)
  await Promise.allSettled(
    hooks.map(async (hook) => {
      try {
        await hook()
      } catch {
        /* non-critical */
      }
    }),
  )
}

async function loadAuthApi() {
  return import('@/api/auth/auth-api')
}

interface AuthState {
  token: string
  user: LoginUser | null
  isAuthenticated: boolean
  authReady: boolean
  hydrate: () => void
  syncFromStorage: () => void
  signIn: (payload: LoginPayload) => Promise<LoginResponseData>
  signOut: () => Promise<void>
  restoreSession: () => Promise<boolean>
  updateUserProfile: (userName: string) => void
}

function readStoredAuthState(authReady: boolean) {
  const token = getToken() || ''
  const user = getStoredUser()
  return {
    token,
    user,
    isAuthenticated: Boolean(token || user),
    authReady,
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: getToken() || '',
  user: getStoredUser(),
  isAuthenticated: Boolean(getToken()),
  authReady: false,

  hydrate: () => {
    set(readStoredAuthState(false))
  },

  syncFromStorage: () => {
    set(readStoredAuthState(true))
  },

  signIn: async (payload: LoginPayload) => {
    const { login } = await loadAuthApi()
    const data = await login(payload)
    if (!data.accessToken || !data.user) {
      throw new Error(i18next.t('auth.error.missingTokenOrUser'))
    }
    await clearUserQueryCacheOnIdentityChange(get().user, data.user)
    const mode: AuthPersistenceMode =
      payload.remember === false ? 'session' : 'local'
    window.sessionStorage.removeItem('aries-logged-out')
    applyAuthSession(data, mode)
    set({
      token: data.accessToken,
      user: data.user,
      isAuthenticated: true,
      authReady: true,
    })
    return data
  },

  signOut: async () => {
    await runBeforeLogoutHooks()
    await clearUserQueryCache()
    try {
      const { logout } = await loadAuthApi()
      await logout()
    } catch {
      /* non-critical */
    }
    clearAuthSession()
    set({ token: '', user: null, isAuthenticated: false, authReady: true })
  },

  restoreSession: async () => {
    const { user } = get()
    // 无本地用户数据 → 未登录，静默跳过
    if (!user) {
      clearAuthSession()
      set({ token: '', user: null, isAuthenticated: false, authReady: true })
      return false
    }
    try {
      const { refreshSession } = await loadAuthApi()
      const data = await refreshSession()
      if (!data.accessToken || !data.user)
        throw new Error(i18next.t('auth.error.sessionRestoreFailed'))
      await clearUserQueryCacheOnIdentityChange(user, data.user)
      set({
        token: data.accessToken,
        user: data.user,
        isAuthenticated: true,
        authReady: true,
      })
      return true
    } catch {
      const fallbackToken = getToken()
      const fallbackUser = getStoredUser()
      const tokenExpiresAt = getTokenExpiresAt()
      if (
        fallbackToken &&
        fallbackUser &&
        (!tokenExpiresAt || tokenExpiresAt > Date.now())
      ) {
        scheduleAuthRefresh()
        set({
          token: fallbackToken,
          user: fallbackUser,
          isAuthenticated: true,
          authReady: true,
        })
        return true
      }

      // refresh token 已过期且无可用 access token → 清除登录态
      clearAuthSession()
      set({ token: '', user: null, isAuthenticated: false, authReady: true })
      return false
    }
  },

  updateUserProfile: (userName: string) => {
    const user = get().user
    if (!user) {
      return
    }
    const updatedUser = { ...user, userName }
    setStoredUser(updatedUser)
    set({ user: updatedUser })
  },
}))
