import type { PrintActionMode } from '@/shared/schemas'

export type PendingOutputAction = PrintActionMode | 'xlsx'

/** 顶部打印版面表单承载的安全复选选项（不打印单价 / 不打印单据备注）。 */
export type PrintOptionKey = 'hideUnitPrice' | 'hideRemark'

export interface PrintJobFormValues {
  printOptions: PrintOptionKey[]
  templateId?: string
}

/** 本次打印作业弹窗内的一次实际出单记录（预览不计入）。 */
export interface PrintBatchHistoryEntry {
  batchIndex: number
  itemCount: number
  totalQuantity: number
  totalWeight?: string
  totalAmount?: string
  hideUnitPrice: boolean
}

/** 唯一口径：按模块能力解析是否启用同款合并。 */
export function resolveMergeEquivalentItems(
  value: boolean | undefined,
  mergeOptionEnabled: boolean,
): boolean {
  if (!mergeOptionEnabled) return false
  return value !== false
}

/** 拆分/分批打印的件数必须是 ≥1 的整数。 */
export function isValidSplitPieceCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

export interface PrintJobModalState {
  batchSplitEnabled: boolean
  brandOverrideEnabled: boolean
  brandOverridesByItemId: Record<string, string>
  mergeEquivalentItems: boolean
  orderedPrintItemIds: string[]
  excludedPrintItemIds: string[]
  outputPrintItemIds: string[]
  /** 逐行「本次打印件数」覆写；未记录时默认取该行剩余未打件数（或原订单件数）。 */
  batchQuantitiesByItemId: Record<string, number>
  /** 本次作业窗口内累计已打印件数（仅真实打印/下载/导出成功后累加）。 */
  printedQuantitiesByItemId: Record<string, number>
  /** 已完成的打印批次记录，用于弹窗底部留痕展示。 */
  batchHistory: PrintBatchHistoryEntry[]
  pendingOutputAction?: PendingOutputAction
}

export type PrintJobModalAction =
  | { type: 'setMergeEquivalentItems'; value: boolean }
  | { type: 'toggleBatchSplit' }
  | { type: 'toggleBrandOverride' }
  | { type: 'setBrandOverride'; itemId: string; value: string }
  | { type: 'setOrderedPrintItemIds'; itemIds: string[] }
  | { type: 'setExcludedPrintItemIds'; itemIds: string[] }
  | { type: 'setBatchItemQuantity'; itemId: string; quantity?: number }
  | {
      type: 'applyQuickBatchPlan'
      batchQuantitiesByItemId: Record<string, number>
      excludedPrintItemIds: string[]
    }
  | {
      type: 'recordBatchOutput'
      allItemIds: string[]
      batchEnabled: boolean
      historyEntry?: PrintBatchHistoryEntry
      orderQuantitiesByItemId: Record<string, number>
      printedDeltasByItemId: Record<string, number>
      printedItemIds: string[]
    }
  | {
      type: 'fillRemainingBatch'
      allItemIds: string[]
      orderQuantitiesByItemId: Record<string, number>
    }
  | { type: 'resetBatchProgress' }
  | { type: 'markPrintItemsOutput'; itemIds: string[] }
  | { type: 'setPendingOutputAction'; value?: PendingOutputAction }
  | { type: 'reset' }

export const INITIAL_PRINT_JOB_MODAL_STATE: PrintJobModalState = {
  batchSplitEnabled: false,
  brandOverrideEnabled: false,
  brandOverridesByItemId: {},
  mergeEquivalentItems: true,
  excludedPrintItemIds: [],
  orderedPrintItemIds: [],
  outputPrintItemIds: [],
  batchQuantitiesByItemId: {},
  printedQuantitiesByItemId: {},
  batchHistory: [],
}

function computeNextBatchState(
  allItemIds: readonly string[],
  orderQuantitiesByItemId: Record<string, number>,
  printedQuantitiesByItemId: Record<string, number>,
): {
  hasRemaining: boolean
  batchQuantitiesByItemId: Record<string, number>
  excludedPrintItemIds: string[]
} {
  const batchQuantitiesByItemId: Record<string, number> = {}
  const excludedPrintItemIds: string[] = []
  let hasRemaining = false

  for (const itemId of allItemIds) {
    const orderQty = orderQuantitiesByItemId[itemId] ?? 0
    const printedQty = printedQuantitiesByItemId[itemId] ?? 0
    const remaining = Math.max(0, orderQty - printedQty)
    if (remaining > 0) {
      hasRemaining = true
      batchQuantitiesByItemId[itemId] = remaining
    } else if (orderQty > 0) {
      excludedPrintItemIds.push(itemId)
    }
  }

  return { hasRemaining, batchQuantitiesByItemId, excludedPrintItemIds }
}

export function printJobModalReducer(
  state: PrintJobModalState,
  action: PrintJobModalAction,
): PrintJobModalState {
  switch (action.type) {
    case 'setMergeEquivalentItems':
      return {
        ...state,
        mergeEquivalentItems: action.value,
      }
    case 'toggleBatchSplit': {
      const nextEnabled = !state.batchSplitEnabled
      return {
        ...state,
        batchSplitEnabled: nextEnabled,
        ...(nextEnabled ? {} : { batchQuantitiesByItemId: {} }),
      }
    }
    case 'toggleBrandOverride':
      return {
        ...state,
        brandOverrideEnabled: !state.brandOverrideEnabled,
      }
    case 'setBrandOverride':
      return {
        ...state,
        brandOverridesByItemId: {
          ...state.brandOverridesByItemId,
          [action.itemId]: action.value,
        },
      }
    case 'setOrderedPrintItemIds':
      return { ...state, orderedPrintItemIds: action.itemIds }
    case 'setExcludedPrintItemIds':
      return { ...state, excludedPrintItemIds: action.itemIds }
    case 'setBatchItemQuantity': {
      const next = { ...state.batchQuantitiesByItemId }
      if (
        action.quantity === undefined ||
        !isValidSplitPieceCount(action.quantity)
      ) {
        delete next[action.itemId]
      } else {
        next[action.itemId] = action.quantity
      }
      return { ...state, batchQuantitiesByItemId: next }
    }
    case 'applyQuickBatchPlan':
      return {
        ...state,
        batchQuantitiesByItemId: action.batchQuantitiesByItemId,
        excludedPrintItemIds: action.excludedPrintItemIds,
      }
    case 'recordBatchOutput': {
      const nextPrinted = { ...state.printedQuantitiesByItemId }
      const nextOutputSet = new Set(state.outputPrintItemIds)

      if (action.batchEnabled) {
        for (const [itemId, delta] of Object.entries(
          action.printedDeltasByItemId,
        )) {
          if (delta <= 0) continue
          const orderQty = action.orderQuantitiesByItemId[itemId] ?? 0
          const updated = (nextPrinted[itemId] ?? 0) + delta
          nextPrinted[itemId] =
            orderQty > 0 ? Math.min(orderQty, updated) : updated
          if (orderQty <= 0 || nextPrinted[itemId] >= orderQty) {
            nextOutputSet.add(itemId)
          }
        }
      } else {
        for (const itemId of action.printedItemIds) {
          nextOutputSet.add(itemId)
        }
      }

      const nextHistory =
        action.batchEnabled && action.historyEntry
          ? [...state.batchHistory, action.historyEntry]
          : state.batchHistory

      if (!action.batchEnabled) {
        return {
          ...state,
          outputPrintItemIds: Array.from(nextOutputSet),
        }
      }

      const nextBatch = computeNextBatchState(
        action.allItemIds,
        action.orderQuantitiesByItemId,
        nextPrinted,
      )
      // 若本单仍有未打完的剩余件数，自动推进到下一批（已打完的行自动取消勾选、未打完的回填剩余件数）；
      // 若全部打完，则保持全选与默认件数，方便业务员随时重打第二份送货单。
      return {
        ...state,
        outputPrintItemIds: Array.from(nextOutputSet),
        printedQuantitiesByItemId: nextPrinted,
        batchHistory: nextHistory,
        batchQuantitiesByItemId: nextBatch.hasRemaining
          ? nextBatch.batchQuantitiesByItemId
          : {},
        excludedPrintItemIds: nextBatch.hasRemaining
          ? nextBatch.excludedPrintItemIds
          : [],
      }
    }
    case 'fillRemainingBatch': {
      const nextBatch = computeNextBatchState(
        action.allItemIds,
        action.orderQuantitiesByItemId,
        state.printedQuantitiesByItemId,
      )
      if (!nextBatch.hasRemaining) {
        return {
          ...state,
          batchQuantitiesByItemId: {},
          excludedPrintItemIds: [],
        }
      }
      return {
        ...state,
        batchQuantitiesByItemId: nextBatch.batchQuantitiesByItemId,
        excludedPrintItemIds: nextBatch.excludedPrintItemIds,
      }
    }
    case 'resetBatchProgress':
      return {
        ...state,
        batchQuantitiesByItemId: {},
        printedQuantitiesByItemId: {},
        excludedPrintItemIds: [],
        outputPrintItemIds: [],
        batchHistory: [],
      }
    case 'markPrintItemsOutput':
      return {
        ...state,
        outputPrintItemIds: Array.from(
          new Set([...state.outputPrintItemIds, ...action.itemIds]),
        ),
      }
    case 'setPendingOutputAction':
      return { ...state, pendingOutputAction: action.value }
    case 'reset':
      return INITIAL_PRINT_JOB_MODAL_STATE
  }
}
