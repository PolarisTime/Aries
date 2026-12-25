import {
  type AnyRoute,
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { lazy } from 'react'
import { getRuntimeConfig } from '@/api/system/runtime-config'
import {
  getPageRoutePath,
  routablePageDefinitions,
} from '@/config/page-registry'
import { QUERY_KEYS } from '@/constants/query-keys'
import { queryClient } from '@/lib/query-client'
import { isListPrefetchView, prefetchPage } from '@/router/page-prefetch'
import { buildSharedRouterOptions } from '@/router/router-options'
import { viewLoaders } from '@/router/view-loaders'
import { useAuthStore } from '@/stores/authStore'
import { useSetupStore } from '@/stores/setupStore'
import { hasPermission } from '@/utils/permission'
import {
  getServerErrorReturnPath,
  SERVER_ERROR_ROUTE,
} from '@/utils/server-error-navigation'

const SETUP_ROUTE_PATH = '/setup'

/** 路由级权限校验失败错误：附带 status/code=403，由共享 ErrorView 渲染 403 拒绝访问页。 */
export function createForbiddenRouteError(requiredPermission: string): Error {
  const err = new Error(`403 Forbidden: ${requiredPermission}`) as Error & {
    status: number
    code: number
  }
  err.status = 403
  err.code = 403
  return err
}

function toServerErrorRedirect(
  location: Parameters<typeof getServerErrorReturnPath>[0],
) {
  const from = getServerErrorReturnPath(location)
  return redirect(
    from
      ? {
          to: SERVER_ERROR_ROUTE,
          search: { from },
        }
      : { to: SERVER_ERROR_ROUTE },
  )
}

/** 判断错误是否为网络连接失败（后端不可达） */
function isNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as Record<string, unknown>
  // Axios 网络错误
  if (err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED') return true
  // fetch 网络错误
  if (err.name === 'TypeError' && String(err.message).includes('fetch'))
    return true
  // 包含网络相关关键词
  const message = String(err.message || '')
  return (
    message.includes('Network Error') ||
    message.includes('fetch') ||
    message.includes('ECONNREFUSED') ||
    message.includes('timeout')
  )
}

const rootRoute = createRootRoute({
  component: Outlet,
  beforeLoad: async ({ location }) => {
    const pathname = location.pathname
    const isSetupPage = pathname === SETUP_ROUTE_PATH
    const isErrorPage = pathname === SERVER_ERROR_ROUTE

    // 错误页面不需要检查 setup 状态
    if (isErrorPage) return

    // 优先使用缓存的 setup 状态，避免每次导航都请求
    const cachedStatus = useSetupStore.getState().status
    let setupRequired = cachedStatus?.setupRequired ?? null

    // 如果没有缓存，则请求 API
    if (setupRequired === null) {
      try {
        const response = await queryClient.ensureQueryData({
          queryKey: QUERY_KEYS.runtimeConfig,
          queryFn: getRuntimeConfig,
          staleTime: 30_000,
        })
        setupRequired = response.setup.setupRequired
        useSetupStore.getState().setStatus(response.setup)
      } catch (error) {
        // 重定向错误直接抛出
        if (error && typeof error === 'object' && 'to' in error) {
          throw error
        }
        // 网络错误（后端不可达）→ 显示服务器错误页面
        if (isNetworkError(error)) {
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw toServerErrorRedirect(location)
        }
        // 其他错误（如 500）→ 也显示服务器错误页面
        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw toServerErrorRedirect(location)
      }
    }

    // 严格判断：只有后端明确返回 setupRequired=true 时才跳转
    if (setupRequired === true && !isSetupPage) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw redirect({ to: SETUP_ROUTE_PATH })
    }
    if (setupRequired === false && isSetupPage) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw redirect({ to: '/login' })
    }
  },
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: lazy(() =>
    import('@/views/auth/LazyLoginView').then((m) => ({
      default: m.LazyLoginView,
    })),
  ),
})

const serverErrorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/server-error',
  component: lazy(() =>
    import('@/views/error/ServerErrorView').then((m) => ({
      default: m.ServerErrorView,
    })),
  ),
})

const setupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/setup',
  component: lazy(() =>
    import('@/views/auth/InitialSetupView').then((m) => ({
      default: m.InitialSetupView,
    })),
  ),
})

const authenticatedLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'authenticated-layout',
  component: lazy(() =>
    import('@/layouts/AppLayout').then((m) => ({ default: m.AppLayout })),
  ),
  beforeLoad: () => {
    if (!useAuthStore.getState().isAuthenticated)
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw redirect({ to: '/login' })
  },
})

/**
 * 业务页面路由工厂：主 Router 与多标签页子 Router 共用。
 * 以传入的父路由为挂载点生成全部页面路由（含权限守卫与 loader 预取），避免两份定义漂移。
 */
export function buildModuleRoutes(parent: AnyRoute) {
  // routeless 页面只有页面定义、没有独立路由（被并页的入口是宿主页 `?tab=`）。
  return routablePageDefinitions.map((def) => {
    const path = `/${getPageRoutePath(def)}`
    const requiredPermission = def.requiredPermission
    return createRoute({
      getParentRoute: () => parent,
      path,
      component: lazy(viewLoaders[def.view]),
      beforeLoad: requiredPermission
        ? () => {
            const { isAuthenticated, user } = useAuthStore.getState()
            if (!isAuthenticated || !user) return
            if (!hasPermission(user.permissions, requiredPermission)) {
              throw createForbiddenRouteError(requiredPermission)
            }
          }
        : undefined,
      /*
       * 页面级查询串校验（目前只有宿主页的 `?tab=`）。定义在注册表里、由路由层统一透传，
       * 避免宿主页再各自从 `window.location` 读一遍参数（两份口径会漂移）。
       */
      validateSearch: def.validateSearch,
      /*
       * 列表预取是**优化**，不能变成渲染的阻塞依赖。
       *
       * <p>此前这里 `await prefetchModuleList(...)`：路由解析要等一次列表接口（实测约
       * 300ms），期间路由挂起，`defaultPendingComponent`（整页表格骨架）替换掉整个内容区。
       * 首次点开一个还没挂载过的标签时，观感就是「先空白 → 整屏骨架 → 内容」，看起来像
       * 整个 SPA 重载了一次（用户口述的「点新标签页会重载网页」）。</p>
       *
       * <p>但 loader 的返回值**全仓库无人消费**（无 `useLoaderData`），它只负责把 query 缓存
       * 预热。改为 fire-and-forget 后：路由立即解析、页面组件立即渲染（自带的内容区骨架），
       * 其 `useQuery` 与本预取共用同一个 queryKey，在飞的请求被复用，数据到达即渲染。</p>
       *
       * <p>`defaultPreload: 'intent'` 的悬停预取因此也真正变成"提前预热"——不再是在悬停时
       * 同步等一次接口。</p>
       */
      /*
       * 预取是**优化**，不能变成渲染的阻塞依赖（此前 `await prefetchModuleList(...)` 会让
       * 路由解析等一次列表接口，期间整块内容区被 pending 骨架替换，切标签看起来像整页重载）。
       * 具体预热逻辑收敛在 `@/router/page-prefetch` 的 `prefetchPage`：菜单/标签悬停与这里
       * 共用同一个出口，避免两处各写一份漂移。
       */
      loader:
        isListPrefetchView(def.view) && def.moduleKey
          ? () => prefetchPage(def)
          : undefined,
    })
  })
}

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw redirect({ to: '/dashboard' })
  },
})

// 未匹配路径统一由共享的 `defaultNotFoundComponent`（router-options.ts）渲染：
// 多标签子 Router 没有 catch-all，同样依赖该默认组件，这里不再重复定义 `*` 路由。
const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  setupRoute,
  serverErrorRoute,
  authenticatedLayoutRoute.addChildren(
    // TanStack Router 子路由需统一 AnyRoute 泛型，否则整棵路由树的类型会丢失
    buildModuleRoutes(authenticatedLayoutRoute) as AnyRoute[],
  ),
])

export { routeTree }

export const router = createRouter({
  routeTree,
  history: createBrowserHistory(),
  ...buildSharedRouterOptions(),
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
