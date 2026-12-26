import { DeleteOutlined, HolderOutlined } from '@ant-design/icons'
import {
  Button,
  Checkbox,
  Input,
  InputNumber,
  Select,
  Spin,
  Typography,
} from 'antd'
import { type CSSProperties, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CreatedExpenseMaterial } from '@/api/master/materials'
import { RowDragSortItem, RowDragSortScope } from '@/components/table/row-drag'
import { ROW_DRAG_HANDLE_ATTRIBUTE } from '@/components/table/row-drag/row-drag-config'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import type { TranslateFn } from '@/i18n/types'
import type { MaterialSearchController } from '@/module-system/editor/module-editor-material-select'
import { recordSelectUsage } from '@/services/select-usage-store'
import { formatAmount } from '@/utils/formatters'
import { withFinally } from '@/utils/with-finally'
import type { DocumentChargeItemDraft } from '@/views/modules/module-editor-draft-adapter'

interface MaterialOption {
  label: string
  value: string
  unit?: string
  materialType?: string
}

const QUICK_CREATE_VALUE = '__quick_create__'

interface ChargeNameSelectProps {
  item: DocumentChargeItemDraft
  rowIndex: number
  materialOptions: MaterialOption[]
  materialSearch: MaterialSearchController
  onChange: (patch: Partial<DocumentChargeItemDraft>) => void
  onCreateExpense: (name: string) => Promise<CreatedExpenseMaterial | undefined>
  t: TranslateFn
}

/**
 * 费用名称下拉：本地候选与远程搜索结果合并展示；输入不存在项时展示快捷创建入口，
 * 创建成功后静默写入商品资料并回填当前行。
 */
function ChargeNameSelect({
  item,
  rowIndex,
  materialOptions,
  materialSearch,
  onChange,
  onCreateExpense,
  t,
}: ChargeNameSelectProps) {
  const [searchText, setSearchText] = useState('')
  // 仅在事件处理器中读取，渲染不依赖，用 ref 避免多余重渲染
  const creatingRef = useRef(false)

  const materialId = item.materialId ?? ''
  const matched = materialOptions.find((option) => option.value === materialId)
  const trimmedSearchText = searchText.trim()

  // 远程搜索结果关闭下拉后不在本地候选内，用行快照回显已选费用名称。
  const options = useMemo(() => {
    const base = materialOptions.map((option: MaterialOption) => ({
      label: option.label,
      value: option.value,
      unit: option.unit,
    }))
    const snapshotLabel = (item.chargeName || '').trim()
    if (!materialId || matched || !snapshotLabel) {
      return base
    }
    return [{ label: snapshotLabel, value: materialId }, ...base]
  }, [item.chargeName, materialId, matched, materialOptions])

  const handleCreate = async () => {
    const name = trimmedSearchText
    if (!name || creatingRef.current) {
      return
    }
    creatingRef.current = true
    // try/finally 交给 withFinally: React Compiler 不支持带 finally 的 TryStatement。
    await withFinally(
      async () => {
        const created = await onCreateExpense(name)
        // 快捷新增建项后回填当前行，并计入个人常用费用项，避免下次再翻找。
        if (created) {
          recordSelectUsage('expense', created.id)
          onChange({
            materialId: created.id,
            chargeName: created.name,
            unit: created.unit || item.unit,
          })
        }
        setSearchText('')
      },
      () => {
        creatingRef.current = false
      },
    )
  }

  // 服务端搜索未完成时不展示快捷新增，避免主数据已有同名项却建成重复数据。
  const showQuickCreate = Boolean(
    trimmedSearchText &&
      !materialSearch.searching &&
      !materialOptions.some((option) => option.label === trimmedSearchText),
  )

  const quickCreateOptions = useMemo(
    () =>
      showQuickCreate
        ? [
            {
              label: `+ ${t('modules.expense.quickCreate', {
                name: trimmedSearchText,
              })}`,
              value: QUICK_CREATE_VALUE,
            },
          ]
        : [],
    [showQuickCreate, t, trimmedSearchText],
  )

  const smartSelect = useSmartSelect({
    domain: 'expense',
    options,
    pinnedBottomOptions: quickCreateOptions,
    onSearch: (value) => {
      setSearchText(value)
      materialSearch.onSearch(value)
    },
    onSelect: (value) => {
      const selectedValue = String(value)
      if (selectedValue === QUICK_CREATE_VALUE) {
        void handleCreate()
        return
      }
      const option = materialOptions.find(
        (candidate) => candidate.value === selectedValue,
      )
      onChange({
        materialId: selectedValue,
        chargeName: option?.label ?? '',
        unit: option?.unit || item.unit,
      })
    },
    onOpenChange: (open) => {
      if (!open) {
        materialSearch.onClose()
        setSearchText('')
      }
    },
  })

  return (
    <Select
      aria-label={`${t('modules.expense.chargeName')} ${t('common.rowDragSort.rowLabel', { index: rowIndex + 1 })}`}
      showSearch={smartSelect.showSearch}
      value={materialId || undefined}
      placeholder={t('modules.expense.chargeNamePlaceholder')}
      style={{ width: '100%' }}
      options={smartSelect.options}
      onSelect={smartSelect.onSelect}
      onOpenChange={smartSelect.onOpenChange}
      notFoundContent={
        materialSearch.searching ? (
          <Spin size="small" />
        ) : (
          <div
            style={{
              padding: 'var(--space-xs) var(--space-sm)',
              color: 'var(--theme-text-muted)',
            }}
          >
            {t('modules.expense.noChargeOptions')}
          </div>
        )
      }
    />
  )
}

/** 列宽体系与货物明细表格一致（勾选/序号固定，业务列自适应）。 */
const EXPENSE_GRID_COLUMNS = [
  '48px',
  '56px',
  'minmax(180px, 260px)',
  '140px',
  '120px',
  'minmax(160px, 1fr)',
  '128px',
]

const EXPENSE_TABLE_SHELL_STYLE: CSSProperties = {
  border: '1px solid var(--theme-border-subtle)',
  background: 'var(--theme-surface)',
}

const EXPENSE_HEADER_STYLE: CSSProperties = {
  gridTemplateColumns: EXPENSE_GRID_COLUMNS.join(' '),
  gap: 'var(--space-sm)',
  padding: 'var(--space-xs) var(--space-sm)',
  background: 'var(--theme-table-header-bg)',
  color: 'var(--text-secondary)',
  borderBottom: '1px solid var(--theme-border-subtle)',
}

const EXPENSE_ROW_STYLE: CSSProperties = {
  gridTemplateColumns: EXPENSE_GRID_COLUMNS.join(' '),
  gap: 'var(--space-sm)',
  padding: 'var(--space-xs) var(--space-sm)',
  background: 'var(--theme-surface)',
  color: 'var(--theme-text)',
  borderBottom: '1px solid var(--theme-border-subtle)',
}

const EXPENSE_MUTED_CELL_STYLE: CSSProperties = {
  color: 'var(--theme-text-muted)',
}

const EXPENSE_EMPTY_STYLE: CSSProperties = {
  padding: 'var(--space-xl) var(--space-sm)',
  color: 'var(--theme-text-muted)',
}

export interface ModuleExpenseItemsTableProps {
  expenseItems: DocumentChargeItemDraft[]
  /** 行 key(顺序与 expenseItems 一致): 草稿行也有稳定 key, 拖动重排后才认得同一行。 */
  rowKeys: string[]
  /** 行序变化(整行长按拖动 / 键盘 Alt+↑↓); 不传表示当前不允许调序(如保存中)。 */
  onReorder?: (nextRowKeys: string[]) => void
  materialOptions: MaterialOption[]
  materialSearch: MaterialSearchController
  selectedItemIds: string[]
  onSelectedChange: (itemId: string, selected: boolean) => void
  onSelectAll: (selected: boolean) => void
  onChange: (index: number, patch: Partial<DocumentChargeItemDraft>) => void
  onCreateExpense: (name: string) => Promise<CreatedExpenseMaterial | undefined>
  onDelete: (index: number) => void
}

/**
 * 单据附加费用精简表（Tab 2）：横向 Table 布局，
 * 勾选 + 拖拽抓手/序号 + 业务列（费用名称/金额/单位/备注），样式对齐货物明细。
 */
export function ModuleExpenseItemsTable({
  expenseItems,
  rowKeys,
  onReorder,
  materialOptions,
  materialSearch,
  selectedItemIds,
  onSelectedChange,
  onSelectAll,
  onChange,
  onCreateExpense,
  onDelete,
}: ModuleExpenseItemsTableProps) {
  const { t } = useTranslation()
  const selectedItemIdsSet = useMemo(
    () => new Set(selectedItemIds),
    [selectedItemIds],
  )
  const allSelected =
    expenseItems.length > 0 &&
    rowKeys.length === expenseItems.length &&
    rowKeys.every((key) => selectedItemIdsSet.has(key))

  return (
    <RowDragSortScope
      enabled={Boolean(onReorder)}
      rowIds={rowKeys}
      onReorder={(nextRowKeys) => onReorder?.(nextRowKeys)}
    >
      <div className="overflow-auto rounded" style={EXPENSE_TABLE_SHELL_STYLE}>
        <div
          className="grid items-center font-medium"
          style={EXPENSE_HEADER_STYLE}
        >
          <span className="flex items-center justify-center">
            <Checkbox
              checked={allSelected}
              onChange={(event) => onSelectAll(event.target.checked)}
              aria-label={t('modules.expense.selectAllAriaLabel')}
            />
          </span>
          {/* 序号列: 不再放拖动抓手 —— 整行长按即可拖动(共享能力), 抓手在此处从无实现 */}
          <span
            className="flex items-center justify-center"
            style={EXPENSE_MUTED_CELL_STYLE}
          >
            <span>#</span>
          </span>
          <span>{t('modules.expense.chargeName')}</span>
          <span className="text-right">{t('modules.expense.amount')}</span>
          <span>{t('modules.expense.unit')}</span>
          <span>{t('modules.expense.remark')}</span>
          <span className="text-center">{t('common.actions')}</span>
        </div>
        {!expenseItems.length ? (
          <div className="text-center" style={EXPENSE_EMPTY_STYLE}>
            {t('modules.expense.emptyHint')}
          </div>
        ) : null}
        {expenseItems.map((item, index) => {
          const rowKey = rowKeys[index]
          const rowLabel = t('common.rowDragSort.rowLabel', {
            index: index + 1,
          })
          return (
            <RowDragSortItem
              key={rowKey}
              rowKey={rowKey}
              className="grid items-center"
              style={EXPENSE_ROW_STYLE}
            >
              <span className="flex items-center justify-center">
                <Checkbox
                  checked={selectedItemIdsSet.has(rowKey)}
                  onChange={(event) =>
                    onSelectedChange(rowKey, event.target.checked)
                  }
                  aria-label={t('common.table.selectRowNamed', {
                    label: item.chargeName?.trim() || rowLabel,
                  })}
                />
              </span>
              <span
                className="flex items-center justify-center tabular-nums"
                style={EXPENSE_MUTED_CELL_STYLE}
              >
                <span>{index + 1}</span>
              </span>
              <ChargeNameSelect
                item={item}
                rowIndex={index}
                materialOptions={materialOptions}
                materialSearch={materialSearch}
                onChange={(patch) => onChange(index, patch)}
                onCreateExpense={onCreateExpense}
                t={t}
              />
              <InputNumber
                aria-label={`${t('modules.expense.amount')} ${rowLabel}`}
                value={item.amount}
                min={0}
                precision={2}
                /*
                 * 金额改为直接填写：去掉上下步进器（窄列里它只占宽度、几乎没人点），
                 * 保留数字输入语义 —— min/precision 仍在，键盘 ↑/↓ 仍可微调。
                 */
                controls={false}
                className="w-full tabular-nums"
                onChange={(value) =>
                  onChange(index, {
                    amount: typeof value === 'number' ? value : 0,
                  })
                }
              />
              <Input
                aria-label={`${t('modules.expense.unit')} ${rowLabel}`}
                value={item.unit ?? ''}
                placeholder={t('modules.expense.unitPlaceholder')}
                onChange={(event) =>
                  onChange(index, { unit: event.target.value })
                }
              />
              <Input
                aria-label={`${t('modules.expense.remark')} ${rowLabel}`}
                value={item.remark ?? ''}
                onChange={(event) =>
                  onChange(index, { remark: event.target.value })
                }
              />
              <span className="flex items-center justify-center gap-1">
                <span
                  className="module-row-drag-handle"
                  {...{ [ROW_DRAG_HANDLE_ATTRIBUTE]: '' }}
                  aria-hidden="true"
                  title={t('common.rowDragSort.moveColumnTitle')}
                >
                  <HolderOutlined />
                </span>
                <Button
                  type="text"
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  onClick={() => onDelete(index)}
                  aria-label={t('modules.expense.deleteRowAriaLabel', {
                    index: index + 1,
                  })}
                />
              </span>
            </RowDragSortItem>
          )
        })}
      </div>
    </RowDragSortScope>
  )
}

export function ExpenseItemsSummaryBar({
  count,
  totalExpenseAmount,
}: {
  count: number
  totalExpenseAmount: number | null
}) {
  const { t } = useTranslation()
  return (
    <Typography.Text className="editor-items-summary-inline">
      {t('modules.expense.rowCount', { count })} ·{' '}
      {t('modules.expense.totalAmount')}：
      <Typography.Text strong className="tabular-nums">
        {formatAmount(totalExpenseAmount ?? 0)}
      </Typography.Text>
    </Typography.Text>
  )
}
