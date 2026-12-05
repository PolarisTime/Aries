import { describe, expect, it } from 'vitest'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import type {
  PurchaseReturnCandidateItem,
  PurchaseReturnCandidates,
} from '@/shared/schemas/module-record'
import type { ModuleListRecordFor } from '@/types/module-record'
import { parseRouteParams } from '@/views/modules/use-business-grid-route-sync'
import {
  buildPurchaseReturnOverview,
  buildPurchaseReturnRefundReceiptSearch,
  buildPurchaseReturnSaveRequestFromCandidates,
  canPushDownPurchaseReturnFromInbound,
  canRegisterPurchaseReturnRefund,
  isPurchaseReturnSelectionFull,
  isPurchaseReturnWeighedItem,
  PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS,
  type PurchaseReturnSourceSelection,
  RECEIPT_PURCHASE_RETURN_REFUND,
  renderPurchaseReturnRefundStatus,
  resolvePurchaseReturnAmount,
  resolvePurchaseReturnQuantity,
  resolvePurchaseReturnWeightTon,
} from './purchase-return-rules'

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

function selection(
  item: PurchaseReturnCandidateItem,
  quantity: number,
  extra: Partial<PurchaseReturnSourceSelection> = {},
): PurchaseReturnSourceSelection {
  return { item, quantity, ...extra }
}

/**
 * 列表行夹具用**精确记录类型** `ModuleListRecordFor<'purchase-return'>`
 * （= 列表响应 schema 的推断类型），而不是已废弃的通用别名 `ModuleRecord`：
 * 这样夹具字段一旦与后端契约漂移，`tsc` 会当场报错。
 */
type PurchaseReturnListRow = ModuleListRecordFor<'purchase-return'>

function record(
  overrides: Partial<PurchaseReturnListRow> = {},
): PurchaseReturnListRow {
  return {
    id: '363907829455855616',
    returnNo: 'PR-2026-001',
    purchaseOrderNo: 'PO-2026-001',
    sourceInboundNo: 'PI-2026-001',
    supplierId: 'supplier-1',
    supplierCode: 'S-001',
    supplierName: '江苏永钢',
    settlementCompanyId: 'company-1',
    settlementCompanyName: '广东东钢',
    warehouseId: 'warehouse-1',
    warehouseName: '一号仓',
    returnDate: '2026-12-05',
    totalWeight: 2.5,
    totalAmount: 1250,
    refundedAmount: 0,
    unrefundedAmount: 1250,
    refundStatus: 'UNREFUNDED',
    status: DOCUMENT_STATUS.AUDITED,
    reason: '客户退回',
    deletedFlag: false,
    remark: null,
    ...overrides,
  }
}

describe('buildPurchaseReturnOverview', () => {
  it('按行汇总单据数、总重量与退货金额', () => {
    const items = buildPurchaseReturnOverview([
      { id: '1', totalWeight: 1.5, totalAmount: 100 },
      { id: '2', totalWeight: 2.25, totalAmount: 50.5 },
    ])

    expect(items).toHaveLength(3)
    expect(items[0]?.countsRows).toBe(true)
    expect(items[1]?.value).toContain('3.750')
    expect(items[2]?.value).toContain('150.50')
  })

  it('空列表时各项为 0 而不是 NaN', () => {
    const items = buildPurchaseReturnOverview([])
    expect(items[1]?.value).toContain('0.000')
    expect(items[2]?.value).toContain('0.00')
  })
})

describe('退款状态映射', () => {
  const translate = (key: string) => `[${key}]`

  it('三个取值都有文案映射', () => {
    expect(renderPurchaseReturnRefundStatus('UNREFUNDED', translate)).toBe(
      `[${PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS.UNREFUNDED}]`,
    )
    expect(
      renderPurchaseReturnRefundStatus('PARTIALLY_REFUNDED', translate),
    ).toBe(`[${PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS.PARTIALLY_REFUNDED}]`)
    expect(renderPurchaseReturnRefundStatus('REFUNDED', translate)).toBe(
      `[${PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS.REFUNDED}]`,
    )
  })

  it('未知枚举值原样回退、空值显示短横线', () => {
    expect(renderPurchaseReturnRefundStatus('LEGACY', translate)).toBe('LEGACY')
    expect(renderPurchaseReturnRefundStatus(null, translate)).toBe('-')
    expect(renderPurchaseReturnRefundStatus('   ', translate)).toBe('-')
  })
})

describe('登记退款可用性', () => {
  it('已审核且仍有未退金额时可用', () => {
    expect(canRegisterPurchaseReturnRefund(record())).toBe(true)
  })

  it('草稿、未退金额为 0 或缺失时不可用', () => {
    expect(
      canRegisterPurchaseReturnRefund(
        record({ status: DOCUMENT_STATUS.DRAFT }),
      ),
    ).toBe(false)
    expect(
      canRegisterPurchaseReturnRefund(record({ unrefundedAmount: 0 })),
    ).toBe(false)
    expect(
      canRegisterPurchaseReturnRefund(record({ unrefundedAmount: -5 })),
    ).toBe(false)
    expect(canRegisterPurchaseReturnRefund(undefined)).toBe(false)
  })
})

describe('采购入库下推采购退货可用性', () => {
  it('只有已审核与入库完成两个状态可下推', () => {
    expect(
      canPushDownPurchaseReturnFromInbound({
        id: '1',
        status: DOCUMENT_STATUS.AUDITED,
      }),
    ).toBe(true)
    expect(
      canPushDownPurchaseReturnFromInbound({
        id: '1',
        status: DOCUMENT_STATUS.INBOUND_COMPLETED,
      }),
    ).toBe(true)
    expect(
      canPushDownPurchaseReturnFromInbound({
        id: '1',
        status: DOCUMENT_STATUS.DRAFT,
      }),
    ).toBe(false)
    expect(canPushDownPurchaseReturnFromInbound(undefined)).toBe(false)
  })
})

describe('收款单预填查询串', () => {
  it('带齐用途、往来方、结算主体、来源单号与剩余可退金额', () => {
    const params = new URLSearchParams(
      buildPurchaseReturnRefundReceiptSearch(
        record({
          supplierId: 'supplier-1',
          supplierName: '江苏永钢',
          settlementCompanyId: 'company-1',
          settlementCompanyName: '广东东钢',
        }),
      ),
    )

    expect(params.get('create')).toBe('1')
    expect(params.get('receiptPurpose')).toBe(RECEIPT_PURCHASE_RETURN_REFUND)
    expect(params.get('counterpartyType')).toBe('供应商')
    expect(params.get('counterpartyId')).toBe('supplier-1')
    expect(params.get('counterpartyName')).toBe('江苏永钢')
    expect(params.get('settlementCompanyId')).toBe('company-1')
    expect(params.get('settlementCompanyName')).toBe('广东东钢')
    expect(params.get('sourcePurchaseReturnId')).toBe('363907829455855616')
    expect(params.get('sourcePurchaseReturnNo')).toBe('PR-2026-001')
    expect(params.get('amount')).toBe('1250')
  })

  it('缺失字段不写入空参数, 未退金额为 0 时不带 amount', () => {
    const params = new URLSearchParams(
      buildPurchaseReturnRefundReceiptSearch(
        record({
          supplierId: null,
          settlementCompanyId: null,
          unrefundedAmount: 0,
        }),
      ),
    )

    expect(params.has('counterpartyId')).toBe(false)
    expect(params.has('settlementCompanyId')).toBe(false)
    expect(params.has('amount')).toBe(false)
  })
})

describe('登记退款查询串 ↔ 收款单新建意图', () => {
  it('预填查询串能被 URL 意图解析回 initialValues（金额归一为数值）', () => {
    const search = buildPurchaseReturnRefundReceiptSearch(
      record({
        supplierId: 'supplier-1',
        supplierName: '江苏永钢',
        settlementCompanyId: 'company-1',
        settlementCompanyName: '广东东钢',
      }),
    )
    const params = parseRouteParams(`?${search}`)

    expect(params.shouldCreate).toBe(true)
    expect(params.initialValues).toMatchObject({
      receiptPurpose: RECEIPT_PURCHASE_RETURN_REFUND,
      counterpartyType: '供应商',
      counterpartyId: 'supplier-1',
      settlementCompanyId: 'company-1',
      sourcePurchaseReturnId: '363907829455855616',
      sourcePurchaseReturnNo: 'PR-2026-001',
    })
    // 金额是数值字段：必须归一成 number，否则会被原样提交成字符串
    expect(params.initialValues.amount).toBe(1250)
    // 雪花 ID 必须保持字符串精度
    expect(typeof params.initialValues.sourcePurchaseReturnId).toBe('string')
  })
})

describe('来源候选的件数收敛', () => {
  it('超过可退件数与负数都被收敛', () => {
    const item = candidateItem()
    expect(resolvePurchaseReturnQuantity(selection(item, 99))).toBe(5)
    expect(resolvePurchaseReturnQuantity(selection(item, -3))).toBe(0)
    expect(resolvePurchaseReturnQuantity(selection(item, 2.7))).toBe(2)
    expect(resolvePurchaseReturnQuantity(selection(item, Number.NaN))).toBe(0)
  })
})

describe('退货吨位/金额口径', () => {
  it('部分退：件数 × 件重', () => {
    const item = candidateItem()
    expect(resolvePurchaseReturnWeightTon(selection(item, 2))).toBe(1)
    // 1 吨 × 500 元
    expect(resolvePurchaseReturnAmount(selection(item, 2))).toBe(500)
  })

  it('末件收口：件数选满时直接取后端剩余吨位与剩余金额（不留尾差）', () => {
    const item = candidateItem({
      pieceWeightTon: 0.3333,
      returnableQuantity: 3,
      remainingWeightTon: 10,
      remainingAmount: 5000,
      unitPrice: 500,
    })
    const full = selection(item, 3)

    expect(isPurchaseReturnSelectionFull(full)).toBe(true)
    // 3 × 0.3333 = 0.9999，但可退剩余是 10 吨 —— 收口必须取 10
    expect(resolvePurchaseReturnWeightTon(full)).toBe(10)
    expect(resolvePurchaseReturnAmount(full)).toBe(5000)
  })

  it('过磅行按填写的实退磅重，且封顶剩余吨位', () => {
    const item = candidateItem({
      settlementMode: '过磅',
      pieceWeightTon: 0.5,
      remainingWeightTon: 2.5,
      unitPrice: 500,
      remainingAmount: 1250,
    })

    expect(isPurchaseReturnWeighedItem(item)).toBe(true)
    expect(
      resolvePurchaseReturnWeightTon(
        selection(item, 2, { actualWeightTon: 1.2 }),
      ),
    ).toBe(1.2)
    expect(
      resolvePurchaseReturnWeightTon(
        selection(item, 2, { actualWeightTon: 9 }),
      ),
    ).toBe(2.5)
    expect(
      resolvePurchaseReturnAmount(selection(item, 2, { actualWeightTon: 1.2 })),
    ).toBe(600)
  })

  it('理算/混合行不接受实退磅重覆盖', () => {
    const item = candidateItem({ settlementMode: '混合' })
    expect(isPurchaseReturnWeighedItem(item)).toBe(false)
    expect(
      resolvePurchaseReturnWeightTon(
        selection(item, 2, { actualWeightTon: 9 }),
      ),
    ).toBe(1)
  })

  it('单价微调后不再按剩余金额收口, 且金额封顶剩余可退金额', () => {
    const item = candidateItem({
      pieceWeightTon: 0.5,
      returnableQuantity: 5,
      remainingWeightTon: 2.5,
      remainingAmount: 1250,
      unitPrice: 500,
    })

    // 单价改 400：2.5 吨 × 400 = 1000
    expect(
      resolvePurchaseReturnAmount(selection(item, 5, { unitPrice: 400 })),
    ).toBe(1000)
    // 单价改很高：封顶剩余可退金额 1250
    expect(
      resolvePurchaseReturnAmount(selection(item, 5, { unitPrice: 900 })),
    ).toBe(1250)
  })

  it('件数为 0 时吨位与金额为空', () => {
    const item = candidateItem()
    expect(resolvePurchaseReturnWeightTon(selection(item, 0))).toBeUndefined()
    expect(resolvePurchaseReturnAmount(selection(item, 0))).toBeUndefined()
  })
})

describe('buildPurchaseReturnSaveRequestFromCandidates', () => {
  it('抬头取自候选, 明细只保留件数大于 0 的行', () => {
    const item = candidateItem()
    const request = buildPurchaseReturnSaveRequestFromCandidates(candidates(), {
      returnDate: '2026-12-05',
      reason: '  客户退回  ',
      selections: [
        selection(item, 2),
        {
          item: candidateItem({ sourcePurchaseInboundItemId: 'x' }),
          quantity: 0,
        },
      ],
    })

    expect(request.returnDate).toBe('2026-12-05')
    expect(request.status).toBe(DOCUMENT_STATUS.DRAFT)
    expect(request.reason).toBe('客户退回')
    expect(request.sourceInboundNo).toBe('PI-2026-001')
    expect(request.purchaseOrderNo).toBe('PO-2026-001')
    expect(request.supplierName).toBe('江苏永钢')
    expect(request.settlementCompanyName).toBe('广东东钢')
    expect(request.items).toHaveLength(1)
    expect(request.items[0]).toMatchObject({
      sourcePurchaseInboundItemId: 'inbound-item-1',
      sourcePurchaseOrderItemId: 'order-item-1',
      settlementMode: '理算',
      quantity: 2,
      pieceWeightTon: 0.5,
      weightTon: 1,
      unitPrice: 500,
      amount: 500,
    })
  })

  it('退货原因为空时不写入 reason', () => {
    const request = buildPurchaseReturnSaveRequestFromCandidates(candidates(), {
      returnDate: '2026-12-05',
      reason: '   ',
      selections: [selection(candidateItem(), 1)],
    })
    expect(request.reason).toBeUndefined()
  })
})
