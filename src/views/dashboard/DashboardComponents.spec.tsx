// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { DashboardTodoItem } from '@/api/system/dashboard-workspace'
import { useAuthStore } from '@/stores/authStore'

const mocks = vi.hoisted(() => ({
  openTab: vi.fn(),
  refetchWorkspace: vi.fn(),
  workspaceIsError: false,
  workspaceData: {
    todoItems: [] as DashboardTodoItem[],
    pendingMetrics: [] as Array<{
      key: 'purchase-audit' | 'outbound-task' | 'statement-confirm'
      count: number
      severity: 'danger' | 'warning' | 'info'
      amount?: number | null
    }>,
  },
}))

vi.mock('@/layouts/tabs/use-tab-open', () => ({
  useTabOpen: () => mocks.openTab,
}))

vi.mock('./useDashboardWorkspaceQuery', () => ({
  useDashboardWorkspaceQuery: () => ({
    data: mocks.workspaceData,
    isLoading: false,
    isError: mocks.workspaceIsError,
    refetch: mocks.refetchWorkspace,
  }),
}))

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DashboardGreetingHeader } from './DashboardGreetingHeader'
import { DashboardModuleGrid } from './DashboardModuleGrid'
import { DashboardPendingMetrics } from './DashboardPendingMetrics'
import { DashboardTodoPanel } from './DashboardTodoPanel'

function makeTodoItem(index: number): DashboardTodoItem {
  return {
    id: String(1000 + index),
    docNo: `PO-2026-${String(index).padStart(3, '0')}`,
    category: 'purchase-audit',
    relatedDocumentNo: index % 2 === 0 ? `SO-2026-${index}` : null,
    counterpartyName: `供应商 ${index}`,
    amount: 12000 + index * 100,
    businessDate: `2026-10-0${(index % 9) + 1}`,
  }
}

describe('Dashboard Wave 2 组件一致性与高频入口', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    if (!window.matchMedia) {
      window.matchMedia = (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })
    }
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    mocks.openTab.mockReset()
    mocks.refetchWorkspace.mockReset()
    mocks.workspaceIsError = false
    mocks.workspaceData = { todoItems: [], pendingMetrics: [] }
    useAuthStore.setState({
      user: {
        id: '1',
        loginName: 'sales',
        name: '销售员',
        permissions: ['supplier-price-lists:read'],
      } as never,
      isAuthenticated: true,
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('DashboardGreetingHeader 不再渲染重复服务时间，并用轻量刷新图标替代「强制刷新」文字按钮', () => {
    act(() => {
      root.render(
        createElement(DashboardGreetingHeader, {
          animatedServerTime: '2026-10-01 12:34:56',
          summary: {
            userName: '张销售',
            companyName: '北极星钢铁',
            serverTime: '2026-10-01T12:34:56',
          } as never,
        }),
      )
    })

    expect(container.textContent).toContain('张销售')
    expect(container.textContent).toContain('北极星钢铁')
    expect(container.textContent).not.toContain('2026-10-01 12:34:56')
    expect(container.textContent).not.toContain('强制刷新')

    const refreshButton = container.querySelector<HTMLButtonElement>(
      'button.dashboard-force-refresh',
    )
    expect(refreshButton).toBeTruthy()
    expect(refreshButton?.getAttribute('aria-label')).toBe('刷新')
  })

  it('DashboardModuleGrid 在有权限时提供「供应商报价表」与「报单比价」一键入口', () => {
    act(() => {
      root.render(createElement(DashboardModuleGrid))
    })

    const quoteTile = container.querySelector<HTMLButtonElement>(
      'button.dashboard-module-tile[title="供应商报价表"]',
    )
    const compareTile = container.querySelector<HTMLButtonElement>(
      'button.dashboard-module-tile[title="报单比价"]',
    )
    expect(quoteTile).toBeTruthy()
    expect(compareTile).toBeTruthy()

    act(() => {
      quoteTile?.click()
      compareTile?.click()
    })
    expect(mocks.openTab).toHaveBeenNthCalledWith(1, {
      pathname: '/supplier-quote',
    })
    expect(mocks.openTab).toHaveBeenNthCalledWith(2, {
      pathname: '/price-compare',
    })
  })

  it('DashboardModuleGrid 无 supplier-price-lists:read 权限时隐藏供应商报价表，仍保留报单比价', () => {
    useAuthStore.setState({
      user: {
        id: '2',
        loginName: 'viewer',
        name: '普通用户',
        permissions: [],
      } as never,
      isAuthenticated: true,
    })

    act(() => {
      root.render(createElement(DashboardModuleGrid))
    })

    expect(
      container.querySelector(
        'button.dashboard-module-tile[title="供应商报价表"]',
      ),
    ).toBeNull()
    expect(
      container.querySelector('button.dashboard-module-tile[title="报单比价"]'),
    ).toBeTruthy()
  })

  it('DashboardTodoPanel 为单号与日期列启用 tabular-nums 且紧凑限制首屏最多 5 行', () => {
    mocks.workspaceData = {
      todoItems: Array.from({ length: 8 }, (_, index) =>
        makeTodoItem(index + 1),
      ),
      pendingMetrics: [],
    }

    act(() => {
      root.render(createElement(DashboardTodoPanel))
    })

    const rows = container.querySelectorAll('tbody tr.ant-table-row')
    expect(rows).toHaveLength(5)
    expect(
      container.querySelectorAll('tbody td.tabular-nums').length,
    ).toBeGreaterThanOrEqual(15)
  })

  it('DashboardTodoPanel 查询失败时提供重试按钮并触发 refetch', () => {
    mocks.workspaceIsError = true

    act(() => {
      root.render(createElement(DashboardTodoPanel))
    })

    const retryButton = container.querySelector<HTMLButtonElement>(
      '.dashboard-todo-feedback button',
    )
    expect(retryButton?.textContent?.replace(/\s+/g, '')).toBe('重试')

    act(() => {
      retryButton?.click()
    })
    expect(mocks.refetchWorkspace).toHaveBeenCalledTimes(1)
  })

  it('DashboardPendingMetrics 指标卡支持键盘聚焦与 Enter/Space 激活', () => {
    mocks.workspaceData = {
      todoItems: [],
      pendingMetrics: [{ key: 'purchase-audit', count: 3, severity: 'danger' }],
    }
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, enabled: false } },
    })

    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(DashboardPendingMetrics),
        ),
      )
    })

    const cards = container.querySelectorAll<HTMLElement>(
      '.dashboard-metric-card',
    )
    expect(cards.length).toBeGreaterThan(0)
    const firstCard = cards[0]
    expect(firstCard.getAttribute('role')).toBe('button')
    expect(firstCard.getAttribute('tabindex')).toBe('0')

    act(() => {
      firstCard.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      )
      firstCard.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
      )
    })
    expect(mocks.openTab).toHaveBeenCalledTimes(2)
  })
})
