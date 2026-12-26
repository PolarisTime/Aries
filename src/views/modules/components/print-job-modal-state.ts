import type { PrintActionMode } from '@/shared/schemas'

export type PendingOutputAction = PrintActionMode | 'xlsx'

/** 参数配置表单承载的独立勾选打印选项。 */
export type PrintOptionKey =
  'hideUnitPrice' | 'hideRemark' | 'enableBrandOverride' | 'enableItemSelection'

/**
 * 明细排版方式（合并了原「同款合并」与「拆分打印」两个独立复选框）：
 * - `merge`：同款合并（默认，品牌+类别+材质+规格+定尺相同的明细合并成一行）；
 * - `detail`：逐行明细（按原明细逐行打印，既不合并也不拆分）；
 * - `split`：拆分打印（按每份件数把勾选明细拆成多行打印）。
 */
export type PrintItemGroupingMode = 'merge' | 'detail' | 'split'

export interface PrintJobFormValues {
  /** 明细排版方式（同款合并 / 逐行明细 / 拆分打印）。 */
  itemGroupingMode?: PrintItemGroupingMode
  printOptions: PrintOptionKey[]
  templateId?: string
  splitPieceCount?: number
}

/** 唯一口径：按模块能力解析明细排版方式对应的合并与拆分开关。 */
export function resolvePrintItemGrouping(
  mode: PrintItemGroupingMode | undefined,
  options: { merge: boolean; split: boolean },
): {
  mode: PrintItemGroupingMode
  defaultMode: PrintItemGroupingMode
  mergeEquivalentItems: boolean
  splitPrintEnabled: boolean
} {
  const defaultMode: PrintItemGroupingMode = options.merge ? 'merge' : 'detail'
  const effective: PrintItemGroupingMode =
    mode === 'merge' && !options.merge
      ? defaultMode
      : mode === 'split' && !options.split
        ? defaultMode
        : (mode ?? defaultMode)
  return {
    mode: effective,
    defaultMode,
    mergeEquivalentItems: options.merge && effective === 'merge',
    splitPrintEnabled: options.split && effective === 'split',
  }
}

/** 拆分打印的每份件数必须是 ≥1 的整数。 */
export function isValidSplitPieceCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

/**
 * 仅当处于「拆分打印」模式且件数为有效正整数时返回该件数，
 * 其余情况返回 undefined，避免把空值或非法值传给后端。
 */
export function resolveSplitPieceCount(
  splitEnabled: boolean,
  value: unknown,
): number | undefined {
  return splitEnabled && isValidSplitPieceCount(value) ? value : undefined
}

export interface PrintJobModalState {
  brandOverridesByItemId: Record<string, string>
  orderedPrintItemIds: string[]
  excludedPrintItemIds: string[]
  outputPrintItemIds: string[]
  splitItemIds: string[]
  pendingOutputAction?: PendingOutputAction
}

export type PrintJobModalAction =
  | { type: 'setBrandOverride'; itemId: string; value: string }
  | { type: 'setOrderedPrintItemIds'; itemIds: string[] }
  | { type: 'setExcludedPrintItemIds'; itemIds: string[] }
  | { type: 'setSplitItemIds'; itemIds: string[] }
  | { type: 'markPrintItemsOutput'; itemIds: string[] }
  | { type: 'setPendingOutputAction'; value?: PendingOutputAction }
  | { type: 'reset' }

export const INITIAL_PRINT_JOB_MODAL_STATE: PrintJobModalState = {
  brandOverridesByItemId: {},
  excludedPrintItemIds: [],
  orderedPrintItemIds: [],
  outputPrintItemIds: [],
  splitItemIds: [],
}

export function printJobModalReducer(
  state: PrintJobModalState,
  action: PrintJobModalAction,
): PrintJobModalState {
  switch (action.type) {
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
    case 'setSplitItemIds':
      return { ...state, splitItemIds: action.itemIds }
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
