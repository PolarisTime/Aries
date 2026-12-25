// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrandLowestQuote } from '@/api/market/supplier-price-lists'
import '@/i18n'
import {
  PriceCompareBatchBar,
  PriceCompareProjectPicker,
} from './price-compare-pickers'
import {
  LAST_PRICE_COMPARE_SELECTION_KEY,
  readLastPriceCompareSelection,
  resolveInitialActiveSheetId,
  resolveProjectSelection,
  writeLastPriceCompareSelection,
} from './price-compare-support'
import type {
  Brand,
  PriceData,
  PriceRow,
  PriceSheet,
  ProjectOption,
} from './types'

/** 批次角标的缺价数据源：与表格共用同一份「供应商最低价」查询，因此这里 mock 接口。 */
const lowestQuotesMock = vi.hoisted(() => vi.fn())

vi.mock('@/api/market/supplier-price-lists', () => ({
  fetchLowestBrandQuotes: (...args: unknown[]) => {
    void args
    return lowestQuotesMock()
  },
}))

const projects: ProjectOption[] = [
  { id: 'p1', name: '稻米加工', abbr: '稻米加工' },
  { id: 'p2', name: '苏州欧帝', abbr: '苏州欧帝' },
]

function sheetOf(id: string, projectId: string, name: string): PriceSheet {
  return {
    id,
    name,
    status: 'QUOTING',
    projectId,
    projectName: name,
    orderDate: '2026-10-15',
    refDate: '2026-10-14',
    refPeriod: '上午',
    lengthPremium: 30,
    inputs: {},
    rows: [],
  }
}

const projectGroups = [
  {
    projectId: 'p1',
    projectName: '稻米加工',
    sheets: [sheetOf('s1', 'p1', '批次 1'), sheetOf('s2', 'p1', '批次 2')],
  },
  {
    projectId: 'p2',
    projectName: '苏州欧帝',
    sheets: [sheetOf('s3', 'p2', '批次 1')],
  },
]

const emptyData = {} as PriceData

/** 缺价角标用例：网价按 HRB400 存，供应商只报了 HRB400E（代取候选）。 */
const hrb400Row: PriceRow = {
  id: 'row-a',
  category: '螺纹钢',
  material: 'HRB400',
  spec: 12,
  length: '9米',
}
const hrb400Brands: Brand[] = [{ name: '中天', freight: 0 }]
const hrb400Data: PriceData = {
  '2026-10-14': {
    上午: {
      中天: {
        '螺纹钢|HRB400': { '12': 3300 },
        '螺纹钢|HRB400E': { '12': 3320 },
      },
    },
  },
}
const hrb400eQuote: BrandLowestQuote = {
  brandName: '中天',
  category: '螺纹钢',
  material: 'HRB400E',
  spec: 12,
  length: '9米',
  price: 3420,
  priceListId: '900',
  supplierId: 's2',
  supplierName: '河钢',
  updatedAt: '2026-11-14T03:20:00Z',
}

/**
 * 项目/批次两行的交互契约。
 *
 * <p>重构要点：项目行只剩一个选择器（原来「一排项目胶囊 + 新增项目批次下拉」两个控件做
 * 同一件事），批次行改成可关闭页签（原来两个常驻按钮里挂着「删除批次」危险色按钮）。
 * 这里钉住三件事：判定收在唯一出口、选择器/页签的可访问名、关闭入口的可用边界。</p>
 */
describe('报单比价 项目/批次选择控件契约', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  const render = (element: ReactElement) => act(() => root.render(element))

  const renderProjectPicker = (currentProjectId?: string) =>
    render(
      createElement(PriceCompareProjectPicker, {
        projects,
        projectGroups,
        currentGroup: projectGroups.find(
          (group) => group.projectId === currentProjectId,
        ),
        onSelectSheet: () => {},
        onAddProject: () => {},
      }),
    )

  /** 最近一次「重命名批次」回调的参数，供用例断言。 */
  let renameCalls: Array<{ id: string; name: string }> = []

  const renderBatchBar = async (
    sheets: PriceSheet[],
    activeId: string,
    options: {
      allowHrb400eFallback?: boolean
      brands?: Brand[]
      data?: PriceData
    } = {},
  ) => {
    render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(PriceCompareBatchBar, {
          activeId,
          allowHrb400eFallback: options.allowHrb400eFallback,
          brands: options.brands ?? [],
          currentGroup: { projectId: 'p1', projectName: '稻米加工', sheets },
          data: options.data ?? emptyData,
          sheets,
          onSelectSheet: () => {},
          onAddBatch: () => {},
          onDeleteBatch: () => {},
          onRenameBatch: (id, name) => {
            renameCalls = [...renameCalls, { id, name }]
          },
        }),
      ),
    )
    // 报价查询落地后才能算缺价角标（否则是"数据没来"）
    await flushQuotes()
  }

  /** 等报价查询落地（react-query 至少需要一轮宏任务）。 */
  const flushQuotes = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

  beforeEach(async () => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    // jsdom 没有 ResizeObserver, antd Tabs 的可关闭页签会用到它
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    if (!window.matchMedia) {
      window.matchMedia = (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })
    }
    await i18n.changeLanguage('zh-CN')
    lowestQuotesMock.mockReset()
    lowestQuotesMock.mockResolvedValue([])
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  describe('选中项目后的去向（唯一判定出口）', () => {
    it('已有批次的项目: 切到它的第一个批次', () => {
      expect(resolveProjectSelection('p1', projectGroups, projects)).toEqual({
        type: 'select',
        sheetId: 's1',
      })
    })

    it('还没有批次的项目: 就地建一个批次', () => {
      const withUnstarted = [
        ...projects,
        { id: 'p-未建', name: '瑞宸汽车', abbr: '瑞宸汽车' },
      ]
      expect(
        resolveProjectSelection('p-未建', projectGroups, withUnstarted),
      ).toEqual({
        type: 'create',
        project: { id: 'p-未建', name: '瑞宸汽车', abbr: '瑞宸汽车' },
      })
    })

    it('既没有批次也不在项目清单里: 不做任何动作', () => {
      expect(
        resolveProjectSelection('p-脏数据', projectGroups, projects),
      ).toBeNull()
    })
  })

  describe('切回报单比价时恢复上次停留项目（唯一判定出口）', () => {
    const sheets = [
      { id: 's1', projectId: 'p-warehouse' },
      { id: 's2', projectId: 'p2' },
      { id: 's3', projectId: 'p2' },
    ]

    afterEach(() => {
      window.localStorage.clear()
    })

    it('优先精确命中上次停留的批次，其次按项目命中该项目第一个批次', () => {
      expect(
        resolveInitialActiveSheetId(sheets, {
          projectId: 'p2',
          sheetId: 's3',
        }),
      ).toBe('s3')
      expect(
        resolveInitialActiveSheetId(sheets, {
          projectId: 'p2',
          sheetId: 'deleted-sheet',
        }),
      ).toBe('s2')
    })

    it('无存档或存档项目/批次均已不存在时回落首项；空列表返回 undefined', () => {
      expect(resolveInitialActiveSheetId(sheets, null)).toBe('s1')
      expect(
        resolveInitialActiveSheetId(sheets, {
          projectId: 'p-gone',
          sheetId: 's-gone',
        }),
      ).toBe('s1')
      expect(
        resolveInitialActiveSheetId([], { projectId: 'p2' }),
      ).toBeUndefined()
    })

    it('本地读写容错坏数据与空对象', () => {
      writeLastPriceCompareSelection({ projectId: 'p2', sheetId: 's3' })
      expect(readLastPriceCompareSelection()).toEqual({
        projectId: 'p2',
        sheetId: 's3',
      })

      writeLastPriceCompareSelection({})
      expect(readLastPriceCompareSelection()).toBeNull()

      window.localStorage.setItem(LAST_PRICE_COMPARE_SELECTION_KEY, '{bad json')
      expect(readLastPriceCompareSelection()).toBeNull()

      window.localStorage.setItem(
        LAST_PRICE_COMPARE_SELECTION_KEY,
        JSON.stringify([1, 2]),
      )
      expect(readLastPriceCompareSelection()).toBeNull()
    })
  })

  it('项目行是一个带可访问名的选择器, 选中框只显示项目名', () => {
    renderProjectPicker('p1')

    const combobox = container.querySelector('[role="combobox"]')
    expect(combobox, '项目行必须是可选中的选择器').not.toBeNull()
    expect(combobox?.getAttribute('aria-label')).toBe('项目切换')
    /* 「N 个批次」只在下拉选项里出现(labelRender 覆盖了选中框的默认渲染), 选中框只放项目名。
       antd 6 的选中项渲染在 .ant-select-content(v5 的 .ant-select-selection-item 已改名)。 */
    expect(container.querySelector('.ant-select-content')?.textContent).toBe(
      '稻米加工',
    )
  })

  it('批次行是一排卡片页签, 一个批次一个页签且可访问名可区分', async () => {
    await renderBatchBar(projectGroups[0].sheets, 's1')

    expect(container.querySelectorAll('.ant-tabs-tab')).toHaveLength(2)
    expect(
      container.querySelector('[role="tablist"]')?.getAttribute('aria-label'),
    ).toBe('批次页签')
    // 卡片型页签: 活动项靠「卡片边界 + 主色文字」辨认, 不渲染关闭按钮（删除收在「更多」里）
    expect(container.querySelectorAll('.ant-tabs-tab-remove')).toHaveLength(0)
    // 新建与删除是两个独立入口: 新建直接可见, 删除收进「更多」
    expect(
      container.querySelector('.price-compare-batch-add')?.textContent,
    ).toContain('新建批次')
    expect(
      container.querySelector('[aria-label="更多批次操作"]'),
      '「更多」入口必须存在',
    ).not.toBeNull()
  })

  it('只剩一个批次时, 「更多」里的删除项被禁用(至少保留一个批次)', async () => {
    await renderBatchBar([projectGroups[0].sheets[0]], 's1')

    const trigger = container.querySelector(
      '[aria-label="更多批次操作"]',
    ) as HTMLElement
    expect(trigger).not.toBeNull()
    act(() => {
      trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    // 按文案定位删除项：菜单里现在还有「重命名批次」，按下标取会取错项
    const deleteItem = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item'),
    ).find((node) => node.textContent?.includes('删除当前批次'))
    expect(deleteItem, '「更多」菜单应已展开且含删除项').not.toBeUndefined()
    expect(deleteItem?.getAttribute('aria-disabled')).toBe('true')
  })

  it('「更多」里的「重命名批次」带出当前批次的名称', async () => {
    renameCalls = []
    await renderBatchBar(projectGroups[0].sheets, 's1')

    const trigger = container.querySelector(
      '[aria-label="更多批次操作"]',
    ) as HTMLElement
    act(() => {
      trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    const renameItem = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item'),
    ).find((node) => node.textContent?.includes('重命名批次'))
    expect(renameItem, '菜单里应有「重命名批次」').not.toBeUndefined()
    expect(renameItem?.getAttribute('aria-disabled')).not.toBe('true')

    act(() => {
      renameItem?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    const current = projectGroups[0].sheets.find((sheet) => sheet.id === 's1')
    expect(renameCalls).toEqual([{ id: 's1', name: current?.name }])
  })

  it('缺价角标与表格同口径: 代取命中的格子不算缺价', async () => {
    lowestQuotesMock.mockResolvedValue([hrb400eQuote])
    const sheet = { ...sheetOf('s1', 'p1', '批次 1'), rows: [hrb400Row] }

    // 代取关闭：表格里该格没有价 → 角标报 1
    await renderBatchBar([sheet], 's1', {
      allowHrb400eFallback: false,
      brands: hrb400Brands,
      data: hrb400Data,
    })
    expect(container.querySelector('.ant-badge-count')?.textContent).toContain(
      '1',
    )
    expect(
      container
        .querySelector('.price-compare-missing-badge')
        ?.getAttribute('aria-label'),
    ).toBe('本批次有 1 格缺少现货价')

    // 代取打开：表格显示 HRB400E 代取价 → 角标不再报缺价（旧「持久化快照」口径会继续报）
    await renderBatchBar([sheet], 's1', {
      allowHrb400eFallback: true,
      brands: hrb400Brands,
      data: hrb400Data,
    })
    expect(container.querySelector('.ant-badge-count')).toBeNull()
  })

  it('报价还没取到时不出缺价角标（不把「数据没来」误报成缺价）', async () => {
    lowestQuotesMock.mockImplementation(() => new Promise(() => {}))
    const sheet = { ...sheetOf('s1', 'p1', '批次 1'), rows: [hrb400Row] }

    await renderBatchBar([sheet], 's1', {
      allowHrb400eFallback: false,
      brands: hrb400Brands,
      data: hrb400Data,
    })
    expect(container.querySelector('.ant-badge-count')).toBeNull()
  })

  it('「更多」菜单包含「复制当前批次」，点击回传当前批次 id；无当前批次时禁用', async () => {
    const duplicateCalls: string[] = []
    render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(PriceCompareBatchBar, {
          activeId: 's1',
          brands: [],
          currentGroup: projectGroups[0],
          data: emptyData,
          sheets: projectGroups[0].sheets,
          onSelectSheet: () => {},
          onAddBatch: () => {},
          onDuplicateBatch: (id) => duplicateCalls.push(id),
          onDeleteBatch: () => {},
          onRenameBatch: () => {},
        }),
      ),
    )
    await flushQuotes()

    const trigger = container.querySelector(
      '[aria-label="更多批次操作"]',
    ) as HTMLElement
    act(() => {
      trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    const duplicateItem = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item'),
    ).find((node) => node.textContent?.includes('复制当前批次'))
    expect(duplicateItem).toBeTruthy()
    expect(duplicateItem?.getAttribute('aria-disabled')).not.toBe('true')
    act(() => {
      duplicateItem?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(duplicateCalls).toEqual(['s1'])
  })

  it('传入 onSelectEmptyProject 时，选中无批次项目仅回调空项目预览而不触发 onAddProject', async () => {
    const onSelectEmptyProject = vi.fn()
    const onAddProject = vi.fn()
    const projectsWithEmpty: ProjectOption[] = [
      ...projects,
      { id: 'p-empty', name: '未建项目', abbr: '未建项目' },
    ]
    render(
      createElement(PriceCompareProjectPicker, {
        projects: projectsWithEmpty,
        projectGroups,
        currentGroup: projectGroups[0],
        onSelectSheet: () => {},
        onSelectEmptyProject,
        onAddProject,
      }),
    )

    const select = container.querySelector('.ant-select') as HTMLElement
    await act(async () => {
      select.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      select.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    const emptyOption = Array.from(
      document.body.querySelectorAll<HTMLElement>('.ant-select-item-option'),
    ).find((node) => node.textContent?.includes('未建项目'))
    expect(emptyOption).toBeTruthy()
    await act(async () => {
      emptyOption?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(onSelectEmptyProject).toHaveBeenCalledWith({
      id: 'p-empty',
      name: '未建项目',
      abbr: '未建项目',
    })
    expect(onAddProject).not.toHaveBeenCalled()
  })

  it('批次页签按已开货汇总展示全部已开完绿色徽标与部分已开进度点', async () => {
    const fullSheet: PriceSheet = {
      ...sheetOf('s-full', 'p1', '已开完批次'),
      rows: [
        { ...hrb400Row, id: 'r1', ton: 10, openedTon: 10 },
        { ...hrb400Row, id: 'r2', ton: 20, openedTon: 20 },
      ],
    }
    const partialSheet: PriceSheet = {
      ...sheetOf('s-partial', 'p1', '部分已开批次'),
      rows: [
        { ...hrb400Row, id: 'r3', ton: 10, openedTon: 4 },
        { ...hrb400Row, id: 'r4', ton: 20 },
      ],
    }
    const untouchedSheet: PriceSheet = {
      ...sheetOf('s-none', 'p1', '未开批次'),
      rows: [{ ...hrb400Row, id: 'r5', ton: 10 }],
    }

    await renderBatchBar([fullSheet, partialSheet, untouchedSheet], 's-full')

    const doneBadges = container.querySelectorAll(
      '.price-compare-opened-done-badge',
    )
    expect(doneBadges).toHaveLength(1)
    expect(doneBadges[0]?.getAttribute('aria-label')).toBe(
      '全部已开完：已开 30 / 30 吨 · 已完成 2/2 行',
    )

    const partialDots = container.querySelectorAll(
      '.price-compare-opened-partial-dot',
    )
    expect(partialDots).toHaveLength(1)
    expect(partialDots[0]?.getAttribute('aria-label')).toBe(
      '部分已开：已开 4 / 30 吨 · 已完成 0/2 行',
    )
  })
})
