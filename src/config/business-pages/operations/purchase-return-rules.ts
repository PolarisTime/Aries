import { DOCUMENT_STATUS } from '@/constants/status-constants'
import type {
  PurchaseReturnCandidateItem,
  PurchaseReturnCandidates,
  PurchaseReturnSaveItem,
  PurchaseReturnSaveRequest,
} from '@/shared/schemas/module-record'
import type { LegacyModuleRecord } from '@/types/module-record'
import { roundDecimal } from '@/utils/money'
import { buildAmountWeightOverview } from '../shared/shared'

/**
 * 采购退货的**纯计算口径**（与销售退货同构）。
 *
 * <p>本文件是「可退件数 → 退货吨位 / 退货单价 / 退货金额」的唯一计算出口：
 * 来源导入弹窗的行内显示、确认按钮的可用性判断、以及保存载荷全部调用这里，
 * 不允许在组件里再写一遍算式（AGENTS.md「业务口径只在一处实现」）。</p>
 *
 * <p>可退口径本身由后端 `PurchaseReturnCandidateService` 算好
 * （`inboundQuantity − returnedQuantity − salesAllocatedQuantity`），
 * 前端只做「本次勾选多少」的边界收敛，从不重算可退数量。</p>
 *
 * <p><b>为什么行参数是 {@link LegacyModuleRecord}</b>（而非已废弃的别名
 * `ModuleRecord`，也不是 `ModuleListRecordFor<'purchase-return'>`）：本文件有两处
 * **通用形状是契约要求**，写死成具体单据类型会冲突或被迫强转 ——</p>
 * <ul>
 *   <li>{@link buildPurchaseReturnOverview} 要赋给 `ModulePageConfig.buildOverview`，
 *       该签名固定为「通用行记录 → 指标数组」（共享的 `buildAmountWeightOverview`
 *       也是同一形状）；</li>
 *   <li>退款/下推判据的入参来自列表页**通用工具栏**的 `selectedRows`
 *       （`ModuleGridToolbarExtraProps`），那里只有通用行记录。</li>
 * </ul>
 * <p>因此这里取 `LegacyModuleRecord` 这个真实类型名（同一类型、非 deprecated），
 * 内部一律走 `asString` / `Number` 归一后判断，不做任何 `any` / `as` 强转。</p>
 */

/**
 * 结算方式快照的取值。
 *
 * <p>后端 `settlement_mode` 真实取值只有 `理算 / 过磅 / 混合` 三种（**没有「理计」**）。</p>
 * <ul>
 *   <li>`过磅` 与 `混合`：允许按实退磅重改写退货吨位；</li>
 *   <li>`理算`：吨位只能按来源有效吨位比例推出，不接受磅重覆盖。</li>
 * </ul>
 */
export const PURCHASE_RETURN_SETTLEMENT_MODE_WEIGHED = '过磅'
export const PURCHASE_RETURN_SETTLEMENT_MODE_MIXED = '混合'

/** 重量保留 3 位（吨）、金额保留 2 位（元），与后端 DTO 精度一致。 */
const WEIGHT_SCALE = 3
const AMOUNT_SCALE = 2

export function buildPurchaseReturnOverview(rows: LegacyModuleRecord[]) {
  return buildAmountWeightOverview(rows, 'totalAmount')
}

/**
 * 退款状态取值 → 文案 key（**唯一展示出口**）。
 *
 * <p>取值由 lead 定稿：`UNREFUNDED / PARTIALLY_REFUNDED / REFUNDED`。
 * 列表的默认隐藏列与详情字段共用 {@link renderPurchaseReturnRefundStatus}，
 * 不要在页面配置里再写一份映射；未知值原样回退，历史脏值不显示空白。</p>
 */
export const PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS: Record<string, string> =
  {
    UNREFUNDED: 'modules.pages.purchaseReturn.refundStatusUnrefunded',
    PARTIALLY_REFUNDED:
      'modules.pages.purchaseReturn.refundStatusPartiallyRefunded',
    REFUNDED: 'modules.pages.purchaseReturn.refundStatusRefunded',
  }

/** 退款状态渲染：未知/空值统一回退为短横线，避免单元格空白。 */
export function renderPurchaseReturnRefundStatus(
  value: unknown,
  translate: (key: string) => string,
): string {
  const status = String(value ?? '').trim()
  if (!status) return '-'
  const labelKey = PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS[status]
  return labelKey ? translate(labelKey) : status
}

/**
 * 收款单侧的用途枚举值，与后端 `ReceiptPurposes` 同名常量逐字一致。
 *
 * <p>「登记退款」与收款单页面的用途下拉共用这一个常量，不各写一份字面量。</p>
 */
export const RECEIPT_PURCHASE_RETURN_REFUND = 'PURCHASE_RETURN_REFUND'

/** 该退货单剩余可退金额（后端派生字段，前端不重算）。 */
export function resolvePurchaseReturnUnrefundedAmount(
  row: LegacyModuleRecord,
): number {
  const value = Number(row.unrefundedAmount ?? 0)
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * 是否允许「登记退款」：**已审核且仍有未退金额**（唯一判断出口）。
 *
 * <p>工具栏按钮的显示条件与动作本身的守卫共用本函数，避免出现
 * 「按钮亮着但点了没反应」这类自相矛盾的界面。</p>
 */
export function canRegisterPurchaseReturnRefund(
  row: LegacyModuleRecord | undefined,
): row is LegacyModuleRecord {
  if (!row) return false
  return (
    String(row.status ?? '') === DOCUMENT_STATUS.AUDITED &&
    resolvePurchaseReturnUnrefundedAmount(row) > 0
  )
}

/**
 * 是否允许从采购入库「下推采购退货」：该入库单已审核或入库完成。
 *
 * <p>与后端 `PurchaseReturnCandidateService` 的可退前提同源（只有这两个状态才有
 * 可退明细）；工具栏按钮的显示条件与后端校验一致，避免点了才被拒。</p>
 */
export function canPushDownPurchaseReturnFromInbound(
  row: LegacyModuleRecord | undefined,
): boolean {
  if (!row) return false
  const status = String(row.status ?? '')
  return (
    status === DOCUMENT_STATUS.AUDITED ||
    status === DOCUMENT_STATUS.INBOUND_COMPLETED
  )
}

/**
 * 由采购退货行生成收款单「新建」URL 查询串。
 *
 * <p>收款单侧由 `?create=1` 一次性意图打开新编辑器，并通过
 * `parseRouteParams()` 的 `initialValues` 白名单把下面这些字段预填进表单：
 * 用途、往来方（供应商）、结算主体、来源采购退货单与退款金额。
 * 供应商与结算主体是**从退货单带过去的快照**，不让用户重选。</p>
 */
export function buildPurchaseReturnRefundReceiptSearch(
  row: LegacyModuleRecord,
): string {
  const params = new URLSearchParams({
    create: '1',
    receiptPurpose: RECEIPT_PURCHASE_RETURN_REFUND,
    counterpartyType: '供应商',
  })
  const appendIfPresent = (key: string, value: unknown) => {
    const text = String(value ?? '').trim()
    if (text) params.set(key, text)
  }
  appendIfPresent('sourcePurchaseReturnId', row.id)
  appendIfPresent('sourcePurchaseReturnNo', row.returnNo)
  appendIfPresent('counterpartyId', row.supplierId)
  appendIfPresent('counterpartyName', row.supplierName)
  appendIfPresent('settlementCompanyId', row.settlementCompanyId)
  appendIfPresent('settlementCompanyName', row.settlementCompanyName)
  const unrefundedAmount = resolvePurchaseReturnUnrefundedAmount(row)
  if (unrefundedAmount > 0) {
    params.set('amount', String(roundDecimal(unrefundedAmount, AMOUNT_SCALE)))
  }
  return params.toString()
}

/** 来源候选的一行勾选：件数必填，过磅行可改实退磅重，单价允许微调。 */
export interface PurchaseReturnSourceSelection {
  item: PurchaseReturnCandidateItem
  /** 本次退货件数（会被收敛到 `0..returnableQuantity`）。 */
  quantity: number
  /** 实退磅重（仅 `settlementMode === '过磅'` 的行生效）。 */
  actualWeightTon?: number
  /** 退货单价（缺省取来源入库行的结算单价）。 */
  unitPrice?: number
}

/**
 * 该行的退货吨位是否**允许按实退磅重覆盖**：过磅与混合都允许（理算不允许）。
 *
 * <p>P0-2 修复点之一：此前只有「过磅」允许改磅重，`混合` 被当成理算走件重口径，
 * 与后端分裂。现在两者同一口径，前端可编辑性、越界判定与保存载荷都取本函数。</p>
 */
export function isPurchaseReturnWeightOverridable(
  item: Pick<PurchaseReturnCandidateItem, 'settlementMode'>,
): boolean {
  const mode = String(item.settlementMode ?? '').trim()
  return (
    mode === PURCHASE_RETURN_SETTLEMENT_MODE_WEIGHED ||
    mode === PURCHASE_RETURN_SETTLEMENT_MODE_MIXED
  )
}

/** 本次退货件数：不合法输入与越界值一律收敛到 `0..returnableQuantity`。 */
export function resolvePurchaseReturnQuantity(
  selection: PurchaseReturnSourceSelection,
): number {
  const returnable = Math.max(0, selection.item.returnableQuantity)
  const requested = Number.isFinite(selection.quantity)
    ? Math.floor(selection.quantity)
    : 0
  return Math.max(0, Math.min(requested, returnable))
}

/**
 * 是否把来源入库行的剩余件数**全部**退掉（尾件收口的判据，与后端
 * `PurchaseReturnApplyService` `cumulativeQuantity == sourceQuantity - returnedQuantity` 同口径）。
 *
 * <p>若存在销售占货（`salesAllocatedQuantity > 0`），即使选满 `returnableQuantity`
 * 也不是退完整个入库行，不能走整行剩余吨位/金额收口（否则前端把占货部分一并算进退货）。</p>
 */
export function isPurchaseReturnSelectionFull(
  selection: PurchaseReturnSourceSelection,
): boolean {
  const inbound = Math.max(0, selection.item.inboundQuantity)
  const returned = Math.max(0, selection.item.returnedQuantity)
  const remaining = Math.max(inbound - returned, 0)
  return remaining > 0 && resolvePurchaseReturnQuantity(selection) >= remaining
}

/** 本行退货单价：缺省取来源入库行单价，负数与非数值视为无效并回退。 */
export function resolvePurchaseReturnUnitPrice(
  selection: PurchaseReturnSourceSelection,
): number {
  const requested = selection.unitPrice
  if (requested !== undefined && Number.isFinite(requested) && requested >= 0) {
    return requested
  }
  return Math.max(0, selection.item.unitPrice)
}

/**
 * 用户**手填**的实退磅重（仅过磅/混合行、且为合法非负数值时返回）。
 *
 * <p>这是「是否有磅重覆盖」的唯一判据：保存载荷也只在这些情况下才传 `weightTon`，
 * 未手改一律不传（让后端按比例自己算，避免前后端各算一遍）。</p>
 */
export function resolvePurchaseReturnWeightTonOverride(
  selection: PurchaseReturnSourceSelection,
): number | undefined {
  if (!isPurchaseReturnWeightOverridable(selection.item)) {
    return undefined
  }
  const actual = selection.actualWeightTon
  if (actual === undefined || !Number.isFinite(actual) || actual < 0) {
    return undefined
  }
  return roundDecimal(
    Math.min(actual, Math.max(0, selection.item.remainingWeightTon)),
    WEIGHT_SCALE,
  )
}

/**
 * 用户**手填**且异于来源入库单价的退货单价（仅合法非负数值且与来源单价不同时返回）；
 * 未手改或改回来源原单价均返回 `undefined`。
 *
 * <p>保存载荷据此决定是否传 `unitPrice`：传了就等于声明「按这个价」，后端不会再收口；
 * 与后端 `unitPrice.compareTo(sourceUnitPrice) != 0` 保持同一覆盖判据。</p>
 */
export function resolvePurchaseReturnUnitPriceOverride(
  selection: PurchaseReturnSourceSelection,
): number | undefined {
  const requested = selection.unitPrice
  if (requested === undefined || !Number.isFinite(requested) || requested < 0) {
    return undefined
  }
  const sourceUnitPrice = roundDecimal(
    Math.max(0, selection.item.unitPrice),
    AMOUNT_SCALE,
  )
  if (roundDecimal(requested, AMOUNT_SCALE) === sourceUnitPrice) {
    return undefined
  }
  return requested
}

/**
 * 是否存在**任何**人工覆盖（单价异于来源单价，或在过磅/混合行改写实退磅重）。
 *
 * <p>尾件收口只在「无覆盖」时生效 —— 与后端 `PurchaseReturnApplyService` 同一张规则表：
 * 尾行上若回填的实退磅重恰好等于 `remainingWeightTon` 且未改价，不视为覆盖。</p>
 */
export function hasPurchaseReturnOverride(
  selection: PurchaseReturnSourceSelection,
): boolean {
  if (resolvePurchaseReturnUnitPriceOverride(selection) !== undefined) {
    return true
  }
  const weightOverride = resolvePurchaseReturnWeightTonOverride(selection)
  if (weightOverride === undefined) {
    return false
  }
  if (isPurchaseReturnSelectionFull(selection)) {
    const remainingWeightTon = roundDecimal(
      Math.max(0, selection.item.remainingWeightTon),
      WEIGHT_SCALE,
    )
    return weightOverride !== remainingWeightTon
  }
  return true
}

/**
 * 本行退货吨位（**唯一计算出口**，与后端 `PurchaseReturnApplyService` 同一张规则表）。
 *
 * <ol>
 *   <li>过磅/混合且填了实退磅重 → `min(实退磅重, remainingWeightTon)`；</li>
 *   <li>否则「整行退完且无任何覆盖」→ `remainingWeightTon`（末件收口，吃掉正常比例尾差）；</li>
 *   <li>否则 → `min(effectiveWeightTon × 件数 / inboundQuantity, remainingWeightTon)`。</li>
 * </ol>
 *
 * <p>第 3 条是 P0-2 的第二个修复点：旧实现用 `件数 × pieceWeightTon`（理算件重），
 * 过磅行会算出「按标称件重」的吨位，与后端按**有效磅重均摊**的结果分裂
 * （GC-4：12.345 吨 / 15 件退 1 件，后端 0.8230 吨，旧前端 0.8000 吨）。</p>
 */
export function resolvePurchaseReturnWeightTon(
  selection: PurchaseReturnSourceSelection,
): number | undefined {
  const quantity = resolvePurchaseReturnQuantity(selection)
  if (quantity <= 0) return undefined

  const { item } = selection
  const remainingWeightTon = Math.max(0, item.remainingWeightTon)

  const weightOverride = resolvePurchaseReturnWeightTonOverride(selection)
  if (weightOverride !== undefined) {
    return weightOverride
  }

  if (
    isPurchaseReturnSelectionFull(selection) &&
    !hasPurchaseReturnOverride(selection)
  ) {
    return roundDecimal(remainingWeightTon, WEIGHT_SCALE)
  }

  const inboundQuantity = Math.max(0, item.inboundQuantity)
  const effectiveWeightTon = Math.max(0, item.effectiveWeightTon)
  const proportional =
    inboundQuantity > 0
      ? (effectiveWeightTon * quantity) / inboundQuantity
      : quantity * Math.max(0, item.pieceWeightTon)
  return roundDecimal(Math.min(proportional, remainingWeightTon), WEIGHT_SCALE)
}

/**
 * 本行退货金额（**唯一计算出口**，与后端同一张规则表）。
 *
 * <ol>
 *   <li>整行退完且无任何覆盖 → `remainingAmount`（收口）；</li>
 *   <li>否则 → `min(吨位 × 单价, remainingAmount)`。</li>
 * </ol>
 *
 * <p>旧实现的第 1 条只判断「单价是否等于来源单价」，导致「全退 + 改价」时按剩余金额
 * 收口、把手改的单价整个吞掉（GC-3 旧实现给出 12000.00，应为 10800.00）。</p>
 */
export function resolvePurchaseReturnAmount(
  selection: PurchaseReturnSourceSelection,
): number | undefined {
  const weightTon = resolvePurchaseReturnWeightTon(selection)
  if (weightTon === undefined) return undefined

  const remainingAmount = Math.max(0, selection.item.remainingAmount)
  const unitPrice = resolvePurchaseReturnUnitPrice(selection)

  if (
    isPurchaseReturnSelectionFull(selection) &&
    !hasPurchaseReturnOverride(selection)
  ) {
    const tailClosingAmount = Math.max(
      0,
      selection.item.tailClosingAmount ?? remainingAmount,
    )
    return roundDecimal(
      Math.min(tailClosingAmount, remainingAmount),
      AMOUNT_SCALE,
    )
  }

  return roundDecimal(
    Math.min(weightTon * unitPrice, remainingAmount),
    AMOUNT_SCALE,
  )
}

/**
 * 候选行 → 保存明细行：只保留本次件数大于 0 的行，并带齐来源快照。
 *
 * <p><b>覆盖字段只在用户手改时才传</b>（P0-2 的最后一条要求）：</p>
 * <ul>
 *   <li>`weightTon`：只有过磅/混合行手填了实退磅重才传；未改不传 → 后端按
 *       `effectiveWeightTon × 件数 / inboundQuantity` 自己算，避免前后端各算一遍；</li>
 *   <li>`unitPrice`：只有手改单价才传；不传表示沿用来源单价（后端据此判断「无覆盖」，
 *       从而允许尾件收口）；</li>
 *   <li>`amount`：只有存在任一覆盖时才传（此时前端算出的数可能与后端默认口径不同，
 *       必须显式声明；无覆盖时让后端按同一张规则表算）。</li>
 * </ul>
 */
function toSaveItem(
  selection: PurchaseReturnSourceSelection,
): PurchaseReturnSaveItem {
  const { item } = selection
  const quantity = resolvePurchaseReturnQuantity(selection)
  const weightTonOverride = resolvePurchaseReturnWeightTonOverride(selection)
  const unitPriceOverride = resolvePurchaseReturnUnitPriceOverride(selection)
  const hasOverride = hasPurchaseReturnOverride(selection)

  return {
    sourcePurchaseInboundItemId: item.sourcePurchaseInboundItemId,
    sourcePurchaseOrderItemId: item.sourcePurchaseOrderItemId ?? undefined,
    settlementMode: item.settlementMode ?? undefined,
    materialId: item.materialId ?? undefined,
    materialCode: item.materialCode,
    brand: item.brand,
    category: item.category,
    material: item.material,
    spec: item.spec,
    length: item.length ?? undefined,
    unit: item.unit,
    warehouseId: item.warehouseId ?? undefined,
    warehouseName: item.warehouseName ?? undefined,
    batchNo: item.batchNo ?? undefined,
    quantity,
    quantityUnit: item.quantityUnit ?? undefined,
    pieceWeightTon: item.pieceWeightTon,
    piecesPerBundle: item.piecesPerBundle,
    weightTon: hasOverride ? weightTonOverride : undefined,
    unitPrice: unitPriceOverride,
    amount: hasOverride ? resolvePurchaseReturnAmount(selection) : undefined,
  }
}

/**
 * 来源候选 + 勾选 → 采购退货保存请求。
 *
 * <p>抬头字段全部取自后端候选响应（同一张入库单只允许一个来源，后端已校验），
 * 前端只补退货日期、退货原因与草稿状态；明细按件数大于 0 过滤。</p>
 */
export function buildPurchaseReturnSaveRequestFromCandidates(
  candidates: PurchaseReturnCandidates,
  options: {
    returnDate: string
    selections: PurchaseReturnSourceSelection[]
    reason?: string
  },
): PurchaseReturnSaveRequest {
  const items = options.selections
    .map(toSaveItem)
    .filter((item) => item.quantity > 0)

  return {
    purchaseOrderNo: candidates.purchaseOrderNo ?? undefined,
    sourceInboundNo: candidates.purchaseInboundNo,
    supplierId: candidates.supplierId ?? undefined,
    supplierCode: candidates.supplierCode ?? undefined,
    /* 保存契约里供应商名称是必填文本（后端 `purchaseReturnSaveRequestSchema` 同口径），
       候选侧声明为可空。来源入库单必然有供应商，兜底空串只为满足类型契约。 */
    supplierName: candidates.supplierName ?? '',
    settlementCompanyId: candidates.settlementCompanyId ?? undefined,
    settlementCompanyName: candidates.settlementCompanyName ?? undefined,
    warehouseId: candidates.warehouseId ?? undefined,
    warehouseName: candidates.warehouseName ?? undefined,
    returnDate: options.returnDate,
    status: DOCUMENT_STATUS.DRAFT,
    reason: options.reason?.trim() || undefined,
    items,
  }
}
