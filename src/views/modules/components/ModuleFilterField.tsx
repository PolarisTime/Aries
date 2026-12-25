import { SearchOutlined } from '@ant-design/icons'
import { DatePicker, Input, Select } from 'antd'
import type { Dayjs } from 'dayjs'
import dayjs from 'dayjs'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProjectOption } from '@/api/master/project-options'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import { resolveConfiguredSmartSelectDomain } from '@/module-system/core/smart-select-domain-tag'
import type { SearchParams } from '@/types/api-raw'
import type {
  ModuleFilterDefinition,
  ModuleFilterOption,
} from '@/types/module-page'
import { buildFormControlId } from '@/utils/form-control-id'
import { FILTER_DATE_PICKER_FORMATS } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'
import type { ModuleDateRangePreset } from '@/views/modules/components/module-date-range'
import { resolveFilterOptions } from '@/views/modules/components/module-filter-options'
import {
  isBlurTargetSkippingTextCommit,
  normalizeAllOptionValue,
  SEGMENTED_ALL_VALUE,
} from '@/views/modules/components/module-filter-utils'

interface Props {
  field: ModuleFilterDefinition
  filters: SearchParams
  submittedFilters: SearchParams
  datePresets: readonly ModuleDateRangePreset[]
  active?: boolean
  onUpdateFilter: (key: string, value: unknown) => void
  onCommitFilter: (key: string, value: unknown) => void
  onCommitTextFilter: (key: string, value: string) => void
  projectOptions: readonly ProjectOption[]
}

const EMPTY_FLAT_OPTIONS: readonly ModuleFilterOption[] = []

function ModuleFilterSelectField({
  field,
  fieldId,
  filters,
  active,
  projectOptions,
  onCommitFilter,
}: {
  field: ModuleFilterDefinition
  fieldId: string
  filters: SearchParams
  active?: boolean
  projectOptions: readonly ProjectOption[]
  onCommitFilter: (key: string, value: unknown) => void
}) {
  const { t } = useTranslation()
  /*
   * 下拉筛选必须**一层**：控件本身就是 Select，「全部」作为第一个选项（选中它 = 不限，
   * 提交时转成 undefined）。曾经这里套在 chip 按钮的 Popover 里，点开 popover 还要再点一次
   * Select 才出选项 —— 「套中套」既多一次点击，也让人分不清哪个才是真正的下拉。
   */
  const rawValue = filters[field.key]
  const value =
    typeof rawValue === 'string' || typeof rawValue === 'number'
      ? rawValue
      : SEGMENTED_ALL_VALUE
  const canClear = value !== SEGMENTED_ALL_VALUE
  const resolvedEntries = resolveFilterOptions(field, filters, projectOptions)
  const isFlatOptions = resolvedEntries.every((entry) => !('options' in entry))
  const smartDomain = isFlatOptions
    ? resolveConfiguredSmartSelectDomain(
        field.smartSortDomain,
        field.options,
        filters,
      )
    : undefined
  const allOptionLabel = t('modules.filter.all')
  const pinnedTopOptions = useMemo<ModuleFilterOption[]>(
    () => [{ label: allOptionLabel, value: SEGMENTED_ALL_VALUE }],
    [allOptionLabel],
  )
  const flatOptions = isFlatOptions
    ? (resolvedEntries as ModuleFilterOption[])
    : EMPTY_FLAT_OPTIONS
  const smartSelect = useSmartSelect<ModuleFilterOption>({
    domain: smartDomain,
    options: flatOptions,
    pinnedTopOptions,
  })

  const selectClassName = active
    ? 'module-filter-control module-filter-control-active'
    : 'module-filter-control'

  if (!smartDomain) {
    return (
      <Select
        id={fieldId}
        aria-label={field.label}
        allowClear={canClear}
        className={selectClassName}
        style={{ width: '100%' }}
        placeholder={allOptionLabel}
        value={value}
        onChange={(nextValue) =>
          onCommitFilter(field.key, normalizeAllOptionValue(nextValue))
        }
        options={[...pinnedTopOptions, ...resolvedEntries]}
      />
    )
  }

  return (
    <Select
      id={fieldId}
      aria-label={field.label}
      allowClear={canClear}
      className={selectClassName}
      style={{ width: '100%' }}
      placeholder={allOptionLabel}
      value={value}
      showSearch={smartSelect.showSearch}
      onSelect={smartSelect.onSelect}
      onOpenChange={smartSelect.onOpenChange}
      onChange={(nextValue) =>
        onCommitFilter(field.key, normalizeAllOptionValue(nextValue))
      }
      options={smartSelect.options}
    />
  )
}

export function ModuleFilterField({
  field,
  filters,
  submittedFilters,
  datePresets,
  active,
  onUpdateFilter,
  onCommitFilter,
  onCommitTextFilter,
  projectOptions,
}: Props) {
  const { t } = useTranslation()
  const fieldId = buildFormControlId('module-filter', field.key)

  if (field.type === 'select') {
    return (
      <ModuleFilterSelectField
        field={field}
        fieldId={fieldId}
        filters={filters}
        active={active}
        projectOptions={projectOptions}
        onCommitFilter={onCommitFilter}
      />
    )
  }

  if (field.type === 'dateRange') {
    const value = filters[field.key]
    const rangeValue =
      Array.isArray(value) && value.length === 2
        ? ([dayjs(String(value[0])), dayjs(String(value[1]))] as [Dayjs, Dayjs])
        : undefined
    const rangeClassName = active
      ? 'module-filter-control module-filter-control-range module-filter-control-active'
      : 'module-filter-control module-filter-control-range'

    return (
      <DatePicker.RangePicker
        id={{
          start: `${fieldId}-start`,
          end: `${fieldId}-end`,
        }}
        aria-label={field.label}
        className={rangeClassName}
        value={rangeValue}
        format={FILTER_DATE_PICKER_FORMATS}
        separator="–"
        presets={datePresets.map(({ label, value }) => ({ label, value }))}
        onChange={(dates) => {
          const nextValue =
            dates?.[0] && dates[1]
              ? [dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')]
              : undefined
          onCommitFilter(field.key, nextValue)
        }}
      />
    )
  }

  const committedValue = asString(submittedFilters[field.key])
  const inputClassName = active
    ? 'module-filter-control module-filter-control-input module-filter-control-active'
    : 'module-filter-control module-filter-control-input'

  return (
    <Input
      id={fieldId}
      name={field.key}
      allowClear
      className={inputClassName}
      style={{ width: '100%' }}
      prefix={<SearchOutlined className="module-filter-input-search-icon" />}
      placeholder={
        field.placeholder ||
        t('modules.filter.inputPlaceholder', { label: field.label })
      }
      value={asString(filters[field.key])}
      onChange={(event) => onUpdateFilter(field.key, event.target.value)}
      onBlur={(event) => {
        if (isBlurTargetSkippingTextCommit(event.relatedTarget)) return
        if (event.target.value.trim() === committedValue.trim()) return
        onCommitTextFilter(field.key, event.target.value)
      }}
      onPressEnter={(event) =>
        onCommitTextFilter(field.key, event.currentTarget.value)
      }
    />
  )
}
