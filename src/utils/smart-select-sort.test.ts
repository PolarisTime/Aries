import { describe, expect, it } from 'vitest'
import {
  buildSmartSelectDisplayOptions,
  computeMaterialMatchRank,
  computePinyinMatchRank,
  createSmartSelectFilterSort,
  SMART_SELECT_MAX_RECENT,
  type SmartSelectBaseOption,
  type SmartSelectOptionGroup,
} from './smart-select-sort'

const LABELS = { recent: '最近常用', all: '全部' }

function makeOptions(count: number): SmartSelectBaseOption[] {
  return Array.from({ length: count }, (_, index) => ({
    label: `选项${index + 1}`,
    value: `v${index + 1}`,
  }))
}

describe('smart-select-sort —— 两段分组与相关性排序', () => {
  it('候选总数 ≤ 5 条或无历史记录时保持平铺原顺序，不拆分两段分组', () => {
    const five = makeOptions(5)
    const scores = new Map([['v5', 10]])
    const shortResult = buildSmartSelectDisplayOptions({
      options: five,
      scores,
      isSearching: false,
      labels: LABELS,
    })
    expect(shortResult.isGrouped).toBe(false)
    expect(shortResult.options).toEqual(five)

    const eight = makeOptions(8)
    const coldResult = buildSmartSelectDisplayOptions({
      options: eight,
      scores: new Map(),
      isSearching: false,
      labels: LABELS,
    })
    expect(coldResult.isGrouped).toBe(false)
    expect(coldResult.options).toEqual(eight)
  })

  it('候选 ≥ 6 条且命中历史记录时输出「最近常用（前 5）+ 全部（去重保序）」', () => {
    const options = makeOptions(8)
    const scores = new Map([
      ['v8', 9],
      ['v3', 7],
      ['v6', 5],
      ['v2', 4],
      ['v7', 3],
      ['v4', 1], // 第 6 高分，超出前 5 上限，应留在「全部」
    ])

    const result = buildSmartSelectDisplayOptions({
      options,
      scores,
      isSearching: false,
      labels: LABELS,
    })

    expect(result.isGrouped).toBe(true)
    expect(result.options).toHaveLength(2)
    const [recentGroup, allGroup] = result.options as [
      SmartSelectOptionGroup,
      SmartSelectOptionGroup,
    ]
    expect(recentGroup.label).toBe('最近常用')
    expect(recentGroup.options).toHaveLength(SMART_SELECT_MAX_RECENT)
    expect(recentGroup.options.map((o) => o.value)).toEqual([
      'v8',
      'v3',
      'v6',
      'v2',
      'v7',
    ])
    expect(allGroup.label).toBe('全部')
    // 剩余项去重且严格保持原顺序（v1, v4, v5）
    expect(allGroup.options.map((o) => o.value)).toEqual(['v1', 'v4', 'v5'])
  })

  it('禁用项不晋升到「最近常用」；置顶与置底项保留在分组外且去重', () => {
    const options: SmartSelectBaseOption[] = [
      { label: '已停用客户', value: 'v1', disabled: true },
      ...makeOptions(6).slice(1),
      { label: '常用客户', value: 'v7' },
    ]
    const scores = new Map([
      ['v1', 99],
      ['v7', 3],
    ])
    const pinnedTop = [{ label: '全部', value: '__all__' }]
    const pinnedBottom = [{ label: '+ 新增费用', value: '__quick_create__' }]

    const result = buildSmartSelectDisplayOptions({
      options,
      scores,
      isSearching: false,
      labels: LABELS,
      pinnedTopOptions: pinnedTop,
      pinnedBottomOptions: pinnedBottom,
    })

    expect(result.isGrouped).toBe(true)
    expect(result.options[0]).toEqual(pinnedTop[0])
    expect(result.options[result.options.length - 1]).toEqual(pinnedBottom[0])
    const recentGroup = result.options[1] as SmartSelectOptionGroup
    const allGroup = result.options[2] as SmartSelectOptionGroup
    expect(recentGroup.options.map((o) => o.value)).toEqual(['v7'])
    expect(allGroup.options.map((o) => o.value)).toContain('v1')
  })

  it('搜索态自动切回平铺，并按「相关性 > Frecency > 原顺序」全局排序', () => {
    const options: SmartSelectBaseOption[] = [
      { label: '杭州中建钢铁有限公司', value: 'substring' }, // 子串包含「中建」
      { label: '中建一局集团', value: 'prefix-low' }, // 原文前缀，低频
      { label: '中建三局集团', value: 'prefix-high' }, // 原文前缀，高频
      { label: '中建', value: 'exact' }, // 精确匹配
      { label: '浙江申源建设', value: 'initials-low' }, // 拼音首字母 zjsyjs
      { label: '浙江宏达建设', value: 'initials-high' },
    ]
    const scores = new Map([
      ['substring', 100],
      ['prefix-high', 8],
      ['prefix-low', 1],
      ['initials-high', 5],
      ['initials-low', 1],
    ])

    const flat = buildSmartSelectDisplayOptions({
      options,
      scores,
      isSearching: true,
      labels: LABELS,
    })
    expect(flat.isGrouped).toBe(false)

    const sort = createSmartSelectFilterSort({
      options,
      scores,
      searchMode: 'pinyin',
    })

    const chineseMatches = [
      options[0],
      options[1],
      options[2],
      options[3],
    ].sort((a, b) => sort(a, b, { searchValue: '中建' }))
    // 精确 > 原文前缀（高频先于低频）> 子串（即使子串频次 100 也不压过精确/前缀）
    expect(chineseMatches.map((o) => o.value)).toEqual([
      'exact',
      'prefix-high',
      'prefix-low',
      'substring',
    ])

    const pinyinMatches = [options[4], options[5]].sort((a, b) =>
      sort(a, b, { searchValue: 'zj' }),
    )
    expect(computePinyinMatchRank('zj', options[4])).toBe(2)
    expect(pinyinMatches.map((o) => o.value)).toEqual([
      'initials-high',
      'initials-low',
    ])
  })

  it('商品结构化相关性排序：精确规格/品牌前缀优先，同档按个人常用度破平局', () => {
    const items = [
      {
        label: '永钢 | 直条 | HRB400E | 12 | 9米',
        value: 'm1',
        brand: '永钢',
        material: 'HRB400E',
        spec: '12',
        code: '100001',
      },
      {
        label: '中天 | 直条 | HRB400E | 12 | 9米',
        value: 'm2',
        brand: '中天',
        material: 'HRB400E',
        spec: '12',
        code: '100002',
      },
      {
        label: '新中天 | 直条 | HRB400E | 12 | 9米',
        value: 'm3',
        brand: '新中天',
        material: 'HRB400E',
        spec: '12',
        code: '100003',
      },
    ]
    const scores = new Map([
      ['m3', 20],
      ['m2', 5],
    ])
    const sort = createSmartSelectFilterSort({
      options: items,
      scores,
      searchMode: 'material',
    })

    expect(computeMaterialMatchRank('中天', items[1])).toBe(0)
    expect(computeMaterialMatchRank('中天', items[2])).toBe(4)

    const ranked = [items[2], items[1]].sort((a, b) =>
      sort(a, b, { searchValue: '中天' }),
    )
    expect(ranked.map((item) => item.value)).toEqual(['m2', 'm3'])

    const specRanked = [items[0], items[1]].sort((a, b) =>
      sort(a, b, { searchValue: '12' }),
    )
    expect(specRanked.map((item) => item.value)).toEqual(['m2', 'm1'])
  })
})
