import { LockOutlined } from '@ant-design/icons'
import { Tag, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { formatWeight } from '@/utils/formatters'
import type { PickupListRow } from './pickup-list-draft'
import { pickupListRowName } from './pickup-list-drag-a11y'

export type ActivePickupDrag =
  | { kind: 'item'; rowId: string; originGroupId?: string }
  | { kind: 'group'; groupId: string }

interface PickupDragOverlayCardProps {
  activeDrag: ActivePickupDrag | null
  rowById: ReadonlyMap<string, PickupListRow>
  groupIndexById: ReadonlyMap<string, number>
  groupedRows: ReadonlyMap<string, PickupListRow[]>
  lockedGroupIds: ReadonlySet<string>
}

/**
 * 提货清单拖拽浮层预览卡片：挂载在 `<DragOverlay>` 内，脱离分组表格的滚动裁切边界，
 * 跨组拖拽时始终清晰展示当前拖动的明细行或分组摘要。
 */
export function PickupDragOverlayCard({
  activeDrag,
  rowById,
  groupIndexById,
  groupedRows,
  lockedGroupIds,
}: PickupDragOverlayCardProps) {
  const { t } = useTranslation()
  if (!activeDrag) return null

  if (activeDrag.kind === 'item') {
    const draggingRow = rowById.get(activeDrag.rowId)
    if (!draggingRow) return null
    return (
      <div className="purchase-pickup-list-drag-overlay">
        <Typography.Text strong>
          {pickupListRowName(draggingRow, t)}
        </Typography.Text>
        {draggingRow.item.warehouseName ? (
          <Tag color="blue">{draggingRow.item.warehouseName}</Tag>
        ) : null}
        <Typography.Text type="secondary">
          {draggingRow.quantity} · {formatWeight(draggingRow.weightTon)}
          {t('modules.units.ton')}
        </Typography.Text>
      </div>
    )
  }

  const groupIndex = groupIndexById.get(activeDrag.groupId)
  if (groupIndex === undefined) return null
  const draggingRows = groupedRows.get(activeDrag.groupId) ?? []
  const isLocked = lockedGroupIds.has(activeDrag.groupId)
  const sourceItemCount = new Set(draggingRows.map((row) => row.baseItemId))
    .size

  return (
    <div className="purchase-pickup-list-drag-overlay">
      <Typography.Text strong>
        {t('modules.purchasePickupList.groupLabel', { index: groupIndex + 1 })}
      </Typography.Text>
      {isLocked ? (
        <Tag color="warning" icon={<LockOutlined />}>
          {t('modules.purchasePickupList.groupLockedBadge')}
        </Tag>
      ) : null}
      <Tag>
        {t('modules.purchasePickupList.groupItemCount', {
          count: sourceItemCount,
        })}
      </Tag>
    </div>
  )
}
