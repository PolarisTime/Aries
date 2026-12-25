import type { SearchParams } from '@/types/api-raw'
import type {
  ModuleFilterOption,
  ModuleFilterOptionEntry,
} from '@/types/module-page'
import { asString } from '@/utils/type-narrowing'

/** Segmented 筛选的“全部”占位值，命中时表示清空该筛选。 */
export const SEGMENTED_ALL_VALUE = '__module-filter-all__'

export function resolveSegmentedFilterValue(value: unknown): string {
  const normalized = asString(value).trim()
  return normalized || SEGMENTED_ALL_VALUE
}

/**
 * 「全部」哨兵值 → `undefined`（= 不限），其它值原样返回。
 *
 * <p>**唯一转换口**：分段筛选与下拉筛选都靠它把「全部」落回"不过滤"。
 * 两处各写一次三元表达式时，很容易一边把哨兵字符串直接提交给后端。</p>
 */
export function normalizeAllOptionValue(value: unknown): unknown {
  return value === SEGMENTED_ALL_VALUE ? undefined : value
}

export function toSegmentedOptions(
  entries: readonly ModuleFilterOptionEntry[],
): { label: string; value: string }[] {
  return entries.flatMap((entry) => {
    if ('options' in entry) {
      return entry.options.map((item: ModuleFilterOption) => ({
        label: item.label,
        value: String(item.value),
      }))
    }
    return [{ label: entry.label, value: String(entry.value) }]
  })
}

export function normalizeFilters(filters: SearchParams): SearchParams {
  const normalized: SearchParams = {}
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') {
      continue
    }
    normalized[key] = value
  }
  return normalized
}

export function buildNextFilters(
  baseFilters: SearchParams,
  key: string,
  value: unknown,
  resetKeys: readonly string[] = [],
): SearchParams {
  const nextFilters = { ...baseFilters }
  for (const resetKey of resetKeys) {
    delete nextFilters[resetKey]
  }
  if (value === undefined || value === null || value === '') {
    delete nextFilters[key]
    return nextFilters
  }
  nextFilters[key] = value
  return normalizeFilters(nextFilters)
}

const SKIP_TEXT_BLUR_COMMIT_SELECTOR =
  '.module-filter-reset-button, .module-filter-submit-button, .module-filter-active-clear'

/**
 * 判断文本框失焦的去向是否为「重置 / 查询 / 清空筛选」按钮。
 * 若是，则跳过失焦自动提交，避免点击重置前抢发一次多余查询。
 */
export function isBlurTargetSkippingTextCommit(
  relatedTarget: EventTarget | null,
): boolean {
  return (
    relatedTarget instanceof Element &&
    Boolean(relatedTarget.closest(SKIP_TEXT_BLUR_COMMIT_SELECTOR))
  )
}
