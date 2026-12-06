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
  hasPurchaseReturnOverride,
  isPurchaseReturnSelectionFull,
  isPurchaseReturnWeightOverridable,
  PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS,
  type PurchaseReturnSourceSelection,
  RECEIPT_PURCHASE_RETURN_REFUND,
  renderPurchaseReturnRefundStatus,
  resolvePurchaseReturnAmount,
  resolvePurchaseReturnQuantity,
  resolvePurchaseReturnWeightTon,
  resolvePurchaseReturnWeightTonOverride,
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
  it('部分退：按来源有效吨位比例均摊（不再乘件重）', () => {
    const item = candidateItem()
    // effectiveWeightTon(5) × 2 件 / inboundQuantity(10) = 1.000 吨
    expect(resolvePurchaseReturnWeightTon(selection(item, 2))).toBe(1)
    // 1 吨 × 500 元
    expect(resolvePurchaseReturnAmount(selection(item, 2))).toBe(500)
  })

  it('末件收口：无销售占货且件数退完入库剩余量时直接取后端剩余吨位与收口金额（不留尾差）', () => {
    const item = candidateItem({
      pieceWeightTon: 0.3333,
      inboundQuantity: 10,
      returnedQuantity: 7,
      salesAllocatedQuantity: 0,
      returnableQuantity: 3,
      remainingWeightTon: 10,
      remainingAmount: 5000,
      tailClosingAmount: 5000,
      unitPrice: 500,
    })
    const full = selection(item, 3)

    expect(isPurchaseReturnSelectionFull(full)).toBe(true)
    // 3 × 0.3333 = 0.9999，但整行退完的剩余是 10 吨 —— 收口必须取 10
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

    expect(isPurchaseReturnWeightOverridable(item)).toBe(true)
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

  it('理算行不接受实退磅重覆盖（混合行可以，见 Golden Cases）', () => {
    const item = candidateItem({ settlementMode: '理算' })
    expect(isPurchaseReturnWeightOverridable(item)).toBe(false)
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
    })
    /*
     * P0-2：**未手改就不传覆盖字段** —— 吨位/单价/金额都留给后端按同一张规则表算，
     * 否则前后端各算一遍（旧实现在这里会传 1 / 500 / 500）。
     */
    expect(request.items[0]?.weightTon).toBeUndefined()
    expect(request.items[0]?.unitPrice).toBeUndefined()
    expect(request.items[0]?.amount).toBeUndefined()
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

/**
 * Golden Cases：与后端 `PurchaseReturnApplyServiceTest` **同一组数据、同一张规则表**。
 *
 * <p>P0-2 的根因就是两端各自拍脑袋：前端部分退用 `件数 × pieceWeightTon`、后端过磅行用
 * `effectiveWeightTon × 件数 / inboundQuantity`，单测各自闭环自洽、没有跨端对账。
 * 这里的断言值精确到小数位，任何一端改口径都会当场红。</p>
 */
describe('Golden Cases（前后端同一张口径表）', () => {
  /** 理算 15 件 / 有效 12.000 吨 / 可退金额 12000.00 / 件重 0.8 / 单价 1000。 */
  function arithmeticItem(
    overrides: Partial<PurchaseReturnCandidateItem> = {},
  ): PurchaseReturnCandidateItem {
    return candidateItem({
      settlementMode: '理算',
      inboundQuantity: 15,
      returnedQuantity: 0,
      salesAllocatedQuantity: 0,
      effectiveWeightTon: 12,
      remainingWeightTon: 12,
      remainingAmount: 12000,
      tailClosingAmount: 12000,
      unitPrice: 1000,
      pieceWeightTon: 0.8,
      returnableQuantity: 15,
      ...overrides,
    })
  }

  /** 过磅（或混合）15 件 / 有效磅重 12.345 吨 / 可退金额 12300.00 / 标称件重 0.8 / 单价 1000。 */
  function weighedItem(
    overrides: Partial<PurchaseReturnCandidateItem> = {},
  ): PurchaseReturnCandidateItem {
    return candidateItem({
      settlementMode: '过磅',
      inboundQuantity: 15,
      returnedQuantity: 0,
      salesAllocatedQuantity: 0,
      effectiveWeightTon: 12.345,
      remainingWeightTon: 12.345,
      remainingAmount: 12300,
      tailClosingAmount: 12300,
      unitPrice: 1000,
      pieceWeightTon: 0.8,
      returnableQuantity: 15,
      ...overrides,
    })
  }

  it('GC-1 理算：15 件退 5 件不改 → 4.000 吨 / 4000.00', () => {
    const item = arithmeticItem()
    expect(resolvePurchaseReturnWeightTon(selection(item, 5))).toBe(4)
    expect(resolvePurchaseReturnAmount(selection(item, 5))).toBe(4000)
  })

  it('GC-2 理算：全退 15 件不改 → 12.000 吨 / 12000.00（尾件收口）', () => {
    const item = arithmeticItem()
    expect(resolvePurchaseReturnWeightTon(selection(item, 15))).toBe(12)
    expect(resolvePurchaseReturnAmount(selection(item, 15))).toBe(12000)
  })

  it('GC-3 理算：全退 15 件改单价 900 → 12.000 吨 / 10800.00（收口被覆盖打断）', () => {
    const item = arithmeticItem()
    const fullWithPrice = selection(item, 15, { unitPrice: 900 })
    expect(resolvePurchaseReturnWeightTon(fullWithPrice)).toBe(12)
    expect(resolvePurchaseReturnAmount(fullWithPrice)).toBe(10800)
  })

  it('GC-4 过磅：退 1 件不填磅重 → 0.8230 吨 / 823.00（按有效磅重均摊；旧实现 0.8/800）', () => {
    const item = weighedItem()
    const partial = selection(item, 1)
    expect(resolvePurchaseReturnWeightTon(partial)).toBe(0.823)
    expect(resolvePurchaseReturnAmount(partial)).toBe(823)
  })

  it('GC-5 过磅：退 1 件填实退磅重 0.9000 → 0.9000 吨 / 900.00', () => {
    const item = weighedItem()
    const partial = selection(item, 1, { actualWeightTon: 0.9 })
    expect(resolvePurchaseReturnWeightTon(partial)).toBe(0.9)
    expect(resolvePurchaseReturnAmount(partial)).toBe(900)
  })

  it('GC-6 过磅：两段全退 7 件 → 5.7610/5761.00，8 件 → 6539.00，合计 12.3450/12300.00', () => {
    const first = weighedItem()
    const firstSegment = selection(first, 7)
    expect(resolvePurchaseReturnWeightTon(firstSegment)).toBe(5.761)
    expect(resolvePurchaseReturnAmount(firstSegment)).toBe(5761)

    // 第一段退完后来源行的剩余量（后端按已退重算后返回）
    const second = weighedItem({
      returnedQuantity: 7,
      returnableQuantity: 8,
      remainingWeightTon: 6.584,
      remainingAmount: 6539,
      tailClosingAmount: 6539,
    })
    const secondSegment = selection(second, 8)
    expect(resolvePurchaseReturnWeightTon(secondSegment)).toBe(6.584)
    expect(resolvePurchaseReturnAmount(secondSegment)).toBe(6539)

    expect(
      (resolvePurchaseReturnWeightTon(firstSegment) ?? 0) +
        (resolvePurchaseReturnWeightTon(secondSegment) ?? 0),
    ).toBeCloseTo(12.345, 3)
    expect(
      (resolvePurchaseReturnAmount(firstSegment) ?? 0) +
        (resolvePurchaseReturnAmount(secondSegment) ?? 0),
    ).toBeCloseTo(12300, 2)
  })

  it('GC-7 混合：退 1 件不填 → 0.8230/823.00；填 0.9000 → 0.9000/900.00', () => {
    const item = weighedItem({ settlementMode: '混合' })
    const proportional = selection(item, 1)
    expect(resolvePurchaseReturnWeightTon(proportional)).toBe(0.823)
    expect(resolvePurchaseReturnAmount(proportional)).toBe(823)

    const overridden = selection(item, 1, { actualWeightTon: 0.9 })
    expect(resolvePurchaseReturnWeightTon(overridden)).toBe(0.9)
    expect(resolvePurchaseReturnAmount(overridden)).toBe(900)
  })

  it('GC-8 前批折价 14 件@3500 + 尾件 1 件原价 4000 → 收口 4000.00（绝不取 remainingAmount 11000）', () => {
    const item = arithmeticItem({
      inboundQuantity: 15,
      returnedQuantity: 14,
      salesAllocatedQuantity: 0,
      returnableQuantity: 1,
      effectiveWeightTon: 15,
      remainingWeightTon: 1,
      remainingAmount: 11000,
      tailClosingAmount: 4000,
      unitPrice: 4000,
      pieceWeightTon: 1,
    })
    const tail = selection(item, 1)
    expect(isPurchaseReturnSelectionFull(tail)).toBe(true)
    expect(resolvePurchaseReturnWeightTon(tail)).toBe(1)
    expect(resolvePurchaseReturnAmount(tail)).toBe(4000)
  })

  it('GC-9 填回与来源一致的单价或尾行剩余磅重不算覆盖，仍保留过磅正磅差收口', () => {
    const item = weighedItem({
      inboundQuantity: 10,
      returnedQuantity: 0,
      salesAllocatedQuantity: 0,
      returnableQuantity: 10,
      effectiveWeightTon: 9.8,
      remainingWeightTon: 9.8,
      remainingAmount: 10200,
      tailClosingAmount: 10200,
      unitPrice: 1000,
    })
    const unchanged = selection(item, 10, {
      unitPrice: 1000,
      actualWeightTon: 9.8,
    })
    expect(hasPurchaseReturnOverride(unchanged)).toBe(false)
    expect(resolvePurchaseReturnWeightTon(unchanged)).toBe(9.8)
    expect(resolvePurchaseReturnAmount(unchanged)).toBe(10200)

    const loweredWeight = selection(item, 10, {
      unitPrice: 1000,
      actualWeightTon: 9.5,
    })
    expect(hasPurchaseReturnOverride(loweredWeight)).toBe(true)
    expect(resolvePurchaseReturnWeightTon(loweredWeight)).toBe(9.5)
    expect(resolvePurchaseReturnAmount(loweredWeight)).toBe(9500)
  })

  it('GC-10 存在销售占货时选满 returnableQuantity 不是整行尾件收口（与后端同口径）', () => {
    // 入库 10 / 已退 2 / 占货 3 / 可退 5；后端 remainingWeightTon=4.0、remainingAmount=2000（不含占货扣减）
    const item = candidateItem({
      settlementMode: '理算',
      inboundQuantity: 10,
      returnedQuantity: 2,
      salesAllocatedQuantity: 3,
      returnableQuantity: 5,
      effectiveWeightTon: 5,
      remainingWeightTon: 4,
      remainingAmount: 2000,
      tailClosingAmount: 2000,
      unitPrice: 500,
    })
    const allReturnable = selection(item, 5)
    // 仍有 3 件销售占货未退，不是退完入库行：按比例 5 × 5 / 10 = 2.500t / 1250.00，不是 4.000t / 2000.00
    expect(isPurchaseReturnSelectionFull(allReturnable)).toBe(false)
    expect(resolvePurchaseReturnWeightTon(allReturnable)).toBe(2.5)
    expect(resolvePurchaseReturnAmount(allReturnable)).toBe(1250)
  })
})

describe('覆盖字段的识别与保存（P0-2）', () => {
  it('未手改时没有覆盖，手改磅重/单价才算覆盖', () => {
    const weighed = candidateItem({ settlementMode: '过磅' })
    expect(hasPurchaseReturnOverride(selection(weighed, 2))).toBe(false)
    expect(
      hasPurchaseReturnOverride(
        selection(weighed, 2, { actualWeightTon: 1.2 }),
      ),
    ).toBe(true)
    expect(
      hasPurchaseReturnOverride(selection(weighed, 2, { unitPrice: 600 })),
    ).toBe(true)

    // 理算行的实退磅重不算覆盖（不参与口径）
    const arithmetic = candidateItem({ settlementMode: '理算' })
    expect(
      hasPurchaseReturnOverride(
        selection(arithmetic, 2, { actualWeightTon: 1.2 }),
      ),
    ).toBe(false)
    expect(
      resolvePurchaseReturnWeightTonOverride(
        selection(arithmetic, 2, { actualWeightTon: 1.2 }),
      ),
    ).toBeUndefined()
  })

  it('保存载荷只在手改时带覆盖字段：只改磅重 → 带 weightTon+amount、不带 unitPrice', () => {
    const item = candidateItem({ settlementMode: '过磅' })
    const request = buildPurchaseReturnSaveRequestFromCandidates(
      candidates({
        items: [item],
      }),
      {
        returnDate: '2026-12-05',
        selections: [selection(item, 2, { actualWeightTon: 1.2 })],
      },
    )

    expect(request.items[0]?.weightTon).toBe(1.2)
    expect(request.items[0]?.unitPrice).toBeUndefined()
    // 1.2 吨 × 来源单价 500 = 600.00
    expect(request.items[0]?.amount).toBe(600)
  })

  it('保存载荷只在手改时带覆盖字段：只改单价 → 带 unitPrice+amount、不带 weightTon', () => {
    const item = candidateItem({ settlementMode: '理算' })
    const request = buildPurchaseReturnSaveRequestFromCandidates(
      candidates({
        items: [item],
      }),
      {
        returnDate: '2026-12-05',
        selections: [selection(item, 2, { unitPrice: 600 })],
      },
    )

    expect(request.items[0]?.unitPrice).toBe(600)
    expect(request.items[0]?.weightTon).toBeUndefined()
    expect(request.items[0]?.amount).toBe(600)
  })
})
