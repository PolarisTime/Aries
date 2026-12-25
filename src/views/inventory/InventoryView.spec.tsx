// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import {
  getInventoryBalances,
  getInventoryTransactions,
} from '@/api/inventory/inventory'
import { InventoryView } from './InventoryView'

vi.mock('@/api/inventory/inventory', () => ({
  getInventoryBalances: vi.fn(),
  getInventoryTransactions: vi.fn(),
}))

vi.mock('@/hooks/useDefaultPageSize', () => ({
  useDefaultPageSize: () => 20,
}))

vi.mock('@/hooks/useMasterOptions', () => ({
  useMasterOptions: () => ({
    warehouses: [{ value: 'w1', label: '一库' }],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/usePermission', () => ({
  useHasPermission: () => true,
}))

vi.setConfig({ testTimeout: 20_000 })

describe('InventoryView 表格一致性与关键字筛选防竞态', () => {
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
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.mocked(getInventoryBalances).mockResolvedValue({
      content: [],
      totalElements: 0,
      totalPages: 0,
      currentPage: 0,
      pageSize: 20,
      hasMore: false,
    })
    vi.mocked(getInventoryTransactions).mockResolvedValue({
      content: [],
      totalElements: 0,
      totalPages: 0,
      currentPage: 0,
      pageSize: 20,
      hasMore: false,
    })
  })

  afterEach(async () => {
    act(() => root.unmount())
    container.remove()
    await queryClient.cancelQueries()
    queryClient.clear()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const flushAsync = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('余额表带 bordered 与共享 EmptyState，失焦不触发额外查询，点搜索按钮才提交', async () => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(InventoryView),
        ),
      )
    })
    await flushAsync()

    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()
    expect(
      container.querySelector('[data-testid="empty-state-no-data"]'),
    ).toBeTruthy()

    const initialCalls = vi.mocked(getInventoryBalances).mock.calls.length
    const input = container.querySelector<HTMLInputElement>(
      'input[aria-label="关键字"]',
    )
    expect(input).toBeTruthy()
    const descriptor = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )
    await act(async () => {
      descriptor?.set?.call(input, 'HRB400E')
      input?.dispatchEvent(new Event('input', { bubbles: true }))
      input?.dispatchEvent(new FocusEvent('blur', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(vi.mocked(getInventoryBalances).mock.calls.length).toBe(initialCalls)

    const searchBtn = [...container.querySelectorAll('button')].find(
      (btn) => btn.textContent?.replace(/\s/g, '') === '搜索',
    )
    expect(searchBtn).toBeTruthy()
    await act(async () => {
      searchBtn?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()

    expect(getInventoryBalances).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: 'HRB400E', page: 0 }),
      expect.anything(),
    )
  })
})
