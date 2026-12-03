import { useMemo, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import type { SmartSelectDomain } from '@/module-system/core/smart-select-domain-tag'
import {
  getDomainUsageScores,
  getSelectUsageSnapshot,
  recordSelectUsage,
  subscribeSelectUsage,
} from '@/services/select-usage-store'
import {
  createPinyinFilterOption,
  createStructuredMaterialFilterOption,
} from '@/utils/pinyin-search'
import { buildDomainScoreMap } from '@/utils/select-usage-model'
import {
  buildSmartSelectDisplayOptions,
  createSmartSelectFilterSort,
  type SmartSelectBaseOption,
  type SmartSelectOptionEntry,
  type SmartSelectOptionGroup,
} from '@/utils/smart-select-sort'

const EMPTY_SCORES: ReadonlyMap<string, number> = new Map()
const defaultPinyinFilter = createPinyinFilterOption()
const defaultMaterialFilter = createStructuredMaterialFilterOption()

function isOptionGroup<OptionType extends SmartSelectBaseOption>(
  entry: SmartSelectOptionEntry<OptionType> | undefined,
): entry is SmartSelectOptionGroup<OptionType> {
  return Boolean(entry && 'options' in entry && Array.isArray(entry.options))
}

export interface UseSmartSelectParams<
  OptionType extends SmartSelectBaseOption,
> {
  /** 实体域；未传时退化为普通平铺选项（不做两段分组与使用记录，仍提供统一拼音搜索）。 */
  domain?: SmartSelectDomain
  /** 原始扁平可选项（不含置顶/置底特殊项）。 */
  options: readonly OptionType[]
  /** 固定置顶项（如列表筛选「全部」），不参与分组与 Frecency 记录。 */
  pinnedTopOptions?: readonly OptionType[]
  /** 固定置底项（如费用快捷新增），不参与分组与 Frecency 记录。 */
  pinnedBottomOptions?: readonly OptionType[]
  /** 搜索过滤策略：默认中文 + 拼音；商品下拉使用结构化过滤。 */
  searchMode?: 'pinyin' | 'material'
  /** 可选自定义搜索字段名（透传给 `createPinyinFilterOption`）。 */
  searchTextProp?: string
  /** 额外排除记录的选项值（置顶/置底项与 disabled 项已自动排除）。 */
  ignoreUsageValues?: ReadonlySet<string>
  /** 串联外部搜索回调（如商品/费用远程搜索）。 */
  onSearch?: (value: string) => void
  /** 串联外部 `onSelect` 回调。 */
  onSelect?: (value: OptionType['value'], option: OptionType) => void
  /** 串联外部 `onOpenChange` 回调。 */
  onOpenChange?: (open: boolean) => void
}

export interface SmartSelectShowSearchConfig<
  OptionType extends SmartSelectBaseOption,
> {
  filterOption: (
    input: string,
    option?: SmartSelectOptionEntry<OptionType>,
  ) => boolean
  filterSort: (
    optionA: SmartSelectOptionEntry<OptionType>,
    optionB: SmartSelectOptionEntry<OptionType>,
    info: { searchValue: string },
  ) => number
  onSearch: (value: string) => void
}

export interface UseSmartSelectResult<
  OptionType extends SmartSelectBaseOption,
> {
  options: SmartSelectOptionEntry<OptionType>[]
  isGrouped: boolean
  showSearch: SmartSelectShowSearchConfig<OptionType>
  onSelect: (
    value: OptionType['value'],
    option: SmartSelectOptionEntry<OptionType>,
  ) => void
  onOpenChange: (open: boolean) => void
}

/**
 * 全站主数据/业务实体下拉智能排序统一 Hook。
 *
 * <p>特性：</p>
 * <ul>
 *   <li><b>两段分组</b>：空搜索且候选 ≥ 6 条、命中个人常用记录时展示「最近常用（前 5）+ 全部」；</li>
 *   <li><b>打开冻结</b>：下拉面板打开期间锁定分值快照，多选连点或单选瞬间不跳动；关闭后再反映最新频次；</li>
 *   <li><b>搜索态平铺</b>：输入关键词时自动平铺并按「相关性 > Frecency > 原顺序」全局排序；</li>
 *   <li><b>`Form.Item` 零侵入</b>：埋点挂在 `onSelect` 上，不碰 `value`/`onChange`，
 *       允许调用方继续将 `<Select>` 直接作为 `Form.Item` 子元素渲染，清空/回填/取消多选均不误记。</li>
 * </ul>
 */
export function useSmartSelect<OptionType extends SmartSelectBaseOption>({
  domain,
  options,
  pinnedTopOptions,
  pinnedBottomOptions,
  searchMode = 'pinyin',
  searchTextProp,
  ignoreUsageValues,
  onSearch,
  onSelect,
  onOpenChange,
}: UseSmartSelectParams<OptionType>): UseSmartSelectResult<OptionType> {
  const { t } = useTranslation()
  const [searchValue, setSearchValue] = useState('')
  /** 打开面板瞬间捕获的 Frecency 快照，面板开启期间保持不变以防列表跳动。 */
  const [frozenScores, setFrozenScores] = useState<ReadonlyMap<
    string,
    number
  > | null>(null)

  const usageSnapshot = useSyncExternalStore(
    subscribeSelectUsage,
    getSelectUsageSnapshot,
    getSelectUsageSnapshot,
  )

  const activeScores = useMemo(() => {
    if (!domain) return EMPTY_SCORES
    if (frozenScores !== null) return frozenScores
    return buildDomainScoreMap(usageSnapshot, domain, Date.now())
  }, [domain, frozenScores, usageSnapshot])

  const pinnedTopValues = useMemo(() => {
    if (!pinnedTopOptions?.length) return undefined
    return new Set(pinnedTopOptions.map((item) => String(item.value)))
  }, [pinnedTopOptions])

  const pinnedBottomValues = useMemo(() => {
    if (!pinnedBottomOptions?.length) return undefined
    return new Set(pinnedBottomOptions.map((item) => String(item.value)))
  }, [pinnedBottomOptions])

  const isSearching = searchValue.trim().length > 0

  const { options: displayOptions, isGrouped } = useMemo(
    () =>
      buildSmartSelectDisplayOptions({
        options,
        scores: activeScores,
        isSearching,
        labels: {
          recent: t('common.selectGroups.recent'),
          all: t('common.selectGroups.all'),
        },
        pinnedTopOptions,
        pinnedBottomOptions,
      }),
    [
      activeScores,
      isSearching,
      options,
      pinnedBottomOptions,
      pinnedTopOptions,
      t,
    ],
  )

  const baseFilterOption = useMemo(() => {
    if (searchMode === 'material') {
      return defaultMaterialFilter as (
        input: string,
        option?: OptionType,
      ) => boolean
    }
    if (!searchTextProp) {
      return defaultPinyinFilter as (
        input: string,
        option?: OptionType,
      ) => boolean
    }
    return createPinyinFilterOption(searchTextProp) as (
      input: string,
      option?: OptionType,
    ) => boolean
  }, [searchMode, searchTextProp])

  const filterOption = useMemo(() => {
    return (input: string, option?: SmartSelectOptionEntry<OptionType>) => {
      if (!option || isOptionGroup(option)) {
        return false
      }
      // 置底快捷项（如费用快捷新增）在搜索态需始终可见，不被关键词过滤掉。
      if (pinnedBottomValues?.has(String(option.value))) {
        return true
      }
      return baseFilterOption(input, option)
    }
  }, [baseFilterOption, pinnedBottomValues])

  const leafFilterSort = useMemo(
    () =>
      createSmartSelectFilterSort({
        options,
        scores: activeScores,
        searchMode,
        searchTextProp,
        pinnedTopValues,
        pinnedBottomValues,
      }),
    [
      activeScores,
      options,
      pinnedBottomValues,
      pinnedTopValues,
      searchMode,
      searchTextProp,
    ],
  )

  const filterSort = useMemo(
    () =>
      (
        optionA: SmartSelectOptionEntry<OptionType>,
        optionB: SmartSelectOptionEntry<OptionType>,
        info: { searchValue: string },
      ) => {
        if (isOptionGroup(optionA) || isOptionGroup(optionB)) {
          return 0
        }
        return leafFilterSort(optionA, optionB, info)
      },
    [leafFilterSort],
  )

  const handleSearch = (nextValue: string) => {
    setSearchValue(nextValue)
    onSearch?.(nextValue)
  }

  const handleSelect = (
    value: OptionType['value'],
    option: SmartSelectOptionEntry<OptionType>,
  ) => {
    if (isOptionGroup(option)) {
      return
    }
    if (domain && !option.disabled) {
      const normalizedKey = String(value ?? '').trim()
      const ignored =
        !normalizedKey ||
        Boolean(pinnedTopValues?.has(normalizedKey)) ||
        Boolean(pinnedBottomValues?.has(normalizedKey)) ||
        Boolean(ignoreUsageValues?.has(normalizedKey))
      if (!ignored) {
        recordSelectUsage(domain, normalizedKey)
      }
    }
    onSelect?.(value, option)
  }

  const handleOpenChange = (open: boolean) => {
    if (open) {
      setFrozenScores(domain ? getDomainUsageScores(domain) : null)
    } else {
      setFrozenScores(null)
      setSearchValue('')
    }
    onOpenChange?.(open)
  }

  return {
    options: displayOptions,
    isGrouped,
    showSearch: {
      filterOption,
      filterSort,
      onSearch: handleSearch,
    },
    onSelect: handleSelect,
    onOpenChange: handleOpenChange,
  }
}
