// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18next from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import '@/i18n'
import { SalesContractDetailOverlay } from './SalesContractDetailOverlay'

const getSalesContractMock = vi.hoisted(() => vi.fn())

vi.mock('@/api/sales/sales-contracts', () => ({
  getSalesContract: getSalesContractMock,
}))

const CONTRACT = {
  id: '9001',
  contractNo: 'HT-2026-0001',
  name: '海宁潮圣智能家居用品建设项目购销合同',
  customerId: '3101',
  customerName: '浙江新路建设有限公司',
  projectId: '4101',
  projectName: '海宁市潮圣智能家居用品建设项目',
  signDate: '2026-10-01',
  startDate: '2026-10-01',
  endDate: '2027-10-01',
  totalAmount: '8400000.00',
  totalTonnage: '2400.000',
  // 状态码必须与后端 DocumentStatus 一致（合同签发 = CONTRACT_ISSUED）
  status: 'CONTRACT_ISSUED',
  remark: '按月度结算，验收后开票',
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function stubMatchMedia() {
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

interface Rendered {
  container: HTMLDivElement
  queryClient: QueryClient
  unmount: () => void
}

function renderOverlay(onClose = vi.fn()): Rendered {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const root: Root = createRoot(container)
  act(() => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(SalesContractDetailOverlay, {
          contractId: CONTRACT.id,
          onClose,
        }),
      ),
    )
  })
  return {
    container,
    queryClient,
    unmount: () => {
      act(() => root.unmount())
      queryClient.clear()
      container.remove()
    },
  }
}

describe('销售合同详情弹层（卡片式详情）', () => {
  beforeAll(async () => {
    await i18next.changeLanguage('zh-CN')
  })

  beforeEach(() => {
    stubMatchMedia()
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
    getSalesContractMock.mockReset()
    getSalesContractMock.mockResolvedValue(CONTRACT)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('身份卡：标题带模块名与合同编号，状态与关联项目上下文齐全', async () => {
    const onClose = vi.fn()
    const view = renderOverlay(onClose)
    await vi.waitFor(() => {
      expect(
        view.container.querySelector('.module-detail-header'),
      ).not.toBeNull()
    })
    const header = view.container.querySelector('.module-detail-header')
    const title = header?.querySelector('.module-detail-header__title')
    expect(title?.textContent).toBe('销售合同详情')
    // 弹层标题不再只剩「详情」两个字：带上合同编号，便于在多层覆盖层里区分
    expect(
      view.container.querySelector('.workspace-overlay-title')?.textContent,
    ).toContain('HT-2026-0001')
    expect(
      header?.querySelector('.module-detail-header__no')?.textContent,
    ).toBe('HT-2026-0001')
    // 状态走各模块 statusMap，渲染成小圆点标签而不是裸文案
    expect(
      header?.querySelector('.module-detail-header__status')?.textContent,
    ).toBe('签发')
    expect(
      header?.querySelector('.module-detail-header__meta')?.textContent,
    ).toBe('项目：海宁市潮圣智能家居用品建设项目')
    const closeBtn = header?.querySelector<HTMLButtonElement>(
      '.module-detail-header__close',
    )
    expect(closeBtn).not.toBeNull()
    expect(
      header?.querySelector(
        '.module-detail-header__actions .module-detail-header__divider',
      ),
    ).toBeNull()
    act(() => {
      closeBtn?.click()
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('指标条：合同总金额与合同总吨位两张卡，且显式声明 2 列不留空轨道', async () => {
    const view = renderOverlay()
    await vi.waitFor(() => {
      expect(
        view.container.querySelector('.module-detail-metrics'),
      ).not.toBeNull()
    })
    const bar = view.container.querySelector('.module-detail-metrics')
    expect(bar?.className).toContain('module-detail-metrics--cols-2')
    const cards = view.container.querySelectorAll('.module-detail-metric')
    expect(cards).toHaveLength(2)
    expect(cards[0]?.getAttribute('aria-label')).toBe('合同总金额')
    expect(cards[1]?.getAttribute('aria-label')).toBe('合同总吨位')
    // 金额沿用全站 formatAmount 口径：2 位小数、不带千分位
    expect(cards[0]?.textContent).toContain('8400000.00')
    expect(cards[1]?.textContent).toContain('2400.000')
    view.unmount()
  })

  it('信息卡：改用无边框字段网格，不再出现带边框的双列 Descriptions', async () => {
    const view = renderOverlay()
    await vi.waitFor(() => {
      expect(
        view.container.querySelector('.module-detail-field-grid'),
      ).not.toBeNull()
    })
    expect(
      view.container.querySelector('.module-detail-info__title')?.textContent,
    ).toBe('单据信息')
    // 彻底淘汰带边框的 Descriptions：详情面不应再出现 bordered 表格
    expect(
      view.container.querySelector('.ant-descriptions-bordered'),
    ).toBeNull()
    const labels = Array.from(
      view.container.querySelectorAll('.module-detail-field__label'),
    ).map((node) => node.textContent)
    expect(labels).toEqual([
      '合同名称：',
      '客户：',
      '签订日期：',
      '开始日期：',
      '结束日期：',
      '备注：',
    ])
    expect(view.container.textContent).toContain('浙江新路建设有限公司')
    expect(view.container.textContent).toContain('按月度结算，验收后开票')
    view.unmount()
  })

  it('加载失败：给带重试入口的错误态，点重试会再次请求（不是裸红 Tag）', async () => {
    getSalesContractMock.mockRejectedValueOnce(new Error('合同服务暂不可用'))
    const view = renderOverlay()
    await vi.waitFor(() => {
      expect(view.container.textContent).toContain('合同服务暂不可用')
    })
    expect(view.container.querySelector('.ant-result')).not.toBeNull()
    // 裸 Tag 形态必须消失：错误提示不再是 .ant-tag 里的一段文字
    expect(view.container.querySelector('.ant-result .ant-tag')).toBeNull()

    const retry = Array.from(view.container.querySelectorAll('button')).find(
      (node) => node.textContent?.includes('重试'),
    )
    expect(retry).toBeTruthy()
    getSalesContractMock.mockResolvedValue(CONTRACT)
    act(() => {
      retry?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await vi.waitFor(() => {
      expect(
        view.container.querySelector('.module-detail-header'),
      ).not.toBeNull()
    })
    expect(getSalesContractMock).toHaveBeenCalledTimes(2)
    view.unmount()
  })
})
