// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import type {
  PurchaseReturnCandidateItem,
  PurchaseReturnCandidates,
} from '@/shared/schemas/module-record'
import type { PurchaseReturnSelectionState } from './purchase-return-source-import-utils'

const harness = vi.hoisted(() => ({
  inboundRows: [] as Array<Record<string, unknown>>,
  candidates: undefined as PurchaseReturnCandidates | undefined,
  candidatesError: false,
  createMock: vi.fn(),
  refreshMock: vi.fn(),
  successMock: vi.fn(),
  warningMock: vi.fn(),
  errorMock: vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: harness.candidates,
    isPending: false,
    isFetching: false,
    isError: harness.candidatesError,
  }),
  useQueries: ({ queries }: { queries: unknown[] }) =>
    queries.map(() => ({
      data: { data: { rows: harness.inboundRows } },
      isPending: false,
      isFetching: false,
      isError: false,
    })),
}))

vi.mock('@/api/business/business-listing', () => ({
  listBusinessModule: vi.fn(() => Promise.resolve({ data: { rows: [] } })),
}))

vi.mock('@/api/purchase/purchase-returns', () => ({
  getPurchaseReturnCandidates: vi.fn(),
  createPurchaseReturnFromSource: harness.createMock,
}))

vi.mock('@/utils/antd-app', () => ({
  message: {
    success: harness.successMock,
    warning: harness.warningMock,
    error: harness.errorMock,
  },
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { PurchaseReturnSourceImportAction } from './PurchaseReturnSourceImportAction'
import { PurchaseReturnSourceImportActionTable } from './PurchaseReturnSourceImportActionTable'
import {
  buildDefaultPurchaseReturnSelection,
  resolveRowAmount,
  resolveRowUnitPrice,
  resolveRowWeightTon,
  withRowOverride,
} from './purchase-return-source-import-utils'

function candidateItem(
  overrides: Partial<PurchaseReturnCandidateItem> = {},
): PurchaseReturnCandidateItem {
  return {
    sourcePurchaseInboundItemId: 'inbound-item-1',
    sourcePurchaseInboundNo: 'PI-2026-001',
    sourcePurchaseOrderItemId: 'order-item-1',
    sourcePurchaseOrderNo: 'PO-2026-001',
    settlementMode: '理算',
    materialId: 'material-1',
    materialCode: 'M-001',
    brand: '永钢',
    category: '螺纹钢',
    material: 'HRB400E',
    spec: '12',
    length: '9',
    unit: '吨',
    warehouseId: 'warehouse-1',
    warehouseName: '一号仓',
    batchNo: 'B-001',
    quantityUnit: '件',
    pieceWeightTon: 0.5,
    piecesPerBundle: 100,
    inboundQuantity: 10,
    returnedQuantity: 2,
    salesAllocatedQuantity: 3,
    returnableQuantity: 5,
    effectiveWeightTon: 5,
    remainingWeightTon: 2.5,
    remainingAmount: 1250,
    unitPrice: 500,
    ...overrides,
  }
}

function candidates(
  overrides: Partial<PurchaseReturnCandidates> = {},
): PurchaseReturnCandidates {
  return {
    purchaseInboundId: 'inbound-1',
    purchaseInboundNo: 'PI-2026-001',
    purchaseOrderNo: 'PO-2026-001',
    supplierId: 'supplier-1',
    supplierCode: 'S-001',
    supplierName: '江苏永钢',
    settlementCompanyId: 'company-1',
    settlementCompanyName: '广东东钢',
    warehouseId: 'warehouse-1',
    warehouseName: '一号仓',
    items: [candidateItem()],
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  /*
   * antd 6 的 Table/Grid 在挂载时读 `window.matchMedia` 与 `ResizeObserver`，
   * jsdom 没有实现；仓库其它 antd 组件用例同样在 beforeEach 里补这两个垫片。
   */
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
  ;(
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
  harness.inboundRows = [
    {
      id: 'inbound-1',
      inboundNo: 'PI-2026-001',
      supplierName: '江苏永钢',
      status: DOCUMENT_STATUS.AUDITED,
    },
  ]
  harness.candidates = candidates()
  harness.candidatesError = false
  harness.createMock.mockReset().mockResolvedValue({})
  harness.refreshMock.mockReset().mockResolvedValue(undefined)
  harness.successMock.mockReset()
  harness.warningMock.mockReset()
  harness.errorMock.mockReset()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

function findButton(label: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find(
    (button) => button.textContent === label,
  )
}

function renderDialog(pushDownInboundId?: string) {
  const refreshModuleQueries = harness.refreshMock
  act(() => {
    root.render(
      createElement(PurchaseReturnSourceImportAction, {
        refreshModuleQueries,
        ...(pushDownInboundId ? { pushDownInboundId } : {}),
      }),
    )
  })
}

async function openDialog(pushDownInboundId?: string) {
  renderDialog(pushDownInboundId)
  const actionLabel = pushDownInboundId
    ? 'modules.pages.purchaseReturn.sourceImport.pushDownAction'
    : 'modules.pages.purchaseReturn.sourceImport.action'
  act(() => {
    findButton(actionLabel)?.click()
  })
  // 弹窗内容依赖候选查询结果，等一拍微任务
  await act(async () => {
    await Promise.resolve()
  })
}

function tableRowCells(): string[] {
  const row = document.body.querySelector('.ant-table-tbody tr[data-row-key]')
  return Array.from(row?.querySelectorAll('td') ?? []).map(
    (cell) => cell.textContent?.trim() ?? '',
  )
}

describe('PurchaseReturnSourceImportAction 弹窗', () => {
  it('工具栏按钮使用「从采购入库创建退货」文案, 下推入口改用「下推采购退货」', () => {
    renderDialog()
    expect(
      findButton('modules.pages.purchaseReturn.sourceImport.action'),
    ).toBeTruthy()

    act(() => root.unmount())
    root = createRoot(container)
    renderDialog('inbound-1')
    expect(
      findButton('modules.pages.purchaseReturn.sourceImport.pushDownAction'),
    ).toBeTruthy()
  })

  it('打开弹窗后逐行展示入库件数 / 已退件数 / 销售占货 / 本次可退', async () => {
    await openDialog()

    const cells = tableRowCells()
    expect(cells).toContain('M-001')
    // 入库 10 / 已退 2 / 销售占货 3 / 本次可退 5
    expect(cells).toContain('10')
    expect(cells).toContain('2')
    expect(cells).toContain('3')
    expect(cells).toContain('5')
  })

  it('默认整单退完时吨位与金额按后端剩余值收口', async () => {
    await openDialog()

    const cells = tableRowCells()
    // 末件收口：件数 = 可退 5 件 → 直接取剩余吨位 2.500 / 剩余金额 1250.00
    expect(cells).toContain('2.500')
    expect(cells).toContain('1250.00')
    // 理算行的吨位不可手改（没有磅重输入框）
    expect(
      document.body.querySelector('#purchase-return-weight-inbound-item-1'),
    ).toBeNull()
  })

  it('没有可退明细时确认按钮禁用', async () => {
    harness.candidates = candidates({
      items: [candidateItem({ returnableQuantity: 0 })],
    })
    await openDialog()

    expect(
      findButton('modules.pages.purchaseReturn.sourceImport.confirm')?.disabled,
    ).toBe(true)
  })

  it('未选择来源入库单时确认按钮禁用', async () => {
    await openDialog()

    expect(
      findButton('modules.pages.purchaseReturn.sourceImport.confirm')?.disabled,
    ).toBe(true)
  })

  it('确认后提交保存载荷并刷新列表', async () => {
    await openDialog('inbound-1')

    await act(async () => {
      findButton('modules.pages.purchaseReturn.sourceImport.confirm')?.click()
      // 弹窗确认链路是 async：等一拍宏任务让 create/refresh 的 await 链跑完
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(harness.createMock).toHaveBeenCalledTimes(1)
    const payload = harness.createMock.mock.calls[0]?.[0]
    expect(payload).toMatchObject({
      sourceInboundNo: 'PI-2026-001',
      purchaseOrderNo: 'PO-2026-001',
      supplierName: '江苏永钢',
      settlementCompanyName: '广东东钢',
      status: DOCUMENT_STATUS.DRAFT,
    })
    expect(payload.items).toHaveLength(1)
    expect(payload.items[0]).toMatchObject({
      sourcePurchaseInboundItemId: 'inbound-item-1',
      settlementMode: '理算',
      quantity: 5,
    })
    /*
     * P0-2：用户没改磅重/单价就**不传覆盖字段**，让后端按同一张口径表算
     * （旧实现会传 2.5 / 500 / 1250，等于前后端各算一遍）。
     */
    expect(payload.items[0]?.weightTon).toBeUndefined()
    expect(payload.items[0]?.unitPrice).toBeUndefined()
    expect(payload.items[0]?.amount).toBeUndefined()
    expect(harness.refreshMock).toHaveBeenCalledTimes(1)
    expect(harness.successMock).toHaveBeenCalledWith(
      'modules.pages.purchaseReturn.sourceImport.createSuccess',
    )
  })

  it('下推入口预选来源入库单后直接带候选明细', async () => {
    await openDialog('inbound-1')

    // 预选生效：候选表出现（说明 inboundId 已带入候选查询）
    expect(tableRowCells()).toContain('M-001')
    expect(
      findButton('modules.pages.purchaseReturn.sourceImport.confirm')?.disabled,
    ).toBe(false)
  })
})

describe('PurchaseReturnSourceImportActionTable 行内口径', () => {
  function renderTable(state: PurchaseReturnSelectionState) {
    const items = harness.candidates?.items ?? []
    const noop = () => undefined
    act(() => {
      root.render(
        createElement(PurchaseReturnSourceImportActionTable, {
          items,
          state,
          onSelectedIdsChange: noop,
          onQuantityChange: noop,
          onWeightTonChange: noop,
          onUnitPriceChange: noop,
        }),
      )
    })
  }

  it('件数少于可退时按件重折算吨位与金额（可退件数扣减）', () => {
    const items = harness.candidates?.items ?? []
    renderTable({
      ...buildDefaultPurchaseReturnSelection(items),
      quantityById: { 'inbound-item-1': 2 },
    })

    const cells = tableRowCells()
    // 2 件 × 0.5 吨 = 1.000 吨，1 吨 × 500 = 500.00
    expect(cells).toContain('1.000')
    expect(cells).toContain('500.00')
    expect(cells).not.toContain('2.500')
  })

  it('件数超过可退时行内报错并标记无效', () => {
    const items = harness.candidates?.items ?? []
    renderTable({
      ...buildDefaultPurchaseReturnSelection(items),
      quantityById: { 'inbound-item-1': 9 },
    })

    const row = document.body.querySelector('.ant-table-tbody tr[data-row-key]')
    expect(row?.querySelector('[role="alert"]')?.textContent).toContain(
      'modules.pages.purchaseReturn.sourceImport.quantityOutOfRange',
    )
    expect(
      document.body.querySelector('#purchase-return-quantity-inbound-item-1'),
    ).toHaveProperty('ariaInvalid', 'true')
  })

  it('混合行同样可改实退磅重（P0-2：混合与过磅同口径）', () => {
    harness.candidates = candidates({
      items: [
        candidateItem({
          settlementMode: '混合',
          remainingWeightTon: 2.5,
          returnableQuantity: 5,
        }),
      ],
    })
    const items = harness.candidates.items
    renderTable({
      ...buildDefaultPurchaseReturnSelection(items),
      weightTonById: { 'inbound-item-1': 0.9 },
    })

    const input = document.body.querySelector(
      '#purchase-return-weight-inbound-item-1',
    )
    expect(input).toBeTruthy()
    expect(
      document.body.querySelector(
        '.ant-table-tbody tr[data-row-key] [role="alert"]',
      ),
    ).toBeNull()
  })

  it('理算行没有磅重输入框（吨位只能按比例推出）', () => {
    harness.candidates = candidates({
      items: [candidateItem({ settlementMode: '理算' })],
    })
    const items = harness.candidates.items
    renderTable(buildDefaultPurchaseReturnSelection(items))

    expect(
      document.body.querySelector('#purchase-return-weight-inbound-item-1'),
    ).toBeNull()
  })

  it('过磅行可改实退磅重, 磅重越界时行内报错', () => {
    harness.candidates = candidates({
      items: [
        candidateItem({
          settlementMode: '过磅',
          remainingWeightTon: 2.5,
          returnableQuantity: 5,
        }),
      ],
    })
    const items = harness.candidates.items
    renderTable({
      ...buildDefaultPurchaseReturnSelection(items),
      weightTonById: { 'inbound-item-1': 4 },
    })

    const input = document.body.querySelector(
      '#purchase-return-weight-inbound-item-1',
    )
    expect(input).toBeTruthy()
    expect(input).toHaveProperty('ariaInvalid', 'true')
    expect(
      document.body
        .querySelector('.ant-table-tbody tr[data-row-key] [role="alert"]')
        ?.textContent?.trim(),
    ).toContain('modules.pages.purchaseReturn.sourceImport.weightOutOfRange')
  })

  it('单价微调后金额按新单价重算并封顶剩余可退金额', () => {
    const items = harness.candidates?.items ?? []
    renderTable({
      ...buildDefaultPurchaseReturnSelection(items),
      unitPriceById: { 'inbound-item-1': 400 },
    })

    // 2.5 吨 × 400 = 1000.00（不再是收口的 1250.00）
    expect(tableRowCells()).toContain('1000.00')
  })
})

describe('采购退货来源导入（P1-4 清空与回显）', () => {
  it('clear 覆盖值时真正删除键：清空后吨位/单价回到默认口径', () => {
    expect(
      withRowOverride({ 'inbound-item-1': 0.9 }, 'inbound-item-1', null),
    ).toEqual({})
    expect(withRowOverride({}, 'inbound-item-1', 0.9)).toEqual({
      'inbound-item-1': 0.9,
    })

    const item = candidateItem({ settlementMode: '过磅' })
    const clearedState = {
      selectedIds: [item.sourcePurchaseInboundItemId],
      quantityById: { [item.sourcePurchaseInboundItemId]: 2 },
      weightTonById: withRowOverride(
        { [item.sourcePurchaseInboundItemId]: 0.9 },
        item.sourcePurchaseInboundItemId,
        null,
      ),
      unitPriceById: withRowOverride(
        { [item.sourcePurchaseInboundItemId]: 400 },
        item.sourcePurchaseInboundItemId,
        null,
      ),
    }

    // 清空后：过磅行吨位回到「有效磅重 × 件数 / 入库件数」= 5 × 2 / 10 = 1.000
    expect(resolveRowWeightTon(item, clearedState)).toBe(1)
    // 单价回到来源单价 500，金额 = 1 吨 × 500
    expect(resolveRowUnitPrice(item, clearedState)).toBe(500)
    expect(resolveRowAmount(item, clearedState)).toBe(500)
  })

  it('下推的入库单不在首屏时，用候选请求兜底显示入库单号（不显示雪花 ID）', async () => {
    // 首屏下拉里只有另一张入库单
    harness.inboundRows = [
      {
        id: 'inbound-other',
        inboundNo: 'PI-OTHER',
        supplierName: '其他供应商',
        status: DOCUMENT_STATUS.AUDITED,
      },
    ]
    harness.candidates = candidates({
      purchaseInboundId: 'inbound-9',
      purchaseInboundNo: 'PI-2026-999',
    })

    await openDialog('inbound-9')

    const selectContent = document.body.querySelector(
      '.ant-modal .ant-select-content',
    )
    expect(selectContent?.textContent).toContain('PI-2026-999')
    expect(selectContent?.textContent).not.toContain('inbound-9')
  })
})
