import { DownOutlined, SearchOutlined, UpOutlined } from '@ant-design/icons'
import { Button, Form, Input } from 'antd'
import { isEqual } from 'es-toolkit'
import { type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ModuleResetButton } from '@/components/ModuleResetButton'
import {
  resolveMasterOptionRequirements,
  useMasterOptions,
} from '@/hooks/useMasterOptions'
import type { SearchParams } from '@/types/api-raw'
import type { ModulePageConfig } from '@/types/module-page'
import { asString } from '@/utils/type-narrowing'
import { ModuleFilterField } from '@/views/modules/components/ModuleFilterField'
import { buildDateRangePresets } from '@/views/modules/components/module-date-range'
import {
  resolveFilterRow,
  sortFilterFieldsByRow,
} from '@/views/modules/components/module-filter-rows'
import { hasFilterValue } from '@/views/modules/components/module-filter-summary-items'
import {
  buildNextFilters,
  isBlurTargetSkippingTextCommit,
  normalizeFilters,
} from '@/views/modules/components/module-filter-utils'
import { ModuleFilterChip, ModuleQuickFilterChip } from './ModuleFilterChip'

/**
 * 筛选区默认可见的网格列数：1 行 × 4 列（超出的条件收进同排「展开」按钮）。
 *
 * <p>列宽由 CSS 的 4 列等宽网格决定，这里按列跨度控制「首行渲染哪些条件」——
 * 多出来的字段整个不挂载，避免 `display:none` 留下空网格单元撑出多余行高。</p>
 */
const FILTER_VISIBLE_LIMIT = 4

type FilterRenderEntry =
  | { kind: 'keyword'; key: 'keyword'; row: number; span: number }
  | {
      kind: 'field'
      key: string
      row: number
      span: number
      field: ModulePageConfig['filters'][number]
    }

/**
 * 计算筛选项在 4 列网格里占据的列数。
 *
 * <p>日期区间（`dateRange`）需要完整显示起止两个完整日期，未显式配置 `span` 时默认占 2 列，
 * 避免在 4 列等宽网格里被挤压截断；其余控件默认占 1 列。</p>
 */
function resolveFilterSpan(field: { type?: string; span?: number }): number {
  if (typeof field.span === 'number' && field.span >= 1) {
    return Math.min(field.span, FILTER_VISIBLE_LIMIT)
  }
  return field.type === 'dateRange' ? 2 : 1
}

function buildOrderedFilterEntries(
  sortedFilters: ModulePageConfig['filters'],
  includeDefaultKeyword: boolean,
): FilterRenderEntry[] {
  const entries: FilterRenderEntry[] = sortedFilters.map((field) => ({
    kind: 'field',
    key: field.key,
    row: resolveFilterRow(field),
    span: resolveFilterSpan(field),
    field,
  }))
  if (!includeDefaultKeyword) {
    return entries
  }
  const keywordRow = resolveFilterRow({ key: 'keyword' })
  const keywordEntry: FilterRenderEntry = {
    kind: 'keyword',
    key: 'keyword',
    row: keywordRow,
    span: 1,
  }
  const insertIndex = entries.findIndex((entry) => entry.row >= keywordRow)
  if (insertIndex === -1) {
    entries.push(keywordEntry)
  } else {
    entries.splice(insertIndex, 0, keywordEntry)
  }
  return entries
}

function selectCollapsedEntries(
  entries: readonly FilterRenderEntry[],
): FilterRenderEntry[] {
  const selected: FilterRenderEntry[] = []
  let usedSpan = 0
  for (const entry of entries) {
    if (selected.length > 0 && usedSpan + entry.span > FILTER_VISIBLE_LIMIT) {
      break
    }
    selected.push(entry)
    usedSpan += entry.span
  }
  return selected
}

interface Props {
  config: ModulePageConfig
  filters: SearchParams
  defaultFilters?: SearchParams
  submittedFilters: SearchParams
  /** 显示明确的「查询」主按钮（选单器等独立筛选场景） */
  showSubmitButton?: boolean
  /**
   * 是否在筛选行末尾渲染「重置」。
   *
   * <p>业务列表页传 `false`：重置下移到工具行右侧，与「已选择 / 清除 / 刷新」同组 ——
   * 原先它被 `margin-left: auto` 顶到整行最右端，左边一大片空白、右边孤零零一个按钮，
   * 还和下一行右侧的图标簇上下叠着，这就是"筛选区按钮显示不对"的来源。
   * 选单器这类没有工具行的场景保持默认 `true`。</p>
   */
  showResetButton?: boolean
  onUpdateFilter: (key: string, value: unknown) => void
  onApplyFilters: (filters: SearchParams) => void
  onReset: () => void
}

const EMPTY_FILTERS: SearchParams = {}

/** 文本提交的最小节流间隔(毫秒): 连续回车/失焦不重复触发查询。 */
const TEXT_COMMIT_THROTTLE_MS = 100

/**
 * 文本提交节流器: 间隔内的重复提交直接丢弃。
 * 时间戳与 Date.now() 都封装在闭包里 —— 组件渲染期既不读 ref 也不调用不纯函数,
 * React Compiler 才能优化本组件; 事件回调里的节流口径与原先逐字一致。
 */
function createTextCommitThrottle() {
  let lastCommittedAt = 0
  return (commit: () => void) => {
    const now = Date.now()
    if (now - lastCommittedAt < TEXT_COMMIT_THROTTLE_MS) return
    lastCommittedAt = now
    commit()
  }
}

function isSameFilterPreset(left: SearchParams, right: SearchParams) {
  const leftEntries = Object.entries(normalizeFilters(left)).toSorted()
  const rightEntries = Object.entries(normalizeFilters(right)).toSorted()
  return (
    leftEntries.length === rightEntries.length &&
    leftEntries.every(([key, value], index) => {
      const [rightKey, rightValue] = rightEntries[index]
      return key === rightKey && String(value) === String(rightValue)
    })
  )
}

interface FilterFieldProps {
  /** 字段名（渲染在控件左侧） */
  label: string
  className?: string
  /** 在网格里占几列（默认 1）；日期区间这类宽控件默认 2 */
  span?: number
  children: ReactNode
}

/**
 * 筛选项外壳：字段名在控件左侧，一整行按「标签 + 控件」等距排开。
 *
 * <p>标签用 `<span>` 而不是 `<label>`：控件自己带 `aria-label`（文案与本处可见标签同一份），
 * 再套一层 `<label>` 会让同一个字段出现两个名字，部分读屏组合会念两遍。</p>
 */
function FilterField({ label, className, span, children }: FilterFieldProps) {
  return (
    <div
      className={
        className ? `module-filter-field ${className}` : 'module-filter-field'
      }
      // 占多列时用行内样式：列数来自配置，类名无法覆盖任意 span 值
      style={span && span > 1 ? { gridColumn: `span ${span}` } : undefined}
    >
      <span className="module-filter-field-label">{label}</span>
      {children}
    </div>
  )
}

export function ModuleFilterToolbar({
  config,
  filters,
  defaultFilters = EMPTY_FILTERS,
  submittedFilters,
  showSubmitButton = false,
  showResetButton = true,
  onUpdateFilter,
  onApplyFilters,
  onReset,
}: Props) {
  const { t } = useTranslation()
  // 惰性初始化: 节流时钟在整个生命周期内是同一个实例, 等价于原来的 ref
  const [runThrottledCommit] = useState(createTextCommitThrottle)
  const optionRequirements = resolveMasterOptionRequirements(config.filters)
  const customerId = asString(filters.customerId).trim() || undefined
  const { projects: projectOptions } = useMasterOptions(
    optionRequirements,
    true,
    customerId,
    { loadAllProjectsWithoutCustomer: true },
  )
  const [openChipKey, setOpenChipKey] = useState<string | null>(null)
  const toggleChip = (key: string, open: boolean) =>
    setOpenChipKey(open ? key : null)

  /*
   * 行分组走统一默认规则：往来方（客户/供应商/物流商）与项目默认排第二行，
   * 单据自身属性（单号/状态/日期/结算主体）排第一行；页面配置写 `row` 可覆盖。
   * 见 module-filter-rows.ts。
   */
  const sortedFilters = sortFilterFieldsByRow(config.filters)
  const quickFilters = config.quickFilters || []
  const datePresets = useMemo(() => buildDateRangePresets(t), [t])
  const activeQuickFilterKey = quickFilters.find((filter) =>
    isSameFilterPreset(submittedFilters, {
      ...defaultFilters,
      ...filter.values,
    }),
  )?.key
  const commitFilter = (
    key: string,
    value: unknown,
    resetKeys: readonly string[] = [],
  ) => {
    onUpdateFilter(key, value)
    onApplyFilters(buildNextFilters(submittedFilters, key, value, resetKeys))
  }
  const commitTextFilter = (key: string, value: string) => {
    runThrottledCommit(() => {
      const normalizedValue = value.trim()
      onUpdateFilter(key, normalizedValue)
      onApplyFilters(
        buildNextFilters(
          {
            ...submittedFilters,
            ...normalizeFilters(
              Object.fromEntries(
                Object.entries(filters).filter(
                  ([filterKey]) =>
                    config.filters.find((field) => field.key === filterKey)
                      ?.type !== 'input',
                ),
              ),
            ),
          },
          key,
          normalizedValue,
        ),
      )
    })
  }

  const hasConfigKeywordFilter = config.filters.some(
    (field) => field.key === 'keyword',
  )
  const includeDefaultKeyword =
    !config.hideKeywordFilter && !hasConfigKeywordFilter

  /*
   * 筛选区的折叠：首行最多 4 列（`FILTER_VISIBLE_LIMIT`），超出的收进同排「展开」按钮。
   * 顺序与行分组统一由 `orderedEntries` 给出，避免切片与渲染顺序分叉。
   */
  const orderedEntries = buildOrderedFilterEntries(
    sortedFilters,
    includeDefaultKeyword,
  )
  const collapsedEntries = selectCollapsedEntries(orderedEntries)
  const collapsible = collapsedEntries.length < orderedEntries.length
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const visibleEntries =
    collapsible && !filtersExpanded ? collapsedEntries : orderedEntries
  const hiddenCount = collapsible
    ? Math.max(0, orderedEntries.length - collapsedEntries.length)
    : 0
  const showToggle = collapsible

  const filterRowGroups = (() => {
    const groups: Array<{
      row: number
      entries: FilterRenderEntry[]
    }> = []
    for (const entry of visibleEntries) {
      const last = groups.at(-1)
      if (last && last.row === entry.row) last.entries.push(entry)
      else groups.push({ row: entry.row, entries: [entry] })
    }
    return groups
  })()

  const isFieldActive = (key: string): boolean => {
    const value = filters[key]
    if (!hasFilterValue(value)) return false
    return !(key in defaultFilters) || !isEqual(value, defaultFilters[key])
  }

  /*
   * 文本筛选：前缀搜索图标（不再塞 Enter 键帽遮挡提示），非默认值时边框微亮。
   */
  const renderTextField = (
    key: string,
    label: string,
    placeholder: string,
    committedValue: string,
    span?: number,
  ) => (
    <FilterField key={key} label={label} span={span}>
      <Input
        name={key}
        allowClear
        aria-label={label}
        aria-keyshortcuts="Enter"
        className={
          isFieldActive(key)
            ? 'module-filter-control module-filter-control-input module-filter-control-active'
            : 'module-filter-control module-filter-control-input'
        }
        prefix={<SearchOutlined className="module-filter-input-search-icon" />}
        placeholder={placeholder}
        value={asString(filters[key])}
        onChange={(event) => onUpdateFilter(key, event.target.value)}
        onClear={() => commitTextFilter(key, '')}
        onBlur={(event) => {
          if (isBlurTargetSkippingTextCommit(event.relatedTarget)) return
          if (event.target.value.trim() === committedValue.trim()) return
          commitTextFilter(key, event.target.value)
        }}
        onPressEnter={(event) =>
          commitTextFilter(key, event.currentTarget.value)
        }
      />
    </FilterField>
  )

  /*
   * 单个筛选项的渲染：按 `type` 分派到输入框 / 日期区间 / 下拉按钮。
   */
  const renderFilterField = (
    field: ModulePageConfig['filters'][number],
    span: number,
  ) => {
    if (field.type === 'input') {
      return renderTextField(
        field.key,
        field.label,
        field.placeholder ||
          t('modules.filter.inputPlaceholder', { label: field.label }),
        asString(submittedFilters[field.key]),
        span,
      )
    }
    if (field.type === 'dateRange' || field.type === 'select') {
      return (
        <FilterField
          key={field.key}
          label={field.label}
          className={
            field.type === 'dateRange' ? 'module-filter-field-range' : undefined
          }
          span={span}
        >
          <ModuleFilterField
            field={field}
            filters={filters}
            submittedFilters={submittedFilters}
            datePresets={datePresets}
            active={isFieldActive(field.key)}
            onUpdateFilter={onUpdateFilter}
            onCommitFilter={(key, value) =>
              commitFilter(key, value, field.resetKeysOnChange)
            }
            onCommitTextFilter={commitTextFilter}
            projectOptions={projectOptions}
          />
        </FilterField>
      )
    }
    /*
     * 只剩「分段按钮」类筛选走 chip：它的面板里是 Radio 组，本身就是一层，不会再套下拉。
     * 下拉筛选（select）已改为上面那条内联 Select —— 之前 chip → Popover → Select 的三层
     * 结构就是用户说的「套中套」。
     */
    return (
      <FilterField key={field.key} label={field.label} span={span}>
        <ModuleFilterChip
          field={field}
          filters={filters}
          submittedFilters={submittedFilters}
          projectOptions={projectOptions}
          open={openChipKey === field.key}
          onToggle={(open) => toggleChip(field.key, open)}
          onUpdateFilter={onUpdateFilter}
          onApplyFilters={onApplyFilters}
        />
      </FilterField>
    )
  }

  const visibleFields = filterRowGroups.flatMap((group) =>
    group.entries.map((entry) =>
      entry.kind === 'keyword'
        ? renderTextField(
            'keyword',
            t('common.keyword'),
            t('common.pleaseInput'),
            asString(submittedFilters.keyword),
            entry.span,
          )
        : renderFilterField(entry.field, entry.span),
    ),
  )
  const visibleSpan = visibleEntries.reduce((sum, entry) => sum + entry.span, 0)
  const hasTailActions = showResetButton || showSubmitButton || showToggle
  // 首行刚好占满 4 列且有尾格动作（含折叠态的「展开」）时启用 4 列 + auto 单行网格，避免动作另起一行浪费高度
  const fourInlineGrid = hasTailActions && visibleSpan === FILTER_VISIBLE_LIMIT

  return (
    <Form
      colon={false}
      className="module-filter-toolbar"
      aria-label={t('modules.filter.conditions')}
    >
      {/*
        方案 A（QueryFilter 网格尾格收口）：字段统一落入 4 列等宽网格，
        动作条横排收口在末行最右格，零左缘缩进、无右侧独立竖列。
      */}
      <div
        className={
          fourInlineGrid
            ? 'module-filter-grid module-filter-grid--four-inline'
            : 'module-filter-grid'
        }
      >
        {visibleFields}
        {hasTailActions ? (
          <div className="module-filter-tail-actions">
            {showResetButton ? (
              <span
                className="inline-flex"
                onMouseDown={(event) => event.preventDefault()}
              >
                <ModuleResetButton onClick={onReset} />
              </span>
            ) : null}
            {showSubmitButton ? (
              <Button
                className="module-filter-submit-button"
                type="primary"
                icon={<SearchOutlined />}
                onClick={() => onApplyFilters(filters)}
              >
                {t('common.search')}
              </Button>
            ) : showResetButton ? (
              <Button
                className="module-filter-submit-button"
                color="primary"
                variant="filled"
                icon={<SearchOutlined />}
                onClick={() => onApplyFilters(filters)}
              >
                {t('common.search')}
              </Button>
            ) : null}
            {showToggle ? (
              <Button
                className="module-filter-toggle-button"
                aria-expanded={filtersExpanded}
                icon={filtersExpanded ? <UpOutlined /> : <DownOutlined />}
                onClick={() => setFiltersExpanded((expanded) => !expanded)}
              >
                {filtersExpanded
                  ? t('common.collapse')
                  : t('modules.filter.expandMore', { count: hiddenCount })}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {quickFilters.length > 0 ? (
        <div className="module-filter-form-row">
          <ModuleQuickFilterChip
            quickFilters={quickFilters}
            defaultFilters={defaultFilters}
            activeKey={activeQuickFilterKey}
            open={openChipKey === 'quick-filters'}
            onToggle={(open) => toggleChip('quick-filters', open)}
            onApplyFilters={onApplyFilters}
          />
        </div>
      ) : null}
    </Form>
  )
}
