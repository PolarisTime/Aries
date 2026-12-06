import { describe, expect, it } from 'vitest'
import {
  getMainFlowDetailResponseSchema,
  getMainFlowListResponseSchema,
  isMainFlowModuleKey,
  parseMainFlowSaveRequest,
  parseMainFlowStatus,
  purchaseReturnCandidateItemSchema,
  purchaseReturnCandidatesSchema,
  purchaseReturnItemSchema,
  purchaseReturnRecordShape,
  purchaseReturnRefundStatusSchema,
} from '@/shared/schemas/module-record'

/** 校验通过的采购退货详情夹具：雪花 ID 全部为十进制字符串。 */
const purchaseReturnDetail = {
  id: '1800000000000000001',
  returnNo: 'PR20261205001',
  purchaseOrderNo: 'PO20261201001',
  sourceInboundNo: 'PI20261203001',
  supplierId: '1800000000000000002',
  supplierCode: 'SUP-001',
  supplierName: '测试供应商',
  settlementCompanyId: '1800000000000000003',
  settlementCompanyName: '测试结算主体',
  warehouseId: '1800000000000000004',
  warehouseName: '主仓',
  returnDate: '2026-12-05',
  totalWeight: 0.512,
  totalAmount: 1000,
  refundedAmount: 0,
  unrefundedAmount: 1000,
  refundStatus: 'UNREFUNDED',
  status: 'DRAFT',
  reason: '实收少 1 件，协商退货退款',
  deletedFlag: false,
  remark: null,
  items: [
    {
      id: '1800000000000000005',
      lineNo: 1,
      sourcePurchaseInboundItemId: '1800000000000000006',
      sourcePurchaseInboundNo: 'PI20261203001',
      sourcePurchaseOrderItemId: '1800000000000000007',
      sourcePurchaseOrderNo: 'PO20261201001',
      settlementCompanyId: '1800000000000000003',
      settlementCompanyName: '测试结算主体',
      settlementMode: '过磅',
      materialId: '1800000000000000008',
      materialCode: 'M-001',
      brand: 'HRB',
      category: '螺纹钢',
      material: 'HRB400E',
      spec: 'Φ20',
      length: '9M',
      unit: '件',
      warehouseId: '1800000000000000004',
      warehouseName: '主仓',
      batchNo: 'B20261203',
      batchNoNormalized: 'B20261203',
      quantity: 1,
      quantityUnit: '件',
      pieceWeightTon: 0.512,
      piecesPerBundle: 1,
      weightTon: 0.512,
      unitPrice: 1000,
      amount: 512,
    },
  ],
}

const pageResponse = (record: Record<string, unknown>) => ({
  content: [record],
  totalElements: 1,
  totalPages: 1,
  currentPage: 0,
  pageSize: 30,
  hasMore: false,
})

describe('采购退货单契约', () => {
  it('已纳入主流程模块注册（详情/列表/保存/状态四张表都可解析）', () => {
    expect(isMainFlowModuleKey('purchase-return')).toBe(true)
    expect(getMainFlowDetailResponseSchema('purchase-return')).toBeDefined()
    expect(getMainFlowListResponseSchema('purchase-return')).toBeDefined()
  })

  it('详情响应雪花 ID 保持十进制字符串', () => {
    const parsed =
      getMainFlowDetailResponseSchema('purchase-return').parse(
        purchaseReturnDetail,
      )
    expect(parsed.id).toBe('1800000000000000001')
    expect(parsed.supplierId).toBe('1800000000000000002')
    expect(parsed.items[0].id).toBe('1800000000000000005')
    expect(parsed.items[0].sourcePurchaseInboundItemId).toBe(
      '1800000000000000006',
    )
  })

  it('安全整数形式的 ID 归一化为字符串，超出安全范围被拒绝', () => {
    const parsed = getMainFlowDetailResponseSchema('purchase-return').parse({
      ...purchaseReturnDetail,
      supplierId: 12345,
    })
    expect(parsed.supplierId).toBe('12345')

    // 超出 Number.MAX_SAFE_INTEGER 的整数：一旦按 number 接受就会静默丢低位。
    // 用表达式而非字面量，避免「字面量本身已被 JS 精度抹平」导致断言失真。
    const unsafeSnowflakeId = 2 ** 53 + 2
    expect(Number.isSafeInteger(unsafeSnowflakeId)).toBe(false)
    expect(() =>
      getMainFlowDetailResponseSchema('purchase-return').parse({
        ...purchaseReturnDetail,
        supplierId: unsafeSnowflakeId,
      }),
    ).toThrow()
  })

  it('详情响应容忍后端新增未知字段', () => {
    const parsed = getMainFlowDetailResponseSchema('purchase-return').parse({
      ...purchaseReturnDetail,
      addedByBackend: 'ignored',
      items: [{ ...purchaseReturnDetail.items[0], futureField: 'ignored' }],
    })
    expect(parsed.id).toBe('1800000000000000001')
  })

  it('来源外键可为空（软删解绑后来源单号/ID 置空）', () => {
    const parsed = getMainFlowDetailResponseSchema('purchase-return').parse({
      ...purchaseReturnDetail,
      purchaseOrderNo: null,
      sourceInboundNo: null,
      items: [
        {
          ...purchaseReturnDetail.items[0],
          sourcePurchaseInboundItemId: null,
          sourcePurchaseInboundNo: null,
          sourcePurchaseOrderItemId: null,
          sourcePurchaseOrderNo: null,
          batchNo: null,
          length: null,
        },
      ],
    })
    expect(parsed.items[0].sourcePurchaseInboundItemId).toBeNull()
    expect(parsed.sourceInboundNo).toBeNull()
  })

  it('列表响应 items 固定为 null 并被剔除', () => {
    const response = getMainFlowListResponseSchema('purchase-return').parse(
      pageResponse({ ...purchaseReturnDetail, items: null }),
    )
    expect(response.content[0]).not.toHaveProperty('items')
    expect(response.content[0].returnNo).toBe('PR20261205001')
  })

  it('非法状态被拒绝（只允许 DRAFT / AUDITED）', () => {
    expect(() =>
      getMainFlowDetailResponseSchema('purchase-return').parse({
        ...purchaseReturnDetail,
        status: 'CANCELLED',
      }),
    ).toThrow()
    expect(() => parseMainFlowStatus('purchase-return', 'CANCELLED')).toThrow()
    expect(parseMainFlowStatus('purchase-return', 'AUDITED')).toBe('AUDITED')
  })

  it('退款状态只允许 UNREFUNDED / PARTIALLY_REFUNDED / REFUNDED（后端唯一推导出口）', () => {
    const parse = (refundStatus: unknown) =>
      getMainFlowDetailResponseSchema('purchase-return').parse({
        ...purchaseReturnDetail,
        refundStatus,
      })

    // 三值定稿：与后端 PurchaseReturnResponseAssembler 的推导边界一一对应。
    expect(purchaseReturnRefundStatusSchema.options).toEqual([
      'UNREFUNDED',
      'PARTIALLY_REFUNDED',
      'REFUNDED',
    ])
    for (const value of ['UNREFUNDED', 'PARTIALLY_REFUNDED', 'REFUNDED']) {
      expect(parse(value).refundStatus).toBe(value)
    }

    // 形近/历史猜测值必须拒绝，避免后端换了取值而前端静默显示空白。
    for (const value of ['REFUNDED_ALL', 'PARTIAL', 'UNREFUNDED ', '']) {
      expect(() => parse(value)).toThrow()
    }

    // 后端 `PurchaseReturnResponse` javadoc 保证「任何状态（含 DRAFT）恒非 null」，
    // 因此 null 必须被拒绝：一旦某天返回 null，宁可当场报错也不静默显示空白状态。
    expect(() => parse(null)).toThrow()
    expect(() => parse(undefined)).toThrow()
  })

  it('退款三字段缺失即拒绝（后端保证恒返回，缺失属契约漂移）', () => {
    for (const field of [
      'refundStatus',
      'refundedAmount',
      'unrefundedAmount',
    ] as const) {
      const record: Record<string, unknown> = { ...purchaseReturnDetail }
      delete record[field]
      expect(() =>
        getMainFlowDetailResponseSchema('purchase-return').parse(record),
      ).toThrow()
    }
  })

  it('明细响应不含结算主体列时可解析（后端 item DTO 只有单据头带结算主体）', () => {
    const item: Record<string, unknown> = {
      ...purchaseReturnDetail.items[0],
    }
    delete item.settlementCompanyId
    delete item.settlementCompanyName

    const parsed = getMainFlowDetailResponseSchema('purchase-return').parse({
      ...purchaseReturnDetail,
      items: [item],
    })
    expect(parsed.items[0].id).toBe('1800000000000000005')
    expect(parsed.items[0].settlementCompanyId).toBeUndefined()
  })

  it('缺 deletedFlag 即被拒绝（与其它 main-flow 响应一致，必填）', () => {
    const record: Record<string, unknown> = { ...purchaseReturnDetail }
    delete record.deletedFlag

    expect(() =>
      getMainFlowDetailResponseSchema('purchase-return').parse(record),
    ).toThrow()
  })

  it('软删行可解析：deletedFlag=true（列表可见性策略会返回已删除行）', () => {
    const parsed = getMainFlowDetailResponseSchema('purchase-return').parse({
      ...purchaseReturnDetail,
      deletedFlag: true,
    })
    expect(parsed.deletedFlag).toBe(true)

    // 列表响应同样保留软删标记（后端 toSummaryResponse 共用同一字段，items 固定 null）。
    const list = getMainFlowListResponseSchema('purchase-return').parse(
      pageResponse({
        ...purchaseReturnDetail,
        deletedFlag: true,
        items: null,
      }),
    )
    expect(list.content[0].deletedFlag).toBe(true)
  })

  it('明细与候选行不声明 refundStatus（它只属于单据头）', () => {
    expect('refundStatus' in purchaseReturnRecordShape).toBe(true)
    expect('refundStatus' in purchaseReturnItemSchema.shape).toBe(false)
    expect('refundStatus' in purchaseReturnCandidateItemSchema.shape).toBe(
      false,
    )
  })

  it('必填字段缺失或空文案被拒绝（退货单号 / 供应商名 / 退货日期）', () => {
    for (const patch of [
      { returnNo: '' },
      { supplierName: '' },
      { returnDate: undefined },
      { totalWeight: undefined },
    ]) {
      expect(() =>
        getMainFlowDetailResponseSchema('purchase-return').parse({
          ...purchaseReturnDetail,
          ...patch,
        }),
      ).toThrow()
    }
  })

  it('负数/异常度量被拒绝（件数、吨位不可为负）', () => {
    expect(() =>
      getMainFlowDetailResponseSchema('purchase-return').parse({
        ...purchaseReturnDetail,
        totalWeight: -0.512,
      }),
    ).toThrow()
    expect(() =>
      getMainFlowDetailResponseSchema('purchase-return').parse({
        ...purchaseReturnDetail,
        items: [{ ...purchaseReturnDetail.items[0], quantity: -1 }],
      }),
    ).toThrow()
  })

  it('详情允许 0 件 / 0 吨位（草稿尚未录入的边界值）', () => {
    const parsed = getMainFlowDetailResponseSchema('purchase-return').parse({
      ...purchaseReturnDetail,
      totalWeight: 0,
      totalAmount: 0,
      refundedAmount: 0,
      unrefundedAmount: 0,
      items: [
        {
          ...purchaseReturnDetail.items[0],
          quantity: 0,
          weightTon: 0,
          amount: 0,
          piecesPerBundle: 0,
        },
      ],
    })
    expect(parsed.items[0].quantity).toBe(0)
    expect(parsed.totalWeight).toBe(0)
  })

  it('保存请求保留来源入库明细 ID、结算方式与过磅吨位', () => {
    const parsed = parseMainFlowSaveRequest('purchase-return', {
      returnDate: '2026-12-05',
      supplierId: '1800000000000000002',
      supplierName: '测试供应商',
      settlementCompanyId: '1800000000000000003',
      warehouseId: '1800000000000000004',
      reason: '实收少 1 件',
      remark: null,
      status: 'DRAFT',
      audit: true,
      items: [
        {
          sourcePurchaseInboundItemId: '1800000000000000006',
          settlementMode: '过磅',
          quantity: 1,
          weightTon: '0.51200000',
          unitPrice: '1000.00',
        },
      ],
    }) as {
      audit?: boolean
      supplierId?: string
      items: Array<{
        sourcePurchaseInboundItemId: string
        settlementMode?: string
        quantity: number
        weightTon?: number | string
      }>
    }
    expect(parsed.audit).toBe(true)
    expect(parsed.supplierId).toBe('1800000000000000002')
    expect(parsed.items[0].sourcePurchaseInboundItemId).toBe(
      '1800000000000000006',
    )
    expect(parsed.items[0].settlementMode).toBe('过磅')
    // 请求侧 BigDecimal 兼容十进制字符串，不做数值转换（避免精度损失）。
    expect(parsed.items[0].weightTon).toBe('0.51200000')
  })

  it('缺少来源入库明细 ID 的保存请求被拒绝', () => {
    expect(() =>
      parseMainFlowSaveRequest('purchase-return', {
        returnDate: '2026-12-05',
        supplierName: '测试供应商',
        items: [
          { sourcePurchaseOrderItemId: '1800000000000000007', quantity: 1 },
        ],
      }),
    ).toThrow()
  })

  it('缺少退货日期的保存请求被拒绝', () => {
    expect(() =>
      parseMainFlowSaveRequest('purchase-return', {
        supplierName: '测试供应商',
        items: [
          {
            sourcePurchaseInboundItemId: '1800000000000000006',
            quantity: 1,
          },
        ],
      }),
    ).toThrow()
  })

  it('保存请求拒绝未知字段（strictObject）与非法状态', () => {
    expect(() =>
      parseMainFlowSaveRequest('purchase-return', {
        returnDate: '2026-12-05',
        supplierName: '测试供应商',
        unknownField: 'x',
        items: [
          {
            sourcePurchaseInboundItemId: '1800000000000000006',
            quantity: 1,
          },
        ],
      }),
    ).toThrow()
    expect(() =>
      parseMainFlowSaveRequest('purchase-return', {
        returnDate: '2026-12-05',
        supplierName: '测试供应商',
        status: 'CANCELLED',
        items: [
          {
            sourcePurchaseInboundItemId: '1800000000000000006',
            quantity: 1,
          },
        ],
      }),
    ).toThrow()
  })

  it('明细行数不可为空', () => {
    expect(() =>
      parseMainFlowSaveRequest('purchase-return', {
        returnDate: '2026-12-05',
        supplierName: '测试供应商',
        items: [],
      }),
    ).toThrow()
  })
})

describe('采购退货来源候选契约', () => {
  const candidates = {
    purchaseInboundId: '1800000000000000009',
    purchaseInboundNo: 'PI20261203001',
    purchaseOrderNo: 'PO20261201001',
    supplierId: '1800000000000000002',
    supplierCode: 'SUP-001',
    supplierName: '测试供应商',
    settlementCompanyId: '1800000000000000003',
    settlementCompanyName: '测试结算主体',
    warehouseId: '1800000000000000004',
    warehouseName: '主仓',
    items: [
      {
        sourcePurchaseInboundItemId: '1800000000000000006',
        sourcePurchaseInboundNo: 'PI20261203001',
        sourcePurchaseOrderItemId: '1800000000000000007',
        sourcePurchaseOrderNo: 'PO20261201001',
        settlementMode: '过磅',
        materialId: '1800000000000000008',
        materialCode: 'M-001',
        brand: 'HRB',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 'Φ20',
        length: null,
        unit: '件',
        warehouseId: '1800000000000000004',
        warehouseName: '主仓',
        batchNo: 'B20261203',
        quantityUnit: '件',
        pieceWeightTon: 0.512,
        piecesPerBundle: 1,
        inboundQuantity: 15,
        returnedQuantity: 0,
        salesAllocatedQuantity: 14,
        returnableQuantity: 1,
        effectiveWeightTon: 7.68,
        remainingWeightTon: 0.512,
        remainingAmount: 1000,
        unitPrice: 1000,
      },
    ],
  }

  it('解析候选头与逐行可退口径，雪花 ID 保持字符串', () => {
    const parsed = purchaseReturnCandidatesSchema.parse(candidates)
    expect(parsed.purchaseInboundId).toBe('1800000000000000009')
    expect(parsed.items[0].sourcePurchaseInboundItemId).toBe(
      '1800000000000000006',
    )
    // 可退口径 = 入库 − 已退 − 销售占货，由后端算好；前端只读不重算。
    expect(parsed.items[0].returnableQuantity).toBe(
      parsed.items[0].inboundQuantity -
        parsed.items[0].returnedQuantity -
        parsed.items[0].salesAllocatedQuantity,
    )
    expect(parsed.items[0].remainingWeightTon).toBeLessThan(
      parsed.items[0].effectiveWeightTon,
    )
  })

  it('候选头缺少来源入库单 ID 时解析失败', () => {
    expect(() =>
      purchaseReturnCandidatesSchema.parse({
        ...candidates,
        purchaseInboundId: undefined,
      }),
    ).toThrow()
  })

  it('候选行可退件数为 0 时仍可解析（销售已占满整行）', () => {
    const parsed = purchaseReturnCandidatesSchema.parse({
      ...candidates,
      items: [
        {
          ...candidates.items[0],
          salesAllocatedQuantity: 15,
          returnableQuantity: 0,
          remainingWeightTon: 0,
          remainingAmount: 0,
        },
      ],
    })
    expect(parsed.items[0].returnableQuantity).toBe(0)
  })

  it('候选行负件数与负金额被拒绝', () => {
    for (const patch of [
      { inboundQuantity: -1 },
      { returnableQuantity: -1 },
      { remainingAmount: -0.01 },
      { salesAllocatedQuantity: -1 },
    ]) {
      expect(() =>
        purchaseReturnCandidatesSchema.parse({
          ...candidates,
          items: [{ ...candidates.items[0], ...patch }],
        }),
      ).toThrow()
    }
  })

  it('候选为空数组时可解析（该入库单已无可退行）', () => {
    const parsed = purchaseReturnCandidatesSchema.parse({
      ...candidates,
      items: [],
    })
    expect(parsed.items).toHaveLength(0)
  })

  it('候选行 tailClosingAmount 可选且拒绝负数', () => {
    const withTail = purchaseReturnCandidatesSchema.parse({
      ...candidates,
      items: [{ ...candidates.items[0], tailClosingAmount: 800 }],
    })
    expect(withTail.items[0].tailClosingAmount).toBe(800)

    expect(() =>
      purchaseReturnCandidatesSchema.parse({
        ...candidates,
        items: [{ ...candidates.items[0], tailClosingAmount: -1 }],
      }),
    ).toThrow()
  })
})
