import { isEqual } from 'es-toolkit'
import type { TFunction } from 'i18next'
import type { SearchParams } from '@/types/api-raw'
import type {
  ModuleFilterDefinition,
  ModuleFilterOption,
  ModuleFilterOptionEntry,
  ModulePageConfig,
} from '@/types/module-page'
import { resolveFilterOptions } from '@/views/modules/components/module-filter-options'

export interface ActiveFilterSummaryItem {
  key: string
  label: string
  value: string
}

export function hasFilterValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false
  if (Array.isArray(value)) return value.some(hasFilterValue)
  return true
}

function flattenOptions(
  entries: readonly ModuleFilterOptionEntry[],
): ModuleFilterOption[] {
  const flat: ModuleFilterOption[] = []
  for (const entry of entries) {
    if ('options' in entry) {
      flat.push(...entry.options)
    } else {
      flat.push(entry)
    }
  }
  return flat
}

function formatActiveFilterValue(
  field: ModuleFilterDefinition | undefined,
  rawValue: unknown,
  submittedFilters: SearchParams,
): string {
  if (Array.isArray(rawValue)) {
    return rawValue
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
      .join(' ~ ')
  }
  const text = String(rawValue ?? '').trim()
  if (!text) return ''
  if (field && (field.options || typeof field.options === 'function')) {
    const resolved = flattenOptions(
      resolveFilterOptions(field, submittedFilters, []),
    )
    const matched = resolved.find((option) => String(option.value) === text)
    if (matched) return String(matched.label)
  }
  return text
}

/**
 * 把当前生效的非默认筛选条件映射为命令区轻徽章浮层的可读明细列表。
 *
 * <p>判定口径与 {@link countActiveFilters} 保持 100% 一致：
 * 只包含与 `defaultFilters` 不同的非空条件，确保条数与徽章数字严格对齐。</p>
 */
export function buildActiveFilterSummaryItems({
  config,
  submittedFilters,
  defaultFilters,
  t,
}: {
  config: Pick<ModulePageConfig, 'filters'>
  submittedFilters: SearchParams
  defaultFilters: SearchParams
  t: TFunction
}): ActiveFilterSummaryItem[] {
  const items: ActiveFilterSummaryItem[] = []
  for (const [key, rawValue] of Object.entries(submittedFilters)) {
    if (!hasFilterValue(rawValue)) continue
    if (key in defaultFilters && isEqual(rawValue, defaultFilters[key]))
      continue

    const field = config.filters.find((candidate) => candidate.key === key)
    const label =
      field?.label || (key === 'keyword' ? t('common.keyword') : key)
    const value = formatActiveFilterValue(field, rawValue, submittedFilters)
    if (!value) continue

    items.push({ key, label, value })
  }
  return items
}
