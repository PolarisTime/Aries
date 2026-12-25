import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { useQuery } from '@tanstack/react-query'
import type { TableProps } from 'antd'
import { Alert, Button, Spin } from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchPurchaseOrderPickupList } from '@/api/purchase/purchase-order-pickup-list'
import { ResizableHeaderCell } from '@/components/table/ResizableHeaderCell'
import { rowDragKeyboardCodes } from '@/components/table/row-drag'
import { rowDragActivationConstraint } from '@/components/table/row-drag/row-drag-config'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useColumnResizing } from '@/hooks/useColumnResizing'
import { useColumnSettingsSupport } from '@/hooks/useColumnSettingsSupport'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import type { EntityId } from '@/types/entity-id'
import { formatWeight } from '@/utils/formatters'
import { WorkspaceOverlay } from '@/views/modules/components/WorkspaceOverlay'
import { PickupSplitModal } from './purchase-order-pickup-list/PickupSplitModal'
import { usePickupListColumns } from './purchase-order-pickup-list/pickup-list-columns'
import {
  groupDragId,
  type PickupListRow,
  pickupListCollisionDetection,
} from './purchase-order-pickup-list/pickup-list-draft'
import { PickupDragOverlayCard } from './purchase-order-pickup-list/pickup-list-drag-overlay'
import { PickupDraftGroupSection } from './purchase-order-pickup-list/pickup-list-drag-rows'
import { SortableRow } from './purchase-order-pickup-list/pickup-list-sortable'
import { PickupListSummary } from './purchase-order-pickup-list/pickup-list-summary'
import { usePickupListDraft } from './purchase-order-pickup-list/use-pickup-list-draft'
import { usePickupListDrag } from './purchase-order-pickup-list/use-pickup-list-drag'
import '@/styles/purchase-pickup-list.css'

interface Props {
  open: boolean
  orderIds: EntityId[]
  onClose: () => void
}

export function PurchaseOrderPickupListOverlay({
  open,
  orderIds,
  onClose,
}: Props) {
  const { t } = useTranslation()
  /** 待拆分行(undefined 表示拆分弹窗未打开)。 */
  const [splitRowId, setSplitRowId] = useState<string | undefined>(undefined)
  const { data, error, isError, isFetching, isPending, refetch } = useQuery({
    queryKey: QUERY_KEYS.purchaseOrderPickupList(orderIds),
    queryFn: ({ signal }) => fetchPurchaseOrderPickupList(orderIds, signal),
    enabled: open,
    staleTime: 0,
  })
  const draft = usePickupListDraft(data, orderIds)
  const drag = usePickupListDrag(draft)
  const { sentinelId, handleRequestClose } = useOverlayUnsavedGuard({
    open,
    dirty: draft.hasCustomDraft,
    saving: false,
    moduleKey: 'purchase-order:pickup-list',
    mode: 'edit',
    onClose,
  })
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: rowDragActivationConstraint(),
    }),
    useSensor(KeyboardSensor, {
      keyboardCodes: rowDragKeyboardCodes(),
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const columns = usePickupListColumns()
  const {
    columnSizes,
    handleColumnResizePreview,
    handleColumnResizeCommit,
    handleColumnResizeReset,
  } = useColumnSettingsSupport(
    'purchase-order:pickup-list',
    undefined,
    columns.length,
  )
  // dnd-kit 行拖拽与列宽把手并存：合并 body.row 与 header.cell
  const resizableComponents = useMemo<TableProps<PickupListRow>['components']>(
    () => ({
      body: { row: SortableRow },
      header: { cell: ResizableHeaderCell },
    }),
    [],
  )
  const { columns: resizableColumns } = useColumnResizing<PickupListRow>({
    columns,
    columnSizes,
    onResizePreview: handleColumnResizePreview,
    onResizeCommit: handleColumnResizeCommit,
    onResizeReset: handleColumnResizeReset,
    isResizable: (column) => column.key !== 'drag',
  })

  const summaryItems: Array<[string, string | number]> = data
    ? [
        [t('modules.purchasePickupList.orderCount'), data.orderCount],
        [t('modules.purchasePickupList.supplierCount'), data.supplierCount],
        [t('modules.purchasePickupList.itemCount'), draft.defaultItems.length],
        [t('modules.purchasePickupList.totalQuantity'), draft.totals.quantity],
        [
          t('modules.purchasePickupList.totalWeight'),
          formatWeight(draft.totals.weightTon),
        ],
      ]
    : []
  const errorMessage =
    error instanceof Error
      ? error.message
      : t('modules.purchasePickupList.loadFailed')

  return (
    <WorkspaceOverlay
      title={t('modules.purchasePickupList.title', { count: orderIds.length })}
      open={open}
      onClose={handleRequestClose}
      width="min(1440px, calc(100vw - 32px))"
    >
      {open ? <span id={sentinelId} hidden aria-hidden="true" /> : null}
      <Spin spinning={isPending || isFetching}>
        <div className="purchase-pickup-list-content">
          {isError ? (
            <Alert
              action={
                <Button size="small" onClick={() => void refetch()}>
                  {t('errorBoundary.retry')}
                </Button>
              }
              title={errorMessage}
              showIcon
              type="error"
            />
          ) : null}
          {data ? (
            <>
              <PickupListSummary
                canGroup={draft.defaultItems.length > 0}
                canRestore={draft.hasCustomDraft}
                summaryItems={summaryItems}
                onAddGroup={draft.addGroup}
                onClose={handleRequestClose}
                onGroupByWarehouse={draft.groupByWarehouse}
                onRestore={draft.resetDraft}
              />
              {data.warnings.length ? (
                <Alert
                  title={data.warnings.join('；')}
                  showIcon
                  type="warning"
                />
              ) : null}
              <DndContext
                accessibility={drag.dragAccessibility}
                sensors={sensors}
                collisionDetection={pickupListCollisionDetection}
                onDragCancel={drag.onDragCancel}
                onDragEnd={drag.onDragEnd}
                onDragOver={drag.onDragOver}
                onDragStart={drag.onDragStart}
              >
                <SortableContext
                  items={draft.activeDraft.groups.map((group) =>
                    groupDragId(group.id),
                  )}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="purchase-pickup-list-groups">
                    {draft.activeDraft.groups.map((group, index) => {
                      const feedbackHere =
                        drag.hoverFeedback?.targetGroupId === group.id
                          ? drag.hoverFeedback
                          : null
                      const moveGroupTargets =
                        drag.groupLookups.allTargets.filter(
                          (target) => target.id !== group.id,
                        )
                      return (
                        <PickupDraftGroupSection
                          key={group.id}
                          columns={resizableColumns}
                          components={resizableComponents}
                          dropFeedback={feedbackHere?.status ?? null}
                          dropHint={feedbackHere?.hint}
                          emptyText={t('modules.purchasePickupList.emptyGroup')}
                          group={group}
                          groupCount={draft.activeDraft.groups.length}
                          index={index}
                          moveGroupTargets={moveGroupTargets}
                          rows={draft.groupedRows.get(group.id) || []}
                          onLockedChange={draft.setGroupLocked}
                          onMerge={draft.mergeRow}
                          onMoveGroup={drag.moveGroup}
                          onMoveRow={drag.moveRow}
                          onMoveRowToGroup={drag.moveRowToGroup}
                          onQuantityChange={draft.changeRowQuantity}
                          onRemarkChange={draft.setGroupRemark}
                          onRemove={draft.removeGroup}
                          onRemovePart={draft.removeRowPart}
                          onSplit={(row) => setSplitRowId(row.rowId)}
                        />
                      )
                    })}
                  </div>
                </SortableContext>
                <DragOverlay dropAnimation={null}>
                  <PickupDragOverlayCard
                    activeDrag={drag.activeDrag}
                    groupIndexById={drag.groupLookups.groupIndexById}
                    groupedRows={draft.groupedRows}
                    lockedGroupIds={drag.groupLookups.lockedGroupIds}
                    rowById={drag.groupLookups.rowById}
                  />
                </DragOverlay>
              </DndContext>
              <PickupSplitModal
                open={splitRowId !== undefined}
                row={
                  splitRowId
                    ? drag.groupLookups.rowById.get(splitRowId)
                    : undefined
                }
                onClose={() => setSplitRowId(undefined)}
                onConfirm={(pieceCount) => {
                  const target = splitRowId
                    ? drag.groupLookups.rowById.get(splitRowId)
                    : undefined
                  if (target) {
                    draft.splitRow(target, pieceCount)
                  }
                  setSplitRowId(undefined)
                }}
              />
            </>
          ) : null}
        </div>
      </Spin>
    </WorkspaceOverlay>
  )
}
