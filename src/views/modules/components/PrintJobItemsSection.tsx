import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckCircleFilled,
  HolderOutlined,
  VerticalAlignBottomOutlined,
  VerticalAlignTopOutlined,
} from '@ant-design/icons'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { TableProps } from 'antd'
import {
  Button,
  Flex,
  Input,
  InputNumber,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  theme,
} from 'antd'
import {
  createContext,
  type Dispatch,
  type HTMLAttributes,
  useCallback,
  useContext,
  useMemo,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { PrintRecordItem } from '@/api/system/print-template'
import { EmptyState } from '@/components/EmptyState'
import { RowContextMenuRow } from '@/components/RowContextMenuRow'
import {
  RowContextMenuContext,
  type RowContextMenuMap,
} from '@/components/row-context-menu'
import { rowDragAriaKeyshortcuts } from '@/components/table/row-drag'
import type { ModuleKey } from '@/module-system/core/module-key'
import { isModuleKey } from '@/module-system/core/module-key'
import type { PrintItemFieldSpec } from '@/utils/print-module-config'
import {
  getPrintItemColumnAlign,
  getPrintItemColumnEllipsis,
  getPrintItemColumnWidth,
} from '@/utils/print-module-config'
import { sumColumnWidths } from '@/views/modules/components/business-grid-table-utils'
import {
  printItemRowName,
  resolvePrintItemRowNumber,
} from '@/views/modules/components/print-job-item-drag-a11y'
import {
  fieldText,
  printItemCellText,
} from '@/views/modules/components/print-job-modal-format'
import type { PrintJobModalAction } from '@/views/modules/components/print-job-modal-state'
import type { PrintItemMergeMarker } from '@/views/modules/components/print-job-modal-utils'
import { reorderPrintItemIds } from '@/views/modules/components/print-job-modal-utils'
import type { CustomerStatementItemGroup } from '@/views/modules/customer-statement-item-groups'
import { groupCustomerStatementItems } from '@/views/modules/customer-statement-item-groups'
import type { FreightStatementItemGroup } from '@/views/modules/freight-statement-item-groups'
import { groupFreightStatementItems } from '@/views/modules/freight-statement-item-groups'
import { CustomerStatementItemGroupHeader } from './CustomerStatementItemGroupHeader'
import {
  FreightStatementItemGroupHeader,
  FreightStatementProjectGroupHeader,
} from './FreightStatementItemGroupHeader'

interface RowDragContextValue {
  activatorNodeRef: (element: HTMLElement | null) => void
  dragAttributes: Record<string, unknown>
  dragListeners: Record<string, unknown> | undefined
}

const RowDragContext = createContext<RowDragContextValue | null>(null)

function DragHandle({ label }: { label: string }) {
  const { token } = theme.useToken()
  const context = useContext(RowDragContext)
  const attachActivatorNode = useCallback(
    (element: HTMLElement | null) => {
      context?.activatorNodeRef(element)
    },
    [context],
  )
  if (!context) return null
  return (
    <button
      {...context.dragAttributes}
      {...(context.dragListeners ?? {})}
      aria-keyshortcuts={rowDragAriaKeyshortcuts()}
      aria-label={label}
      className="inline-flex cursor-grab items-center border-0 bg-transparent p-0"
      ref={attachActivatorNode}
      style={{ color: token.colorTextTertiary }}
      title={label}
      type="button"
    >
      <HolderOutlined />
    </button>
  )
}

interface SortableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  'data-row-key'?: string
}

function SortableRow({ children, ...props }: SortableRowProps) {
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: props['data-row-key'] ?? '' })
  const contextValue = useMemo<RowDragContextValue>(
    () => ({
      activatorNodeRef: setActivatorNodeRef,
      dragAttributes: { ...attributes },
      dragListeners: listeners ? { ...listeners } : undefined,
    }),
    [attributes, listeners, setActivatorNodeRef],
  )
  return (
    <RowDragContext.Provider value={contextValue}>
      <RowContextMenuRow
        {...props}
        ref={setNodeRef}
        style={{
          ...props.style,
          opacity: isDragging ? 0.6 : undefined,
          transform: CSS.Translate.toString(transform),
          transition,
        }}
      >
        {children}
      </RowContextMenuRow>
    </RowDragContext.Provider>
  )
}

/** 行内「本次打印件数」输入与快捷拆半按钮（仅在支持分批打印的模块渲染）。 */
function PrintJobBatchQtyCell({
  batchQty,
  disabled,
  itemLabel,
  onChange,
  orderQty,
  remainingQty,
}: {
  batchQty: number
  disabled: boolean
  itemLabel: string
  onChange: (value?: number) => void
  orderQty: number
  remainingQty: number
}) {
  const { t } = useTranslation()
  if (orderQty <= 0) {
    return <Typography.Text type="secondary">-</Typography.Text>
  }
  const baseQty = remainingQty > 0 ? remainingQty : orderQty
  const canSplitHalf = baseQty >= 2

  return (
    <Flex align="center" justify="flex-end" gap={4}>
      <InputNumber
        aria-label={t('modules.print.batchQuantityAriaLabel', {
          label: itemLabel,
        })}
        className="tabular-nums"
        disabled={disabled}
        max={orderQty}
        min={1}
        precision={0}
        size="small"
        style={{ width: 64 }}
        styles={{ input: { textAlign: 'right' } }}
        value={batchQty}
        onChange={(value) =>
          onChange(typeof value === 'number' ? value : undefined)
        }
      />
      {canSplitHalf ? (
        <Tooltip title={t('modules.print.splitHalfHint')}>
          <Button
            aria-label={t('modules.print.splitHalfAriaLabel', {
              label: itemLabel,
            })}
            disabled={disabled}
            size="small"
            style={{ width: 28, paddingInline: 0, flexShrink: 0 }}
            onClick={() => onChange(Math.max(1, Math.floor(baseQty / 2)))}
          >
            ½
          </Button>
        </Tooltip>
      ) : (
        <span
          aria-hidden="true"
          className="print-batch-qty-spacer"
          style={{ display: 'inline-block', width: 28, flexShrink: 0 }}
        />
      )}
    </Flex>
  )
}

/** 明细行菜单的「上移 / 下移」键: 与拖动共用同一份顺序写回口径。 */
const PRINT_ITEM_MOVE_UP = 'moveUp'
const PRINT_ITEM_MOVE_DOWN = 'moveDown'
const PRINT_ITEM_MOVE_FIRST = 'moveFirst'
const PRINT_ITEM_MOVE_LAST = 'moveLast'

interface Props {
  batchEnabled?: boolean
  brandOverrideEnabled: boolean
  brandOverridesByItemId: Record<string, string>
  dispatch: Dispatch<PrintJobModalAction>
  effectiveBatchQuantitiesByItemId?: Record<string, number>
  hasPrintedProgress?: boolean
  isStatementPrintModule: boolean
  itemSelectionAvailable: boolean
  mergeMarkersByItemId: Record<string, PrintItemMergeMarker>
  moduleKey: string
  onRetryPrintItems: () => void
  onSetBatchQuantity?: (itemId: string, quantity?: number) => void
  orderQuantitiesByItemId?: Record<string, number>
  orderedPrintItemIds: string[]
  orderedPrintItems: PrintRecordItem[]
  outputPrintItemIdSet: Set<string>
  printItemFields: PrintItemFieldSpec[]
  printItems: PrintRecordItem[]
  printItemsError: boolean
  printedQuantitiesByItemId?: Record<string, number>
  remainingQuantitiesByItemId?: Record<string, number>
  scaledOrderedPrintItems?: PrintRecordItem[]
  selectedPrintItems: PrintRecordItem[]
  showMergeGroup: boolean
}

type PrintGroupItem = PrintRecordItem & Record<string, unknown>

type StatementPrintGroup =
  | CustomerStatementItemGroup<PrintGroupItem>
  | FreightStatementItemGroup<PrintGroupItem>

const EMPTY_NUMBER_MAP: Record<string, number> = {}

/** 打印明细按对账单模块注册的分组策略；未注册模块返回空数组，走平铺表格。 */
const STATEMENT_PRINT_ITEM_GROUPINGS = {
  'customer-statement': {
    groupItems: (items: PrintGroupItem[]) => groupCustomerStatementItems(items),
  },
  'freight-statement': {
    groupItems: (items: PrintGroupItem[]) => groupFreightStatementItems(items),
  },
} satisfies Partial<
  Record<
    ModuleKey,
    { groupItems: (items: PrintGroupItem[]) => StatementPrintGroup[] }
  >
>

function getStatementPrintItemGroups(
  moduleKey: string,
  items: PrintGroupItem[],
): StatementPrintGroup[] {
  if (!isModuleKey(moduleKey)) return []
  return (
    (
      STATEMENT_PRINT_ITEM_GROUPINGS as Partial<
        Record<
          ModuleKey,
          { groupItems: (items: PrintGroupItem[]) => StatementPrintGroup[] }
        >
      >
    )[moduleKey]?.groupItems(items) ?? []
  )
}

/** 打印作业弹窗的明细区：可拖拽行、直接勾选、行内本次打印件数、品牌覆盖列与分组渲染。 */
export function PrintJobItemsSection({
  batchEnabled = false,
  brandOverrideEnabled,
  brandOverridesByItemId,
  dispatch,
  effectiveBatchQuantitiesByItemId = EMPTY_NUMBER_MAP,
  hasPrintedProgress = false,
  isStatementPrintModule,
  itemSelectionAvailable,
  mergeMarkersByItemId,
  moduleKey,
  onRetryPrintItems,
  onSetBatchQuantity,
  orderQuantitiesByItemId = EMPTY_NUMBER_MAP,
  orderedPrintItemIds,
  orderedPrintItems,
  outputPrintItemIdSet,
  printItemFields,
  printItems,
  printItemsError,
  printedQuantitiesByItemId = EMPTY_NUMBER_MAP,
  remainingQuantitiesByItemId = EMPTY_NUMBER_MAP,
  scaledOrderedPrintItems,
  selectedPrintItems,
  showMergeGroup,
}: Props) {
  const { t } = useTranslation()
  const { token } = theme.useToken()

  const selectedItemIdSet = useMemo(
    () => new Set(selectedPrintItems.map((item) => item.id)),
    [selectedPrintItems],
  )

  const scaledItemById = useMemo(() => {
    const map = new Map<string, PrintRecordItem>()
    for (const item of scaledOrderedPrintItems ?? orderedPrintItems) {
      map.set(item.id, item)
    }
    return map
  }, [orderedPrintItems, scaledOrderedPrintItems])

  const rowSelection: TableProps<PrintRecordItem>['rowSelection'] =
    itemSelectionAvailable
      ? {
          align: 'center',
          columnWidth: 40,
          getCheckboxProps: (record) => ({
            'aria-label': t('modules.print.selectItemRow', {
              label: [record.brand, record.material, record.spec]
                .filter(Boolean)
                .join(' / '),
            }),
          }),
          getTitleCheckboxProps: () => ({
            'aria-label': t('modules.print.selectAllItemRows'),
          }),
          preserveSelectedRowKeys: true,
          selectedRowKeys: selectedPrintItems.map((item) => item.id),
          onChange: (keys) => {
            const selectedKeySet = new Set(keys.map(String))
            const excludedItemIds: string[] = []
            for (const item of printItems) {
              if (!selectedKeySet.has(item.id)) excludedItemIds.push(item.id)
            }
            dispatch({
              type: 'setExcludedPrintItemIds',
              itemIds: excludedItemIds,
            })
          },
        }
      : undefined

  const printItemRowNumber = useCallback(
    (itemId: string, tableRowIndex: number) =>
      resolvePrintItemRowNumber(
        orderedPrintItemIds,
        printItems,
        itemId,
        tableRowIndex,
      ),
    [orderedPrintItemIds, printItems],
  )

  const movePrintItem = useCallback(
    (itemId: string, delta: -1 | 1) => {
      const fromIndex = orderedPrintItemIds.indexOf(itemId)
      if (fromIndex < 0) return
      const targetId = orderedPrintItemIds[fromIndex + delta]
      if (!targetId) return
      dispatch({
        type: 'setOrderedPrintItemIds',
        itemIds: reorderPrintItemIds(orderedPrintItemIds, itemId, targetId),
      })
    },
    [dispatch, orderedPrintItemIds],
  )

  const movePrintItemToEdge = useCallback(
    (itemId: string, edge: 'first' | 'last') => {
      const targetId =
        edge === 'first'
          ? orderedPrintItemIds[0]
          : orderedPrintItemIds[orderedPrintItemIds.length - 1]
      if (!targetId || targetId === itemId) return
      dispatch({
        type: 'setOrderedPrintItemIds',
        itemIds: reorderPrintItemIds(orderedPrintItemIds, itemId, targetId),
      })
    },
    [dispatch, orderedPrintItemIds],
  )

  const rowMenus = useMemo<RowContextMenuMap>(() => {
    const menus: RowContextMenuMap = new Map()
    orderedPrintItems.forEach((item, index) => {
      menus.set(item.id, {
        ariaLabel: t('modules.print.rowContextMenuLabel', {
          name: printItemRowName(item, t),
        }),
        items: [
          {
            key: PRINT_ITEM_MOVE_FIRST,
            label: t('modules.print.moveItemFirst'),
            icon: <VerticalAlignTopOutlined />,
            disabled: index <= 0,
          },
          {
            key: PRINT_ITEM_MOVE_UP,
            label: t('modules.print.moveItemUp'),
            icon: <ArrowUpOutlined />,
            disabled: index <= 0,
          },
          {
            key: PRINT_ITEM_MOVE_DOWN,
            label: t('modules.print.moveItemDown'),
            icon: <ArrowDownOutlined />,
            disabled: index >= orderedPrintItems.length - 1,
          },
          {
            key: PRINT_ITEM_MOVE_LAST,
            label: t('modules.print.moveItemLast'),
            icon: <VerticalAlignBottomOutlined />,
            disabled: index >= orderedPrintItems.length - 1,
          },
        ],
        onClick: ({ key }) => {
          if (key === PRINT_ITEM_MOVE_FIRST) {
            movePrintItemToEdge(item.id, 'first')
          }
          if (key === PRINT_ITEM_MOVE_UP) movePrintItem(item.id, -1)
          if (key === PRINT_ITEM_MOVE_DOWN) movePrintItem(item.id, 1)
          if (key === PRINT_ITEM_MOVE_LAST) {
            movePrintItemToEdge(item.id, 'last')
          }
        },
      })
    })
    return menus
  }, [movePrintItem, movePrintItemToEdge, orderedPrintItems, t])

  const columns: TableProps<PrintRecordItem>['columns'] = [
    {
      key: 'rowReorder',
      width: 56,
      align: 'center',
      title: t('common.rowDragSort.moveColumnTitle'),
      render: (_, item, index) => (
        <DragHandle
          label={t('modules.print.dragRowAriaLabel', {
            index: printItemRowNumber(item.id, index),
          })}
        />
      ),
    },
    {
      key: 'sequence',
      width: 56,
      align: 'center',
      className: 'tabular-nums',
      title: t('modules.print.itemSequence'),
      render: (_, item, index) => (
        <Space size={4}>
          <span>{printItemRowNumber(item.id, index)}</span>
          {outputPrintItemIdSet.has(item.id) ? (
            <Tooltip title={t('modules.print.outputted')}>
              <CheckCircleFilled style={{ color: token.colorSuccess }} />
            </Tooltip>
          ) : null}
        </Space>
      ),
    },
    ...printItemFields.flatMap((field: PrintItemFieldSpec) => {
      const columnEllipsis = getPrintItemColumnEllipsis(field)
      const columnAlign = getPrintItemColumnAlign(field, moduleKey)
      const itemColumn = {
        key: field.key,
        width: getPrintItemColumnWidth(field, { mergeMarker: showMergeGroup }),
        align: columnAlign,
        className: columnAlign === 'right' ? 'tabular-nums' : undefined,
        ellipsis: columnEllipsis,
        title: t(field.labelKey),
        render: (_: unknown, item: PrintRecordItem) => {
          if (field.key !== 'brand') {
            // 分批模式下重量与金额随勾选行的「本次打印件数」实时联动，所见即所打。
            const sourceItem =
              batchEnabled &&
              (field.key === 'weightTon' || field.key === 'amount') &&
              selectedItemIdSet.has(item.id)
                ? (scaledItemById.get(item.id) ?? item)
                : item
            return printItemCellText(field.key, sourceItem[field.key])
          }
          const mergeMarker = showMergeGroup
            ? mergeMarkersByItemId[item.id]
            : undefined
          return (
            <span className="flex min-w-0 items-center gap-1">
              {mergeMarker ? (
                <Tag
                  className="m-0"
                  color="processing"
                  title={`${mergeMarker.itemCount} ${t('modules.print.mergeRows')}`}
                >
                  {mergeMarker.groupIndex}
                </Tag>
              ) : null}
              <Typography.Text
                ellipsis={columnEllipsis ? { tooltip: true } : undefined}
                style={{ minWidth: 0, flex: 1 }}
              >
                {fieldText(item.brand)}
              </Typography.Text>
            </span>
          )
        },
      }

      const trailingColumns: NonNullable<
        TableProps<PrintRecordItem>['columns']
      > = [itemColumn]

      if (field.key === 'brand' && brandOverrideEnabled) {
        trailingColumns.push({
          key: 'brandOverrideTo',
          width: 132,
          align: 'left' as const,
          title: t('modules.print.brandOverrideTo'),
          render: (_: unknown, item: PrintRecordItem) => (
            <Input
              maxLength={64}
              onChange={(event) =>
                dispatch({
                  type: 'setBrandOverride',
                  itemId: item.id,
                  value: event.target.value,
                })
              }
              placeholder={t('modules.print.brandOverridePlaceholder')}
              size="small"
              value={brandOverridesByItemId[item.id] || ''}
              variant="filled"
            />
          ),
        })
      }

      if (field.key === 'quantity' && batchEnabled) {
        if (hasPrintedProgress) {
          trailingColumns.push({
            key: 'batchProgress',
            width: 112,
            align: 'right' as const,
            className: 'tabular-nums',
            title: t('modules.print.batchProgressColumn'),
            render: (_: unknown, item: PrintRecordItem) => {
              const printed = printedQuantitiesByItemId[item.id] ?? 0
              const remaining = remainingQuantitiesByItemId[item.id] ?? 0
              if (remaining <= 0 && printed > 0) {
                return (
                  <Tag className="m-0" color="success">
                    {t('modules.print.batchRowDone')}
                  </Tag>
                )
              }
              if (printed > 0) {
                return (
                  <Tag className="m-0" color="warning">
                    {t('modules.print.batchRowPartial', { printed, remaining })}
                  </Tag>
                )
              }
              return (
                <Typography.Text type="secondary">
                  {t('modules.print.batchRowRemaining', { remaining })}
                </Typography.Text>
              )
            },
          })
        }
        trailingColumns.push({
          key: 'batchQuantity',
          width: 120,
          align: 'right' as const,
          className: 'tabular-nums',
          title: t('modules.print.batchQuantityColumn'),
          render: (_: unknown, item: PrintRecordItem) => (
            <PrintJobBatchQtyCell
              batchQty={
                effectiveBatchQuantitiesByItemId[item.id] ??
                orderQuantitiesByItemId[item.id] ??
                0
              }
              disabled={!selectedItemIdSet.has(item.id)}
              itemLabel={printItemRowName(item, t)}
              orderQty={orderQuantitiesByItemId[item.id] ?? 0}
              remainingQty={remainingQuantitiesByItemId[item.id] ?? 0}
              onChange={(value) => onSetBatchQuantity?.(item.id, value)}
            />
          ),
        })
      }

      return trailingColumns
    }),
  ]

  const tableScrollX =
    sumColumnWidths(columns.map((column) => column.width)) +
    (rowSelection ? 48 : 0)

  const tableEmptyText = printItemsError ? (
    <EmptyState
      type="error"
      title={t('modules.print.printItemsLoadFailed')}
      primaryAction={{
        label: t('common.retry'),
        onClick: onRetryPrintItems,
      }}
    />
  ) : (
    <EmptyState type="no-data" title={t('modules.print.noPrintItems')} />
  )

  const printItemsTable = (items: PrintRecordItem[]) => (
    <Table<PrintRecordItem>
      bordered
      columns={columns}
      components={{ body: { row: SortableRow } }}
      dataSource={items}
      locale={{ emptyText: tableEmptyText }}
      pagination={false}
      rowKey={(item) => item.id}
      rowSelection={rowSelection}
      scroll={
        isStatementPrintModule
          ? { x: tableScrollX }
          : { x: tableScrollX, y: brandOverrideEnabled ? 376 : 320 }
      }
      size="small"
    />
  )

  const statementGroups = getStatementPrintItemGroups(
    moduleKey,
    orderedPrintItems as PrintGroupItem[],
  )

  const table =
    statementGroups.length > 0 ? (
      <div className="module-items-groups">
        {statementGroups.map((group) => (
          <div
            className={
              'projectGroups' in group
                ? 'module-items-group module-items-group--freight'
                : 'module-items-group'
            }
            key={group.key}
          >
            {'projectGroups' in group ? (
              <>
                <FreightStatementItemGroupHeader group={group} />
                <div className="module-items-freight-group-body">
                  {group.projectGroups.map((projectGroup) => (
                    <div
                      className="module-items-project-group"
                      key={projectGroup.key}
                    >
                      <FreightStatementProjectGroupHeader
                        group={projectGroup}
                        showSubtotal={false}
                      />
                      {printItemsTable(projectGroup.items)}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <CustomerStatementItemGroupHeader group={group} />
                {printItemsTable(group.items)}
              </>
            )}
          </div>
        ))}
      </div>
    ) : (
      printItemsTable(orderedPrintItems)
    )

  return (
    <RowContextMenuContext.Provider value={rowMenus}>
      {table}
    </RowContextMenuContext.Provider>
  )
}
