// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { bindAntdAppApi } from '@/utils/antd-app'
import { SheetPanel } from './SheetPanel'
import type { Brand, PriceRow, PriceSheet } from './types'

function makeSheet(patch: Partial<PriceSheet> = {}): PriceSheet {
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
    ...patch,
  }
}

/** 两行商品: 行可访问名分别为「螺纹钢 HRB400E 12 9米」「螺纹钢 HRB400E 14 9米」。 */
function twoRows(): PriceRow[] {
  return [
    {
      id: 'r1',
      category: '螺纹钢',
      material: 'HRB400E',
      spec: 12,
      length: '9米',
    },
    {
      id: 'r2',
      category: '螺纹钢',
      material: 'HRB400E',
      spec: 14,
      length: '9米',
    },
  ]
}

describe('SheetPanel 右键菜单', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  /** modal.confirm 的入参(由 bindAntdAppApi 注入的假 api 捕获, 便于断言与手动确认)。 */
  let confirmOptions: { title?: string; onOk?: () => void } | null = null

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    // 列显隐已改为用户偏好持久化(本地存储)，且**按项目各一份**（2026-11-20）：
    // 上一个用例隐藏过的列会带到下一个用例，这里按前缀清掉全部项目 + 旧版全局 key。
    for (const key of Object.keys(window.localStorage)) {
      if (key.includes('price-compare-sheet')) {
        window.localStorage.removeItem(key)
      }
    }
    confirmOptions = null
    bindAntdAppApi({
      modal: {
        confirm: (options: { title?: string; onOk?: () => void }) => {
          confirmOptions = options
          return { destroy: () => {}, update: () => {} }
        },
      },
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
    await flush()
    bindAntdAppApi(null)
    act(() => root.unmount())
    container.remove()
    document
      .querySelectorAll(
        '.ant-dropdown, .ant-popover, .ant-tooltip, .ant-select-dropdown, .ant-modal-root',
      )
      .forEach((node) => {
        node.remove()
      })
  })

  /** 等 antd 弹层挂载与关闭动画落地。 */
  const flush = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

  function renderPanel(
    options: {
      rows?: PriceRow[]
      sheet?: PriceSheet
      brands?: Brand[]
      readOnly?: boolean
      onReorderBrands?: (from: number, to: number) => void
    } = {},
  ) {
    const initialRows = options.rows ?? twoRows()
    const brands = options.brands ?? [
      { name: '中天', freight: 30 },
      { name: '沙钢', freight: 20 },
    ]
    const observed = { rows: initialRows }
    function Harness() {
      const [rows, setRows] = useState(initialRows)
      observed.rows = rows
      return createElement(SheetPanel, {
        sheet: options.sheet ?? makeSheet(),
        data: null,
        varieties: [],
        brands,
        rows,
        density: 'small',
        lengthPremium: 30,
        patchSheet: () => {},
        setRows: (updater) => setRows((prev) => updater(prev)),
        onReorderBrands: options.onReorderBrands ?? (() => {}),
        periods: [],
        onRefresh: () => {},
        chrome: false,
        spotRef: { current: null },
        readOnly: options.readOnly,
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

  const rightClick = async (target: Element | null | undefined) => {
    expect(target).toBeTruthy()
    act(() => {
      target?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      )
    })
    await flush()
  }

  /**
   * 最近打开且未被隐藏的弹层根节点。
   * antd 关闭弹层只是加 `ant-dropdown-hidden`(DOM 仍在), 切换不同行的菜单时必须过滤旧弹层。
   */
  const topDropdown = () => {
    const menus = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-dropdown'),
    ).filter((node) => !node.classList.contains('ant-dropdown-hidden'))
    return menus[menus.length - 1] ?? null
  }

  const topMenuItem = (label: string) => {
    const item = Array.from(
      topDropdown()?.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item') ??
        [],
    ).find((node) => node.textContent?.includes(label))
    expect(item).toBeTruthy()
    return item as HTMLElement
  }

  const clickTopMenuItem = async (label: string) => {
    const item = topMenuItem(label)
    await act(async () => {
      item.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()
  }

  const rowActionTrigger = (index: number) =>
    container.querySelectorAll<HTMLButtonElement>('.price-compare-row-actions')[
      index
    ]

  const brandNameNodes = () =>
    Array.from(
      container.querySelectorAll<HTMLElement>('.price-compare-brand-name'),
    )

  it('右键数据行打开行菜单, 且菜单带可访问名', async () => {
    renderPanel()
    await rightClick(rowActionTrigger(0))
    const menu = topDropdown()?.querySelector<HTMLElement>('[role="menu"]')
    expect(menu).not.toBeNull()
    expect(menu?.getAttribute('aria-label')).toBe(
      '「螺纹钢 HRB400E 12 9米」行操作菜单',
    )
  })

  it('行操作触发器并入勾选列后仍可键盘聚焦且有可访问名(WCAG 2.1.1 / 2.4.7)', () => {
    renderPanel()
    const trigger = rowActionTrigger(0)
    // 视觉隐藏(并入勾选列), 但必须保留在 Tab 序列里 —— 它是该行菜单唯一的键盘入口
    expect(trigger.classList.contains('aries-sr-only')).toBe(true)
    expect(trigger.hasAttribute('tabindex')).toBe(false)
    expect(trigger.disabled).toBe(false)
    // 可访问名按行给出, 读屏能辨认"这是哪一行的菜单"
    expect(trigger.getAttribute('aria-label')).toBe(
      '「螺纹钢 HRB400E 12 9米」行操作',
    )
    act(() => {
      trigger.focus()
    })
    expect(document.activeElement).toBe(trigger)
  })

  it('行菜单满足 APG 契约: 打开后焦点进首项, Escape 关闭并把焦点还给「更多」按钮', async () => {
    renderPanel()
    const trigger = rowActionTrigger(0)
    act(() => {
      trigger.focus()
    })
    await rightClick(trigger)

    const items = Array.from(
      topDropdown()?.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item') ??
        [],
    )
    expect(items.length).toBeGreaterThan(0)
    expect(document.activeElement).toBe(items[0])

    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(document.activeElement).toBe(trigger)
  })

  it('首行禁用上移、末行禁用下移(禁用而不隐藏)', async () => {
    renderPanel()

    await rightClick(rowActionTrigger(0))
    expect(topMenuItem('上移').getAttribute('aria-disabled')).toBe('true')
    expect(topMenuItem('下移').getAttribute('aria-disabled')).not.toBe('true')

    await rightClick(rowActionTrigger(1))
    expect(topMenuItem('上移').getAttribute('aria-disabled')).not.toBe('true')
    expect(topMenuItem('下移').getAttribute('aria-disabled')).toBe('true')
  })

  it('点击「上移」后行顺序实际改变', async () => {
    const observed = renderPanel()
    await rightClick(rowActionTrigger(1))
    await clickTopMenuItem('上移')
    expect(observed.rows.map((row) => row.id)).toEqual(['r2', 'r1'])
  })

  it('点击「删除该行…」先二次确认, 确认后才真正删除', async () => {
    const observed = renderPanel()
    await rightClick(rowActionTrigger(0))
    await clickTopMenuItem('删除该行')
    // 只是弹出确认: 此时不得删除
    expect(observed.rows.map((row) => row.id)).toEqual(['r1', 'r2'])
    expect(confirmOptions?.title).toBe('删除该行？')

    await act(async () => {
      confirmOptions?.onOk?.()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()
    expect(observed.rows.map((row) => row.id)).toEqual(['r2'])
  })

  it('点击「更多」按钮只展开行菜单, 不弹出二次确认', async () => {
    renderPanel()
    act(() => {
      rowActionTrigger(0)?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      )
    })
    await flush()
    expect(topDropdown()).not.toBeNull()
    expect(confirmOptions).toBeNull()
  })

  it('点击「在上方插入行」/「在下方插入行」/「在下方插入隔断」按位置插入', async () => {
    const observed = renderPanel()
    await rightClick(rowActionTrigger(1))
    await clickTopMenuItem('在上方插入行')
    expect(observed.rows).toHaveLength(3)
    expect(observed.rows[1]?.id).not.toBe('r1')
    expect(observed.rows[2]?.id).toBe('r2')
    expect(observed.rows[1]?.rowType).not.toBe('SEPARATOR')

    await rightClick(rowActionTrigger(0))
    await clickTopMenuItem('在下方插入行')
    expect(observed.rows).toHaveLength(4)
    expect(observed.rows[1]?.rowType).toBe('PRODUCT')
    expect(observed.rows[1]?.material).toBe('')

    await rightClick(rowActionTrigger(0))
    await clickTopMenuItem('在下方插入隔断')
    expect(observed.rows.map((row) => row.rowType)).toEqual([
      undefined,
      'SEPARATOR',
      'PRODUCT',
      'PRODUCT',
      undefined,
    ])
  })

  it('点击「复制该行」在下方生成同规格/吨位/备注的未锁定副本', async () => {
    const observed = renderPanel({
      rows: [
        { ...twoRows()[0], ton: 18, remark: '优先发货', locked: true },
        twoRows()[1],
      ],
    })
    await rightClick(rowActionTrigger(0))
    await clickTopMenuItem('复制该行')
    expect(observed.rows).toHaveLength(3)
    const copy = observed.rows[1]
    expect(copy?.id).not.toBe('r1')
    expect(copy?.material).toBe('HRB400E')
    expect(copy?.spec).toBe(12)
    expect(copy?.ton).toBe(18)
    expect(copy?.remark).toBe('优先发货')
    expect(copy?.locked).toBeUndefined()
    expect(observed.rows[2]?.id).toBe('r2')
  })

  it('右键可编辑输入控件时放行原生菜单, 不打开行菜单', async () => {
    window.localStorage.setItem(
      'aries-list-column-settings:anonymous:price-compare-sheet:p1',
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    renderPanel()
    const remark = container.querySelector<HTMLInputElement>(
      '.price-compare-row-remark',
    )
    expect(remark?.disabled).toBe(false)
    await rightClick(remark)
    expect(document.querySelector('.ant-dropdown')).toBeNull()
  })

  /*
   * 放行条件按"是否正在编辑"判定, 而不是只看标签名 —— 否则整行铺满输入控件时
   * 右键几乎无处可点(实测只有拖拽列等少数非输入格能弹菜单)。
   */
  it('右键只读展示格(类别纯文本)打开行菜单', async () => {
    renderPanel()
    await rightClick(container.querySelector('.price-compare-category'))
    const menu = topDropdown()?.querySelector<HTMLElement>('[role="menu"]')
    expect(menu?.getAttribute('aria-label')).toBe(
      '「螺纹钢 HRB400E 12 9米」行操作菜单',
    )
  })

  it('右键行选择框(checkbox)打开行菜单', async () => {
    renderPanel()
    // 必须取数据行内的选择框: antd 的测量行(measure-row)里也有一份全选 checkbox
    const checkbox = container.querySelector(
      'tr[data-row-key="r1"] input[type="checkbox"]',
    )
    expect(checkbox).not.toBeNull()
    await rightClick(checkbox)
    expect(
      topDropdown()?.querySelector('[role="menu"]')?.getAttribute('aria-label'),
    ).toBe('「螺纹钢 HRB400E 12 9米」行操作菜单')
  })

  it('右键行级锁导致的只读控件(规格/吨位)仍打开行菜单', async () => {
    renderPanel({ rows: [{ ...twoRows()[0], locked: true }] })

    const ton = container.querySelector<HTMLInputElement>(
      'input[data-ton="r1"]',
    )
    // 行级锁 = 规格与吨位定稿: 控件已不可编辑
    expect(ton?.disabled).toBe(true)
    await rightClick(ton)
    expect(
      topDropdown()?.querySelector('[role="menu"]')?.getAttribute('aria-label'),
    ).toBe('「螺纹钢 HRB400E 12 9米」行操作菜单')

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

    const specSelect = container.querySelector(
      '.price-compare-variety-cell .ant-select-disabled',
    )
    expect(specSelect).not.toBeNull()
    await rightClick(specSelect)
    expect(
      topDropdown()?.querySelector('[role="menu"]')?.getAttribute('aria-label'),
    ).toBe('「螺纹钢 HRB400E 12 9米」行操作菜单')
  })

  it('全局锁定下行菜单仍可打开: 首项是不可点击的锁定原因, 其余项 aria-disabled', async () => {
    renderPanel({ sheet: makeSheet({ specQuantityLocked: true }) })
    await rightClick(rowActionTrigger(0))

    const items = Array.from(
      topDropdown()?.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item') ??
        [],
    )
    expect(items.length).toBeGreaterThan(0)
    // 首项直接说明"为什么点不动", 而不是一片灰
    expect(items[0]?.textContent).toContain('已锁定规格和数量')
    expect(items[0]?.getAttribute('aria-disabled')).toBe('true')
    // 行锁入口与整单锁是同一件事: 不再显示会误导的"解锁该行", 而是整单锁定状态
    const lockItem = topMenuItem('已锁定规格和数量')
    expect(lockItem.getAttribute('aria-disabled')).toBe('true')
    const deleteItem = topMenuItem('删除该行')
    expect(deleteItem.getAttribute('aria-disabled')).toBe('true')
    // 触发器本身必须可点(否则用户看不到这份说明)
    const trigger = rowActionTrigger(0)
    expect(trigger?.disabled).toBe(false)
    /*
     * 状态可见性统一: 该行自身没打 row.locked, 但规格/吨位已被整单锁冻结 ——
     * 入口必须显示实心锁与锁定外观, 而不是"更多"(否则用户看不出已经被锁)。
     */
    expect(trigger?.querySelector('.anticon-lock')).not.toBeNull()
    expect(trigger?.className).toContain('price-compare-row-actions--locked')
  })

  it('行级锁与整单锁共用同一套锁定状态: 行入口显示实心锁', async () => {
    renderPanel({ rows: [{ ...twoRows()[0], locked: true }] })
    const trigger = rowActionTrigger(0)
    expect(trigger?.querySelector('.anticon-lock')).not.toBeNull()
    expect(trigger?.className).toContain('price-compare-row-actions--locked')
    // 行级锁下"解锁该行规格和数量"入口保持可用(与工具栏解锁是两种范围)
    await rightClick(trigger)
    const lockItem = topMenuItem('解锁该行规格和数量')
    expect(lockItem.getAttribute('aria-disabled')).toBe('false')
  })

  it('点击原因项不触发任何动作(软禁用项不可激活)', async () => {
    const observed = renderPanel({
      sheet: makeSheet({ specQuantityLocked: true }),
    })
    await rightClick(rowActionTrigger(0))
    await clickTopMenuItem('已锁定规格和数量')
    expect(observed.rows.map((row) => row.id)).toEqual(['r1', 'r2'])
    expect(confirmOptions).toBeNull()
  })

  it('触摸长按 600ms 打开同一份行菜单(可访问名一致)', async () => {
    renderPanel()
    const cell = container.querySelector('.price-compare-category')
    expect(cell).not.toBeNull()

    act(() => {
      const event = new Event('touchstart', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'touches', {
        value: [{ clientX: 20, clientY: 20 }],
      })
      cell?.dispatchEvent(event)
    })
    // 未到 600ms 前不得打开
    await flush()
    expect(topDropdown()).toBeNull()

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700))
    })
    expect(
      topDropdown()?.querySelector('[role="menu"]')?.getAttribute('aria-label'),
    ).toBe('「螺纹钢 HRB400E 12 9米」行操作菜单')
  })

  it('长按期间手指移动超过阈值即取消(视为滚动)', async () => {
    renderPanel()
    const cell = container.querySelector('.price-compare-category')
    act(() => {
      const start = new Event('touchstart', { bubbles: true, cancelable: true })
      Object.defineProperty(start, 'touches', {
        value: [{ clientX: 20, clientY: 20 }],
      })
      cell?.dispatchEvent(start)
      const move = new Event('touchmove', { bubbles: true, cancelable: true })
      Object.defineProperty(move, 'touches', {
        value: [{ clientX: 20, clientY: 120 }],
      })
      cell?.dispatchEvent(move)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700))
    })
    expect(topDropdown()).toBeNull()
  })

  it('可编辑输入控件上不劫持长按(保留文本选择)', async () => {
    window.localStorage.setItem(
      'aries-list-column-settings:anonymous:price-compare-sheet:p1',
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    renderPanel()
    const remark = container.querySelector('.price-compare-row-remark')
    expect(remark).not.toBeNull()
    act(() => {
      const event = new Event('touchstart', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'touches', {
        value: [{ clientX: 20, clientY: 20 }],
      })
      remark?.dispatchEvent(event)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700))
    })
    expect(topDropdown()).toBeNull()
  })

  it('右键品牌列头显示菜单, 点击「隐藏该列」后该品牌列消失', async () => {
    renderPanel()
    expect(brandNameNodes().map((node) => node.textContent)).toEqual([
      '中天',
      '沙钢',
    ])

    await rightClick(brandNameNodes()[0])
    const menu = topDropdown()?.querySelector<HTMLElement>('[role="menu"]')
    expect(menu?.getAttribute('aria-label')).toBe('「中天」品牌列操作菜单')

    await clickTopMenuItem('隐藏该列')
    expect(brandNameNodes().map((node) => node.textContent)).toEqual(['沙钢'])
    // 只统计表头行: antd 的测量行(ant-table-measure-row)会重复渲染一次列标题
    expect(
      container.querySelectorAll('thead .price-compare-brand-name'),
    ).toHaveLength(1)
  })

  it('右键品牌列头「移到最后」复用 onReorderBrands', async () => {
    const onReorderBrands = vi.fn()
    renderPanel({ onReorderBrands })
    await rightClick(brandNameNodes()[0])
    await clickTopMenuItem('移到最后')
    // 两个品牌时, 第一列移到最后即 (0, 1)
    expect(onReorderBrands).toHaveBeenCalledWith(0, 1)
  })

  it('品牌列头菜单项顺序为 隐藏该列/移到最前/移到最后', async () => {
    renderPanel()
    await rightClick(brandNameNodes()[0])
    const labels = Array.from(
      topDropdown()?.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item') ??
        [],
    ).map((node) => (node.textContent || '').trim())
    expect(labels).toEqual([
      '隐藏该列',
      // 已在最前时不禁用也不隐藏, 而是在文案里说明原因(禁用项仍可被读屏发现)
      '移到最前（已在最前）',
      '移到最后',
    ])
  })

  it('品牌列头保留 draggable 拖拽换序, 品牌名仍是可聚焦包装的直接子节点', () => {
    renderPanel()
    const node = brandNameNodes()[0]
    expect(node?.getAttribute('draggable')).toBe('true')
    expect(
      node?.parentElement?.classList.contains('column-header-menu-trigger'),
    ).toBe(true)
  })

  it('品牌列头触发器可聚焦, Shift+F10 可打开菜单且焦点进首项', async () => {
    renderPanel()
    const node = brandNameNodes()[0]
    const trigger = node?.closest<HTMLElement>(
      '.column-header-menu-trigger[role="button"]',
    )
    expect(trigger).not.toBeNull()
    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger?.getAttribute('aria-keyshortcuts')).toBe('Shift+F10')

    act(() => {
      trigger?.focus()
    })
    act(() => {
      trigger?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'F10',
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    await flush()

    const items = Array.from(
      topDropdown()?.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item') ??
        [],
    )
    expect(items.length).toBeGreaterThan(0)
    expect(document.activeElement).toBe(items[0])

    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(document.activeElement).toBe(trigger)
  })
})
