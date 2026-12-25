import { z } from 'zod'
import { FREIGHT_SETTLEMENT_MODES } from '@/constants/freight-settlement'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import type { ModuleKey } from '@/module-system/core/module-key'
import {
  exactPageSchema,
  responseDateTimeSchema,
  responseEntityIdSchema,
} from './api'

const DECIMAL_PATTERN = /^-?(?:\d+\.?\d*|\.\d+)$/

/** 后端 Long 响应为字符串；兼容安全整数后统一输出十进制字符串。 */
export const entityIdSchema = responseEntityIdSchema

const nullableEntityIdSchema = entityIdSchema.nullable()
const optionalEntityIdSchema = entityIdSchema.nullish()
const requiredTextSchema = z.string().min(1)
const nullableTextSchema = z.string().nullable()
const optionalTextSchema = z.string().nullish()

const integerSchema = z.number().int()
const nonNegativeIntegerSchema = integerSchema.nonnegative()
const positiveIntegerSchema = integerSchema.positive()
const optionalNonNegativeIntegerSchema = nonNegativeIntegerSchema.nullish()
const optionalPositiveIntegerSchema = positiveIntegerSchema.nullish()
const decimalSchema = z.number().finite()
const nonNegativeDecimalSchema = decimalSchema.nonnegative()
const nullableDecimalSchema = decimalSchema.nullable()

/** 后端 BigDecimal 响应序列化为 JSON number（兼容历史十进制字符串），统一归一化为 number。 */
const responseDecimalSchema = z.union([
  decimalSchema,
  z.string().regex(DECIMAL_PATTERN).transform(Number),
])
const nullableResponseDecimalSchema = responseDecimalSchema.nullable()

/**
 * 资源乐观锁版本号（采购订单 / 销售订单等主流程单据）。
 *
 * <p>后端以响应体字段（或 `X-Resource-Version` 响应头）回传，前端更新时必须原样带回
 * `X-Resource-Version`。旧后端可能不返回该字段，因此可缺省；数字形态统一归一化为
 * **十进制字符串**，避免后端严格模式下 number 被拒（版本号量级小，不存在雪花 ID 精度问题）。</p>
 */
const resourceVersionSchema = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((value) =>
    value === null || value === undefined || value === ''
      ? undefined
      : String(value).trim(),
  )

/**
 * 强制结单留痕：剩余未入库件数作废后由人工把订单置为「完成采购」。
 * 非强制结单时后端返回 null，因此这里可空；字段可缺省以兼容旧后端。
 */
const purchaseOrderForceCloseSchema = z
  .strictObject({
    reason: nullableTextSchema.optional(),
    /** 结单时未入库件数快照（即本次作废件数）。 */
    remainingQuantity: optionalNonNegativeIntegerSchema,
    operatorId: optionalEntityIdSchema,
    operatorName: optionalTextSchema,
    closedAt: z.string().nullish(),
  })
  .nullable()
  .optional()

/** 单据附加费用行（独立于货物 items 的通道）；lineNo 为后端响应回显的行号。 */ const documentChargeItemSchema =
  z.strictObject({
    id: entityIdSchema.optional(),
    lineNo: integerSchema.nullish(),
    chargeName: requiredTextSchema,
    /** 自定义附加费用无关联商品，后端显式序列化 materialId: null。 */
    materialId: entityIdSchema.nullish(),
    amount: z.number().min(0),
    unit: optionalTextSchema,
    remark: optionalTextSchema,
  })

const documentChargeItemsSchema = z.array(documentChargeItemSchema)

/** BigDecimal 请求兼容现有表单可能保留的十进制字符串，不做数值转换。 */
const requestDecimalSchema = z.union([
  decimalSchema,
  z.string().regex(DECIMAL_PATTERN),
])
const requestNonNegativeDecimalSchema = z.union([
  nonNegativeDecimalSchema,
  z
    .string()
    .regex(DECIMAL_PATTERN)
    .refine((value) => Number(value) >= 0),
])
const optionalRequestDecimalSchema = requestDecimalSchema.nullish()
const optionalRequestNonNegativeDecimalSchema =
  requestNonNegativeDecimalSchema.nullish()

export const purchaseOrderStatusSchema = z.enum([
  DOCUMENT_STATUS.DRAFT,
  DOCUMENT_STATUS.AUDITED,
  DOCUMENT_STATUS.PURCHASE_COMPLETED,
])
export const purchaseInboundStatusSchema = z.enum([
  DOCUMENT_STATUS.DRAFT,
  DOCUMENT_STATUS.AUDITED,
  DOCUMENT_STATUS.INBOUND_COMPLETED,
])
export const salesOrderStatusSchema = z.enum([
  DOCUMENT_STATUS.DRAFT,
  DOCUMENT_STATUS.AUDITED,
  DOCUMENT_STATUS.DELIVERY_VERIFICATION,
  DOCUMENT_STATUS.SALES_COMPLETED,
])
export const salesOutboundStatusSchema = z.enum([
  DOCUMENT_STATUS.DRAFT,
  DOCUMENT_STATUS.AUDITED,
])
export const salesReturnStatusSchema = z.enum([
  DOCUMENT_STATUS.DRAFT,
  DOCUMENT_STATUS.AUDITED,
])
/** 采购退货单状态：与销售退货同构（草稿 ↔ 已审核），后端 `PURCHASE_RETURN_TRANSITIONS` 一一对应。 */
export const purchaseReturnStatusSchema = z.enum([
  DOCUMENT_STATUS.DRAFT,
  DOCUMENT_STATUS.AUDITED,
])

/**
 * 采购退货退款状态（唯一推导出口：后端 `PurchaseReturnResponseAssembler`）。
 *
 * <p>判定边界：`refundedAmount === 0 → UNREFUNDED`、
 * `0 < refundedAmount < totalAmount → PARTIALLY_REFUNDED`、
 * `refundedAmount >= totalAmount → REFUNDED`。</p>
 *
 * <p>这是**派生值**而非 `po_purchase_return` 的列：`refundedAmount` 来自
 * `PurchaseReturnRefundSummaryQuery`（已审 `PURCHASE_RETURN_REFUND` 收款单合计），
 * 未发生退款时该端口不返回条目、调用方按 0 处理。</p>
 */
export const purchaseReturnRefundStatusSchema = z.enum([
  'UNREFUNDED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
])
export const freightBillStatusSchema = z.enum([
  DOCUMENT_STATUS.DRAFT,
  DOCUMENT_STATUS.AUDITED,
])

/** 物流单结算方式：后端字符串枚举，取值必须与 `FREIGHT_SETTLEMENT_MODES` 完全一致。 */
const freightBillSettlementModeSchema = z.enum(FREIGHT_SETTLEMENT_MODES)

// Purchase order

const purchaseOrderItemSchema = z.strictObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  batchNo: requiredTextSchema,
  batchNoNormalized: nullableTextSchema,
  remainingQuantity: nonNegativeIntegerSchema,
  salesRemainingQuantity: nonNegativeIntegerSchema,
  salesRemainingWeightTon: nonNegativeDecimalSchema,
  quantity: positiveIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: nonNegativeDecimalSchema,
  actualWeightTon: nullableDecimalSchema,
  unitPrice: nonNegativeDecimalSchema,
  amount: decimalSchema,
})

const purchaseOrderRecordShape = {
  id: entityIdSchema,
  orderNo: requiredTextSchema,
  supplierId: nullableEntityIdSchema,
  supplierCode: nullableTextSchema,
  supplierName: requiredTextSchema,
  orderDate: responseDateTimeSchema,
  buyerName: nullableTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalAmount: decimalSchema,
  status: purchaseOrderStatusSchema,
  /** 乐观锁版本号：更新时以 X-Resource-Version 头原样带回；旧后端可缺省。 */
  version: resourceVersionSchema,
  deletedFlag: z.boolean(),
  remark: nullableTextSchema,
  /** 订单级未入库件数：各明细行「订单量 − 已入库量」之和（列表与详情均返回）。 */
  totalRemainingQuantity: optionalNonNegativeIntegerSchema,
  /** 订单级已入库件数：各明细行已入库量之和（列表与详情均返回，可选）。 */
  totalReceivedQuantity: optionalNonNegativeIntegerSchema,
  /**
   * 实际货值 = Σ（已过磅行的 实际重 × 单价，逐行取整到分）；
   * 一行都未过磅时为 null（未产生实际货值，列表显示 —）。
   */
  totalActualAmount: nullableResponseDecimalSchema.optional(),
  /**
   * 差额（补退）= Σ（已过磅行的 实际货值 − 该行暂定金额）；正数为需补款，负数为需退款；
   * 未有已过磅行时为 null，未入库的货不产生补退。
   */
  totalAmountDifference: nullableResponseDecimalSchema.optional(),
  /** 强制结单留痕；非强制结单为 null。 */
  forceClose: purchaseOrderForceCloseSchema,
}

const purchaseOrderListRecordSchema = z
  .strictObject({
    ...purchaseOrderRecordShape,
    items: z.null(),
    /** 后端列表响应固定携带 chargeItems:null（Jackson 序列化 record 全组件），声明后剔除。 */
    chargeItems: z.null(),
  })
  .transform(
    ({ items: _items, chargeItems: _chargeItems, ...record }) => record,
  )

const purchaseOrderDetailRecordSchema = z.strictObject({
  ...purchaseOrderRecordShape,
  items: z.array(purchaseOrderItemSchema).min(1),
  chargeItems: documentChargeItemsSchema,
})

const purchaseOrderSaveItemSchema = z.strictObject({
  id: entityIdSchema.optional(),
  materialId: optionalEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: optionalTextSchema,
  unit: requiredTextSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  batchNo: requiredTextSchema,
  quantity: positiveIntegerSchema,
  quantityUnit: optionalTextSchema,
  pieceWeightTon: requestNonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: optionalRequestNonNegativeDecimalSchema,
  unitPrice: requestNonNegativeDecimalSchema,
  amount: optionalRequestDecimalSchema,
})

const purchaseOrderSaveRequestSchema = z.strictObject({
  orderNo: optionalTextSchema,
  supplierId: entityIdSchema,
  supplierCode: optionalTextSchema,
  supplierName: requiredTextSchema,
  settlementCompanyId: entityIdSchema,
  orderDate: responseDateTimeSchema,
  buyerName: optionalTextSchema,
  status: purchaseOrderStatusSchema.nullish(),
  remark: optionalTextSchema,
  items: z
    .array(purchaseOrderSaveItemSchema)
    .min(1) /** 保存并审核标志：true 时后端在同一事务内完成保存与审核。 */,
  audit: z.boolean().optional(),
  chargeItems: documentChargeItemsSchema.optional(),
})

const purchaseOrderImportCandidateSchema = z.strictObject({
  id: entityIdSchema,
  orderNo: requiredTextSchema,
  supplierId: nullableEntityIdSchema,
  supplierCode: nullableTextSchema,
  supplierName: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  buyerName: nullableTextSchema,
  orderDate: responseDateTimeSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalAmount: decimalSchema,
  status: purchaseOrderStatusSchema,
  importableQuantity: positiveIntegerSchema,
})

// Purchase inbound

const purchaseInboundItemSchema = z.strictObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  sourcePurchaseOrderItemId: entityIdSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: requiredTextSchema,
  settlementMode: nullableTextSchema,
  batchNo: nullableTextSchema,
  batchNoNormalized: nullableTextSchema,
  remainingQuantity: nonNegativeIntegerSchema,
  quantity: positiveIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: nonNegativeDecimalSchema,
  weighWeightTon: nullableDecimalSchema,
  weightAdjustmentTon: nullableDecimalSchema,
  weightAdjustmentAmount: nullableDecimalSchema,
  unitPrice: nonNegativeDecimalSchema,
  amount: decimalSchema,
})

const purchaseInboundRecordShape = {
  id: entityIdSchema,
  inboundNo: requiredTextSchema,
  purchaseOrderNo: requiredTextSchema,
  supplierId: nullableEntityIdSchema,
  supplierCode: nullableTextSchema,
  supplierName: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: requiredTextSchema,
  inboundDate: responseDateTimeSchema,
  settlementMode: nullableTextSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalAmount: decimalSchema,
  status: purchaseInboundStatusSchema,
  deletedFlag: z.boolean(),
  remark: nullableTextSchema,
  totalWeighWeightTon: nonNegativeDecimalSchema,
  totalWeightAdjustmentTon: decimalSchema,
}

const purchaseInboundListRecordSchema = z
  .strictObject({
    ...purchaseInboundRecordShape,
    items: z.null(),
  })
  .transform(({ items: _items, ...record }) => record)

const purchaseInboundDetailRecordSchema = z.strictObject({
  ...purchaseInboundRecordShape,
  items: z.array(purchaseInboundItemSchema).min(1),
})

const purchaseInboundSaveItemSchema = z.strictObject({
  id: entityIdSchema.optional(),
  materialId: entityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: optionalTextSchema,
  unit: requiredTextSchema,
  sourcePurchaseOrderItemId: entityIdSchema,
  warehouseId: entityIdSchema,
  warehouseName: requiredTextSchema,
  settlementMode: optionalTextSchema,
  batchNo: optionalTextSchema,
  quantity: positiveIntegerSchema,
  quantityUnit: optionalTextSchema,
  pieceWeightTon: requestNonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: optionalRequestNonNegativeDecimalSchema,
  weighWeightTon: optionalRequestDecimalSchema,
  weightAdjustmentTon: optionalRequestDecimalSchema,
  weightAdjustmentAmount: optionalRequestDecimalSchema,
  unitPrice: requestNonNegativeDecimalSchema,
  amount: optionalRequestDecimalSchema,
})

const purchaseInboundSaveRequestSchema = z.strictObject({
  inboundNo: optionalTextSchema,
  purchaseOrderNo: requiredTextSchema,
  supplierId: entityIdSchema,
  supplierCode: requiredTextSchema,
  supplierName: requiredTextSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  inboundDate: responseDateTimeSchema,
  settlementMode: optionalTextSchema,
  status: purchaseInboundStatusSchema.nullish(),
  remark: optionalTextSchema,
  items: z
    .array(purchaseInboundSaveItemSchema)
    .min(1) /** 保存并审核标志：true 时后端在同一事务内完成保存与审核。 */,
  audit: z.boolean().optional(),
})

// Sales order

const salesOrderItemSchema = z.strictObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  sourceInboundItemId: nullableEntityIdSchema,
  sourcePurchaseOrderItemId: nullableEntityIdSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: requiredTextSchema,
  batchNo: nullableTextSchema,
  batchNoNormalized: nullableTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: nonNegativeDecimalSchema,
  /** 字段级权限 sales-orders:read:amount 脱敏时后端序列化为 null。 */
  unitPrice: nonNegativeDecimalSchema.nullable(),
  amount: nullableDecimalSchema,
  originalWeightTon: nullableDecimalSchema,
  /**
   * 出库剩余可出数量：max(订单数量 − 未删除销售出库已占用数量, 0)。
   * 销售订单详情与出库来源候选都会返回该明细字段；可空/可缺省。
   */
  outboundRemainingQuantity: optionalNonNegativeIntegerSchema,
  /**
   * 物流可导入剩余数量：max(订单数量 − 物流单已占用数量, 0)。
   * 仅物流单销售订单候选端点返回；销售订单详情不返回，故声明为可空/可缺省，
   * 保证两个端点复用同一明细 schema 时都能解析。
   */
  remainingQuantity: optionalNonNegativeIntegerSchema,
  /** 只读派生数量：已交付 / 已退货 / 净交付（退货上线后由后端聚合返回）。 */
  deliveredQuantity: nonNegativeDecimalSchema.optional(),
  returnedQuantity: nonNegativeDecimalSchema.optional(),
  deliveredNetQuantity: nonNegativeDecimalSchema.optional(),
})

const salesOrderRecordShape = {
  id: entityIdSchema,
  orderNo: requiredTextSchema,
  /** 8 位纯数字展示编号：只用于打印/人工检索，不保证唯一；旧后端可缺省。 */
  displayNo: nullableTextSchema.optional(),
  purchaseInboundNo: nullableTextSchema,
  purchaseOrderNo: nullableTextSchema,
  customerCode: nullableTextSchema,
  customerId: nullableEntityIdSchema,
  customerName: requiredTextSchema,
  projectId: nullableEntityIdSchema,
  projectName: requiredTextSchema,
  /** 项目简称: 列表「项目名称」列显示为「简称（全称）」; 后端未返回时缺省。 */
  projectNameAbbr: optionalTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  orderDate: responseDateTimeSchema,
  deliveryDate: responseDateTimeSchema,
  salesName: requiredTextSchema,
  totalWeight: nonNegativeDecimalSchema,
  /** 字段级权限 sales-orders:read:amount 脱敏时后端序列化为 null。 */
  totalAmount: nullableDecimalSchema,
  status: salesOrderStatusSchema,
  /** 乐观锁版本号：更新时以 X-Resource-Version 头原样带回；旧后端可缺省。 */
  version: resourceVersionSchema,
  deletedFlag: z.boolean(),
  remark: nullableTextSchema,
  /** 交付核定所用价格规定快照（可空）。 */
  priceRuleId: nullableEntityIdSchema.optional(),
  priceRuleName: nullableTextSchema.optional(),
  priceFloatMode: nullableTextSchema.optional(),
  priceFloatValue: nullableResponseDecimalSchema.optional(),
  /** 交付核定取价快照：未记录取价过程时后端返回 null。 */
  priceTargetDate: nullableTextSchema.optional(),
  priceQuoteDate: nullableTextSchema.optional(),
  priceQuotePeriod: nullableTextSchema.optional(),
  priceDateBasis: nullableTextSchema.optional(),
  priceDateOffsetDays: optionalNonNegativeIntegerSchema,
  /** 休市取价方向：PREV 往前 / NEXT 延后。 */
  priceClosedSettleDirection: nullableTextSchema.optional(),
  /** 休市调整天数：0 表示不位移，1..30 为位移的交易日数。 */
  priceClosedSettleDays: optionalNonNegativeIntegerSchema,
  /** 只读派生数量：已交付 / 已退货 / 净交付（退货上线后由后端聚合返回）。 */
  deliveredQuantity: nonNegativeDecimalSchema.optional(),
  returnedQuantity: nonNegativeDecimalSchema.optional(),
  deliveredNetQuantity: nonNegativeDecimalSchema.optional(),
}

const salesOrderListRecordSchema = z
  .strictObject({
    ...salesOrderRecordShape,
    items: z.null(),
    /** 后端列表响应固定携带 chargeItems:null（Jackson 序列化 record 全组件），声明后剔除。 */
    chargeItems: z.null(),
  })
  .transform(
    ({ items: _items, chargeItems: _chargeItems, ...record }) => record,
  )

const salesOrderDetailRecordSchema = z.strictObject({
  ...salesOrderRecordShape,
  items: z.array(salesOrderItemSchema).min(1),
  chargeItems: documentChargeItemsSchema,
})

/**
 * 物流单销售订单候选接口只返回订单及其明细，不返回销售订单详情中的附加费用。
 * 保持候选契约独立，避免把列表候选误按完整详情解析。
 */
const freightSalesOrderCandidateRecordSchema = z.strictObject({
  ...salesOrderRecordShape,
  items: z.array(salesOrderItemSchema).min(1),
})

const salesOrderSaveItemSchema = z.strictObject({
  id: entityIdSchema.optional(),
  materialId: optionalEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: optionalTextSchema,
  unit: requiredTextSchema,
  sourceInboundItemId: optionalEntityIdSchema,
  sourcePurchaseOrderItemId: optionalEntityIdSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: requiredTextSchema,
  batchNo: optionalTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: optionalTextSchema,
  pieceWeightTon: requestNonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: optionalRequestNonNegativeDecimalSchema,
  unitPrice: requestNonNegativeDecimalSchema,
  amount: optionalRequestDecimalSchema,
})

const salesOrderSaveRequestSchema = z.strictObject({
  orderNo: optionalTextSchema,
  purchaseInboundNo: optionalTextSchema,
  purchaseOrderNo: optionalTextSchema,
  customerCode: optionalTextSchema,
  customerId: optionalEntityIdSchema,
  customerName: requiredTextSchema,
  projectId: optionalEntityIdSchema,
  projectName: requiredTextSchema,
  settlementCompanyId: optionalEntityIdSchema,
  settlementCompanyName: optionalTextSchema,
  orderDate: responseDateTimeSchema,
  deliveryDate: responseDateTimeSchema,
  salesName: requiredTextSchema,
  status: salesOrderStatusSchema.nullish(),
  remark: optionalTextSchema,
  /** 交付核定所选价格规定ID（可空）。 */
  priceRuleId: optionalEntityIdSchema,
  /**
   * 交付核定取价快照（camelCase，与后端 SalesOrderRequest 一致）。
   *
   * <p>后端是「全有或全无」契约：携带任意一项就必须同时给出基准日、实际取价日、实际时段与基准，
   * 这里保持同样的可选性，由调用方保证完整性（见 buildSalesOrderPricingSnapshot）。</p>
   */
  priceTargetDate: optionalTextSchema,
  priceQuoteDate: optionalTextSchema,
  priceQuotePeriod: optionalTextSchema,
  priceDateBasis: optionalTextSchema,
  /** 顺延交易日数：与后端 CHECK 一致，0..30。 */
  priceDateOffsetDays: nonNegativeIntegerSchema.max(30).nullish(),
  /** 休市取价方向：PREV 往前 / NEXT 延后。 */
  priceClosedSettleDirection: optionalTextSchema,
  /** 休市调整天数：与后端 CHECK 一致，0..30（0 = 不位移，仅 ORDER + NEXT 合法）。 */
  priceClosedSettleDays: nonNegativeIntegerSchema.max(30).nullish(),
  items: z
    .array(salesOrderSaveItemSchema)
    .min(1) /** 保存并审核标志：true 时后端在同一事务内完成保存与审核。 */,
  audit: z.boolean().optional(),
  chargeItems: documentChargeItemsSchema.optional(),
})

const salesOrderSourceCandidateItemSchema = z.strictObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  sourceInboundItemId: entityIdSchema,
  sourcePurchaseOrderItemId: z.null(),
  rootPurchaseOrderItemId: entityIdSchema,
  sourceLineNo: integerSchema,
  inboundNo: requiredTextSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: requiredTextSchema,
  batchNo: nullableTextSchema,
  batchNoNormalized: nullableTextSchema,
  quantity: positiveIntegerSchema,
  remainingQuantity: positiveIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: nonNegativeDecimalSchema,
  remainingWeightTon: nonNegativeDecimalSchema,
  unitPrice: nonNegativeDecimalSchema,
  amount: decimalSchema,
})

const salesOrderSourceCandidateSchema = z.strictObject({
  id: entityIdSchema,
  orderNo: requiredTextSchema,
  purchaseOrderNo: requiredTextSchema,
  sourceDocumentType: z.literal('purchase-inbound'),
  sourceNo: requiredTextSchema,
  supplierId: nullableEntityIdSchema,
  supplierCode: nullableTextSchema,
  supplierName: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  orderDate: responseDateTimeSchema,
  status: purchaseOrderStatusSchema,
  importableQuantity: positiveIntegerSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalAmount: decimalSchema,
  items: z.array(salesOrderSourceCandidateItemSchema).min(1),
})

// Sales outbound

const salesOutboundItemSchema = z.strictObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  sourceNo: nullableTextSchema,
  sourceSalesOrderItemId: entityIdSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: requiredTextSchema,
  batchNo: nullableTextSchema,
  batchNoNormalized: nullableTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: nonNegativeDecimalSchema,
  unitPrice: nonNegativeDecimalSchema,
  amount: decimalSchema,
})

const salesOutboundRecordShape = {
  id: entityIdSchema,
  outboundNo: requiredTextSchema,
  salesOrderNo: nullableTextSchema,
  customerId: nullableEntityIdSchema,
  customerName: requiredTextSchema,
  projectId: nullableEntityIdSchema,
  projectName: requiredTextSchema,
  /** 项目简称: 列表「项目名称」列显示为「简称（全称）」; 后端未返回时缺省。 */
  projectNameAbbr: optionalTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  outboundDate: responseDateTimeSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalAmount: decimalSchema,
  status: salesOutboundStatusSchema,
  deletedFlag: z.boolean(),
  remark: nullableTextSchema,
}

const salesOutboundListRecordSchema = z
  .strictObject({
    ...salesOutboundRecordShape,
    items: z.null(),
  })
  .transform(({ items: _items, ...record }) => record)

const salesOutboundDetailRecordSchema = z.strictObject({
  ...salesOutboundRecordShape,
  items: z.array(salesOutboundItemSchema).min(1),
})

const salesOutboundSaveItemSchema = z.strictObject({
  id: entityIdSchema.optional(),
  sourceNo: optionalTextSchema,
  sourceSalesOrderItemId: entityIdSchema,
  materialId: optionalEntityIdSchema,
  materialCode: optionalTextSchema,
  brand: optionalTextSchema,
  category: optionalTextSchema,
  material: optionalTextSchema,
  spec: optionalTextSchema,
  length: optionalTextSchema,
  unit: optionalTextSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  batchNo: optionalTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: optionalTextSchema,
  pieceWeightTon: requestNonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: optionalRequestNonNegativeDecimalSchema,
  unitPrice: requestNonNegativeDecimalSchema,
  amount: optionalRequestDecimalSchema,
})

const salesOutboundSaveRequestSchema = z.strictObject({
  outboundNo: optionalTextSchema,
  salesOrderNo: optionalTextSchema,
  customerId: optionalEntityIdSchema,
  customerName: requiredTextSchema,
  projectId: optionalEntityIdSchema,
  projectName: requiredTextSchema,
  warehouseName: optionalTextSchema,
  outboundDate: responseDateTimeSchema,
  status: salesOutboundStatusSchema.nullish(),
  remark: optionalTextSchema,
  items: z
    .array(salesOutboundSaveItemSchema)
    .min(1) /** 保存并审核标志：true 时后端在同一事务内完成保存与审核。 */,
  audit: z.boolean().optional(),
})

// Sales return (reverse outbound document)

/**
 * 销售退货详情明细响应。
 * 后端字段以当前契约为准；looseObject 容忍后端新增字段而不阻断解析。
 */
const salesReturnItemSchema = z.looseObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  sourceSalesOutboundItemId: nullableEntityIdSchema,
  sourceSalesOutboundNo: nullableTextSchema,
  sourceSalesOrderItemId: nullableEntityIdSchema,
  sourceSalesOrderNo: nullableTextSchema,
  sourceFreightBillId: nullableEntityIdSchema,
  sourceFreightBillNo: nullableTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  batchNo: nullableTextSchema,
  batchNoNormalized: nullableTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: nonNegativeDecimalSchema,
  unitPrice: nonNegativeDecimalSchema,
  amount: decimalSchema,
})

const salesReturnRecordShape = {
  id: entityIdSchema,
  returnNo: requiredTextSchema,
  salesOrderNo: nullableTextSchema,
  customerId: nullableEntityIdSchema,
  customerName: requiredTextSchema,
  projectId: nullableEntityIdSchema,
  projectName: requiredTextSchema,
  /** 项目简称: 列表「项目名称」列显示为「简称（全称）」; 后端未返回时缺省。 */
  projectNameAbbr: optionalTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  returnDate: responseDateTimeSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalAmount: decimalSchema,
  status: salesReturnStatusSchema,
  deletedFlag: z.boolean(),
  remark: nullableTextSchema,
}

/** 列表响应与详情同结构，仅 items 固定为 null（后端全组件序列化）。 */
const salesReturnListRecordSchema = z
  .looseObject({
    ...salesReturnRecordShape,
    items: z.null(),
  })
  .transform(({ items: _items, ...record }) => record)

const salesReturnDetailRecordSchema = z.looseObject({
  ...salesReturnRecordShape,
  items: z.array(salesReturnItemSchema).min(1),
})

/*
 * 保存请求用 strictObject（**请求侧**必须拒绝未知字段）。
 *
 * <p>同文件里 5 个兄弟模块的保存请求（采购订单/入库、销售订单/出库、物流单）都是
 * strictObject，只有销售退货曾是 looseObject —— 半迁移遗留。请求侧用 loose 会让
 * 「模块白名单先加了字段、schema 忘了补」这类契约漂移静默透传给后端；strict 会在
 * 保存当场报错，把问题留在前端。</p>
 *
 * <p>payload 由 `module-page-schema.ts` 的 `saveFields.scalar/lineItem` 白名单经
 * `pickDefinedFields` 生成，逐键与这里的声明一致，因此本次收紧零行为变化。</p>
 */
const salesReturnSaveItemSchema = z.strictObject({
  id: entityIdSchema.optional(),
  sourceSalesOutboundItemId: entityIdSchema,
  sourceSalesOrderItemId: optionalEntityIdSchema,
  sourceFreightBillId: optionalEntityIdSchema,
  materialId: optionalEntityIdSchema,
  materialCode: optionalTextSchema,
  brand: optionalTextSchema,
  category: optionalTextSchema,
  material: optionalTextSchema,
  spec: optionalTextSchema,
  length: optionalTextSchema,
  unit: optionalTextSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  batchNo: optionalTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: optionalTextSchema,
  pieceWeightTon: optionalRequestNonNegativeDecimalSchema,
  piecesPerBundle: optionalNonNegativeIntegerSchema,
  weightTon: optionalRequestNonNegativeDecimalSchema,
  unitPrice: optionalRequestNonNegativeDecimalSchema,
  amount: optionalRequestDecimalSchema,
})

const salesReturnSaveRequestSchema = z.strictObject({
  returnNo: optionalTextSchema,
  salesOrderNo: optionalTextSchema,
  customerId: optionalEntityIdSchema,
  customerName: optionalTextSchema,
  projectId: optionalEntityIdSchema,
  projectName: optionalTextSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  settlementCompanyId: optionalEntityIdSchema,
  settlementCompanyName: optionalTextSchema,
  returnDate: responseDateTimeSchema,
  status: salesReturnStatusSchema.nullish(),
  remark: optionalTextSchema,
  items: z
    .array(salesReturnSaveItemSchema)
    .min(1) /** 保存并审核标志：true 时后端在同一事务内完成保存与审核。 */,
  audit: z.boolean().optional(),
})

// Sales return source candidates (create return from an audited sales outbound)

const salesReturnCandidateItemSchema = z.looseObject({
  sourceSalesOutboundItemId: entityIdSchema,
  sourceSalesOrderItemId: nullableEntityIdSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  batchNo: nullableTextSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  outboundQuantity: nonNegativeIntegerSchema,
  returnedQuantity: nonNegativeIntegerSchema,
  returnableQuantity: nonNegativeIntegerSchema,
  unitPrice: nonNegativeDecimalSchema,
})

export const salesReturnCandidatesSchema = z.looseObject({
  salesOutboundId: entityIdSchema,
  salesOutboundNo: requiredTextSchema,
  salesOrderNo: nullableTextSchema,
  customerId: nullableEntityIdSchema,
  customerName: nullableTextSchema,
  projectId: nullableEntityIdSchema,
  projectName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  items: z.array(salesReturnCandidateItemSchema),
})

// Purchase return (reverse inbound document)

/**
 * 采购退货详情明细响应。
 *
 * <p>物料 / 仓批 / 结算方式是**来源采购入库明细的快照**（后端
 * `PurchaseReturnApplyService` 复制），来源外键在软删时被置 NULL，因此两个来源
 * ID 与来源单号都可空；`settlementMode` 决定「理算」还是「过磅」的吨位口径。</p>
 */
export const purchaseReturnItemSchema = z.looseObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  sourcePurchaseInboundItemId: nullableEntityIdSchema,
  sourcePurchaseInboundNo: nullableTextSchema,
  sourcePurchaseOrderItemId: nullableEntityIdSchema,
  sourcePurchaseOrderNo: nullableTextSchema,
  /*
   * 结算主体在**单据头**（`PurchaseReturnResponse.settlementCompanyId/Name`）；
   * 明细响应 `PurchaseReturnItemResponse` 不包含这两列（后端 record 无此字段），
   * 因此这里声明为**可缺省**而非「必填但可 null」——`nullable()` 要求键存在，
   * 而 JSON 里根本没有该键，会让每条明细都解析失败。
   */
  settlementCompanyId: optionalEntityIdSchema,
  settlementCompanyName: optionalTextSchema,
  /**
   * 结算方式快照：既有取值只有 **理算 / 过磅 / 混合** 三种
   * （后端 `settlement_mode` 实测：理算 393 行 / 过磅 134 / 混合，**没有「理计」** ——
   * 计划书里的「理计」是笔误，V224 的默认值也是「理算」）。
   * 过磅行的退货吨位允许按实退磅重修改；理算与混合行由件数 × 件重推出。
   */
  settlementMode: nullableTextSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  batchNo: nullableTextSchema,
  batchNoNormalized: nullableTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  weightTon: nonNegativeDecimalSchema,
  unitPrice: nonNegativeDecimalSchema,
  amount: decimalSchema,
})

/**
 * 采购退货单头（列表与详情共用）。
 *
 * <p>`refundedAmount` / `unrefundedAmount` / `refundStatus` 是后端
 * `PurchaseReturnResponseAssembler` 装配的**派生字段**（已审退款收款单汇总 + 三值状态推导），
 * 不是 `po_purchase_return` 的列。后端 `PurchaseReturnResponse` javadoc 已明确契约：
 * 三者**在任何状态（含 DRAFT）都恒非 null**，故全部按必填声明。</p>
 *
 * <p>{@code refundStatus} 取 {@link purchaseReturnRefundStatusSchema} 三值之一；判定边界见该
 * schema 注释（草稿一律 `UNREFUNDED`，`REFUNDED` 要求 `totalAmount > 0`）。</p>
 */
export const purchaseReturnRecordShape = {
  id: entityIdSchema,
  returnNo: requiredTextSchema,
  /** 上游采购订单号（一单限同一采购订单，多行归属同一单号）。 */
  purchaseOrderNo: nullableTextSchema,
  /** 来源采购入库单号（同一退货单只允许来自一张入库单）。 */
  sourceInboundNo: nullableTextSchema,
  supplierId: nullableEntityIdSchema,
  supplierCode: nullableTextSchema,
  supplierName: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  returnDate: responseDateTimeSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalAmount: decimalSchema,
  /** 已审退款收款单合计；后端保证恒非 null（无退款为 `0.00`）。 */
  refundedAmount: nonNegativeDecimalSchema,
  /** `max(totalAmount − refundedAmount, 0)`；后端保证恒非 null。 */
  unrefundedAmount: nonNegativeDecimalSchema,
  refundStatus: purchaseReturnRefundStatusSchema,
  status: purchaseReturnStatusSchema,
  /**
   * 软删标记：与其它 main-flow 响应（采购订单/入库、销售订单/出库/退货、物流单、收付款、
   * 对账单）一致，列表与详情共用同一字段。
   *
   * <p><b>不是恒为 false 的占位</b>：列表按可见性策略会返回已删除行，此时该值为 `true`，
   * 行状态渲染依赖它 —— 因此按必填声明（缺失即契约漂移，宁可当场报错）。</p>
   */
  deletedFlag: z.boolean(),
  /** 退货原因（`po_purchase_return.reason`）。 */
  reason: nullableTextSchema,
  remark: nullableTextSchema,
}

/** 列表响应与详情同结构，仅 items 固定为 null（后端全组件序列化）。 */
export const purchaseReturnListRecordSchema = z
  .looseObject({
    ...purchaseReturnRecordShape,
    items: z.null(),
  })
  .transform(({ items: _items, ...record }) => record)

export const purchaseReturnDetailRecordSchema = z.looseObject({
  ...purchaseReturnRecordShape,
  items: z.array(purchaseReturnItemSchema).min(1),
})

/*
 * 保存请求用 strictObject：请求侧必须拒绝未知字段（与销售退货同一收紧口径，
 * 见本文件 salesReturnSaveItemSchema 上方注释）。payload 由 `module-page-schema.ts`
 * 的 `saveFields.scalar/lineItem` 白名单经 `pickDefinedFields` 生成，逐键与这里的声明一致。
 */
export const purchaseReturnSaveItemSchema = z.strictObject({
  id: entityIdSchema.optional(),
  /** 来源采购入库明细 ID：必填（退货行必须能追溯到入库行，后端按它校验可退量）。 */
  sourcePurchaseInboundItemId: entityIdSchema,
  sourcePurchaseOrderItemId: optionalEntityIdSchema,
  settlementMode: optionalTextSchema,
  materialId: optionalEntityIdSchema,
  materialCode: optionalTextSchema,
  brand: optionalTextSchema,
  category: optionalTextSchema,
  material: optionalTextSchema,
  spec: optionalTextSchema,
  length: optionalTextSchema,
  unit: optionalTextSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  batchNo: optionalTextSchema,
  quantity: nonNegativeIntegerSchema,
  quantityUnit: optionalTextSchema,
  pieceWeightTon: optionalRequestNonNegativeDecimalSchema,
  piecesPerBundle: optionalNonNegativeIntegerSchema,
  weightTon: optionalRequestNonNegativeDecimalSchema,
  unitPrice: optionalRequestNonNegativeDecimalSchema,
  amount: optionalRequestDecimalSchema,
})

export const purchaseReturnSaveRequestSchema = z.strictObject({
  returnNo: optionalTextSchema,
  purchaseOrderNo: optionalTextSchema,
  sourceInboundNo: optionalTextSchema,
  supplierId: optionalEntityIdSchema,
  supplierCode: optionalTextSchema,
  supplierName: requiredTextSchema,
  settlementCompanyId: optionalEntityIdSchema,
  settlementCompanyName: optionalTextSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  returnDate: responseDateTimeSchema,
  status: purchaseReturnStatusSchema.nullish(),
  reason: optionalTextSchema,
  remark: optionalTextSchema,
  items: z
    .array(purchaseReturnSaveItemSchema)
    .min(1) /** 保存并审核标志：true 时后端在同一事务内完成保存与审核。 */,
  audit: z.boolean().optional(),
})

// Purchase return source candidates (create return from an audited purchase inbound)

/**
 * 候选明细：后端 `PurchaseReturnCandidateService` 逐行算出的可退口径。
 *
 * <p>`returnableQuantity = inboundQuantity − returnedQuantity − salesAllocatedQuantity`
 * 是**后端唯一口径**（销售订单已从该入库行占用的件数也要扣），前端只展示不重算。</p>
 */
export const purchaseReturnCandidateItemSchema = z.looseObject({
  sourcePurchaseInboundItemId: entityIdSchema,
  /** 来源入库单号/订单号（后端逐行给出，来源已软删时为 null）。 */
  sourcePurchaseInboundNo: nullableTextSchema,
  sourcePurchaseOrderItemId: nullableEntityIdSchema,
  sourcePurchaseOrderNo: nullableTextSchema,
  settlementMode: nullableTextSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  unit: requiredTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  batchNo: nullableTextSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  /** 入库件数。 */
  inboundQuantity: nonNegativeIntegerSchema,
  /** 其他已审退货单已退件数。 */
  returnedQuantity: nonNegativeIntegerSchema,
  /** 活跃销售订单从该入库行占用的件数。 */
  salesAllocatedQuantity: nonNegativeIntegerSchema,
  /** 本次可退件数（后端算好，前端不重算）。 */
  returnableQuantity: nonNegativeIntegerSchema,
  /** 有效结算吨位（过磅行取有效磅重口径）。 */
  effectiveWeightTon: nonNegativeDecimalSchema,
  /** 剩余可退吨位。 */
  remainingWeightTon: nonNegativeDecimalSchema,
  /** 剩余可退金额（单行累计退货金额上限 = 入库行结算金额 − 已审退货金额）。 */
  remainingAmount: nonNegativeDecimalSchema,
  /** 尾件收口金额（已扣除前批协商折价让渡额，缺省回退 remainingAmount）。 */
  tailClosingAmount: nonNegativeDecimalSchema.optional(),
  unitPrice: nonNegativeDecimalSchema,
})

export const purchaseReturnCandidatesSchema = z.looseObject({
  purchaseInboundId: entityIdSchema,
  purchaseInboundNo: requiredTextSchema,
  purchaseOrderNo: nullableTextSchema,
  supplierId: nullableEntityIdSchema,
  supplierCode: nullableTextSchema,
  supplierName: nullableTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  items: z.array(purchaseReturnCandidateItemSchema),
})

// Freight bill

const freightBillItemSchema = z.strictObject({
  id: entityIdSchema,
  lineNo: integerSchema,
  sourceNo: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  customerId: nullableEntityIdSchema,
  customerName: nullableTextSchema,
  projectId: nullableEntityIdSchema,
  projectName: nullableTextSchema,
  materialId: nullableEntityIdSchema,
  materialCode: requiredTextSchema,
  materialName: nullableTextSchema,
  brand: requiredTextSchema,
  category: requiredTextSchema,
  material: requiredTextSchema,
  spec: requiredTextSchema,
  length: nullableTextSchema,
  quantity: positiveIntegerSchema,
  quantityUnit: nullableTextSchema,
  pieceWeightTon: nonNegativeDecimalSchema,
  piecesPerBundle: nonNegativeIntegerSchema,
  batchNo: nullableTextSchema,
  batchNoNormalized: nullableTextSchema,
  weightTon: nonNegativeDecimalSchema,
  warehouseId: nullableEntityIdSchema,
  warehouseName: nullableTextSchema,
  sourceFreightBillId: nullableEntityIdSchema,
  sourceFreightBillItemId: nullableEntityIdSchema,
  sourceSalesOrderItemId: nullableEntityIdSchema,
})

const freightBillRecordShape = {
  id: entityIdSchema,
  billNo: requiredTextSchema,
  carrierId: nullableEntityIdSchema,
  carrierCode: nullableTextSchema,
  carrierName: requiredTextSchema,
  settlementCompanyId: nullableEntityIdSchema,
  settlementCompanyName: nullableTextSchema,
  vehicleId: nullableEntityIdSchema,
  vehiclePlate: nullableTextSchema,
  billTime: responseDateTimeSchema,
  unitPrice: nonNegativeDecimalSchema,
  totalWeight: nonNegativeDecimalSchema,
  totalFreight: decimalSchema,
  // 结算方式与固定运费：后端本次新增（V184）。strictObject 下未声明的字段会让整页解析失败，
  // 因此这里先按**可缺省**声明，保证旧后端（无这三个字段）与新后端都能解析；
  // 后端上线后由响应 owner 收紧为必填。缺省时前端按「按吨位」处理，与改造前行为一致。
  settlementMode: freightBillSettlementModeSchema.optional(),
  fixedFreightAmount: nullableDecimalSchema.optional(),
  /** 只读参考值：按吨位口径的运费（单价 × 吨位），由后端算好，固定运费模式下供界面提示。 */
  tonnageFreightAmount: nonNegativeDecimalSchema.optional(),
  status: freightBillStatusSchema,
  deletedFlag: z.boolean(),
  remark: nullableTextSchema,
}

const freightBillListRecordSchema = z
  .strictObject({
    ...freightBillRecordShape,
    items: z.null(),
    /** 后端列表响应固定携带 null 占位（Jackson 序列化 record 全组件），声明后剔除。 */
    chargeItems: z.null(),
    totalExpenseAmount: z.null(),
  })
  .transform(
    ({
      items: _items,
      chargeItems: _chargeItems,
      totalExpenseAmount: _totalExpenseAmount,
      ...record
    }) => record,
  )

const freightBillDetailRecordSchema = z.strictObject({
  ...freightBillRecordShape,
  items: z.array(freightBillItemSchema).min(1),
  /** 附加费用合计（货物口径的 totalFreight 不含费用，保持不变）。 */
  totalExpenseAmount: nonNegativeDecimalSchema,
  chargeItems: documentChargeItemsSchema,
})

const freightBillSaveItemSchema = z.strictObject({
  id: entityIdSchema.optional(),
  sourceNo: optionalTextSchema,
  settlementCompanyId: optionalEntityIdSchema,
  settlementCompanyName: optionalTextSchema,
  customerId: optionalEntityIdSchema,
  customerName: optionalTextSchema,
  projectId: optionalEntityIdSchema,
  projectName: optionalTextSchema,
  materialId: optionalEntityIdSchema,
  materialCode: optionalTextSchema,
  materialName: optionalTextSchema,
  brand: optionalTextSchema,
  category: optionalTextSchema,
  material: optionalTextSchema,
  spec: optionalTextSchema,
  length: optionalTextSchema,
  quantity: optionalPositiveIntegerSchema,
  quantityUnit: optionalTextSchema,
  pieceWeightTon: optionalRequestNonNegativeDecimalSchema,
  piecesPerBundle: optionalNonNegativeIntegerSchema,
  batchNo: optionalTextSchema,
  weightTon: optionalRequestNonNegativeDecimalSchema,
  warehouseId: optionalEntityIdSchema,
  warehouseName: optionalTextSchema,
  sourceSalesOrderItemId: optionalEntityIdSchema,
})

const freightBillSaveRequestSchema = z.strictObject({
  billNo: optionalTextSchema,
  carrierId: optionalEntityIdSchema,
  carrierCode: optionalTextSchema,
  carrierName: requiredTextSchema,
  settlementCompanyId: optionalEntityIdSchema,
  settlementCompanyName: optionalTextSchema,
  vehiclePlate: optionalTextSchema,
  billTime: responseDateTimeSchema,
  unitPrice: requestNonNegativeDecimalSchema,
  /**
   * 结算方式与固定运费：前端**始终显式**提交 settlementMode；按吨位模式下
   * fixedFreightAmount 显式传 null（后端在该模式下把非 null 视为互斥冲突 422，
   * 而 null 用于清空库里遗留的固定金额）。声明 nullish 以兼容「省略即保持原值」的语义。
   */
  settlementMode: freightBillSettlementModeSchema.nullish(),
  fixedFreightAmount: requestDecimalSchema.nullish(),
  status: freightBillStatusSchema.nullish(),
  remark: optionalTextSchema,
  items: z
    .array(freightBillSaveItemSchema)
    .min(1) /** 保存并审核标志：true 时后端在同一事务内完成保存与审核。 */,
  audit: z.boolean().optional(),
  chargeItems: documentChargeItemsSchema.optional(),
})

export const MAIN_FLOW_MODULE_KEYS = [
  'purchase-order',
  'purchase-inbound',
  'purchase-return',
  'sales-order',
  'sales-outbound',
  'sales-return',
  'freight-bill',
] as const satisfies readonly ModuleKey[]

export type MainFlowModuleKey = (typeof MAIN_FLOW_MODULE_KEYS)[number]

const mainFlowModuleKeySet: ReadonlySet<string> = new Set(MAIN_FLOW_MODULE_KEYS)

export function isMainFlowModuleKey(value: string): value is MainFlowModuleKey {
  return mainFlowModuleKeySet.has(value)
}

export const mainFlowDetailRecordSchemas = {
  'purchase-order': purchaseOrderDetailRecordSchema,
  'purchase-inbound': purchaseInboundDetailRecordSchema,
  'purchase-return': purchaseReturnDetailRecordSchema,
  'sales-order': salesOrderDetailRecordSchema,
  'sales-outbound': salesOutboundDetailRecordSchema,
  'sales-return': salesReturnDetailRecordSchema,
  'freight-bill': freightBillDetailRecordSchema,
} satisfies Record<MainFlowModuleKey, z.ZodType>

const mainFlowSaveRequestSchemas = {
  'purchase-order': purchaseOrderSaveRequestSchema,
  'purchase-inbound': purchaseInboundSaveRequestSchema,
  'purchase-return': purchaseReturnSaveRequestSchema,
  'sales-order': salesOrderSaveRequestSchema,
  'sales-outbound': salesOutboundSaveRequestSchema,
  'sales-return': salesReturnSaveRequestSchema,
  'freight-bill': freightBillSaveRequestSchema,
} satisfies Record<MainFlowModuleKey, z.ZodType>

const mainFlowStatusSchemas = {
  'purchase-order': purchaseOrderStatusSchema,
  'purchase-inbound': purchaseInboundStatusSchema,
  'purchase-return': purchaseReturnStatusSchema,
  'sales-order': salesOrderStatusSchema,
  'sales-outbound': salesOutboundStatusSchema,
  'sales-return': salesReturnStatusSchema,
  'freight-bill': freightBillStatusSchema,
} satisfies Record<MainFlowModuleKey, z.ZodType>

const mainFlowListResponseSchemas = {
  'purchase-order': exactPageSchema(purchaseOrderListRecordSchema),
  'purchase-inbound': exactPageSchema(purchaseInboundListRecordSchema),
  'purchase-return': exactPageSchema(purchaseReturnListRecordSchema),
  'sales-order': exactPageSchema(salesOrderListRecordSchema),
  'sales-outbound': exactPageSchema(salesOutboundListRecordSchema),
  'sales-return': exactPageSchema(salesReturnListRecordSchema),
  'freight-bill': exactPageSchema(freightBillListRecordSchema),
} satisfies Record<MainFlowModuleKey, z.ZodType>

export const mainFlowDetailResponseSchemas = {
  'purchase-order': purchaseOrderDetailRecordSchema,
  'purchase-inbound': purchaseInboundDetailRecordSchema,
  'purchase-return': purchaseReturnDetailRecordSchema,
  'sales-order': salesOrderDetailRecordSchema,
  'sales-outbound': salesOutboundDetailRecordSchema,
  'sales-return': salesReturnDetailRecordSchema,
  'freight-bill': freightBillDetailRecordSchema,
} satisfies Record<MainFlowModuleKey, z.ZodType>

export const purchaseOrderImportCandidatePageResponseSchema = exactPageSchema(
  purchaseOrderImportCandidateSchema,
)
export const salesOrderSourceCandidatePageResponseSchema = exactPageSchema(
  salesOrderSourceCandidateSchema,
)
export const salesOrderOutboundCandidatePageResponseSchema = exactPageSchema(
  salesOrderDetailRecordSchema,
)
export const freightSalesOrderCandidatePageResponseSchema = exactPageSchema(
  freightSalesOrderCandidateRecordSchema,
)

export function getMainFlowListResponseSchema<Key extends MainFlowModuleKey>(
  moduleKey: Key,
): (typeof mainFlowListResponseSchemas)[Key]
export function getMainFlowListResponseSchema(
  moduleKey: string,
): (typeof mainFlowListResponseSchemas)[MainFlowModuleKey] | undefined
export function getMainFlowListResponseSchema(moduleKey: string) {
  return isMainFlowModuleKey(moduleKey)
    ? mainFlowListResponseSchemas[moduleKey]
    : undefined
}

export function getMainFlowDetailResponseSchema<Key extends MainFlowModuleKey>(
  moduleKey: Key,
): (typeof mainFlowDetailResponseSchemas)[Key]
export function getMainFlowDetailResponseSchema(
  moduleKey: string,
): (typeof mainFlowDetailResponseSchemas)[MainFlowModuleKey] | undefined
export function getMainFlowDetailResponseSchema(moduleKey: string) {
  return isMainFlowModuleKey(moduleKey)
    ? mainFlowDetailResponseSchemas[moduleKey]
    : undefined
}

export function parseMainFlowSaveRequest<Key extends MainFlowModuleKey>(
  moduleKey: Key,
  payload: unknown,
): ModuleSaveRequestMap[Key]
export function parseMainFlowSaveRequest(
  moduleKey: string,
  payload: unknown,
): unknown
export function parseMainFlowSaveRequest(moduleKey: string, payload: unknown) {
  if (!isMainFlowModuleKey(moduleKey)) {
    return payload
  }
  return mainFlowSaveRequestSchemas[moduleKey].parse(payload)
}

export function parseMainFlowStatus(moduleKey: string, status: string): string {
  if (!isMainFlowModuleKey(moduleKey)) {
    return status
  }
  return mainFlowStatusSchemas[moduleKey].parse(status)
}

export type PurchaseOrderItem = z.output<typeof purchaseOrderItemSchema>
export type PurchaseOrder = z.output<typeof purchaseOrderDetailRecordSchema>
export type PurchaseOrderListRecord = z.output<
  typeof purchaseOrderListRecordSchema
>
export type PurchaseOrderSaveRequest = z.output<
  typeof purchaseOrderSaveRequestSchema
>
export type PurchaseOrderImportCandidate = z.output<
  typeof purchaseOrderImportCandidateSchema
>

export type PurchaseInboundItem = z.output<typeof purchaseInboundItemSchema>
export type PurchaseInbound = z.output<typeof purchaseInboundDetailRecordSchema>
export type PurchaseInboundListRecord = z.output<
  typeof purchaseInboundListRecordSchema
>
export type PurchaseInboundSaveRequest = z.output<
  typeof purchaseInboundSaveRequestSchema
>

export type PurchaseReturnItem = z.output<typeof purchaseReturnItemSchema>
export type PurchaseReturn = z.output<typeof purchaseReturnDetailRecordSchema>
export type PurchaseReturnListRecord = z.output<
  typeof purchaseReturnListRecordSchema
>
export type PurchaseReturnSaveItem = z.output<
  typeof purchaseReturnSaveItemSchema
>
export type PurchaseReturnSaveRequest = z.output<
  typeof purchaseReturnSaveRequestSchema
>
export type PurchaseReturnCandidateItem = z.output<
  typeof purchaseReturnCandidateItemSchema
>
export type PurchaseReturnCandidates = z.output<
  typeof purchaseReturnCandidatesSchema
>

export type SalesOrderItem = z.output<typeof salesOrderItemSchema>
export type SalesOrder = z.output<typeof salesOrderDetailRecordSchema>
export type SalesOrderListRecord = z.output<typeof salesOrderListRecordSchema>
export type SalesOrderSaveRequest = z.output<typeof salesOrderSaveRequestSchema>
export type SalesOrderSourceCandidate = z.output<
  typeof salesOrderSourceCandidateSchema
>

export type SalesOutboundItem = z.output<typeof salesOutboundItemSchema>
export type SalesOutbound = z.output<typeof salesOutboundDetailRecordSchema>
export type SalesOutboundListRecord = z.output<
  typeof salesOutboundListRecordSchema
>
export type SalesOutboundSaveRequest = z.output<
  typeof salesOutboundSaveRequestSchema
>

export type SalesReturnItem = z.output<typeof salesReturnItemSchema>
export type SalesReturn = z.output<typeof salesReturnDetailRecordSchema>
export type SalesReturnListRecord = z.output<typeof salesReturnListRecordSchema>
export type SalesReturnSaveItem = z.output<typeof salesReturnSaveItemSchema>
export type SalesReturnSaveRequest = z.output<
  typeof salesReturnSaveRequestSchema
>
export type SalesReturnCandidateItem = z.output<
  typeof salesReturnCandidateItemSchema
>
export type SalesReturnCandidates = z.output<typeof salesReturnCandidatesSchema>

export type FreightBillItem = z.output<typeof freightBillItemSchema>
export type FreightBill = z.output<typeof freightBillDetailRecordSchema>
export type FreightBillListRecord = z.output<typeof freightBillListRecordSchema>
export type FreightBillSaveRequest = z.output<
  typeof freightBillSaveRequestSchema
>

export interface ModuleRecordMap {
  'purchase-order': PurchaseOrder
  'purchase-inbound': PurchaseInbound
  'purchase-return': PurchaseReturn
  'sales-order': SalesOrder
  'sales-outbound': SalesOutbound
  'sales-return': SalesReturn
  'freight-bill': FreightBill
}

export interface ModuleListRecordMap {
  'purchase-order': PurchaseOrderListRecord
  'purchase-inbound': PurchaseInboundListRecord
  'purchase-return': PurchaseReturnListRecord
  'sales-order': SalesOrderListRecord
  'sales-outbound': SalesOutboundListRecord
  'sales-return': SalesReturnListRecord
  'freight-bill': FreightBillListRecord
}

export interface ModuleSaveRequestMap {
  'purchase-order': PurchaseOrderSaveRequest
  'purchase-inbound': PurchaseInboundSaveRequest
  'purchase-return': PurchaseReturnSaveRequest
  'sales-order': SalesOrderSaveRequest
  'sales-outbound': SalesOutboundSaveRequest
  'sales-return': SalesReturnSaveRequest
  'freight-bill': FreightBillSaveRequest
}

/* ------------------------------------------------------------------ 契约约束 */

/**
 * 契约双写的编译期守卫（由 `tsc -b` 检查，不依赖运行时用例）。
 *
 * <p>上面三张 map 是手写的，下面三张 schema 注册表是权威来源（各自带
 * `satisfies Record<MainFlowModuleKey, z.ZodType>` 校验）。这里把两者绑死：</p>
 * <ul>
 *   <li>键必须完全一致 —— 加/删模块、拼错 key 都会编译失败；</li>
 *   <li>值必须与注册表对应 schema 的输出完全相等 —— 把某个 key 映射到别的 schema、
 *     或 schema 字段/可空性漂移，同样编译失败。</li>
 * </ul>
 * <p>因此「只改 zod」或「只改手写 map」都会在类型检查阶段被拦下，而不是等某个模块的
 * 运行时用例（或线上）才暴露。</p>
 */
type Expect<T extends true> = T
type SameKeys<A extends PropertyKey, B extends PropertyKey> = [A] extends [B]
  ? [B] extends [A]
    ? true
    : false
  : false
type SameType<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
type SchemaOutputsOf<Registry extends Record<string, z.ZodType>> = {
  [K in keyof Registry]: z.output<Registry[K]>
}

/** 三张手写 map 与对应 schema 注册表的键值一致性（全部应为 true）。 */
export type ModuleRecordContractCheck = {
  /** 记录 map 的键 ↔ detail schema 注册表。 */
  recordKeys: Expect<
    SameKeys<keyof ModuleRecordMap, keyof typeof mainFlowDetailRecordSchemas>
  >
  /** 记录 map 的值 ↔ detail schema 输出（拦截 key 映射错 schema / 字段漂移）。 */
  recordValues: Expect<
    SameType<
      ModuleRecordMap,
      SchemaOutputsOf<typeof mainFlowDetailRecordSchemas>
    >
  >
  /** 列表 map 的键 ↔ 列表响应 schema 注册表。 */
  listKeys: Expect<
    SameKeys<
      keyof ModuleListRecordMap,
      keyof typeof mainFlowListResponseSchemas
    >
  >
  /** 保存请求 map 的键 ↔ 保存请求 schema 注册表。 */
  saveKeys: Expect<
    SameKeys<
      keyof ModuleSaveRequestMap,
      keyof typeof mainFlowSaveRequestSchemas
    >
  >
  /** 保存请求 map 的值 ↔ 保存请求 schema 输出。 */
  saveValues: Expect<
    SameType<
      ModuleSaveRequestMap,
      SchemaOutputsOf<typeof mainFlowSaveRequestSchemas>
    >
  >
}

export type LineItem =
  | PurchaseOrderItem
  | PurchaseInboundItem
  | PurchaseReturnItem
  | SalesOrderItem
  | SalesOutboundItem
  | SalesReturnItem
  | FreightBillItem

export type ModuleRecord = ModuleRecordMap[MainFlowModuleKey]
