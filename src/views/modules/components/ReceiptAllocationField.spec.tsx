// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Form, Input } from 'antd'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

const apiMocks = vi.hoisted(() => ({
  listAllocatableProjectOpeningBalances: vi.fn(),
  apiGet: vi.fn(),
}))

vi.mock('@/api/finance/project-opening-balances', () => ({
  listAllocatableProjectOpeningBalances:
    apiMocks.listAllocatableProjectOpeningBalances,
}))

vi.mock('@/api/core/client', () => ({
  apiGet: apiMocks.apiGet,
}))

import { ReceiptAllocationField } from './ReceiptAllocationField'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('ReceiptAllocationField', () => {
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
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    apiMocks.listAllocatableProjectOpeningBalances.mockReset()
    apiMocks.apiGet.mockReset()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('候选期初/对账单查询失败时展示错误 Alert 与重试按钮', async () => {
    apiMocks.listAllocatableProjectOpeningBalances.mockRejectedValueOnce(
      new Error('network error'),
    )
    apiMocks.apiGet.mockResolvedValue({ content: [] })

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(
            Form,
            {
              initialValues: {
                counterpartyType: '客户',
                counterpartyId: '1001',
                amount: 1000,
              },
            },
            createElement(
              Form.Item,
              { name: 'counterpartyType', hidden: true },
              createElement(Input),
            ),
            createElement(
              Form.Item,
              { name: 'counterpartyId', hidden: true },
              createElement(Input),
            ),
            createElement(
              Form.Item,
              { name: 'amount', hidden: true },
              createElement(Input),
            ),
            createElement(ReceiptAllocationField, {
              value: [{ key: 'row-1', sourceType: 'OPENING_BALANCE' }],
              onChange: vi.fn(),
            }),
          ),
        ),
      )
      await flush()
      await flush()
      await flush()
    })

    expect(container.querySelector('.ant-alert-error')).not.toBeNull()
    expect(container.textContent).toContain(i18n.t('openingBalance.loadFailed'))
    expect(container.querySelector('.ant-table-bordered')).not.toBeNull()

    apiMocks.listAllocatableProjectOpeningBalances.mockResolvedValueOnce([])
    const retryButton = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.replace(/\s+/g, '') === i18n.t('common.retry'),
    )
    expect(retryButton).toBeTruthy()

    await act(async () => {
      retryButton?.click()
      await flush()
      await flush()
    })

    expect(
      apiMocks.listAllocatableProjectOpeningBalances,
    ).toHaveBeenCalledTimes(2)
  })
})
