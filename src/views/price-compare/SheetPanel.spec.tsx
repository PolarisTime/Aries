// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { bindAntdAppApi } from '@/utils/antd-app'
import { PRICE_COMPARE_BEST_ON_KEY } from './core'
import { SheetPanel } from './SheetPanel'
import type { PriceRow, PriceSheet, Variety } from './types'

/**
 * 「从供应商价格表导入」的数据源：默认返回空报价，具体用例各自设置。
 * 用 mock 而不是真请求：导入流程是本用例要验证的行为，不是网络层。
 */
const lowestQuotesMock = vi.fn<() => Promise<unknown[]>>(() =>
  Promise.resolve([]),
)

vi.mock('@/api/market/supplier-price-lists', () => ({
  fetchLowestBrandQuotes: (...args: unknown[]) => {
    void args
    return lowestQuotesMock()
  },
}))

const variety: Variety = {
  category: '螺纹钢',
  material: 'HRB400E',
  spec: 12,
  length: '9米',
  label: '螺纹钢 HRB400E 12 9米',
}

function makeSheet(): PriceSheet {
  return {
    id: 's1',
    name: '批次 1',
    status: 'QUOTING',
    projectId: 'p1',
    projectName: '项目',
    orderDate: '2026-09-10',
    refDate: '2026-09-10',
    refPeriod: '9:30 上午',
    lengthPremium: 30,
    inputs: {},
    rows: [],
  }
}

/**
 * 列显示偏好的本地存储 key：**按项目各一份**（2026-11-20 起）。
 * 这里锁的是 makeSheet() 的项目 `p1`；未登录时 userKey 为 anonymous。
 */
const COLUMN_SETTINGS_KEY =
  'aries-list-column-settings:anonymous:price-compare-sheet:p1'

/** 清掉本页所有项目的列设置（含旧版全局 key）与差价最优偏好，用例之间才互不影响。 */
function clearColumnSettings() {
  for (const key of Object.keys(window.localStorage)) {
    if (
      key.includes('price-compare-sheet') ||
      key === PRICE_COMPARE_BEST_ON_KEY
    ) {
      window.localStorage.removeItem(key)
    }
  }
}

describe('SheetPanel 指定品牌展示', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(async () => {
    // 列显隐已改为用户偏好持久化(本地存储): 上一个用例隐藏过的列会带到这里,
    // 因此每个用例开始前清掉本页的列设置, 保证用例之间互相隔离。
    clearColumnSettings()
    await i18n.changeLanguage('zh-CN')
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
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    act(() => root.unmount())
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 25)
      })
    })
    container.remove()
  })

  const baseRow: PriceRow = {
    id: 'r1',
    category: '螺纹钢',
    material: 'HRB400E',
    spec: 12,
    length: '9米',
  }

  function renderStateful(
    initialSheet: PriceSheet,
    initialRows: PriceRow[],
    brands: { name: string; freight: number }[] = [
      { name: '中天', freight: 30 },
    ],
    readOnly = false,
    varieties: Variety[] = [variety],
    allowHrb400eFallback = false,
  ) {
    const observed = {
      rows: initialRows,
      sheet: initialSheet,
      /** 测试里直接切锁定态/换行集合的句柄(拖拽状态残留用例需要"不派发 dragend 就改数据")。 */
      patchSheet: (_patch: Partial<PriceSheet>) => {},
      replaceRows: (_updater: (rows: PriceRow[]) => PriceRow[]) => {},
    }
    function Harness() {
      const [sheet, setSheet] = useState(initialSheet)
      const [rows, setRows] = useState(initialRows)
      // 回写放在 effect 里: 渲染期改外层变量会被 React Compiler 判为 immutability 违规
      useEffect(() => {
        observed.rows = rows
        observed.sheet = sheet
        observed.patchSheet = (patch) =>
          setSheet((prev) => ({ ...prev, ...patch }))
        observed.replaceRows = setRows
      }, [rows, sheet])
      return createElement(SheetPanel, {
        sheet,
        data: null,
        varieties,
        brands,
        rows,
        density: 'small',
        lengthPremium: 30,
        patchSheet: (_id, patch) => setSheet((prev) => ({ ...prev, ...patch })),
        setRows: (updater) => setRows((prev) => updater(prev)),
        onReorderBrands: () => {},
        periods: [],
        onRefresh: () => {},
        chrome: false,
        spotRef: { current: null },
        readOnly,
        allowHrb400eFallback,
      })
    }
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Harness),
        ),
      )
    })
    return observed
  }

  it('规格数量锁定后禁用商品选择与吨位输入, 解锁后恢复', () => {
    renderStateful({ ...makeSheet(), specQuantityLocked: true }, [
      { ...baseRow },
    ])

    expect(container.querySelector('.ant-select-disabled')).not.toBeNull()
    // 锁定后控件不可编辑, 但需保留正常外观(不置灰): 依赖该标记类覆盖 disabled 样式
    expect(
      container.querySelectorAll(
        '.price-compare-locked-field.ant-select-disabled',
      ).length,
    ).toBeGreaterThan(0)
    expect(
      container.querySelector<HTMLInputElement>('input[data-ton="r1"]')
        ?.disabled,
    ).toBe(true)
    expect(
      container.querySelector(
        'input[data-ton="r1"].price-compare-locked-field',
      ),
    ).not.toBeNull()

    const unlock = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('解锁规格和数量'),
    )
    act(() => {
      unlock?.click()
    })

    expect(container.querySelector('.ant-select-disabled')).toBeNull()
    expect(container.querySelector('.price-compare-locked-field')).toBeNull()
    expect(
      container.querySelector<HTMLInputElement>('input[data-ton="r1"]')
        ?.disabled,
    ).toBe(false)
  })

  it('参照日期/时段锁定后不可编辑但保留正常外观标记', () => {
    renderStateful({ ...makeSheet(), locked: true }, [{ ...baseRow }])

    const lockedPickers = container.querySelectorAll(
      '.price-compare-locked-field.ant-picker-disabled',
    )
    expect(lockedPickers.length).toBeGreaterThan(0)
    expect(
      container.querySelector(
        '.price-compare-locked-field.ant-select-disabled',
      ),
    ).not.toBeNull()
  })

  it('只读态不套用锁定外观标记(仍保持置灰表现)', () => {
    renderStateful(
      { ...makeSheet(), locked: true, specQuantityLocked: true },
      [{ ...baseRow }],
      [{ name: '中天', freight: 30 }],
      true,
    )

    expect(container.querySelector('.price-compare-locked-field')).toBeNull()
  })

  it('隔断行渲染为分隔带且不渲染商品/吨位/品牌输入', () => {
    renderStateful({ ...makeSheet() }, [
      { ...baseRow },
      {
        id: 'sep1',
        rowType: 'SEPARATOR',
        category: '',
        material: '',
        spec: null,
        length: '',
      },
    ])

    const separatorRow = container.querySelector('.price-compare-separator-row')
    expect(separatorRow).not.toBeNull()
    // 用户要求去掉隔断行的「隔断」文字：保留一条视觉分隔带即可
    expect(separatorRow?.textContent?.trim()).toBe('')
    expect(separatorRow?.querySelector('input[data-ton]')).toBeNull()
    expect(separatorRow?.querySelector('[data-spot]')).toBeNull()
    expect(separatorRow?.querySelector('.ant-select')).toBeNull()
  })

  it('吨位输入按 Tab 可穿过中间隔断行聚焦到下一商品行', () => {
    renderStateful({ ...makeSheet() }, [
      { ...baseRow, id: 'r1' },
      {
        id: 'sep1',
        rowType: 'SEPARATOR',
        category: '',
        material: '',
        spec: null,
        length: '',
      },
      { ...baseRow, id: 'r2' },
    ])

    const first = container.querySelector<HTMLInputElement>(
      'input[data-ton="r1"]',
    )
    expect(first).not.toBeNull()
    act(() => {
      first?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Tab',
          bubbles: true,
          cancelable: true,
        }),
      )
    })

    expect(document.activeElement).toBe(
      container.querySelector<HTMLInputElement>('input[data-ton="r2"]'),
    )
  })

  /**
   * 回归: 吨位/现货输入曾对 Tab 一律 preventDefault, 到列首/列尾找不到目标时
   * 焦点原地不动 —— 单行单据下整列变成焦点陷阱, 现货价与供应商列永远到不了。
   */
  it('吨位列到边界时放行默认 Tab, 不再形成焦点陷阱', () => {
    renderStateful({ ...makeSheet() }, [{ ...baseRow, id: 'r1' }])

    const ton = container.querySelector<HTMLInputElement>(
      'input[data-ton="r1"]',
    )
    const tonTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      ton?.dispatchEvent(tonTab)
    })
    expect(tonTab.defaultPrevented).toBe(false)
  })

  it('吨位列内有下一行时仍拦截默认 Tab 并移动焦点', () => {
    renderStateful({ ...makeSheet() }, [
      { ...baseRow, id: 'r1' },
      { ...baseRow, id: 'r2' },
    ])

    const ton = container.querySelector<HTMLInputElement>(
      'input[data-ton="r1"]',
    )
    const tonTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      ton?.dispatchEvent(tonTab)
    })
    expect(tonTab.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(
      container.querySelector<HTMLInputElement>('input[data-ton="r2"]'),
    )
  })

  it('点击"添加隔断"追加一行隔断行', () => {
    const observed = renderStateful({ ...makeSheet() }, [{ ...baseRow }])

    const addSeparator = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('添加隔断'),
    )
    expect(addSeparator).toBeTruthy()
    act(() => {
      addSeparator?.click()
    })

    expect(observed.rows).toHaveLength(2)
    expect(observed.rows[1].rowType).toBe('SEPARATOR')
  })

  it('点击"添加一行"直接追加空行, 商品回落到行内可搜索下拉再选', () => {
    const observed = renderStateful({ ...makeSheet() }, [{ ...baseRow }])

    const addRow = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('添加一行'),
    )
    expect(addRow).toBeTruthy()
    act(() => {
      addRow?.click()
    })

    // 空行: 不预填商品, 避免"先选商品才生成行"的长列表交互
    expect(observed.rows).toHaveLength(2)
    const added = observed.rows[1]
    expect(added.rowType).toBe('PRODUCT')
    expect(added.category).toBe('')
    expect(added.material).toBe('')
    expect(added.spec).toBeNull()
    expect(added.length).toBe('')
    expect(added.id).not.toBe(observed.rows[0].id)

    // 行内商品下拉(可搜索)每行一个, 新增行同样具备编辑入口
    const varietySelects = container.querySelectorAll(
      '.price-compare-variety-cell .ant-select',
    )
    expect(varietySelects.length).toBeGreaterThanOrEqual(2)
  })

  /**
   * 合成一次 HTML5 拖拽: `dragstart` + 目标行下半的 `dragover`, **刻意不派发 `dragend`**。
   *
   * <p>真实浏览器就是这样丢掉 `dragend` 的(拖拽中途被锁定、被拖节点被重建、窗口失焦),
   * 于是 `dragId/dropId/dropAfter` 会永久残留成行上的落点线与 dragging 类。</p>
   */
  function startRowDragWithoutDragEnd() {
    const rowNodes = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          '.price-compare-tbody > tr.ant-table-row, .price-compare-table .ant-table-tbody > tr.ant-table-row',
        ),
      )
    expect(rowNodes().length).toBeGreaterThanOrEqual(2)
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: () => {},
      getData: () => 'r1',
      setDragImage: () => {},
    }
    const fire = (element: Element, type: string, clientY: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      // jsdom 没有 DragEvent/DataTransfer: 按原生事件形状补上 React 合成事件读取的字段
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
      Object.defineProperty(event, 'clientY', { value: clientY })
      element.dispatchEvent(event)
    }
    act(() => {
      const handle = rowNodes()[0].querySelector('.price-compare-row-drag')
      expect(handle).not.toBeNull()
      fire(handle as Element, 'dragstart', 0)
    })
    act(() => {
      fire(rowNodes()[1], 'dragover', 100)
    })
  }

  const dragResidueCount = () =>
    container.querySelectorAll(
      'tr.price-compare-dragging, tr.price-compare-drop-after, tr.price-compare-drop-before',
    ).length

  it('拖拽中途切换锁定态: 没收到 dragend 也必须清掉 dragging 与落点类', () => {
    const observed = renderStateful({ ...makeSheet() }, [
      { ...baseRow },
      { ...baseRow, id: 'r2' },
    ])
    startRowDragWithoutDragEnd()
    expect(container.querySelector('tr.price-compare-dragging')).not.toBeNull()
    expect(
      container.querySelector(
        'tr.price-compare-drop-after, tr.price-compare-drop-before',
      ),
    ).not.toBeNull()

    // 真实路径: 拖拽中途点「锁定规格和数量」→ 浏览器可能不再派发 dragend
    act(() => observed.patchSheet({ specQuantityLocked: true }))
    expect(dragResidueCount()).toBe(0)
  })

  it('拖拽中途行集合变化(增删行/换单): 没收到 dragend 也要清掉落点类', () => {
    const observed = renderStateful({ ...makeSheet() }, [
      { ...baseRow },
      { ...baseRow, id: 'r2' },
    ])
    startRowDragWithoutDragEnd()
    expect(dragResidueCount()).toBeGreaterThan(0)

    act(() => {
      observed.replaceRows((prev) => [...prev, { ...baseRow, id: 'r3' }])
    })
    expect(dragResidueCount()).toBe(0)
  })

  it('Escape 与窗口失焦都会清掉拖拽状态(丢 dragend 的两条常见路径)', () => {
    renderStateful({ ...makeSheet() }, [
      { ...baseRow },
      { ...baseRow, id: 'r2' },
    ])
    startRowDragWithoutDragEnd()
    expect(dragResidueCount()).toBeGreaterThan(0)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(dragResidueCount()).toBe(0)

    // 再拖一次, 改用窗口失焦(切标签/点桌面)
    startRowDragWithoutDragEnd()
    expect(dragResidueCount()).toBeGreaterThan(0)
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(dragResidueCount()).toBe(0)
  })

  it('规格数量锁定后禁用新增/删除/拖拽重排并给出提示', () => {
    renderStateful({ ...makeSheet(), specQuantityLocked: true }, [
      { ...baseRow },
    ])

    // 整行不可拖(拖拽由 <tr> 承载), 手柄降级为禁用样式
    const row = container.querySelector(
      '.ant-table-tbody tr:not(.ant-table-measure-row)',
    )
    expect(row?.getAttribute('draggable')).toBe('false')
    expect(
      container
        .querySelector('.price-compare-row-drag')
        ?.classList.contains('price-compare-row-drag-disabled'),
    ).toBe(true)

    // 新增行入口禁用
    const addRow = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('添加一行'),
    )
    expect(addRow?.disabled).toBe(true)

    // 行操作入口: 「锁定规格和数量」只逐项禁用会改动规格/数量的菜单项,
    // 菜单本身仍可打开(用户点得开、看得见为什么点不动), 因此触发器不禁用
    expect(
      container.querySelector<HTMLButtonElement>('.price-compare-row-actions')
        ?.disabled,
    ).toBe(false)

    // 选中一行后, 删除所选行入口禁用
    const rowCheckbox = container.querySelector<HTMLInputElement>(
      '.ant-table-tbody input[type="checkbox"]',
    )
    act(() => {
      rowCheckbox?.click()
    })
    const removeSelected = Array.from(
      container.querySelectorAll('button'),
    ).find((button) => button.textContent?.includes('删除'))
    expect(removeSelected?.disabled).toBe(true)
  })

  it('解锁规格数量后恢复新增与拖拽入口', () => {
    renderStateful(makeSheet(), [{ ...baseRow }])

    const row = container.querySelector(
      '.ant-table-tbody tr:not(.ant-table-measure-row)',
    )
    expect(row?.getAttribute('draggable')).toBe('true')
    expect(
      container
        .querySelector('.price-compare-row-drag')
        ?.classList.contains('price-compare-row-drag-disabled'),
    ).toBe(false)

    const addRow = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('添加一行'),
    )
    expect(addRow?.disabled).toBe(false)
  })

  it('默认隐藏备注列，开启后在类别列之前渲染且备注显示到输入框', () => {
    // 默认无存储偏好时备注列隐藏，列设置徽标准确反映 1 列已隐藏
    renderStateful({ ...makeSheet() }, [{ ...baseRow, remark: '急单' }])
    expect(container.querySelector('input.price-compare-row-remark')).toBeNull()
    expect(
      container.querySelector('[aria-label="列显示（已隐藏 1 列）"]'),
    ).not.toBeNull()

    // 显式开启备注列（hiddenKeys: []）后在类别列之前渲染
    window.localStorage.setItem(
      COLUMN_SETTINGS_KEY,
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    renderStateful({ ...makeSheet() }, [{ ...baseRow, remark: '急单' }])

    const headerRow =
      container.querySelectorAll('.ant-table-thead tr')[0]?.textContent ?? ''
    expect(headerRow).toContain('备注')
    expect(headerRow.indexOf('备注')).toBeLessThan(headerRow.indexOf('类别'))

    const remarkInput = container.querySelector<HTMLInputElement>(
      'input.price-compare-row-remark',
    )
    expect(remarkInput).not.toBeNull()
    expect(remarkInput?.value).toBe('急单')
  })

  it('编辑行备注后持久化到行数据，且回车提交不重挂载、不丢失焦点', () => {
    window.localStorage.setItem(
      COLUMN_SETTINGS_KEY,
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    const observed = renderStateful({ ...makeSheet() }, [{ ...baseRow }])

    const remarkInput = container.querySelector<HTMLInputElement>(
      'input.price-compare-row-remark',
    )
    expect(remarkInput).not.toBeNull()
    act(() => {
      remarkInput?.focus()
      const setValue = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.bind(remarkInput)
      setValue?.('甲方指定')
      remarkInput?.dispatchEvent(new Event('input', { bubbles: true }))
      remarkInput?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      )
    })

    expect(observed.rows[0].remark).toBe('甲方指定')
    // 受控草稿模式：回车后 DOM 节点不重挂载，焦点停留在原备注输入框
    const afterEnter = container.querySelector<HTMLInputElement>(
      'input.price-compare-row-remark',
    )
    expect(afterEnter).toBe(remarkInput)
    expect(document.activeElement).toBe(remarkInput)
  })

  it('报单吨位合计放在表格最后一行的合计行里, 不再挤在列头', () => {
    const testBrands = [
      { name: '中天', freight: 30 },
      { name: '沙钢', freight: 25 },
    ]
    renderStateful(
      { ...makeSheet() },
      [
        { ...baseRow, id: 'r1', ton: 1.5 },
        { ...baseRow, id: 'r2', ton: 2.25 },
      ],
      testBrands,
    )

    // 列头只留列名: 早先「报单吨位 合计 260」两段挤一行, 列名被省略号截成「报..合计 260」
    const headerRow =
      container.querySelectorAll('.ant-table-thead tr')[0]?.textContent ?? ''
    expect(headerRow).toContain('报单吨位')
    expect(headerRow).not.toContain('合计')

    // 合计行是表格最后一行，按全部叶列铺齐（默认隐藏备注列 = 5 个固定列含已开货 + 每品牌 4 子列），标签落规格列、数值落吨位列
    const summaryRows = container.querySelectorAll('.ant-table-summary tr')
    const totalRow = summaryRows[summaryRows.length - 1]
    expect(totalRow?.className).toContain('price-compare-ton-total-row')
    expect(totalRow?.querySelectorAll('td').length).toBe(
      5 + testBrands.length * 4,
    )
    expect(totalRow?.textContent).toContain('合计')
    expect(totalRow?.textContent).toContain('3.75')
    expect(
      totalRow?.querySelector('.price-compare-total-label')?.textContent,
    ).toBe('合计')
    expect(
      totalRow?.querySelector('.price-compare-total-value')?.textContent,
    ).toBe('3.75')
    const openedSummaryLines = Array.from(
      totalRow?.querySelectorAll(
        '[data-opened-summary="true"] .price-compare-summary-opened-line',
      ) ?? [],
    ).map((node) => node.textContent)
    expect(openedSummaryLines).toEqual(['开 0', '剩 3.75'])
  })

  it('隔断行不渲染备注输入', () => {
    window.localStorage.setItem(
      COLUMN_SETTINGS_KEY,
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    renderStateful({ ...makeSheet() }, [
      { ...baseRow },
      {
        id: 'sep1',
        rowType: 'SEPARATOR',
        category: '',
        material: '',
        spec: null,
        length: '',
      },
    ])

    const separatorRow = container.querySelector('.price-compare-separator-row')
    expect(
      separatorRow?.querySelector('input.price-compare-row-remark'),
    ).toBeNull()
  })

  async function openColumnSettings() {
    const trigger = container.querySelector<HTMLButtonElement>(
      '[aria-label^="列显示"]',
    )
    expect(trigger).not.toBeNull()
    await act(async () => {
      trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('列显示默认隐藏备注列，可切换开启后再隐藏', async () => {
    renderStateful({ ...makeSheet() }, [{ ...baseRow }])

    expect(container.querySelector('input.price-compare-row-remark')).toBeNull()

    await openColumnSettings()
    const remarkToggle = Array.from(
      document.body.querySelectorAll<HTMLElement>(
        '.price-compare-column-settings .ant-checkbox-wrapper',
      ),
    ).find((el) => el.textContent?.includes('备注'))
    expect(remarkToggle).toBeTruthy()
    await act(async () => {
      remarkToggle
        ?.querySelector('input')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(
      container.querySelector('input.price-compare-row-remark'),
    ).not.toBeNull()

    await act(async () => {
      remarkToggle
        ?.querySelector('input')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(container.querySelector('input.price-compare-row-remark')).toBeNull()
  })

  it('列显示可整组隐藏某个品牌', async () => {
    renderStateful(
      { ...makeSheet() },
      [{ ...baseRow }],
      [
        { name: '中天', freight: 30 },
        { name: '沙钢', freight: 20 },
      ],
    )

    expect(container.textContent).toContain('中天')
    expect(container.textContent).toContain('沙钢')

    await openColumnSettings()
    const brandToggle = Array.from(
      document.body.querySelectorAll<HTMLElement>(
        '.price-compare-column-settings .ant-checkbox-wrapper',
      ),
    ).find((el) => el.textContent?.trim() === '沙钢')
    expect(brandToggle).toBeTruthy()
    await act(async () => {
      brandToggle
        ?.querySelector('input')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const headerText =
      container.querySelector('.ant-table-thead')?.textContent ?? ''
    expect(headerText).toContain('中天')
    expect(headerText).not.toContain('沙钢')
  })

  it('列显示开启/隐藏备注列写入用户偏好(本地存储)，且重开保留显式偏好', async () => {
    renderStateful(
      { ...makeSheet() },
      [{ ...baseRow }],
      [{ name: '中天', freight: 30 }],
    )
    const headerTextOf = () =>
      container.querySelector('.ant-table-thead')?.textContent ?? ''
    // 默认隐藏备注列，报单吨位列是必填列不参与显隐
    expect(headerTextOf()).not.toContain('备注')
    expect(headerTextOf()).toContain('报单吨位')

    await openColumnSettings()
    const toggle = Array.from(
      document.body.querySelectorAll<HTMLElement>(
        '.price-compare-column-settings .ant-checkbox-wrapper',
      ),
    ).find((el) => el.textContent?.trim() === '备注')
    expect(toggle).toBeTruthy()
    // 勾选开启备注列 → 写入 hiddenKeys: []
    await act(async () => {
      toggle
        ?.querySelector('input')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(headerTextOf()).toContain('备注')
    const storedShown = JSON.parse(
      window.localStorage.getItem(COLUMN_SETTINGS_KEY) ?? '{}',
    )
    expect(storedShown.hiddenKeys).toEqual([])

    // 再次取消勾选 → 写入 hiddenKeys: ['remark']
    await act(async () => {
      toggle
        ?.querySelector('input')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(headerTextOf()).not.toContain('备注')
    expect(headerTextOf()).toContain('报单吨位')

    const storedHidden = JSON.parse(
      window.localStorage.getItem(COLUMN_SETTINGS_KEY) ?? '{}',
    )
    expect(storedHidden.hiddenKeys).toEqual(expect.arrayContaining(['remark']))
    window.localStorage.removeItem(COLUMN_SETTINGS_KEY)
  })

  it('本地已有显式记录时，重新打开页面完整保留用户偏好(隐藏或显示都不复位)', () => {
    window.localStorage.setItem(
      COLUMN_SETTINGS_KEY,
      JSON.stringify({ orderedKeys: [], hiddenKeys: ['remark'] }),
    )
    renderStateful(
      { ...makeSheet() },
      [{ ...baseRow }],
      [{ name: '中天', freight: 30 }],
    )

    const headerText =
      container.querySelector('.ant-table-thead')?.textContent ?? ''
    expect(headerText).not.toContain('备注')
    expect(headerText).toContain('报单吨位')

    // 显式开启偏好（hiddenKeys: []）同样保留，不会被默认值覆盖
    window.localStorage.setItem(
      COLUMN_SETTINGS_KEY,
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    renderStateful(
      { ...makeSheet() },
      [{ ...baseRow }],
      [{ name: '中天', freight: 30 }],
    )
    expect(
      container.querySelector('.ant-table-thead')?.textContent ?? '',
    ).toContain('备注')

    window.localStorage.removeItem(COLUMN_SETTINGS_KEY)
  })

  it('列显示开关的文案与它控制的列同名(勾选框标签 = 列头文案)', async () => {
    window.localStorage.setItem(
      COLUMN_SETTINGS_KEY,
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    renderStateful(
      { ...makeSheet() },
      [{ ...baseRow }],
      [{ name: '中天', freight: 30 }],
    )
    await openColumnSettings()
    const labels = Array.from(
      document.body.querySelectorAll<HTMLElement>(
        '.price-compare-column-settings .ant-checkbox-wrapper',
      ),
    ).map((el) => el.textContent?.trim() ?? '')
    const headerText =
      container.querySelector('.ant-table-thead')?.textContent ?? ''
    // 勾选框文案必须能在表头里找到同名文本: 文案与列同一来源。
    for (const label of ['备注', '中天']) {
      expect(labels).toContain(label)
      expect(headerText).toContain(label)
    }
    window.localStorage.removeItem(COLUMN_SETTINGS_KEY)
  })

  /** 构造一个带 dataTransfer 的 dragstart(jsdom 不实现 DragEvent 的该属性)。 */
  const dragStartEvent = () => {
    const event = new Event('dragstart', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', {
      value: { setData: () => {}, setDragImage: () => {}, effectAllowed: '' },
    })
    return event
  }

  const dataRow = () =>
    container.querySelector<HTMLElement>(
      '.ant-table-tbody tr:not(.ant-table-measure-row)',
    )

  it('整行任意位置都能起拖(不再只认那个手柄)', () => {
    renderStateful(makeSheet(), [{ ...baseRow }])
    const tr = dataRow()
    expect(tr?.getAttribute('draggable')).toBe('true')

    act(() => {
      // 在没有任何控件的单元格上按下(事件目标就是行本身)
      tr?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      tr?.dispatchEvent(dragStartEvent())
    })

    expect(tr?.className).toContain('price-compare-dragging')
  })

  it('在输入控件上按下时不拖行, 把原生行为让给文本选择/下拉', () => {
    renderStateful(makeSheet(), [{ ...baseRow }])
    const tr = dataRow()
    const control = container.querySelector<HTMLElement>(
      '.ant-table-tbody input:not([type="checkbox"])',
    )
    expect(control, '前置条件: 行内应有可编辑输入控件').not.toBeNull()

    let prevented = false
    act(() => {
      control?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      const event = dragStartEvent()
      tr?.dispatchEvent(event)
      prevented = event.defaultPrevented
    })

    expect(prevented, 'dragstart 必须被阻止').toBe(true)
    expect(tr?.className).not.toContain('price-compare-dragging')
  })

  it('西本模式(单虚拟品牌「基准价」)只渲染一组价格列', () => {
    renderStateful(
      makeSheet(),
      [{ ...baseRow, id: 'r1' }],
      [{ name: '基准价', freight: 0 }],
    )

    const thead = container.querySelector('.ant-table-thead')?.textContent ?? ''
    const headerRow =
      container.querySelectorAll('.ant-table-thead tr')[1]?.textContent ?? ''
    // 单组: 网价/现货/差价/简称各一次, 且仅一个品牌分组
    expect(headerRow.match(/网价/g)?.length).toBe(1)
    expect(headerRow.match(/现货/g)?.length).toBe(1)
    expect(headerRow.match(/差价/g)?.length).toBe(1)
    expect(headerRow.match(/简称/g)?.length).toBe(1)
    expect(thead).toContain('基准价')
  })
  /** 打开某行的「更多操作」菜单并点击指定项(antd 弹层挂在 document.body 上)。 */
  async function clickRowAction(label: string) {
    const trigger = container.querySelector<HTMLButtonElement>(
      '.price-compare-row-actions',
    )
    expect(trigger).not.toBeNull()
    await act(async () => {
      trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const item = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item'),
    ).find((node) => node.textContent?.includes(label))
    expect(item).toBeTruthy()
    await act(async () => {
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('行级锁定收在行操作菜单里, 未锁定时触发图标为中性的更多操作', () => {
    renderStateful(makeSheet(), [{ ...baseRow }])
    const trigger = container.querySelector('.price-compare-row-actions')
    expect(trigger).toBeTruthy()
    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu')
    // 未锁定: 走「更多」图标, 不再常驻一个开锁图标
    expect(trigger?.querySelector('.anticon-more')).not.toBeNull()
    expect(trigger?.querySelector('.anticon-lock, .anticon-unlock')).toBeNull()
  })

  it('菜单选择「锁定该行」后回写 locked, 触发图标变为实心锁', async () => {
    const observed = renderStateful(makeSheet(), [{ ...baseRow }])
    await clickRowAction('锁定该行')
    expect(observed.rows[0].locked).toBe(true)
    const trigger = container.querySelector('.price-compare-row-actions')
    expect(trigger?.querySelector('.anticon-lock')).not.toBeNull()
  })

  it('解锁行只清 locked, 吨位与规格原样保留(不与任何业务单据联动)', async () => {
    const observed = renderStateful(makeSheet(), [
      { ...baseRow, ton: 12.5, locked: true },
    ])
    await clickRowAction('解锁该行')
    expect(observed.rows[0].locked).toBe(false)
    expect(observed.rows[0].ton).toBe(12.5)
    expect(observed.rows[0].spec).toBe(12)
  })

  /**
   * 「默认禁止手动改价，无例外」的渲染级契约。
   *
   * <p>现货价与供应商格子里不能再有任何可写控件：input 或下拉一旦存在，用户就能绕过
   * 「从供应商价格表导入」手工改价。这里同时钉住列顺序（网价/现货/差价/简称）与
   * 已删除的三个入口（批量填供应商按钮、表头填入按钮、行级「按 E 价」开关）。</p>
   */
  it('现货/供应商列都是只读文本, 且不再有任何手工改价入口', () => {
    renderStateful(
      {
        ...makeSheet(),
        inputs: {
          '中天:r1': { spot: 3280, supplierId: 's1', supplierName: '沙钢' },
        },
      },
      [{ ...baseRow, id: 'r1' }],
      [{ name: '中天', freight: 30 }],
      false,
      [variety],
      true,
    )

    // 现货价: 只读 span(保留 data-spot 供 e2e/测试定位), 不是 input
    expect(container.querySelector('input[data-spot]')).toBeNull()
    const spotCell = container.querySelector('[data-spot="中天:r1"]')
    expect(spotCell).not.toBeNull()
    expect(spotCell?.textContent).toContain('3280')

    // 供应商: 只读文本, 不是下拉
    expect(
      container.querySelector('.price-compare-supplier')?.textContent,
    ).toContain('沙钢')
    expect(
      container.querySelector('.price-compare-supplier .ant-select'),
    ).toBeNull()

    // 已删除的手工入口
    expect(
      container.querySelector('.price-compare-supplier-fill-btn'),
    ).toBeNull()
    expect(
      container.querySelector('.price-compare-fill-selected-btn'),
    ).toBeNull()
    expect(container.querySelector('.price-compare-hrb400e-switch')).toBeNull()

    // 列顺序仍是 网价 / 现货 / 差价 / 简称
    const headerRow =
      container.querySelectorAll('.ant-table-thead tr')[1]?.textContent ?? ''
    expect(headerRow.indexOf('网价')).toBeLessThan(headerRow.indexOf('现货'))
    expect(headerRow.indexOf('现货')).toBeLessThan(headerRow.indexOf('差价'))
    expect(headerRow.indexOf('差价')).toBeLessThan(headerRow.indexOf('简称'))
  })

  it('选中行后只剩删除入口, 没有批量填入供应商按钮', async () => {
    renderStateful(makeSheet(), [{ ...baseRow, id: 'r1' }])
    const rowCheckbox = container.querySelector<HTMLInputElement>(
      '.ant-table-row input[type="checkbox"]',
    )
    await act(async () => {
      rowCheckbox?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(
      container.querySelector('.price-compare-fill-selected-btn'),
    ).toBeNull()
    expect(container.textContent).not.toContain('批量填入供应商')
  })
})

/**
 * 「差价最优」并列高亮的渲染级回归。
 *
 * <p>真实缺陷: 差价相同时只有遍历到的第一个品牌被标蓝, 其余并列品牌既不标蓝、还会被
 * 当成"非最优"淡出。这里走完整渲染 + 真实点击, 断言并列品牌**全部**拿到 `is-best`
 * 且都不被淡出 —— 纯函数单测只看返回值, 挡不住"渲染层又只认一个"的回退。</p>
 */
describe('SheetPanel 差价最优并列高亮', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(async () => {
    clearColumnSettings()
    await i18n.changeLanguage('zh-CN')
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
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    act(() => root.unmount())
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 25)
      })
    })
    container.remove()
  })

  /*
   * 三个品牌、同一行、网价与现货价都相同 ⇒ 三家差价完全相等(都为 100-90-0=10)。
   * 若实现只认一个最优, 只会有一个 .is-best。
   */
  function renderTiedRow() {
    const priceRow: PriceRow = {
      id: 'r1',
      rowType: 'PRODUCT',
      category: '螺纹钢',
      material: 'HRB400',
      spec: 16,
      length: '9米',
      ton: 10,
      locked: false,
    }
    const sheet: PriceSheet = {
      ...makeSheet(),
      rows: [priceRow],
      inputs: {
        '中天:r1': { spot: 90 },
        '沙钢:r1': { spot: 90 },
        '永钢:r1': { spot: 90 },
      },
    }
    const data = {
      '2026-09-10': {
        '9:30 上午': {
          中天: { '螺纹钢|HRB400': { '16': 100 } },
          沙钢: { '螺纹钢|HRB400': { '16': 100 } },
          永钢: { '螺纹钢|HRB400': { '16': 100 } },
        },
      },
    }
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(SheetPanel, {
            sheet,
            data,
            varieties: [variety],
            brands: [
              { name: '中天', freight: 0 },
              { name: '沙钢', freight: 0 },
              { name: '永钢', freight: 0 },
            ],
            rows: [priceRow],
            density: 'small',
            lengthPremium: 30,
            patchSheet: () => {},
            setRows: () => {},
            onReorderBrands: () => {},
            periods: [],
            onRefresh: () => {},
            chrome: false,
            spotRef: { current: null },
          }),
        ),
      )
    })
  }

  it('三家差价并列时全部高亮, 且都不被淡出', () => {
    renderTiedRow()
    // 开启「差价最优」
    const bestBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('差价最优'),
    )
    expect(bestBtn, '未找到「差价最优」按钮').toBeTruthy()
    act(() => bestBtn?.click())

    const cells = Array.from(container.querySelectorAll('.price-compare-diff'))
    expect(cells.length, '应渲染 3 个差价单元格').toBe(3)
    // 反例钉: 旧实现这里只会有 1 个 is-best
    const bestCells = cells.filter((cell) => cell.classList.contains('is-best'))
    expect(bestCells).toHaveLength(3)
    // 并列最优都不应被淡出(淡出等于又只承认一个最优)
    expect(
      bestCells.filter((cell) => cell.classList.contains('price-compare-dim')),
    ).toHaveLength(0)
  })
})

/**
 * 现货价**实时派生**的契约（2026-11-14 重构）。
 *
 * <p>报单比价只填规格与吨位，价格全部只读：现货价由「供应商价格表 → lowest-quotes」实时算出，
 * 界面不再有「从供应商价格表导入」按钮；每格悬停能看到供应商与该价的**最后修改时间**。</p>
 */
describe('SheetPanel 现货价实时派生', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  const quote = (
    brandName: string,
    spec: number,
    price: number,
    overrides: Record<string, unknown> = {},
  ) => ({
    brandName,
    category: '螺纹钢',
    material: 'HRB400E',
    spec,
    length: '9米',
    price,
    priceListId: '900',
    supplierId: 's2',
    supplierName: '河钢',
    updatedAt: '2026-11-14T03:20:00Z',
    ...overrides,
  })

  const rowAt = (id: string, spec: number): PriceRow => ({
    id,
    rowType: 'PRODUCT',
    category: '螺纹钢',
    material: 'HRB400E',
    spec,
    length: '9米',
  })

  beforeEach(async () => {
    clearColumnSettings()
    await i18n.changeLanguage('zh-CN')
    lowestQuotesMock.mockReset()
    lowestQuotesMock.mockResolvedValue([])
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
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    bindAntdAppApi(null)
  })

  afterEach(async () => {
    act(() => root.unmount())
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 25)
      })
    })
    container.remove()
    bindAntdAppApi(null)
  })

  function renderPanel(
    initialSheet: PriceSheet,
    rows: PriceRow[],
    overrides: {
      chrome?: boolean
      allowHrb400eFallback?: boolean
      onToggleHrb400eFallback?: () => void
    } = {},
  ) {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(SheetPanel, {
            sheet: initialSheet,
            data: null,
            varieties: [variety],
            brands: [{ name: '中天', freight: 30 }],
            rows,
            density: 'small',
            lengthPremium: 30,
            patchSheet: () => {},
            setRows: () => {},
            onReorderBrands: () => {},
            periods: [],
            onRefresh: () => {},
            chrome: overrides.chrome ?? false,
            spotRef: { current: null },
            allowHrb400eFallback: overrides.allowHrb400eFallback ?? false,
            onToggleHrb400eFallback: overrides.onToggleHrb400eFallback,
          }),
        ),
      )
    })
  }

  const spotOf = (rowId: string) =>
    container.querySelector<HTMLElement>(`[data-spot="中天:${rowId}"]`)

  async function waitFor(predicate: () => boolean, timeout = 2000) {
    const startedAt = Date.now()
    while (Date.now() - startedAt < timeout) {
      if (predicate()) return
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    }
  }

  it('工具栏「填入 HRB400E 价格」按钮按配置切换文案并回传', () => {
    const onToggle = vi.fn()
    renderPanel(makeSheet(), [rowAt('r1', 12)], {
      chrome: true,
      allowHrb400eFallback: false,
      onToggleHrb400eFallback: onToggle,
    })
    const button = () =>
      [...container.querySelectorAll('button')].find((item) =>
        (item.textContent ?? '').includes('HRB400E'),
      )
    expect(button()?.textContent).toBe('填入 HRB400E 价格')
    act(() => button()?.click())
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('现货价与供应商来自供应商价格表，且悬停显示修改时间', async () => {
    lowestQuotesMock.mockResolvedValue([quote('中天', 12, 3420)])
    renderPanel(makeSheet(), [rowAt('r1', 12)])

    await waitFor(() => (spotOf('r1')?.textContent ?? '').includes('3420'))
    const spot = spotOf('r1')
    expect(spot?.textContent).toContain('3420')
    const title = spot?.getAttribute('title') ?? ''
    expect(title).toContain('河钢')
    // 实时派生后价格不再是"导入时的快照"，必须能看出这个价是什么时候的
    expect(title).toContain('现货价更新于')
  })

  it('简称列显示供应商简称，全称放 title（没有简称时回退全称）', async () => {
    lowestQuotesMock.mockResolvedValue([
      quote('中天', 12, 3420, {
        supplierName: '浙江企坤集团有限公司（融诚支付）',
        supplierShortName: '企坤融诚',
      }),
    ])
    renderPanel(makeSheet(), [rowAt('r1', 12)])
    await waitFor(() =>
      (
        container.querySelector('.price-compare-supplier')?.textContent ?? ''
      ).includes('企坤融诚'),
    )
    const cell = container.querySelector('.price-compare-supplier')
    expect(cell?.textContent).toBe('企坤融诚')
    // 全称仍可读到：列宽只够简称，全称放 title
    expect(cell?.getAttribute('title')).toBe('浙江企坤集团有限公司（融诚支付）')
  })

  it('未匹配的格子保持空白，而不是残留旧价', async () => {
    lowestQuotesMock.mockResolvedValue([quote('中天', 12, 3420)])
    renderPanel({ ...makeSheet(), inputs: { '中天:r2': { spot: 3300 } } }, [
      rowAt('r1', 12),
      rowAt('r2', 16),
    ])

    await waitFor(() => (spotOf('r1')?.textContent ?? '').includes('3420'))
    // 价格表里没有 r2 的报价 → 界面不显示派生前的历史值，也不再用「—」占位
    expect(spotOf('r2')?.textContent).toBe('')
  })

  it('不再提供「从供应商价格表导入」按钮（改为实时派生 + 刷新）', async () => {
    renderPanel(makeSheet(), [rowAt('r1', 12)])
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const buttons = Array.from(container.querySelectorAll('button')).map(
      (button) => button.textContent ?? '',
    )
    expect(buttons.some((text) => text.includes('从供应商价格表导入'))).toBe(
      false,
    )
  })

  it('现货价查询失败时工具栏提示当前为快照, 并可重试重新取数', async () => {
    lowestQuotesMock.mockRejectedValue(new Error('现货价查询失败'))
    renderPanel(makeSheet(), [rowAt('r1', 12)])

    await waitFor(() =>
      (container.textContent ?? '').includes('现货价获取失败'),
    )
    // 价格会静默回退到单据快照值，因此失败必须在工具栏明确说清"当前为快照"
    expect(container.textContent).toContain('现货价获取失败，当前为快照')
    // 读屏要能念出来：失败文案在 role="status" 里
    const status = container.querySelector('[role="status"]')
    expect(status?.textContent).toContain('现货价获取失败')

    // antd 会在两个汉字之间插入空格（「重 试」），比对时去掉空白
    const retry = [...container.querySelectorAll('button')].find((button) =>
      (button.textContent ?? '').replace(/\s+/g, '').includes('重试'),
    )
    expect(retry).toBeTruthy()

    lowestQuotesMock.mockReset()
    lowestQuotesMock.mockResolvedValue([quote('中天', 12, 3420)])
    act(() => retry?.click())
    await waitFor(() => (spotOf('r1')?.textContent ?? '').includes('3420'))
    // 重试成功后提示消失
    expect(container.textContent).not.toContain('现货价获取失败')
  })

  it('后台刷新(轮询/聚焦)不转圈, 只有手动刷新才转圈', async () => {
    let resolveQuotes: (quotes: unknown[]) => void = () => {}
    lowestQuotesMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveQuotes = resolve
        }),
    )
    renderPanel(makeSheet(), [rowAt('r1', 12)], { chrome: true })

    const refreshButton = () =>
      [...container.querySelectorAll('button')].find((button) =>
        (button.textContent ?? '').includes('刷新现货价'),
      )

    // 首次查询仍在飞（isFetching=true）：按钮不得转圈，否则用户以为有人在点
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(refreshButton()?.querySelector('.ant-btn-loading-icon')).toBeNull()

    resolveQuotes([])
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    // 手动点击：按钮进入 loading
    act(() => refreshButton()?.click())
    expect(
      refreshButton()?.querySelector('.ant-btn-loading-icon'),
    ).not.toBeNull()

    resolveQuotes([])
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(refreshButton()?.querySelector('.ant-btn-loading-icon')).toBeNull()
  })

  it('「现货价更新于」只统计本批次用到的报价, 忽略无关报价的更新时间', async () => {
    lowestQuotesMock.mockResolvedValue([
      // 本批次命中：中天 12（updatedAt 默认 2026-11-14T03:20:00Z）
      quote('中天', 12, 3420),
      // 本批次用不到：表格没有杭钢列，且修改时间更新 —— 不能拿来当"整批价更新时间"
      quote('杭钢', 12, 3450, { updatedAt: '2026-11-16T09:00:00Z' }),
    ])
    renderPanel(makeSheet(), [rowAt('r1', 12)])
    await waitFor(() => (spotOf('r1')?.textContent ?? '').includes('3420'))

    const updatedAt = container.querySelector('.price-compare-spot-updated-at')
    expect(updatedAt?.textContent ?? '').toContain('11-14')
    expect(updatedAt?.textContent ?? '').not.toContain('11-16')
  })

  it('已取到价格后刷新失败也要提示当前为快照(轮询/手动刷新失败)', async () => {
    lowestQuotesMock.mockResolvedValue([quote('中天', 12, 3420)])
    renderPanel(makeSheet(), [rowAt('r1', 12)])
    await waitFor(() => (spotOf('r1')?.textContent ?? '').includes('3420'))
    expect(container.textContent).not.toContain('现货价获取失败')

    // 后台轮询/手动刷新失败：data 仍在（react-query 保留上一轮），但必须告知用户没刷新成功
    lowestQuotesMock.mockReset()
    lowestQuotesMock.mockRejectedValue(new Error('network down'))
    const refreshButton = [...container.querySelectorAll('button')].find(
      (button) => (button.textContent ?? '').includes('刷新现货价'),
    )
    act(() => refreshButton?.click())
    await waitFor(() =>
      (container.textContent ?? '').includes('现货价获取失败'),
    )
    expect(container.textContent).toContain('现货价获取失败，当前为快照')
    // 旧价仍在屏幕上（快照语义），失败提示与旧价并存
    expect(spotOf('r1')?.textContent).toContain('3420')
  })

  it('本批次没有命中任何报价时不显示「现货价更新于」', async () => {
    lowestQuotesMock.mockResolvedValue([
      quote('杭钢', 12, 3450, { updatedAt: '2026-11-16T09:00:00Z' }),
    ])
    renderPanel(makeSheet(), [rowAt('r1', 12)])
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    expect(container.querySelector('.price-compare-spot-updated-at')).toBeNull()
  })
})

describe('SheetPanel 报单比价高频交互与汇总升级', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient
  let messageApi: {
    success: ReturnType<typeof vi.fn>
    info: ReturnType<typeof vi.fn>
    error: ReturnType<typeof vi.fn>
    warning: ReturnType<typeof vi.fn>
  }

  beforeEach(async () => {
    clearColumnSettings()
    lowestQuotesMock.mockReset()
    lowestQuotesMock.mockResolvedValue([])
    await i18n.changeLanguage('zh-CN')
    messageApi = {
      success: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
      warning: vi.fn(),
    }
    bindAntdAppApi({
      message: messageApi,
    } as unknown as Parameters<typeof bindAntdAppApi>[0])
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
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    bindAntdAppApi(null)
    clearColumnSettings()
    act(() => root.unmount())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25))
    })
    container.remove()
  })

  const row1: PriceRow = {
    id: 'r1',
    category: '螺纹钢',
    material: 'HRB400E',
    spec: 12,
    length: '9米',
    ton: 10,
  }
  const row2: PriceRow = {
    id: 'r2',
    category: '螺纹钢',
    material: 'HRB400E',
    spec: 14,
    length: '9米',
    ton: 15.5,
  }

  const priceData = {
    '2026-09-10': {
      '9:30 上午': {
        中天: { '螺纹钢|HRB400E': { '12': 3400, '14': 3380 } },
        沙钢: { '螺纹钢|HRB400E': { '12': 3400, '14': 3380 } },
      },
    },
  }

  const renderPanel = (options?: {
    rows?: PriceRow[]
    sheet?: Partial<PriceSheet>
    brands?: { name: string; freight: number }[]
    data?: typeof priceData | null
    hideProjectTitle?: boolean
    saveStatusSlot?: React.ReactNode
  }) => {
    const initialRows = options?.rows ?? [row1, row2]
    const observed = { rows: initialRows }
    const sheet: PriceSheet = {
      ...makeSheet(),
      ...(options?.sheet ?? {}),
      rows: initialRows,
    }
    function Harness() {
      const [rows, setRows] = useState(initialRows)
      observed.rows = rows
      return createElement(SheetPanel, {
        sheet,
        data: options?.data === undefined ? priceData : options.data,
        varieties: [variety],
        brands: options?.brands ?? [
          { name: '中天', freight: 30 },
          { name: '沙钢', freight: 20 },
        ],
        rows,
        density: 'small',
        lengthPremium: 0,
        patchSheet: () => {},
        setRows: (updater) => setRows((prev) => updater(prev)),
        periods: ['9:30 上午'],
        onRefresh: () => {},
        chrome: false,
        spotRef: { current: null },
        hideProjectTitle: options?.hideProjectTitle,
        saveStatusSlot: options?.saveStatusSlot,
      })
    }
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Harness),
        ),
      )
    })
    return observed
  }

  it('勾选多行后在删除按钮旁显示「已选 N 行 · 共 X 吨」小计', async () => {
    renderPanel()
    const checkboxes = container.querySelectorAll<HTMLInputElement>(
      '.ant-table-row input[type="checkbox"]',
    )
    expect(checkboxes.length).toBe(2)
    await act(async () => {
      checkboxes[0]?.click()
      checkboxes[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const summary = container.querySelector('.price-compare-selected-summary')
    expect(summary?.textContent).toBe('已选 2 行 · 共 25.5 吨')
  })

  it('表尾按可见品牌汇总覆盖率、加权均差与总差价金额', async () => {
    lowestQuotesMock.mockResolvedValue([
      {
        brandName: '中天',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        price: 3320, // diff = 3400 - 3320 - 30 = +50 (10t -> +500)
        priceListId: '1',
        supplierId: 's1',
        supplierName: '中天钢贸有限公司',
        supplierShortName: '中天钢贸',
      },
      {
        brandName: '中天',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 14,
        length: '9米',
        price: 3250, // diff = 3380 - 3250 - 30 = +100 (15.5t -> +1550)
        priceListId: '1',
        supplierId: 's1',
        supplierName: '中天钢贸有限公司',
        supplierShortName: '中天钢贸',
      },
      {
        brandName: '沙钢',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        price: 3340, // diff = 3400 - 3340 - 20 = +40 (10t -> +400); r2 缺价
        priceListId: '2',
        supplierId: 's2',
        supplierName: '沙钢直销',
        supplierShortName: '沙钢直销',
      },
    ])
    renderPanel()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })

    expect(
      container.querySelector('[data-brand-summary-coverage="中天"]')
        ?.textContent,
    ).toBe('2/2')
    // (500 + 1550) / 25.5 = 80.39 -> +80.4
    expect(
      container.querySelector('[data-brand-summary-diff="中天"]')?.textContent,
    ).toBe('+80.4')
    expect(
      container.querySelector('[data-brand-summary-amount="中天"]')
        ?.textContent,
    ).toBe('+2,050元')

    const shagangCov = container.querySelector(
      '[data-brand-summary-coverage="沙钢"]',
    )
    expect(shagangCov?.textContent).toBe('1/2')
    expect(shagangCov?.className).toContain('price-compare-summary-incomplete')
    expect(
      container.querySelector('[data-brand-summary-diff="沙钢"]')?.textContent,
    ).toBe('+40')
    expect(
      container.querySelector('[data-brand-summary-amount="沙钢"]')
        ?.textContent,
    ).toBe('+400元')
  })

  it('末行吨位输入有效正数按回车自动追加新行并聚焦其规格下拉；锁定时不追加', async () => {
    const observed = renderPanel({ rows: [{ ...row1, ton: undefined }] })
    const tonInput = container.querySelector<HTMLInputElement>(
      'input[data-ton="r1"]',
    )
    expect(tonInput).not.toBeNull()

    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.bind(tonInput)
      setValue?.('12')
      tonInput?.dispatchEvent(new Event('input', { bubbles: true }))
      tonInput?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(observed.rows).toHaveLength(2)
    expect(observed.rows[0]?.ton).toBe(12)
    const newRowId = observed.rows[1]?.id
    const newVarietyInput = container.querySelector<HTMLInputElement>(
      `[data-variety-row="${newRowId}"] input`,
    )
    expect(document.activeElement).toBe(newVarietyInput)
  })

  it('「差价最优」开关状态持久化到 localStorage，且重挂载后恢复', () => {
    renderPanel()
    const bestBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('差价最优'),
    )
    expect(bestBtn?.getAttribute('aria-pressed')).toBe('false')
    act(() => bestBtn?.click())
    expect(bestBtn?.getAttribute('aria-pressed')).toBe('true')
    expect(window.localStorage.getItem(PRICE_COMPARE_BEST_ON_KEY)).toBe('1')

    // 重新挂载应保持开启
    act(() => root.unmount())
    root = createRoot(container)
    renderPanel()
    const remountedBestBtn = Array.from(
      container.querySelectorAll('button'),
    ).find((btn) => btn.textContent?.includes('差价最优'))
    expect(remountedBestBtn?.getAttribute('aria-pressed')).toBe('true')
  })

  it('点击「复制最优清单」按可见品牌汇总复制并提示成功；无有效价格时给出温和提示', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() =>
      Promise.resolve(),
    )
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    // 1. 无有效报价时弹出 info 提示，不写入剪贴板
    renderPanel({ data: null })
    const copyBtnEmpty = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('复制最优清单'),
    )
    await act(async () => {
      copyBtnEmpty?.click()
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(writeText).not.toHaveBeenCalled()
    expect(messageApi.info).toHaveBeenCalledWith(
      '当前没有包含有效网价和现货价的未开完商品行，无法生成最优采购清单',
    )

    // 2. 有有效报价时分组格式化并写入剪贴板
    queryClient.clear()
    lowestQuotesMock.mockResolvedValue([
      {
        brandName: '中天',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        price: 3320,
        priceListId: '1',
        supplierId: 's1',
        supplierName: '中天钢贸有限公司',
        supplierShortName: '中天钢贸',
      },
    ])
    act(() => root.unmount())
    root = createRoot(container)
    renderPanel({ rows: [row1] })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    const copyBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('复制最优清单'),
    )
    await act(async () => {
      copyBtn?.click()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(writeText).toHaveBeenCalledTimes(1)
    const copiedText = String(writeText.mock.calls[0]?.[0] ?? '')
    expect(copiedText).toContain('■ 中天（中天钢贸）')
    expect(copiedText).toContain(
      '螺纹钢 HRB400E 12 9米 × 10吨｜现货 3320｜差价 +50',
    )
    expect(copiedText).toContain('合计：10 吨（共 1 项）')
    expect(messageApi.success).toHaveBeenCalledWith(
      '已复制最优采购清单（共 1 项）',
    )
  })

  it('锁定规格与数量及行锁时仍可标记已开货，支持「仅看未开完」筛选与空态恢复', () => {
    const observed = renderPanel({
      sheet: { specQuantityLocked: true },
      rows: [
        { ...row1, locked: true, ton: 10, openedTon: 10 },
        { ...row2, locked: true, ton: 20, openedTon: 5 },
      ],
    })

    const openedSummaryLinesOf = () =>
      Array.from(
        container.querySelectorAll(
          '[data-opened-summary="true"] .price-compare-summary-opened-line',
        ),
      ).map((node) => node.textContent)

    // 规格数量锁与行锁下，已开货触发按钮仍可点击，表尾双行展示「开 / 剩」，已开完行带弱化类名
    const openedBtn1 = container.querySelector<HTMLButtonElement>(
      'button[data-opened="r1"]',
    )
    const openedBtn2 = container.querySelector<HTMLButtonElement>(
      'button[data-opened="r2"]',
    )
    expect(openedBtn1?.disabled).toBe(false)
    expect(openedBtn2?.disabled).toBe(false)
    expect(openedSummaryLinesOf()).toEqual(['开 15', '剩 15'])
    expect(
      container.querySelectorAll('tr.price-compare-row-opened-full'),
    ).toHaveLength(1)

    // 点击「仅看未开完 (1)」隐藏已开完行 r1，只展示 r2
    const filterBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('仅看未开完'),
    )
    expect(filterBtn?.textContent).toContain('仅看未开完 (1)')
    act(() => filterBtn?.click())
    expect(filterBtn?.getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('button[data-opened="r1"]')).toBeNull()
    expect(container.querySelector('button[data-opened="r2"]')).not.toBeNull()
    expect(openedSummaryLinesOf()).toEqual(['开 5', '剩 15'])

    // 将 r2（报单 20、已开 5、剩 15）一键「+补齐剩余 (15)」标为全部已开（即使 specQuantityLocked + row.locked 均为 true）
    act(() => {
      container
        .querySelector<HTMLButtonElement>('button[data-opened="r2"]')
        ?.click()
    })
    const fillRemaining = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.price-compare-opened-popover button',
      ),
    ).find((btn) => btn.textContent?.replace(/\s+/g, '') === '+补齐剩余(15)')
    expect(fillRemaining).toBeDefined()
    act(() => fillRemaining?.click())
    expect(observed.rows[1]?.openedTon).toBe(20)

    // 全部已开完后在筛选态显示空态，并支持一键「显示全部行」恢复
    expect(container.textContent).toContain('当前批次全部商品行均已开完')
    const showAllBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('显示全部行'),
    )
    act(() => showAllBtn?.click())
    expect(
      container.querySelectorAll('tr.price-compare-row-opened-full'),
    ).toHaveLength(2)
  })

  it('「仅看未开完」筛选激活时禁用「添加隔断」并给出提示，关闭筛选后恢复可用', () => {
    const observed = renderPanel({
      rows: [
        { ...row1, ton: 10, openedTon: 10 },
        { ...row2, ton: 20, openedTon: 5 },
      ],
    })
    const addSeparatorBtn = () =>
      container.querySelector<HTMLButtonElement>('.price-compare-add-separator')
    expect(addSeparatorBtn()?.disabled).toBe(false)

    // 开启「仅看未开完」
    const filterBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('仅看未开完'),
    )
    act(() => filterBtn?.click())
    expect(addSeparatorBtn()?.disabled).toBe(true)
    expect(addSeparatorBtn()?.parentElement?.getAttribute('title')).toContain(
      '仅看未开完',
    )
    act(() => addSeparatorBtn()?.click())
    expect(observed.rows).toHaveLength(2)

    // 关闭「仅看未开完」后恢复可用
    act(() => filterBtn?.click())
    expect(addSeparatorBtn()?.disabled).toBe(false)
  })

  it('勾选行时在表格卡片顶部独立展示上下文选择条（不触碰操作行），并支持「取消选择」一键清空', async () => {
    renderPanel()
    expect(container.querySelector('.price-compare-selection-bar')).toBeNull()

    const checkboxes = container.querySelectorAll<HTMLInputElement>(
      '.ant-table-row input[type="checkbox"]',
    )
    await act(async () => {
      checkboxes[0]?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const selectionBar = container.querySelector('.price-compare-selection-bar')
    expect(selectionBar).not.toBeNull()
    expect(selectionBar?.closest('.price-compare-sheet-card')).not.toBeNull()
    // 顶部操作行不承载勾选批量条，杜绝勾选引起的工具栏换行抖动
    expect(
      container
        .querySelector('.price-compare-action-row')
        ?.querySelector('.price-compare-selected-summary'),
    ).toBeNull()
    expect(
      selectionBar?.querySelector('.price-compare-selected-summary')
        ?.textContent,
    ).toContain('已选 1 行')

    const clearBtn = selectionBar?.querySelector<HTMLButtonElement>(
      '.price-compare-selection-clear',
    )
    expect(clearBtn?.textContent).toContain('取消选择')
    await act(async () => {
      clearBtn?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(container.querySelector('.price-compare-selection-bar')).toBeNull()
  })

  it('列显示设置支持隐藏/恢复「已开货」列，并同步更新隐藏计数与表尾合计列', async () => {
    renderPanel()
    expect(container.querySelector('button[data-opened="r1"]')).not.toBeNull()
    expect(
      container.querySelector('[data-opened-summary="true"]'),
    ).not.toBeNull()

    const settingsTrigger = container.querySelector<HTMLButtonElement>(
      '[aria-label^="列显示"]',
    )
    expect(settingsTrigger?.getAttribute('aria-label')).toBe(
      '列显示（已隐藏 1 列）',
    )
    await act(async () => {
      settingsTrigger?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const openedToggle = Array.from(
      document.body.querySelectorAll<HTMLElement>(
        '.price-compare-column-settings .ant-checkbox-wrapper',
      ),
    ).find((el) => el.textContent?.trim() === '已开货')
    expect(openedToggle).toBeTruthy()
    await act(async () => {
      openedToggle
        ?.querySelector('input')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(container.querySelector('button[data-opened="r1"]')).toBeNull()
    expect(container.querySelector('[data-opened-summary="true"]')).toBeNull()
    expect(
      container
        .querySelector('[aria-label^="列显示"]')
        ?.getAttribute('aria-label'),
    ).toBe('列显示（已隐藏 2 列）')

    // 再次勾选恢复显示
    await act(async () => {
      openedToggle
        ?.querySelector('input')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(container.querySelector('button[data-opened="r1"]')).not.toBeNull()
    expect(
      container.querySelector('[data-opened-summary="true"]'),
    ).not.toBeNull()
  })

  it('hideProjectTitle 隐藏重复项目标题并展示已开货进度胶囊，saveStatusSlot 收进表尾底栏右侧', () => {
    renderPanel({
      rows: [
        { ...row1, ton: 10, openedTon: 10 },
        { ...row2, ton: 20, openedTon: 5 },
      ],
      hideProjectTitle: true,
      saveStatusSlot: createElement(
        'span',
        { 'data-testid': 'footer-save-slot' },
        '已保存',
      ),
    })

    expect(container.querySelector('.price-compare-sheet-title')).toBeNull()
    const pill = container.querySelector('[data-opened-progress-pill="true"]')
    expect(pill?.textContent).toBe('已开 15 / 30 吨')
    expect(pill?.className).toContain('is-partial')
    expect(
      container
        .querySelector('.price-compare-table-footer-status')
        ?.querySelector('[data-testid="footer-save-slot"]')?.textContent,
    ).toBe('已保存')
  })

  it('规格数量锁定下多选行仍可批量「标记已开完 / 取消已开」，同时删除按钮保持禁用', async () => {
    const observed = renderPanel({
      sheet: { specQuantityLocked: true },
      rows: [
        { ...row1, ton: 10, openedTon: 4 },
        { ...row2, ton: 20 },
      ],
    })
    const checkboxes = container.querySelectorAll<HTMLInputElement>(
      '.ant-table-row input[type="checkbox"]',
    )
    await act(async () => {
      checkboxes[0]?.click()
      checkboxes[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    // 选中摘要带剩余未开吨位；删除被规格数量锁禁用，但批量标已开完可用
    expect(
      container.querySelector('.price-compare-selected-summary')?.textContent,
    ).toBe('已选 2 行 · 共 30 吨（剩 26 吨未开）')
    const deleteBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === '删除',
    )
    expect(deleteBtn?.disabled).toBe(true)

    const batchMarkFullBtn = Array.from(
      container.querySelectorAll('button'),
    ).find((btn) => btn.textContent?.includes('标记已开完'))
    expect(batchMarkFullBtn?.disabled).toBe(false)
    act(() => batchMarkFullBtn?.click())
    expect(observed.rows.map((row) => row.openedTon)).toEqual([10, 20])
    expect(messageApi.success).toHaveBeenCalledWith('已将 2 行标记为全部已开')

    // 再次全选并批量取消已开
    const nextCheckboxes = container.querySelectorAll<HTMLInputElement>(
      '.ant-table-row input[type="checkbox"]',
    )
    await act(async () => {
      nextCheckboxes[0]?.click()
      nextCheckboxes[1]?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const batchClearBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('取消已开'),
    )
    expect(batchClearBtn?.disabled).toBe(false)
    act(() => batchClearBtn?.click())
    expect(observed.rows.map((row) => row.openedTon)).toEqual([
      undefined,
      undefined,
    ])
    expect(messageApi.success).toHaveBeenCalledWith('已取消 2 行的已开货标记')
  })

  it('「复制最优清单」跳过已开完行、部分已开按剩余吨位输出，全开完时提示无需复制', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() =>
      Promise.resolve(),
    )
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    lowestQuotesMock.mockResolvedValue([
      {
        brandName: '中天',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        price: 3320,
        priceListId: '1',
        supplierId: 's1',
        supplierName: '中天钢贸有限公司',
        supplierShortName: '中天钢贸',
      },
      {
        brandName: '中天',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 14,
        length: '9米',
        price: 3250,
        priceListId: '1',
        supplierId: 's1',
        supplierName: '中天钢贸有限公司',
        supplierShortName: '中天钢贸',
      },
    ])

    renderPanel({
      rows: [
        { ...row1, ton: 10, openedTon: 10 }, // 已开完 -> 跳过
        { ...row2, ton: 20, openedTon: 7.5 }, // 剩余 12.5 吨
      ],
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    const copyBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('复制最优清单'),
    )
    await act(async () => {
      copyBtn?.click()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(writeText).toHaveBeenCalledTimes(1)
    const copied = String(writeText.mock.calls[0]?.[0] ?? '')
    expect(copied).not.toContain('HRB400E 12')
    expect(copied).toContain(
      '螺纹钢 HRB400E 14 9米 × 12.5吨｜现货 3250｜差价 +100（原20吨/已开7.5吨）',
    )
    expect(copied).toContain('合计：12.5 吨（共 1 项）')

    // 全部具备报价的行均已开完时给出专属提示
    writeText.mockClear()
    messageApi.info.mockClear()
    queryClient.clear()
    act(() => root.unmount())
    root = createRoot(container)
    renderPanel({
      rows: [
        { ...row1, ton: 10, openedTon: 10 },
        { ...row2, ton: 20, openedTon: 20 },
      ],
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    const copyBtnAllOpened = Array.from(
      container.querySelectorAll('button'),
    ).find((btn) => btn.textContent?.includes('复制最优清单'))
    await act(async () => {
      copyBtnAllOpened?.click()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(writeText).not.toHaveBeenCalled()
    expect(messageApi.info).toHaveBeenCalledWith(
      '当前具备有效报价的商品行均已全部开完，无需复制采购清单',
    )
  })
})
