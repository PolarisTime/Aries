import { buildPinyinSearchTokens } from '@/utils/pinyin-search'

/**
 * 下拉智能排序的纯排序与两段分组引擎（全站唯一实现出口）。
 *
 * <p>交互口径：</p>
 * <ul>
 *   <li><b>空搜索态</b>：当可选项总数 ≥ {@link SMART_SELECT_MIN_OPTIONS_FOR_GROUPING}（6 条）且
 *       当前账号在该实体域存在命中的常用记录时，分成「最近常用（最多 5 条，按 Frecency 降序）」+
 *       「全部（去重后的其余选项，保持原顺序）」两段；否则平铺原顺序。</li>
 *   <li><b>搜索态</b>：自动切回平铺列表（不跨组隔离），按「精确 > 原文前缀 > 拼音首字母前缀 >
 *       拼音全拼前缀 > 子串包含」相关性分层，同档按 Frecency 降序破平局，再按原始顺序稳定兜底。</li>
 *   <li><b>特殊项保护</b>：置顶项（如筛选「全部」）与置底项（如费用快捷新增）不参与分组与打分；
 *       禁用项（如已停用的历史快照回显项）不晋升到「最近常用」。</li>
 * </ul>
 */

/** 「最近常用」分组最多展示条数。 */
export const SMART_SELECT_MAX_RECENT = 5

/** 启用两段分组的最小候选数量（≤ 5 条一屏可直接扫完，拆分组反而增加视觉噪音）。 */
export const SMART_SELECT_MIN_OPTIONS_FOR_GROUPING = 6

export interface SmartSelectBaseOption {
  label: string
  value: string | number | boolean
  disabled?: boolean
}

export interface SmartSelectOptionGroup<
  OptionType extends SmartSelectBaseOption = SmartSelectBaseOption,
> {
  label: string
  title: string
  options: OptionType[]
}

export type SmartSelectOptionEntry<
  OptionType extends SmartSelectBaseOption = SmartSelectBaseOption,
> = OptionType | SmartSelectOptionGroup<OptionType>

export interface SmartSelectGroupLabels {
  recent: string
  all: string
}

export interface BuildSmartSelectOptionsInput<
  OptionType extends SmartSelectBaseOption,
> {
  options: readonly OptionType[]
  scores: ReadonlyMap<string, number>
  isSearching: boolean
  labels: SmartSelectGroupLabels
  pinnedTopOptions?: readonly OptionType[]
  pinnedBottomOptions?: readonly OptionType[]
}

export interface BuildSmartSelectOptionsResult<
  OptionType extends SmartSelectBaseOption,
> {
  options: SmartSelectOptionEntry<OptionType>[]
  isGrouped: boolean
}

function optionKeyOf(option: Pick<SmartSelectBaseOption, 'value'>): string {
  return String(option.value)
}

/** 按 value 去重并保持首次出现顺序，避免 pinned / 历史快照与候选重复造成 React duplicate key。 */
function dedupeOptions<OptionType extends SmartSelectBaseOption>(
  list: readonly OptionType[],
  excludedKeys?: ReadonlySet<string>,
): OptionType[] {
  const seen = new Set<string>(excludedKeys)
  const result: OptionType[] = []
  for (const item of list) {
    const key = optionKeyOf(item)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(item)
  }
  return result
}

/** 构建最终传给 antd `Select` 的 `options`（空搜索两段分组 / 搜索态平铺）。 */
export function buildSmartSelectDisplayOptions<
  OptionType extends SmartSelectBaseOption,
>({
  options,
  scores,
  isSearching,
  labels,
  pinnedTopOptions = [],
  pinnedBottomOptions = [],
}: BuildSmartSelectOptionsInput<OptionType>): BuildSmartSelectOptionsResult<OptionType> {
  const top = dedupeOptions(pinnedTopOptions)
  const topKeys = new Set(top.map(optionKeyOf))
  const bottom = dedupeOptions(pinnedBottomOptions, topKeys)
  const reservedKeys = new Set([...topKeys, ...bottom.map(optionKeyOf)])
  const main = dedupeOptions(options, reservedKeys)

  if (
    isSearching ||
    scores.size === 0 ||
    main.length < SMART_SELECT_MIN_OPTIONS_FOR_GROUPING
  ) {
    return {
      options: [...top, ...main, ...bottom],
      isGrouped: false,
    }
  }

  const scoredCandidates: Array<{
    option: OptionType
    score: number
    index: number
  }> = []
  for (let index = 0; index < main.length; index += 1) {
    const option = main[index]
    if (option.disabled) continue
    const score = scores.get(optionKeyOf(option)) ?? 0
    if (score > 0) {
      scoredCandidates.push({ option, score, index })
    }
  }

  if (scoredCandidates.length === 0) {
    return {
      options: [...top, ...main, ...bottom],
      isGrouped: false,
    }
  }

  scoredCandidates.sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score
    }
    return left.index - right.index
  })

  const recent = scoredCandidates
    .slice(0, SMART_SELECT_MAX_RECENT)
    .map((item) => item.option)
  const recentKeys = new Set(recent.map(optionKeyOf))
  const rest = main.filter((option) => !recentKeys.has(optionKeyOf(option)))

  if (rest.length === 0) {
    return {
      options: [...top, ...recent, ...bottom],
      isGrouped: false,
    }
  }

  return {
    options: [
      ...top,
      {
        label: labels.recent,
        title: labels.recent,
        options: recent,
      },
      {
        label: labels.all,
        title: labels.all,
        options: rest,
      },
      ...bottom,
    ],
    isGrouped: true,
  }
}

function asNormalizedSearchText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
}

/**
 * 通用中文 + 拼音搜索相关性分档（越小越靠前）：
 * 0 精确匹配 → 1 原文前缀 → 2 拼音首字母前缀 → 3 拼音全拼前缀 → 4 子串/多词匹配。
 */
export function computePinyinMatchRank(
  rawInput: string,
  option: { label?: unknown },
  searchTextProp?: string,
): number {
  const query = asNormalizedSearchText(rawInput)
  if (!query) return 4

  const label = asNormalizedSearchText(option.label)
  const custom = searchTextProp
    ? asNormalizedSearchText(Reflect.get(option, searchTextProp))
    : ''
  const [fullPinyin = '', initials = ''] = buildPinyinSearchTokens(label)

  if (label === query || (custom && custom === query)) return 0
  if (label.startsWith(query) || (custom && custom.startsWith(query))) return 1
  if (initials && initials.startsWith(query)) return 2
  if (fullPinyin && fullPinyin.startsWith(query)) return 3

  const keywords = query.split(/\s+/).filter(Boolean)
  if (keywords.length > 1) {
    const first = keywords[0]
    if (label.startsWith(first)) return 1
    if (initials && initials.startsWith(first)) return 2
    if (fullPinyin && fullPinyin.startsWith(first)) return 3
  }
  return 4
}

export interface CreateSmartFilterSortInput<
  OptionType extends SmartSelectBaseOption,
> {
  options: readonly OptionType[]
  scores: ReadonlyMap<string, number>
  searchTextProp?: string
  pinnedTopValues?: ReadonlySet<string>
  pinnedBottomValues?: ReadonlySet<string>
}

/**
 * 构建 antd `Select` `showSearch.filterSort` 比较器：
 * 1. 置顶项恒在最前、置底项恒在最后；
 * 2. 匹配相关性档位升序（精确 > 前缀 > 首字母 > 全拼 > 子串）；
 * 3. 个人 Frecency 分数降序（常用项靠前）；
 * 4. 原始选项位置升序（稳定排序，保留页面既有的业务默认序）。
 */
export function createSmartSelectFilterSort<
  OptionType extends SmartSelectBaseOption,
>({
  options,
  scores,
  searchTextProp,
  pinnedTopValues,
  pinnedBottomValues,
}: CreateSmartFilterSortInput<OptionType>): (
  optionA: OptionType,
  optionB: OptionType,
  info: { searchValue: string },
) => number {
  const indexMap = new Map<string, number>()
  for (let index = 0; index < options.length; index += 1) {
    const key = optionKeyOf(options[index])
    if (!indexMap.has(key)) {
      indexMap.set(key, index)
    }
  }

  return (optionA, optionB, info) => {
    const keyA = optionKeyOf(optionA)
    const keyB = optionKeyOf(optionB)

    const pinRankA = pinnedTopValues?.has(keyA)
      ? -1
      : pinnedBottomValues?.has(keyA)
        ? 1
        : 0
    const pinRankB = pinnedTopValues?.has(keyB)
      ? -1
      : pinnedBottomValues?.has(keyB)
        ? 1
        : 0
    if (pinRankA !== pinRankB) {
      return pinRankA - pinRankB
    }

    const searchValue = info?.searchValue ?? ''
    if (searchValue.trim()) {
      const rankA = computePinyinMatchRank(searchValue, optionA, searchTextProp)
      const rankB = computePinyinMatchRank(searchValue, optionB, searchTextProp)
      if (rankA !== rankB) {
        return rankA - rankB
      }
    }

    const scoreA = optionA.disabled ? 0 : (scores.get(keyA) ?? 0)
    const scoreB = optionB.disabled ? 0 : (scores.get(keyB) ?? 0)
    if (scoreB !== scoreA) {
      return scoreB - scoreA
    }

    const indexA = indexMap.get(keyA) ?? Number.MAX_SAFE_INTEGER
    const indexB = indexMap.get(keyB) ?? Number.MAX_SAFE_INTEGER
    return indexA - indexB
  }
}
