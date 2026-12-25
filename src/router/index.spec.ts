// @vitest-environment jsdom

import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/authStore'

vi.mock('@/router/page-prefetch', () => ({
  isListPrefetchView: () => false,
  prefetchPage: vi.fn(),
}))

import { buildModuleRoutes } from './index'

describe('buildModuleRoutes beforeLoad 权限守卫（C19）', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'test-token',
      isAuthenticated: true,
      authReady: true,
      user: {
        id: '10',
        loginName: 'sales-user',
        userName: '业务员',
        permissions: ['sales-orders:read'],
      },
    })
  })

  function createTestRouter(initialPath: string) {
    const root = createRootRoute()
    const tree = root.addChildren(buildModuleRoutes(root))
    return createRouter({
      routeTree: tree,
      history: createMemoryHistory({ initialEntries: [initialPath] }),
    })
  }

  it('缺少 requiredPermission 时 beforeLoad 抛出 403 权限错误', async () => {
    const testRouter = createTestRouter('/role')
    await testRouter.load()

    const match = testRouter.state.matches.find(
      (item) => item.pathname === '/role',
    )
    expect(match?.status).toBe('error')
    expect((match?.error as { status?: number } | undefined)?.status).toBe(403)
  })

  it('拥有对应权限或通配权限时允许访问受保护路由', async () => {
    useAuthStore.setState({
      user: {
        id: '10',
        loginName: 'admin',
        userName: '管理员',
        permissions: ['roles:read'],
      },
    })

    const testRouter = createTestRouter('/role')
    await testRouter.load()

    const match = testRouter.state.matches.find(
      (item) => item.pathname === '/role',
    )
    expect(match?.status).toBe('success')
  })

  it('超级管理员通配权限 * 放行全部受保护路由', async () => {
    useAuthStore.setState({
      user: {
        id: '1',
        loginName: 'superadmin',
        userName: '超管',
        permissions: ['*'],
      },
    })

    const testRouter = createTestRouter('/user-accounts')
    await testRouter.load()

    const match = testRouter.state.matches.find(
      (item) => item.pathname === '/user-accounts',
    )
    expect(match?.status).toBe('success')
  })
})
