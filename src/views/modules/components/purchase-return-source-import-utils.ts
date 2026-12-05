import {
  isPurchaseReturnWeightOverridable,
  type PurchaseReturnSourceSelection,
  resolvePurchaseReturnAmount,
  resolvePurchaseReturnQuantity,
  resolvePurchaseReturnUnitPrice,
  resolvePurchaseReturnWeightTon,
} from '@/config/business-pages/operations/purchase-return-rules'
import type { PurchaseReturnCandidateItem } from '@/shared/schemas/module-record'

/**
 * 采购退货来源导入的勾选/数量本地草稿。
 *
 * <p>三项手工输入各自一张表：本次退货件数、实退磅重（仅过磅行）、退货单价。
 * 吨位与金额**不落草稿**：它们由 `purchase-return-rules` 的口径函数按上述输入实时算出，
 * 表格显示、越界判定与保存载荷共用同一份结果，避免「显示一个数、保存另一个数」。</p>
 */
export interface PurchaseReturnSelectionState {
  selectedIds: string[]
  quantityById: Record<string, number>
  /** 实退磅重（仅过磅行有意义；未改过的行不落键，口径函数按可退比例算）。 */
  weightTonById: Record<string, number>
  /** 退货单价（未改过的行不落键，口径函数取来源单价）。 */
  unitPriceById: Record<string, number>
}

/**
 * 草稿 + 它所基于的候选数据对象。
 *
 * <p>候选一变（重新拉取或换入库单）草稿即作废，界面自动回退到默认值。
 * 用对象标识而不是「某处记得清空」来失效，避免漏清导致串单。</p>
 */
export interface PurchaseReturnSelectionDraft
  extends PurchaseReturnSelectionState {
  source: unknown
}

/** 草稿是否仍基于当前候选数据。 */
export function isSelectionDraftForSource<
  D extends PurchaseReturnSelectionDraft,
>(draft: D | null, source: unknown): draft is D {
  return draft !== null && draft.source === source
}

/** 默认勾选：全部可退行勾选，件数取该行可退件数（即「整单退完」）。 */
export function buildDefaultPurchaseReturnSelection(
  items: PurchaseReturnCandidateItem[],
): PurchaseReturnSelectionState {
  return {
    selectedIds: items.map((item) => item.sourcePurchaseInboundItemId),
    quantityById: Object.fromEntries(
      items.map((item) => [
        item.sourcePurchaseInboundItemId,
        item.returnableQuantity,
      ]),
    ),
    weightTonById: {},
    unitPriceById: {},
  }
}

/** 由本地草稿组装成口径函数的入参（行级）。 */
export function toPurchaseReturnSourceSelection(
  item: PurchaseReturnCandidateItem,
  state: PurchaseReturnSelectionState,
): PurchaseReturnSourceSelection {
  const itemId = item.sourcePurchaseInboundItemId
  return {
    item,
    quantity: state.quantityById[itemId] ?? 0,
    actualWeightTon: state.weightTonById[itemId],
    unitPrice: state.unitPriceById[itemId],
  }
}

/** 行级吨位（**口径函数的薄封装**，表格与提交共用）。 */
export function resolveRowWeightTon(
  item: PurchaseReturnCandidateItem,
  state: PurchaseReturnSelectionState,
): number | undefined {
  return resolvePurchaseReturnWeightTon(
    toPurchaseReturnSourceSelection(item, state),
  )
}

/** 行级金额（**口径函数的薄封装**，表格与提交共用）。 */
export function resolveRowAmount(
  item: PurchaseReturnCandidateItem,
  state: PurchaseReturnSelectionState,
): number | undefined {
  return resolvePurchaseReturnAmount(
    toPurchaseReturnSourceSelection(item, state),
  )
}

/**
 * 件数越界判定：负数、超过该行可退件数或非法数都算越界；
 * 未填写（undefined）不算越界 —— 那是「必须大于 0」的提交校验负责的事。
 *
 * <p>抽成纯函数：确认按钮的可用性与行内报错必须共用同一口径，
 * 否则会出现「行内没报错但确认按钮点不动」这类自相矛盾的界面。</p>
 */
export function isQuantityOutOfRange(
  item: PurchaseReturnCandidateItem,
  state: PurchaseReturnSelectionState,
): boolean {
  const value = state.quantityById[item.sourcePurchaseInboundItemId]
  if (value === undefined) return false
  if (!Number.isFinite(value) || value < 0) return true
  return value > item.returnableQuantity
}

/**
 * 写入或**真正删除**一条「按行 id 索引的覆盖值」。
 *
 * <p>P1-4 修复点：此前写的是 `{ ...prev, ...(value === null ? {} : { [id]: value }) }`
 * —— 清空时展开的是空对象，旧键原样留着，界面看着清空了、口径函数仍读到旧磅重/旧单价。
 * 这里显式 `delete`，保证「清空」= 回到默认口径（比例吨位 / 来源单价）。</p>
 */
export function withRowOverride(
  overrides: Record<string, number>,
  itemId: string,
  value: number | null,
): Record<string, number> {
  const next = { ...overrides }
  if (value === null) {
    delete next[itemId]
    return next
  }
  next[itemId] = value
  return next
}

/** 实退磅重越界判定：负数、非数值或超过剩余可退吨位都算越界。 */
export function isWeightTonOutOfRange(
  item: PurchaseReturnCandidateItem,
  state: PurchaseReturnSelectionState,
): boolean {
  const value = state.weightTonById[item.sourcePurchaseInboundItemId]
  if (value === undefined) return false
  if (!isPurchaseReturnWeightOverridable(item)) return false
  if (!Number.isFinite(value) || value < 0) return true
  return value > item.remainingWeightTon
}

/** 退货单价越界判定：负数或非数值算越界（上限由后端按剩余金额校验）。 */
export function isUnitPriceOutOfRange(
  item: PurchaseReturnCandidateItem,
  state: PurchaseReturnSelectionState,
): boolean {
  const value = state.unitPriceById[item.sourcePurchaseInboundItemId]
  if (value === undefined) return false
  return !Number.isFinite(value) || value < 0
}

/** 是否存在任一行越界（确认按钮要因此禁用）。 */
export function hasInvalidSelectionRows(
  items: PurchaseReturnCandidateItem[],
  state: PurchaseReturnSelectionState,
): boolean {
  return items.some(
    (item) =>
      isQuantityOutOfRange(item, state) ||
      isWeightTonOutOfRange(item, state) ||
      isUnitPriceOutOfRange(item, state),
  )
}

/**
 * 组装提交用的行级入参：只取「已勾选且本次件数大于 0」的行。
 *
 * <p>返回给 `buildPurchaseReturnSaveRequestFromCandidates`，由口径函数统一算吨位/金额，
 * 组件不再参与任何数值计算。</p>
 */
export function buildSelectedRows(
  items: PurchaseReturnCandidateItem[],
  state: PurchaseReturnSelectionState,
): PurchaseReturnSourceSelection[] {
  const selectedIdSet = new Set(state.selectedIds)
  return items
    .filter(
      (item) =>
        selectedIdSet.has(item.sourcePurchaseInboundItemId) &&
        resolvePurchaseReturnQuantity(
          toPurchaseReturnSourceSelection(item, state),
        ) > 0,
    )
    .map((item) => toPurchaseReturnSourceSelection(item, state))
}

/** 行内显示的单价（口径函数出口，未改动时即来源单价）。 */
export function resolveRowUnitPrice(
  item: PurchaseReturnCandidateItem,
  state: PurchaseReturnSelectionState,
): number {
  return resolvePurchaseReturnUnitPrice(
    toPurchaseReturnSourceSelection(item, state),
  )
}
