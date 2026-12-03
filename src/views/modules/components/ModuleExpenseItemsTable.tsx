import { Checkbox, Input, InputNumber, Select, Spin, Typography } from 'antd'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CreatedExpenseMaterial } from '@/api/master/materials'
import {
  RowDragSortItem,
  RowDragSortMoveButtons,
  RowDragSortScope,
} from '@/components/table/row-drag'
import { useSmartSelect } from '@/hooks/useSmartSelect'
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
  materialOptions: MaterialOption[]
  materialSearch: MaterialSearchController
  onChange: (patch: Partial<DocumentChargeItemDraft>) => void
  onCreateExpense: (name: string) => Promise<CreatedExpenseMaterial | undefined>
  t: (key: string, values?: Record<string, unknown>) => string
}

/**
 * 费用名称下拉：本地候选与远程搜索结果合并展示；输入不存在项时展示快捷创建入口，
 * 创建成功后静默写入商品资料并回填当前行。
 */
function ChargeNameSelect({
  item,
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
      showSearch={smartSelect.showSearch}
      value={materialId || undefined}
      placeholder={t('modules.expense.chargeNamePlaceholder')}
      style={{ width: '100%' }}
      options={smartSelect.options}
      onSelect={smartSelect.onSelect}
      onOpenChange={smartSelect.onOpenChange}
      popupRender={(menu) => (
        <>
          {menu}
          {showQuickCreate ? (
            <button
              type="button"
              className="w-full px-3 py-2 text-left text-blue-600 hover:bg-gray-50"
              onClick={() => {
                void handleCreate()
              }}
            >
              + {t('modules.expense.quickCreate', { name: trimmedSearchText })}
            </button>
          ) : null}
        </>
      )}
      notFoundContent={
        materialSearch.searching ? (
          <Spin size="small" />
        ) : (
          <div className="px-3 py-2 text-gray-500">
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

const EXPENSE_GRID_STYLE = {
  gridTemplateColumns: EXPENSE_GRID_COLUMNS.join(' '),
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
  const allSelected =
    expenseItems.length > 0 && selectedItemIds.length === expenseItems.length

  const selectedItemIdsSet = useMemo(
    () => new Set(selectedItemIds),
    [selectedItemIds],
  )

  return (
    <RowDragSortScope
      enabled={Boolean(onReorder)}
      rowIds={rowKeys}
      onReorder={(nextRowKeys) => onReorder?.(nextRowKeys)}
    >
      <div className="overflow-auto rounded border border-gray-200 bg-gray-50">
        <div
          className="grid items-center gap-4 bg-gray-100 px-3 py-2 font-medium text-gray-600"
          style={EXPENSE_GRID_STYLE}
        >
          <span className="flex items-center justify-center">
            <Checkbox
              checked={allSelected}
              onChange={(event) => onSelectAll(event.target.checked)}
              aria-label={t('modules.expense.selectAllAriaLabel')}
            />
          </span>
          {/* 序号列: 不再放拖动抓手 —— 整行长按即可拖动(共享能力), 抓手在此处从无实现 */}
          <span className="flex items-center justify-center text-gray-400">
            <span>#</span>
          </span>
          <span>{t('modules.expense.chargeName')}</span>
          <span className="text-right">{t('modules.expense.amount')}</span>
          <span>{t('modules.expense.unit')}</span>
          <span>{t('modules.expense.remark')}</span>
          <span>{t('common.actions')}</span>
        </div>
        {!expenseItems.length ? (
          <div className="px-3 py-6 text-center text-gray-500">
            {t('modules.expense.emptyHint')}
          </div>
        ) : null}
        {expenseItems.map((item, index) => (
          <RowDragSortItem
            key={rowKeys[index]}
            rowKey={rowKeys[index]}
            className="grid items-center gap-4 border-b border-gray-200 px-3 py-2"
            style={EXPENSE_GRID_STYLE}
          >
            <span className="flex items-center justify-center">
              <Checkbox
                checked={selectedItemIdsSet.has(item.id ?? '')}
                onChange={(event) =>
                  onSelectedChange(item.id ?? '', event.target.checked)
                }
              />
            </span>
            <span className="flex items-center justify-center text-gray-400">
              <span>{index + 1}</span>
            </span>
            <ChargeNameSelect
              item={item}
              materialOptions={materialOptions}
              materialSearch={materialSearch}
              onChange={(patch) => onChange(index, patch)}
              onCreateExpense={onCreateExpense}
              t={t}
            />
            <InputNumber
              value={item.amount}
              min={0}
              precision={2}
              /*
               * 金额改为直接填写：去掉上下步进器（窄列里它只占宽度、几乎没人点），
               * 保留数字输入语义 —— min/precision 仍在，键盘 ↑/↓ 仍可微调。
               */
              controls={false}
              className="w-full"
              onChange={(value) =>
                onChange(index, {
                  amount: typeof value === 'number' ? value : 0,
                })
              }
            />
            <Input
              value={item.unit ?? ''}
              placeholder={t('modules.expense.unitPlaceholder')}
              onChange={(event) =>
                onChange(index, { unit: event.target.value })
              }
            />
            <Input
              value={item.remark ?? ''}
              onChange={(event) =>
                onChange(index, { remark: event.target.value })
              }
            />
            <span className="flex items-center justify-center gap-1">
              {/* 拖动排序的非拖动替代(WCAG 2.2 SC 2.5.7): 点击即可上移/下移, 不用拖 */}
              <RowDragSortMoveButtons rowId={rowKeys[index]} />
              <button
                type="button"
                className="text-red-500 hover:text-red-700"
                onClick={() => onDelete(index)}
                aria-label={t('modules.expense.deleteRowAriaLabel', {
                  index: index + 1,
                })}
              >
                🗑
              </button>
            </span>
          </RowDragSortItem>
        ))}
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
      <Typography.Text strong>
        {formatAmount(totalExpenseAmount ?? 0)}
      </Typography.Text>
    </Typography.Text>
  )
}
