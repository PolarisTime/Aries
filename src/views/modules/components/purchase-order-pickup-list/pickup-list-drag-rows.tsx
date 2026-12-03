import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  LockOutlined,
  UnlockOutlined,
} from '@ant-design/icons'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { MenuProps, TableColumnsType, TableProps } from 'antd'
import { Button, Input, Tag, Tooltip, Typography } from 'antd'
import type { CSSProperties, KeyboardEvent } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ContextMenu } from '@/components/ContextMenu'
import {
  RowReorderButtons,
  rowDragAriaKeyshortcuts,
} from '@/components/table/row-drag'
import { formatWeight } from '@/utils/formatters'
import type { PickupDraftGroup, PickupListRow } from './pickup-list-draft'
import {
  GROUP_DRAG_TYPE,
  groupDragId,
  resolveWarehouseLabel,
} from './pickup-list-draft'
import { forwardDragListeners } from './pickup-list-drag-activation'
import {
  PickupItemsTable,
  type PickupMoveGroupTarget,
} from './pickup-list-items-table'
import { preserveNativeContextMenuOnInputs } from './pickup-list-row-menu'

/** 分组菜单条目 key: 锁定/解除锁定二选一, 另有移除分组。 */
const GROUP_MENU_LOCK = 'lock'
const GROUP_MENU_UNLOCK = 'unlock'
const GROUP_MENU_REMOVE = 'remove'
const GROUP_MENU_MOVE_UP = 'moveUp'
const GROUP_MENU_MOVE_DOWN = 'moveDown'

function resolveGroupSectionClassName(args: {
  locked: boolean
  dropFeedback: 'allowed' | 'blocked' | null
  isOver: boolean
  isDragging: boolean
}): string {
  const dropClass =
    args.dropFeedback === 'blocked'
      ? 'purchase-pickup-list-group--drop-blocked'
      : args.dropFeedback === 'allowed' || args.isOver
        ? 'purchase-pickup-list-group--drop-target'
        : ''
  return [
    'purchase-pickup-list-group',
    args.locked ? 'purchase-pickup-list-group--locked' : '',
    dropClass,
    args.isDragging ? 'purchase-pickup-list-group--dragging' : '',
  ]
    .filter(Boolean)
    .join(' ')
}

function buildGroupMenuItems(args: {
  locked: boolean
  index: number
  groupCount: number
  lockLabel: string
  moveUpLabel: string
  moveDownLabel: string
  removeLabel: string
}): MenuProps['items'] {
  return [
    {
      key: args.locked ? GROUP_MENU_UNLOCK : GROUP_MENU_LOCK,
      label: args.lockLabel,
      icon: args.locked ? <LockOutlined /> : <UnlockOutlined />,
    },
    { type: 'divider' },
    {
      key: GROUP_MENU_MOVE_UP,
      label: args.moveUpLabel,
      icon: <ArrowUpOutlined />,
      disabled: args.index <= 0,
    },
    {
      key: GROUP_MENU_MOVE_DOWN,
      label: args.moveDownLabel,
      icon: <ArrowDownOutlined />,
      disabled: args.index >= args.groupCount - 1,
    },
    { type: 'divider' },
    {
      key: GROUP_MENU_REMOVE,
      label: args.removeLabel,
      icon: <DeleteOutlined />,
      danger: true,
      disabled: args.groupCount === 1,
    },
  ]
}

interface PickupDraftGroupSectionProps {
  columns: TableColumnsType<PickupListRow>
  components: TableProps<PickupListRow>['components']
  emptyText: string
  group: PickupDraftGroup
  groupCount: number
  index: number
  rows: PickupListRow[]
  /** 跨组拖拽经过本分组时的视觉状态（允许移入 / 锁定阻断）。 */
  dropFeedback?: 'allowed' | 'blocked' | null
  /** 跨组拖拽经过本分组时在分组头展示的即时提示文案。 */
  dropHint?: string
  /** 除当前分组外的可选目标分组（供明细行右键「移至分组」使用）。 */
  moveGroupTargets?: PickupMoveGroupTarget[]
  onLockedChange: (groupId: string, locked: boolean) => void
  onRemarkChange: (groupId: string, remark: string) => void
  onRemove: (groupId: string) => void
  onQuantityChange: (row: PickupListRow, quantity: number) => void
  onSplit: (row: PickupListRow) => void
  onMerge: (row: PickupListRow) => void
  onRemovePart: (row: PickupListRow) => void
  /** 上移/下移分组(顺序调整的非拖动替代)。 */
  onMoveGroup: (groupId: string, direction: 'up' | 'down') => void
  /** 上移/下移一行(顺序调整的非拖动替代)。 */
  onMoveRow: (row: PickupListRow, direction: 'up' | 'down') => void
  /** 将一行移至其他分组(跨组拖拽的非拖动替代)。 */
  onMoveRowToGroup?: (row: PickupListRow, targetGroupId: string) => void
}

export function PickupDraftGroupSection({
  columns,
  components,
  emptyText,
  group,
  groupCount,
  index,
  rows,
  dropFeedback = null,
  dropHint,
  moveGroupTargets,
  onLockedChange,
  onRemarkChange,
  onRemove,
  onQuantityChange,
  onSplit,
  onMerge,
  onRemovePart,
  onMoveGroup,
  onMoveRow,
  onMoveRowToGroup,
}: PickupDraftGroupSectionProps) {
  const { t } = useTranslation()
  const { listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({
      id: groupDragId(group.id),
      data: {
        type: GROUP_DRAG_TYPE,
        groupId: group.id,
      },
    })
  const style: CSSProperties = {
    transform: transform
      ? CSS.Transform.toString({ ...transform, x: 0 })
      : undefined,
    transition,
  }
  /**
   * 分组头自身即拖动激活点(取消可见手柄后):
   * 鼠标长按 380ms 起拖(共享阈值口径) / 键盘空格, 输入控件上放行。
   * 与明细行一致, 刻意不透传 dnd-kit 的 attributes(带 role="button")。
   */
  const dragListeners = useMemo(
    () => forwardDragListeners(listeners),
    [listeners],
  )
  // 键盘监听落在真正获得焦点的标题按钮上, 指针手势覆盖整个分组头
  const { onKeyDown: dragKeyDown, ...pointerTouchListeners } = dragListeners

  /** 分组菜单受控开合: 键盘 Shift+F10 需要主动置开。 */
  const [menuOpen, setMenuOpen] = useState(false)
  const openMenuByKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    const isContextMenuKey =
      event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')
    if (!isContextMenuKey) return
    event.preventDefault()
    setMenuOpen(true)
  }
  const groupTotals = rows.reduce(
    (totals, row) => ({
      quantity: totals.quantity + row.quantity,
      weightTon: totals.weightTon + row.weightTon,
    }),
    { quantity: 0, weightTon: 0 },
  )
  // 明细数按来源明细去重统计，拆分份不重复计数。
  const sourceItemCount = new Set(rows.map((row) => row.baseItemId)).size
  const removeLabel = t('modules.purchasePickupList.removeGroup', {
    index: index + 1,
  })
  const dragLabel = t('modules.purchasePickupList.dragGroup', {
    index: index + 1,
  })
  const warehouseLabel = resolveWarehouseLabel(
    rows.map((row) => row.item),
    t('modules.purchasePickupList.unassignedWarehouse'),
  )
  const lockLabel = t(
    group.locked
      ? 'modules.purchasePickupList.unlockGroup'
      : 'modules.purchasePickupList.lockGroup',
    { index: index + 1 },
  )
  /** 分组头右键菜单: 条目与分组头按钮一一对应, 禁用口径复用同一条件。 */
  const groupMenuItems = buildGroupMenuItems({
    locked: group.locked,
    index,
    groupCount,
    lockLabel,
    moveUpLabel: t('modules.purchasePickupList.moveGroupUp'),
    moveDownLabel: t('modules.purchasePickupList.moveGroupDown'),
    removeLabel,
  })
  const handleGroupMenuClick: MenuProps['onClick'] = ({ key }) => {
    const actions: Record<string, () => void> = {
      [GROUP_MENU_LOCK]: () => onLockedChange(group.id, true),
      [GROUP_MENU_UNLOCK]: () => onLockedChange(group.id, false),
      [GROUP_MENU_MOVE_UP]: () => onMoveGroup(group.id, 'up'),
      [GROUP_MENU_MOVE_DOWN]: () => onMoveGroup(group.id, 'down'),
      [GROUP_MENU_REMOVE]: () => onRemove(group.id),
    }
    actions[String(key)]?.()
  }

  const sectionClassName = resolveGroupSectionClassName({
    locked: group.locked,
    dropFeedback,
    isOver,
    isDragging,
  })

  return (
    <section
      ref={setNodeRef}
      className={sectionClassName}
      data-drop-feedback={dropFeedback ?? undefined}
      style={style}
      // 包裹层: 捕获阶段放行输入控件(分组备注等), 右键菜单只挂在分组头上
      onContextMenuCapture={preserveNativeContextMenuOnInputs}
    >
      <ContextMenu
        ariaLabel={t('modules.purchasePickupList.groupContextMenuLabel', {
          index: index + 1,
        })}
        items={groupMenuItems}
        onClick={handleGroupMenuClick}
        open={menuOpen}
        onOpenChange={setMenuOpen}
      >
        <div
          className="purchase-pickup-list-group-header"
          /*
           * 指针/触摸的拖动激活点覆盖整头(取消可见手柄后仍要好按);
           * 键盘可访问名与焦点另放在标题区: 非交互 div 既不能挂 aria-label,
           * 也不应带 tabIndex(biome a11y), 标题区才是语义上的“手柄”。
           */
          {...pointerTouchListeners}
        >
          {/* 用真实 button 承载键盘手柄: 可访问名、Tab 序与 Space 激活都是原生语义,
              在 div 上补 role 会被 antd lint 的 useSemanticElements 拒绝。
              标题区不含交互元素, 放在 button 内是合法内容。 */}
          <button
            type="button"
            className="purchase-pickup-list-group-title"
            aria-keyshortcuts={rowDragAriaKeyshortcuts('Shift+F10')}
            aria-label={dragLabel}
            onKeyDown={(event) => {
              // 转发的是 dnd-kit 的不透明处理器(签名随传感器而定), 按实际事件类型调用
              ;(
                dragKeyDown as
                  | ((e: KeyboardEvent<HTMLButtonElement>) => void)
                  | undefined
              )?.(event)
              openMenuByKeyboard(event)
            }}
          >
            <Typography.Text strong>
              {t('modules.purchasePickupList.groupLabel', {
                index: index + 1,
              })}
            </Typography.Text>
            {group.locked ? (
              <Tag
                color="warning"
                className="purchase-pickup-list-group-locked-tag"
                icon={<LockOutlined />}
              >
                {t('modules.purchasePickupList.groupLockedBadge')}
              </Tag>
            ) : null}
            {warehouseLabel ? <Tag color="blue">{warehouseLabel}</Tag> : null}
            <Tag>
              {t('modules.purchasePickupList.groupItemCount', {
                count: sourceItemCount,
              })}
            </Tag>
            <span className="purchase-pickup-list-group-total">
              <Typography.Text type="secondary">
                {t('modules.purchasePickupList.groupTotalQuantity')}：
              </Typography.Text>
              <Typography.Text strong>{groupTotals.quantity}</Typography.Text>
            </span>
            <span className="purchase-pickup-list-group-total">
              <Typography.Text type="secondary">
                {t('modules.purchasePickupList.groupTotalWeight')}：
              </Typography.Text>
              <Typography.Text strong>
                {formatWeight(groupTotals.weightTon)}
                {t('modules.units.ton')}
              </Typography.Text>
            </span>
            {dropHint ? (
              <Tag
                className="purchase-pickup-list-drop-hint"
                color={dropFeedback === 'blocked' ? 'error' : 'processing'}
                icon={dropFeedback === 'blocked' ? <LockOutlined /> : undefined}
              >
                {dropHint}
              </Tag>
            ) : null}
          </button>
          <div className="purchase-pickup-list-group-controls">
            {/* 分组排序的非拖动替代(WCAG 2.2 SC 2.5.7): 点击即可上移/下移分组 */}
            <RowReorderButtons
              canMoveDown={index < groupCount - 1}
              canMoveUp={index > 0}
              label={t('modules.purchasePickupList.groupLabel', {
                index: index + 1,
              })}
              onMove={(delta) =>
                onMoveGroup(group.id, delta === -1 ? 'up' : 'down')
              }
            />
            <Input
              allowClear
              className="purchase-pickup-list-group-remark"
              maxLength={200}
              placeholder={t(
                'modules.purchasePickupList.groupRemarkPlaceholder',
              )}
              value={group.remark}
              onChange={(event) =>
                onRemarkChange(group.id, event.currentTarget.value)
              }
            />
            <Tooltip title={lockLabel}>
              <Button
                aria-label={lockLabel}
                aria-pressed={group.locked}
                icon={group.locked ? <LockOutlined /> : <UnlockOutlined />}
                type={group.locked ? 'primary' : 'text'}
                onClick={() => onLockedChange(group.id, !group.locked)}
              />
            </Tooltip>
            <Tooltip title={removeLabel}>
              <Button
                aria-label={removeLabel}
                disabled={groupCount === 1}
                icon={<DeleteOutlined />}
                type="text"
                onClick={() => onRemove(group.id)}
              />
            </Tooltip>
          </div>
        </div>
      </ContextMenu>
      <PickupItemsTable
        columns={columns}
        components={components}
        emptyText={emptyText}
        groupLocked={group.locked}
        moveGroupTargets={moveGroupTargets}
        rows={rows}
        onMerge={onMerge}
        onMoveRow={onMoveRow}
        onMoveRowToGroup={onMoveRowToGroup}
        onQuantityChange={onQuantityChange}
        onRemovePart={onRemovePart}
        onSplit={onSplit}
      />
    </section>
  )
}
