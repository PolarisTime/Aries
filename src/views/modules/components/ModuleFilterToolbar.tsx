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
  normalizeFilters,
} from '@/views/modules/components/module-filter-utils'
import { ModuleFilterChip, ModuleQuickFilterChip } from './ModuleFilterChip'

/**
 * 筛选区默认可见的字段数：每行 4 个 × 2 行。
 *
 * <p>列宽由 CSS 的 4 列等宽网格决定，这里只控制「渲染几个」——多出来的字段
 * 整个不挂载，因此不会因为 `display:none` 留下空网格单元把第三行撑出来。</p>
 */
const FILTER_VISIBLE_LIMIT = 8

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
  /** 在网格里占几列（默认 1）；日期区间这类宽控件用 2 */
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
  const pillFilters = sortedFilters.filter((field) => field.type === 'input')
  const dateRangeFilters = sortedFilters.filter(
    (field) => field.type === 'dateRange',
  )
  const chipFilters = sortedFilters.filter(
    (field) => field.type !== 'input' && field.type !== 'dateRange',
  )

  /*
   * 筛选区的折叠：每行 4 个等宽字段、默认显示 2 行（8 个），超出的收进「展开」。
   *
   * <p>折叠只在字段数超过 {@link FILTER_VISIBLE_LIMIT} 时生效；未超出时与改造前完全一致，
   * 不渲染切换按钮，也不会因为多一层容器改变外观。</p>
   *
   * <p>顺序按「文本 → 日期区间 → 选择/按钮」的分组渲染，因此这里按同一口径拼出**渲染顺序**的
   * 字段数组，再决定哪 8 个可见 —— 否则折叠会按配置顺序切片、渲染却按分组，切出来的
   * 前 8 个与屏幕上多出来的那几个对不上。</p>
   */
  const renderedFieldCount =
    (hasConfigKeywordFilter || config.hideKeywordFilter ? 0 : 1) +
    pillFilters.length +
    dateRangeFilters.length +
    chipFilters.length
  const collapsible = renderedFieldCount > FILTER_VISIBLE_LIMIT
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const visibleLimit =
    collapsible && !filtersExpanded
      ? FILTER_VISIBLE_LIMIT
      : Number.POSITIVE_INFINITY

  /*
   * 每个字段带「渲染序位」，按序位判断是否落在可见区内。
   * 统一用 `isVisible(slot)` 而不是各自切片，避免三处各写一份「前 8 个」。
   */
  const keywordVisible =
    !config.hideKeywordFilter && !hasConfigKeywordFilter && 0 < visibleLimit

  /*
   * 渲染顺序 = 配置顺序（`row` 升序、同 row 内按声明顺序），**不再按控件类型分组**。
   *
   * <p>分组渲染会让配置里的 `row` 失效：销售订单的「项目名称」标了 `row: 2`，
   * 但因为它属于 select 分组，实际被排到了日期区间之后、落进第一行。改成单次有序遍历后，
   * 页面配置写第几个就渲染第几个，`row` 也真正决定它落在第几行。</p>
   */
  const orderedFields = sortedFilters
  const isVisible = (slot: number) => slot < visibleLimit
  const fieldSlot = (field: (typeof orderedFields)[number]) =>
    (keywordVisible ? 1 : 0) + orderedFields.indexOf(field)
  const hiddenCount = collapsible
    ? Math.max(0, renderedFieldCount - FILTER_VISIBLE_LIMIT)
    : 0
  /*
   * 折叠开关仅在存在被隐藏字段（> 8 个）时显示；
   * 5~8 个条件的页面直接落入 4 列网格末行尾格，不再显示灰色禁用按钮。
   */
  const showToggle = collapsible

  /*
   * **真正的换行**：`row` 只做排序不会换行 —— 网格会自动把后面 row 的字段填进
   * 上一行的空位（实测「客户名称/项目名称」写了第二行，仍被塞进第一行第 3、4 格）。
   * 所以按解析后的行号**切成若干组**，每组各自是一个 4 列网格，行与行之间才是硬的。
   */
  const visibleFieldKeys = new Set(
    orderedFields
      .filter((field) => isVisible(fieldSlot(field)))
      .map((field) => field.key),
  )
  const filterRowGroups = (() => {
    const groups: Array<{
      row: number
      fields: Array<(typeof orderedFields)[number]>
    }> = []
    for (const field of orderedFields) {
      if (!visibleFieldKeys.has(field.key)) continue
      const row = resolveFilterRow(field)
      const last = groups.at(-1)
      if (last && last.row === row) last.fields.push(field)
      else groups.push({ row, fields: [field] })
    }
    return groups
  })()
  const keywordRow = resolveFilterRow({ key: 'keyword' })
  /*
   * 关键字按自己的行号插进对应分组的最前面。没有任何分组时（配置只有关键字一个条件）
   * 补一个空分组，否则关键字无处可落。
   */
  if (keywordVisible && filterRowGroups.length === 0) {
    filterRowGroups.push({ row: keywordRow, fields: [] })
  }
  const keywordGroupIndex = Math.max(
    0,
    filterRowGroups.findIndex((group) => group.row >= keywordRow),
  )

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
        onBlur={(event) => {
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
  const renderFilterField = (field: (typeof orderedFields)[number]) => {
    if (field.type === 'input') {
      return renderTextField(
        field.key,
        field.label,
        field.placeholder ||
          t('modules.filter.inputPlaceholder', { label: field.label }),
        asString(submittedFilters[field.key]),
        field.span,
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
          span={field.span}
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
      <FilterField key={field.key} label={field.label} span={field.span}>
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

  const visibleFields = filterRowGroups.flatMap((group, groupIndex) => {
    const items: ReactNode[] = []
    if (keywordVisible && groupIndex === keywordGroupIndex) {
      items.push(
        renderTextField(
          'keyword',
          t('common.keyword'),
          t('common.pleaseInput'),
          asString(submittedFilters.keyword),
        ),
      )
    }
    for (const field of group.fields) {
      items.push(renderFilterField(field))
    }
    return items
  })
  const hasMultiSpanField = filterRowGroups.some((group) =>
    group.fields.some((field) => (field.span ?? 1) > 1),
  )
  const fourInlineGrid =
    !showToggle && visibleFields.length === 4 && !hasMultiSpanField
  const hasTailActions = showResetButton || showSubmitButton || showToggle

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
            {showResetButton ? <ModuleResetButton onClick={onReset} /> : null}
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
