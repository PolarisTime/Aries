import { beforeEach, describe, expect, it, vi } from 'vitest'

const callOrder = vi.hoisted(() => [] as string[])
const logoutApiMock = vi.hoisted(() => vi.fn())
const clearUserQueryCacheMock = vi.hoisted(() => vi.fn())
const clearAuthSessionMock = vi.hoisted(() => vi.fn())

vi.mock('@/api/auth/auth-api', () => ({
  login: vi.fn(),
  logout: () => {
    callOrder.push('logout-api')
    return logoutApiMock()
  },
}))

vi.mock('@/lib/auth-query-cache', () => ({
  clearUserQueryCache: () => {
    callOrder.push('clear-query-cache')
    return clearUserQueryCacheMock()
  },
  clearUserQueryCacheOnIdentityChange: vi.fn(),
}))

vi.mock('@/api/auth/auth-state', () => ({
  applyAuthSession: vi.fn(),
  clearAuthSession: () => {
    callOrder.push('clear-auth-session')
    clearAuthSessionMock()
  },
  refreshAccessToken: vi.fn(),
}))

import { registerBeforeLogout, useAuthStore } from './authStore'

describe('authStore registerBeforeLogout（B10）', () => {
  beforeEach(() => {
    callOrder.length = 0
    logoutApiMock.mockReset().mockResolvedValue(undefined)
    clearUserQueryCacheMock.mockReset().mockResolvedValue(undefined)
    clearAuthSessionMock.mockReset()
    useAuthStore.setState({
      token: 'active-token',
      user: {
        id: '1',
        loginName: 'admin',
        userName: '管理员',
        permissions: ['*'],
      },
      isAuthenticated: true,
      authReady: true,
    })
  })

  it('signOut 在清除 token 与调用服务端 logout 之前执行已注册钩子', async () => {
    let observedTokenDuringHook = ''
    const unregister = registerBeforeLogout(async () => {
      await Promise.resolve()
      observedTokenDuringHook = useAuthStore.getState().token
      callOrder.push('before-logout-hook')
    })

    await useAuthStore.getState().signOut()
    unregister()

    expect(observedTokenDuringHook).toBe('active-token')
    expect(callOrder).toEqual([
      'before-logout-hook',
      'clear-query-cache',
      'logout-api',
      'clear-auth-session',
    ])
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(useAuthStore.getState().token).toBe('')
  })

  it('反注册后的钩子不会再执行，且单个钩子异常不阻断 signOut', async () => {
    const removedHook = vi.fn()
    const unregisterRemoved = registerBeforeLogout(removedHook)
    unregisterRemoved()

    const unregisterFailing = registerBeforeLogout(() => {
      callOrder.push('failing-hook')
      throw new Error('release failed')
    })

    await useAuthStore.getState().signOut()
    unregisterFailing()

    expect(removedHook).not.toHaveBeenCalled()
    expect(callOrder).toEqual([
      'failing-hook',
      'clear-query-cache',
      'logout-api',
      'clear-auth-session',
    ])
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })
})
