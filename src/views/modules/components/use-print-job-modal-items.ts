import type { DragEndEvent } from '@dnd-kit/core'
import { useMemo } from 'react'
import type { PrintRecordItem } from '@/api/system/print-template'
import {
  computeQuickBatchQuantities,
  parsePrintItemQuantity,
  type QuickBatchStrategy,
  scalePrintItemForBatch,
} from '@/views/modules/components/print-item-split'
import type { PrintJobModalAction } from '@/views/modules/components/print-job-modal-state'
import {
  buildPrintItemMergeGroups,
  reorderPrintItemIds,
} from '@/views/modules/components/print-job-modal-utils'
import { usePrintJobItems } from '@/views/modules/use-print-job-items'

/**
 * 打印作业弹窗的明细派生状态：行序 / 选中集 / 分批本次件数 / 合并分组 / 拖拽。
 */

export type PrintJobModalDispatch = React.Dispatch<PrintJobModalAction>

/** 用户拖拽后的行序可能与最新明细不同步: 先按现有明细过滤, 再补上新出现的行。 */
function normalizePrintItemOrder(
  currentOrder: string[],
  printItems: PrintRecordItem[],
) {
  const itemIds = printItems.map((item) => item.id)
  const itemIdSet = new Set(itemIds)
  const result: string[] = []
  for (const itemId of currentOrder) {
    if (itemIdSet.has(itemId)) {
      result.push(itemId)
    }
  }
  const existing = new Set(result)
  for (const itemId of itemIds) {
    if (!existing.has(itemId)) {
      result.push(itemId)
    }
  }
  return result
}

interface Options {
  batchEnabled: boolean
  batchQuantitiesByItemId: Record<string, number>
  brandOverrideEnabled: boolean
  brandOverridesByItemId: Record<string, string>
  dispatch: PrintJobModalDispatch
  excludedPrintItemIds: string[]
  itemSelectionAvailable: boolean
  mergeEquivalentItems: boolean
  /** 模块布局 options.merge：只有声明该选项的模块才显示/启用同款合并。 */
  mergeOptionEnabled: boolean
  orderedPrintItemIds: string[]
  outputPrintItemIds: string[]
  printItems: PrintRecordItem[]
  printedQuantitiesByItemId: Record<string, number>
}

export function usePrintJobModalItems({
  batchEnabled,
  batchQuantitiesByItemId,
  brandOverrideEnabled,
  brandOverridesByItemId,
  dispatch,
  excludedPrintItemIds,
  itemSelectionAvailable,
  mergeEquivalentItems,
  mergeOptionEnabled,
  orderedPrintItemIds,
  outputPrintItemIds,
  printItems,
  printedQuantitiesByItemId,
}: Options) {
  const showMergeGroup = mergeOptionEnabled && mergeEquivalentItems
  const {
    effectiveOrderedPrintItemIds,
    mergeMarkersByItemId,
    orderedPrintItems,
    outputPrintItemIdSet,
    selectedPrintItems,
  } = usePrintJobItems({
    printItems,
    orderedPrintItemIds,
    excludedPrintItemIds,
    outputPrintItemIds,
    itemSelectionEnabled: itemSelectionAvailable,
    brandOverrideEnabled,
    brandOverridesByItemId,
    showMergeGroup,
  })

  const orderQuantitiesByItemId = useMemo(() => {
    const map: Record<string, number> = {}
    for (const item of orderedPrintItems) {
      const qty = parsePrintItemQuantity(item.quantity)
      if (qty !== null) map[item.id] = qty
    }
    return map
  }, [orderedPrintItems])

  const remainingQuantitiesByItemId = useMemo(() => {
    const map: Record<string, number> = {}
    for (const item of orderedPrintItems) {
      const orderQty = orderQuantitiesByItemId[item.id] ?? 0
      const printed = Math.max(0, printedQuantitiesByItemId[item.id] ?? 0)
      map[item.id] = Math.max(0, orderQty - printed)
    }
    return map
  }, [orderQuantitiesByItemId, orderedPrintItems, printedQuantitiesByItemId])

  const effectiveBatchQuantitiesByItemId = useMemo(() => {
    const map: Record<string, number> = {}
    for (const item of orderedPrintItems) {
      const orderQty = orderQuantitiesByItemId[item.id] ?? 0
      if (orderQty <= 0) continue
      const remaining = remainingQuantitiesByItemId[item.id] ?? orderQty
      const explicit = batchQuantitiesByItemId[item.id]
      if (
        explicit !== undefined &&
        Number.isInteger(explicit) &&
        explicit >= 1
      ) {
        map[item.id] = Math.min(orderQty, explicit)
      } else {
        map[item.id] = remaining > 0 ? remaining : orderQty
      }
    }
    return map
  }, [
    batchQuantitiesByItemId,
    orderQuantitiesByItemId,
    orderedPrintItems,
    remainingQuantitiesByItemId,
  ])

  const selectedItemIdSet = useMemo(
    () => new Set(selectedPrintItems.map((item) => item.id)),
    [selectedPrintItems],
  )

  // 仅向后端传递严格小于原订单件数的覆写条目，保持整行原量零漂移。
  const itemQuantitiesByItemId = useMemo(() => {
    const overrides: Record<string, number> = {}
    if (!batchEnabled) return overrides
    for (const item of selectedPrintItems) {
      const orderQty = orderQuantitiesByItemId[item.id] ?? 0
      const batchQty = effectiveBatchQuantitiesByItemId[item.id] ?? orderQty
      if (orderQty > 0 && batchQty >= 1 && batchQty < orderQty) {
        overrides[item.id] = batchQty
      }
    }
    return overrides
  }, [
    batchEnabled,
    effectiveBatchQuantitiesByItemId,
    orderQuantitiesByItemId,
    selectedPrintItems,
  ])

  const printedDeltasByItemId = useMemo(() => {
    const deltas: Record<string, number> = {}
    if (!batchEnabled) return deltas
    for (const item of selectedPrintItems) {
      const qty = effectiveBatchQuantitiesByItemId[item.id] ?? 0
      if (qty > 0) deltas[item.id] = qty
    }
    return deltas
  }, [batchEnabled, effectiveBatchQuantitiesByItemId, selectedPrintItems])

  const scaledOrderedPrintItems = useMemo(() => {
    if (!batchEnabled) return orderedPrintItems
    return orderedPrintItems.map((item) => {
      if (!selectedItemIdSet.has(item.id)) {
        return scalePrintItemForBatch(item, 0)
      }
      const batchQty = effectiveBatchQuantitiesByItemId[item.id]
      return batchQty === undefined
        ? item
        : scalePrintItemForBatch(item, batchQty)
    })
  }, [
    batchEnabled,
    effectiveBatchQuantitiesByItemId,
    orderedPrintItems,
    selectedItemIdSet,
  ])

  const scaledSelectedPrintItems = useMemo(() => {
    if (!batchEnabled) return selectedPrintItems
    return selectedPrintItems.map((item) => {
      const batchQty = effectiveBatchQuantitiesByItemId[item.id]
      return batchQty === undefined
        ? item
        : scalePrintItemForBatch(item, batchQty)
    })
  }, [batchEnabled, effectiveBatchQuantitiesByItemId, selectedPrintItems])

  const mergeGroups = useMemo(() => {
    if (!showMergeGroup) return []
    return buildPrintItemMergeGroups(
      selectedPrintItems,
      brandOverrideEnabled ? brandOverridesByItemId : {},
    )
  }, [
    brandOverrideEnabled,
    brandOverridesByItemId,
    selectedPrintItems,
    showMergeGroup,
  ])

  const orderTotalQuantity = useMemo(
    () =>
      orderedPrintItems.reduce(
        (sum, item) => sum + (orderQuantitiesByItemId[item.id] ?? 0),
        0,
      ),
    [orderQuantitiesByItemId, orderedPrintItems],
  )

  const batchTotalQuantity = useMemo(
    () =>
      selectedPrintItems.reduce(
        (sum, item) => sum + (effectiveBatchQuantitiesByItemId[item.id] ?? 0),
        0,
      ),
    [effectiveBatchQuantitiesByItemId, selectedPrintItems],
  )

  const printedTotalQuantity = useMemo(
    () =>
      orderedPrintItems.reduce(
        (sum, item) =>
          sum + Math.max(0, printedQuantitiesByItemId[item.id] ?? 0),
        0,
      ),
    [orderedPrintItems, printedQuantitiesByItemId],
  )

  const remainingTotalQuantity = useMemo(
    () =>
      orderedPrintItems.reduce(
        (sum, item) => sum + (remainingQuantitiesByItemId[item.id] ?? 0),
        0,
      ),
    [orderedPrintItems, remainingQuantitiesByItemId],
  )

  const handleSetBatchQuantity = (itemId: string, quantity?: number) => {
    const orderQty = orderQuantitiesByItemId[itemId] ?? 0
    if (quantity === undefined) {
      dispatch({ type: 'setBatchItemQuantity', itemId, quantity: undefined })
      return
    }
    const clamped =
      orderQty > 0
        ? Math.min(orderQty, Math.max(1, quantity))
        : Math.max(1, quantity)
    dispatch({ type: 'setBatchItemQuantity', itemId, quantity: clamped })
  }

  const handleApplyQuickBatch = (strategy: QuickBatchStrategy) => {
    const plan = computeQuickBatchQuantities({
      items: orderedPrintItems,
      selectedItemIds: selectedPrintItems.map((item) => item.id),
      printedQuantitiesByItemId,
      mergeGroups,
      strategy,
    })
    dispatch({
      type: 'applyQuickBatchPlan',
      batchQuantitiesByItemId: plan.batchQuantitiesByItemId,
      excludedPrintItemIds: plan.excludedPrintItemIds,
    })
  }

  const handleFillRemainingBatch = () => {
    dispatch({
      type: 'fillRemainingBatch',
      allItemIds: effectiveOrderedPrintItemIds,
      orderQuantitiesByItemId,
    })
  }

  const handleResetBatchProgress = () => {
    dispatch({ type: 'resetBatchProgress' })
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) {
      return
    }
    dispatch({
      type: 'setOrderedPrintItemIds',
      itemIds: reorderPrintItemIds(
        normalizePrintItemOrder(orderedPrintItemIds, printItems),
        String(active.id),
        String(over.id),
      ),
    })
  }

  return {
    batchEnabled,
    batchTotalQuantity,
    effectiveBatchQuantitiesByItemId,
    handleApplyQuickBatch,
    handleDragEnd,
    handleFillRemainingBatch,
    handleResetBatchProgress,
    handleSetBatchQuantity,
    hasPartialBatchSelection:
      batchEnabled &&
      (excludedPrintItemIds.length > 0 ||
        Object.keys(itemQuantitiesByItemId).length > 0),
    hasPrintedProgress: batchEnabled && printedTotalQuantity > 0,
    itemQuantitiesByItemId,
    mergeMarkersByItemId,
    orderQuantitiesByItemId,
    orderTotalQuantity,
    orderedPrintItemIds: effectiveOrderedPrintItemIds,
    orderedPrintItems,
    outputPrintItemIdSet,
    printedDeltasByItemId,
    printedQuantitiesByItemId,
    printedTotalQuantity,
    remainingQuantitiesByItemId,
    remainingTotalQuantity,
    scaledOrderedPrintItems,
    scaledSelectedPrintItems,
    selectedPrintItems,
    showMergeGroup,
  }
}

export type PrintJobItemsState = ReturnType<typeof usePrintJobModalItems>
