import type { DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { message } from '@/utils/antd-app'
import {
  type CrossGroupBlockInfo,
  GROUP_DRAG_TYPE,
  groupDragId,
  groupIdFromDragId,
  type PickupListRow,
  reorderGroupedItems,
  reorderGroups,
  resolveCrossGroupBlock,
  resolveWarehouseLabel,
} from './pickup-list-draft'
import { buildPickupListDragAccessibility } from './pickup-list-drag-a11y'
import type { ActivePickupDrag } from './pickup-list-drag-overlay'
import type { PickupMoveGroupTarget } from './pickup-list-items-table'
import type { PickupListDraftController } from './use-pickup-list-draft'

export interface PickupDropHoverFeedback {
  targetGroupId: string
  status: 'allowed' | 'blocked'
  hint: string
}

/**
 * 提货清单拖拽与分组移动控制器：收拢传感器、读屏播报、跨组锁定阻断反馈、
 * 浮层状态与右键「移至分组」，让浮层组件专注布局编排。
 */
export function usePickupListDrag(draft: PickupListDraftController) {
  const { t } = useTranslation()
  /** 当前正在拖拽的对象（用于渲染不受表格滚动裁切的 DragOverlay 浮层）。 */
  const [activeDrag, setActiveDrag] = useState<ActivePickupDrag | null>(null)
  /** 跨组拖拽经过某分组时的实时视觉反馈（允许移入 / 锁定阻断）。 */
  const [hoverFeedback, setHoverFeedback] =
    useState<PickupDropHoverFeedback | null>(null)

  /** 预索引分组与行实例，避免在拖拽回调、浮层渲染与右键菜单构建中嵌套线性查找。 */
  const groupLookups = useMemo(() => {
    const groups = draft.activeDraft.groups
    const groupIndexById = new Map<string, number>()
    const groupIdByRowId = new Map<string, string>()
    const rowById = new Map<string, PickupListRow>()
    const lockedGroupIds = new Set<string>()
    const allTargets: PickupMoveGroupTarget[] = []
    const unassignedLabel = t('modules.purchasePickupList.unassignedWarehouse')

    groups.forEach((group, index) => {
      groupIndexById.set(group.id, index)
      if (group.locked) lockedGroupIds.add(group.id)
      const rows = draft.groupedRows.get(group.id) ?? []
      for (const row of rows) {
        groupIdByRowId.set(row.rowId, group.id)
        rowById.set(row.rowId, row)
      }
      allTargets.push({
        id: group.id,
        index,
        locked: group.locked,
        warehouseLabel: resolveWarehouseLabel(
          rows.map((row) => row.item),
          unassignedLabel,
        ),
      })
    })
    return {
      groupIndexById,
      groupIdByRowId,
      rowById,
      lockedGroupIds,
      allTargets,
    }
  }, [draft.activeDraft.groups, draft.groupedRows, t])

  const formatCrossGroupBlockMessage = (block: CrossGroupBlockInfo) =>
    block.reason === 'source-locked'
      ? t('modules.purchasePickupList.crossGroupBlockedSourceLocked', {
          index: block.sourceGroupIndex + 1,
        })
      : t('modules.purchasePickupList.crossGroupBlockedTargetLocked', {
          index: block.targetGroupIndex + 1,
        })

  /** 右键「移至分组」：与跨组拖拽共用同一锁定阻断判定，并给出清晰反馈。 */
  const moveRowToGroup = (row: PickupListRow, targetGroupId: string) => {
    const block = resolveCrossGroupBlock(
      draft.activeDraft.groups,
      row.rowId,
      groupDragId(targetGroupId),
    )
    if (block) {
      message.warning(formatCrossGroupBlockMessage(block))
      return
    }
    const targetIndex = groupLookups.groupIndexById.get(targetGroupId)
    if (targetIndex === undefined) return
    draft.moveRowToGroup(row.rowId, targetGroupId)
    message.success(
      t('modules.purchasePickupList.movedRowToGroup', {
        index: targetIndex + 1,
      }),
    )
  }

  /**
   * 上移/下移一行: 与拖动共用 reorderGroupedItems, 因此跨分组/锁定分组的规则完全一致,
   * 不会出现"菜单能移、拖动不能移"的口径漂移。
   */
  const moveRow = (row: PickupListRow, direction: 'up' | 'down') => {
    const rowId = row.rowId
    draft.updateDraft((current) => {
      const group = current.groups.find((item) => item.itemIds.includes(rowId))
      if (!group) return current
      const index = group.itemIds.indexOf(rowId)
      const targetId = group.itemIds[direction === 'up' ? index - 1 : index + 1]
      if (!targetId) return current
      const groups = reorderGroupedItems(current.groups, rowId, targetId)
      return groups === current.groups ? current : { ...current, groups }
    })
  }

  /** 上移/下移一个分组(与分组拖动共用 reorderGroups)。 */
  const moveGroup = (groupId: string, direction: 'up' | 'down') => {
    draft.updateDraft((current) => {
      const index = current.groups.findIndex((item) => item.id === groupId)
      const target = current.groups[direction === 'up' ? index - 1 : index + 1]
      if (index < 0 || !target) return current
      const groups = reorderGroups(
        current.groups,
        groupDragId(groupId),
        groupDragId(target.id),
      )
      return groups === current.groups ? current : { ...current, groups }
    })
  }

  const dragAccessibility = useMemo(
    () =>
      buildPickupListDragAccessibility({
        groupIds: draft.activeDraft.groups.map((group) => group.id),
        rows: draft.activeDraft.groups.flatMap(
          (group) => draft.groupedRows.get(group.id) ?? [],
        ),
        lockedGroupIds: groupLookups.lockedGroupIds,
        groupIdByRowId: groupLookups.groupIdByRowId,
        t,
      }),
    [
      draft.activeDraft.groups,
      draft.groupedRows,
      groupLookups.groupIdByRowId,
      groupLookups.lockedGroupIds,
      t,
    ],
  )

  const onDragStart = ({ active }: DragStartEvent) => {
    setHoverFeedback(null)
    if (active.data.current?.type === GROUP_DRAG_TYPE) {
      const groupId = groupIdFromDragId(String(active.id))
      if (groupId) setActiveDrag({ kind: 'group', groupId })
      return
    }
    const rowId = String(active.id)
    setActiveDrag({
      kind: 'item',
      rowId,
      originGroupId: groupLookups.groupIdByRowId.get(rowId),
    })
  }

  const onDragCancel = () => {
    setActiveDrag(null)
    setHoverFeedback(null)
  }

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (
      !over ||
      active.id === over.id ||
      active.data.current?.type === GROUP_DRAG_TYPE
    ) {
      setHoverFeedback(null)
      return
    }
    const activeId = String(active.id)
    const overId = String(over.id)
    const block = resolveCrossGroupBlock(
      draft.activeDraft.groups,
      activeId,
      overId,
    )
    if (block) {
      setHoverFeedback({
        targetGroupId: block.targetGroupId,
        status: 'blocked',
        hint: formatCrossGroupBlockMessage(block),
      })
      return
    }
    const sourceGroupId = groupLookups.groupIdByRowId.get(activeId)
    const targetGroupId =
      groupIdFromDragId(overId) ?? groupLookups.groupIdByRowId.get(overId)
    const originGroupId =
      activeDrag?.kind === 'item' ? activeDrag.originGroupId : undefined
    if (sourceGroupId && targetGroupId && sourceGroupId !== targetGroupId) {
      draft.handleDragOver(activeId, overId)
    }
    if (targetGroupId && originGroupId && targetGroupId !== originGroupId) {
      const targetIndex = groupLookups.groupIndexById.get(targetGroupId)
      setHoverFeedback(
        targetIndex !== undefined
          ? {
              targetGroupId,
              status: 'allowed',
              hint: t('modules.purchasePickupList.crossGroupDropAllowedHint', {
                index: targetIndex + 1,
              }),
            }
          : null,
      )
      return
    }
    setHoverFeedback(null)
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveDrag(null)
    setHoverFeedback(null)
    if (!over || active.id === over.id) return
    const activeId = String(active.id)
    const overId = String(over.id)
    const isGroupDrag = active.data.current?.type === GROUP_DRAG_TYPE
    if (!isGroupDrag) {
      const block = resolveCrossGroupBlock(
        draft.activeDraft.groups,
        activeId,
        overId,
      )
      if (block) {
        message.warning(formatCrossGroupBlockMessage(block))
        return
      }
    }
    draft.handleDragEnd(activeId, overId, isGroupDrag)
  }

  return {
    activeDrag,
    hoverFeedback,
    groupLookups,
    dragAccessibility,
    moveRow,
    moveGroup,
    moveRowToGroup,
    onDragStart,
    onDragOver,
    onDragEnd,
    onDragCancel,
  }
}
