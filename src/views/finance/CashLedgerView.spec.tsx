// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

const apiMocks = vi.hoisted(() => ({
  getCashLedger: vi.fn(),
  exportCashLedger: vi.fn(),
}))

vi.mock('@/api/finance/cash-ledger', () => ({
  getCashLedger: apiMocks.getCashLedger,
  exportCashLedger: apiMocks.exportCashLedger,
}))

vi.mock('@/hooks/useDefaultPageSize', () => ({
  useDefaultPageSize: () => 20,
}))

vi.mock('@/hooks/useMasterOptions', () => ({
  useMasterOptions: () => ({
    settlementCompanies: [{ label: '主体A', value: '10' }],
    customers: [],
    suppliers: [],
    carriers: [],
    isLoading: false,
  }),
}))

import { CashLedgerView } from './CashLedgerView'

describe('CashLedgerView 一致性渲染', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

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
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('使用 ModuleResetButton、ModuleTablePagination 并为数值/单号列启用 tabular-nums', () => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(CashLedgerView),
        ),
      )
    })

    expect(
      container.querySelector('.module-filter-reset-button'),
    ).not.toBeNull()
    expect(container.querySelector('.module-table-pagination')).not.toBeNull()
    expect(container.querySelector('.ant-table-bordered')).not.toBeNull()
    expect(
      container.querySelector('[data-testid="empty-state-no-data"]'),
    ).not.toBeNull()
    expect(
      container.querySelectorAll('th.tabular-nums').length,
    ).toBeGreaterThanOrEqual(5)
    expect(container.textContent).not.toContain('--')
    const searchButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === '搜索',
    )
    expect(searchButton).toBeTruthy()
  })
})
