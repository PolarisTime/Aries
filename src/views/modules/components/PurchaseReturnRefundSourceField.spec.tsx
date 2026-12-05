// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { Form } from 'antd'
import { QUERY_KEYS } from '@/constants/query-keys'
import { DOCUMENT_STATUS } from '@/constants/status-constants'

const { listBusinessModuleMock } = vi.hoisted(() => ({
  listBusinessModuleMock: vi.fn(),
}))

vi.mock('@/api/business/business-listing', () => ({
  listBusinessModule: listBusinessModuleMock,
}))

import { PurchaseReturnRefundSourceField } from './PurchaseReturnRefundSourceField'

/** 一页 20 条：证明下拉不再是「硬截 50 条」。 */
const PAGE_SIZE = 20

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: '363907829455855616',
    returnNo: 'PR-2026-001',
    supplierId: 'supplier-1',
    supplierName: '江苏永钢',
    settlementCompanyId: 'company-1',
    settlementCompanyName: '广东东钢',
    status: DOCUMENT_STATUS.AUDITED,
    unrefundedAmount: 1250,
    ...overrides,
  }
}

/** 首屏 20 条（都不含目标单），模拟「业务超过一页」。 */
function firstPageRows() {
  return Array.from({ length: PAGE_SIZE }, (_, index) =>
    row({
      id: `id-${index + 1}`,
      returnNo: `PR-2026-${String(index + 1).padStart(3, '0')}`,
      unrefundedAmount: 100 + index,
    }),
  )
}

const TARGET = row({ id: 'id-target', returnNo: 'PR-2026-777' })

function pageOf(rows: Array<Record<string, unknown>>) {
  return { data: { rows, totalElements: rows.length, hasMore: false } }
}

let container: HTMLDivElement
let root: Root
let queryClient: QueryClient

function Harness({ initialId }: { initialId?: string }) {
  const [form] = Form.useForm()
  return createElement(
    Form,
    {
      form,
      initialValues: {
        receiptPurpose: 'PURCHASE_RETURN_REFUND',
        sourcePurchaseReturnNo: 'PR-2026-777',
        ...(initialId ? { sourcePurchaseReturnId: initialId } : {}),
      },
    },
    /*
     * 被 `Form.useWatch` 监视的字段必须**注册成 Form.Item**（antd 只跟踪已注册字段），
     * 否则 active/兜底单号都读不到。这两项在本用例里只是承载初值。
     */
    createElement(
      Form.Item,
      { name: 'receiptPurpose', hidden: true },
      createElement('input'),
    ),
    createElement(
      Form.Item,
      { name: 'sourcePurchaseReturnNo', hidden: true },
      createElement('input'),
    ),
    createElement(
      Form.Item,
      { name: 'sourcePurchaseReturnId', label: '来源采购退货单' },
      createElement(PurchaseReturnRefundSourceField),
    ),
  )
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function render(initialId?: string) {
  act(() => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(Harness, { initialId }),
      ),
    )
  })
  await flush()
}

/**
 * 下拉可见选项文案。
 *
 * <p>不能用 `[role="option"]`：antd 把无障碍列表渲染成隐藏节点，其文本是 **value（ID）**，
 * 可见文案在 `.ant-select-item-option-content` 里。</p>
 */
function optionTexts(): string[] {
  return Array.from(
    document.body.querySelectorAll('.ant-select-item-option-content'),
  ).map((node) => node.textContent?.trim() ?? '')
}

/** antd v6：选中值渲染在 `.ant-select-content`（v5 是 `.ant-select-selection-item`）。 */
function selectionText(): string {
  return (
    document.body.querySelector('.ant-select-content')?.textContent?.trim() ??
    ''
  )
}

beforeEach(() => {
  ;(
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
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
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
  listBusinessModuleMock.mockReset()
  listBusinessModuleMock.mockImplementation(
    (_moduleKey: string, filters: { keyword?: string }) =>
      Promise.resolve(
        pageOf(filters.keyword === 'PR-2026-777' ? [TARGET] : firstPageRows()),
      ),
  )
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
  queryClient.clear()
})

describe('PurchaseReturnRefundSourceField（P1-4）', () => {
  it('首屏按一页拉取（不再是 50 条硬截），且只有已审核状态', async () => {
    await render()

    expect(listBusinessModuleMock).toHaveBeenCalledTimes(1)
    const [moduleKey, filters, options] = listBusinessModuleMock.mock.calls[0]
    expect(moduleKey).toBe('purchase-return')
    expect(filters).toEqual({ status: DOCUMENT_STATUS.AUDITED })
    expect(options).toEqual({ currentPage: 0, pageSize: PAGE_SIZE })
  })

  it('超过一页时用服务端关键词搜到目标退货单（本地不再过滤）', async () => {
    await render()

    // 打开下拉：首屏 20 条里没有目标单
    const selector = document.body.querySelector('.ant-select-selector')
    act(() => {
      selector?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    await flush()
    expect(optionTexts().some((text) => text.includes('PR-2026-777'))).toBe(
      false,
    )

    // 输入关键词 → 防抖后带 keyword 请求服务端
    const searchInput = document.body.querySelector('.ant-select-input')
    act(() => {
      /*
       * 直接写 DOM 值 + 派发 input 事件（等价 fireEvent.change）：仓库没装
       * @testing-library/react，且 React 的受控输入会吞掉「同值 set」，因此用
       * defineProperty 覆盖本节点的 value 再派发事件。
       */
      Object.defineProperty(searchInput, 'value', {
        configurable: true,
        writable: true,
        value: 'PR-2026-777',
      })
      searchInput?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 380))
    })
    await flush()

    const lastCall =
      listBusinessModuleMock.mock.calls[
        listBusinessModuleMock.mock.calls.length - 1
      ]
    expect(lastCall?.[1]).toEqual({
      status: DOCUMENT_STATUS.AUDITED,
      keyword: 'PR-2026-777',
    })
    expect(optionTexts().some((text) => text.includes('PR-2026-777'))).toBe(
      true,
    )
  })

  it('已选中的来源被搜索条件过滤掉时，用来源单号兜底回显（不显示雪花 ID）', async () => {
    await render('id-target')

    expect(selectionText()).toContain('PR-2026-777')
    expect(selectionText()).not.toContain('id-target')
  })

  it('缓存键挂在采购退货列表前缀下：列表失效后自动重新拉取', async () => {
    await render()
    expect(listBusinessModuleMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.businessGrid('purchase-return'),
      })
    })
    await flush()

    expect(listBusinessModuleMock.mock.calls.length).toBeGreaterThan(1)
  })
})
