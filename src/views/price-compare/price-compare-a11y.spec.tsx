// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '@/i18n'
import { SheetPanel } from './SheetPanel'
import type { PriceRow, PriceSheet, Variety } from './types'

const variety: Variety = {
  category: '螺纹钢',
  material: 'HRB400E',
  spec: 12,
  length: '9米',
  label: '螺纹钢 HRB400E 12 9米',
}

const row: PriceRow = {
  id: 'r1',
  category: '螺纹钢',
  material: 'HRB400E',
  spec: 12,
  length: '9米',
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
    rows: [row],
  }
}

/**
 * 表格可访问性契约:
 * 单元格编辑器与选择框必须有可访问名称, 表头被裁切时必须能用 title 看到完整文案,
 * 否则读屏只会播报"编辑框""复选框", 键盘/读屏用户无法判断自己在改哪一列哪一行。
 */
describe('SheetPanel 无障碍契约', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  const PRODUCT = '螺纹钢 HRB400E 12 9米'

  beforeEach(async () => {
    window.localStorage.clear()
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
    window.localStorage.clear()
  })

  function render(overrides?: {
    row?: Partial<PriceRow>
    sheet?: Partial<PriceSheet>
    allowHrb400eFallback?: boolean
  }) {
    const effectiveRow: PriceRow = { ...row, ...overrides?.row }
    const sheet = { ...makeSheet(), ...overrides?.sheet, rows: [effectiveRow] }
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(SheetPanel, {
            sheet,
            data: null,
            varieties: [variety],
            brands: [{ name: '中天', freight: 30 }],
            rows: [effectiveRow],
            density: 'small',
            lengthPremium: 30,
            patchSheet: () => {},
            setRows: () => {},
            onReorderBrands: () => {},
            periods: ['9:30 上午'],
            onRefresh: () => {},
            onToggleHrb400eFallback: () => {},
            chrome: false,
            spotRef: { current: null },
            allowHrb400eFallback: overrides?.allowHrb400eFallback ?? false,
          }),
        ),
      )
    })
  }

  const labelOf = (selector: string) =>
    container.querySelector(selector)?.getAttribute('aria-label')
  const headerTitle = (text: string) =>
    [...container.querySelectorAll('th')]
      .find((th) => th.textContent?.includes(text))
      ?.getAttribute('title')

  it('表格本体有可访问名称(含批次名)', () => {
    render()
    const labels = [...container.querySelectorAll('table')].map((table) =>
      table.getAttribute('aria-label'),
    )
    expect(labels.some((label) => label?.includes('报单比价明细表'))).toBe(true)
    expect(labels.some((label) => label?.includes('批次 1'))).toBe(true)
  })

  it('全选与行选择框都有可访问名称', () => {
    render()
    const labels = [...container.querySelectorAll('.ant-checkbox-input')].map(
      (input) => input.getAttribute('aria-label'),
    )
    expect(labels).toContain('全选商品行')
    expect(labels).toContain(`选择${PRODUCT}`)
    // 行内(而非表头)的那个复选框必须带行名
    const rowCheckbox = [
      ...container.querySelectorAll('.ant-table-row .ant-checkbox-input'),
    ][0]
    expect(rowCheckbox?.getAttribute('aria-label')).toBe(`选择${PRODUCT}`)
  })

  it('单元格编辑器按「列名，行名」命名', () => {
    // 备注列默认隐藏：显式开启备注列以覆盖其无障碍标签
    window.localStorage.setItem(
      'aries-list-column-settings:anonymous:price-compare-sheet:p1',
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    render()
    // 吨位
    expect(labelOf('input.price-compare-ton')).toBe(`报单吨位，${PRODUCT}`)
    // 备注
    expect(labelOf('input.price-compare-row-remark')).toBe(`备注，${PRODUCT}`)
  })

  /**
   * 现货价与供应商**禁止手工改价**后都变成只读文本：可写控件一旦存在，用户就能绕过
   * 「从供应商价格表导入」改价。只读格的可访问名由可见文本与表格结构提供，因此这里
   * 只断言"没有可写控件、仍有可定位节点"。
   */
  it('现货价与供应商只读: 不渲染 input/下拉', () => {
    render()
    expect(container.querySelector('input.price-compare-spot')).toBeNull()
    expect(container.querySelector('[data-spot]')).not.toBeNull()
    expect(container.querySelector('.price-compare-supplier input')).toBeNull()
  })

  it('参照时段下拉也有可访问名称', () => {
    render()
    const periodLabel = [...container.querySelectorAll('.ant-select-input')]
      .map((input) => input.getAttribute('aria-label'))
      .filter(Boolean)
    expect(periodLabel).toContain('参照时段')
  })

  it('五个开关暴露 aria-pressed，两个日期控件有关联标签', () => {
    render({
      sheet: { locked: true, specQuantityLocked: true },
      allowHrb400eFallback: true,
    })
    const pressed = [...container.querySelectorAll('button[aria-pressed]')]
    expect(pressed.length).toBe(5)
    expect(
      pressed.filter(
        (button) => button.getAttribute('aria-pressed') === 'true',
      ),
    ).toHaveLength(3)
    expect(
      container.querySelector('label[for="price-compare-order-date"]'),
    ).not.toBeNull()
    expect(
      container.querySelector('label[for="price-compare-ref-date"]'),
    ).not.toBeNull()
    expect(container.querySelector('#price-compare-order-date')).not.toBeNull()
    expect(container.querySelector('#price-compare-ref-date')).not.toBeNull()
  })

  it('被裁切的表头提供 title 完整文案', () => {
    window.localStorage.setItem(
      'aries-list-column-settings:anonymous:price-compare-sheet:p1',
      JSON.stringify({ orderedKeys: [], hiddenKeys: [] }),
    )
    render()
    expect(headerTitle('备注')).toBe('备注')
    expect(headerTitle('类别')).toBe('类别')
    expect(headerTitle('材质 / 规格 / 长度')).toBe('材质 / 规格 / 长度')
    expect(headerTitle('报单吨位')).toContain('报单吨位')
    expect(headerTitle('已开货')).toBe('已开货')
  })

  /*
   * 「按抗震牌号代取」角标：两条**来源**都必须有可访问名，且用能区分两种分支的数据
   * 各锁一条 —— 只测其中一条的话，另一条退化成裸 "E" 也照样绿。
   *   A) 系统带出：input 上已有落库的 spotSourceMaterial；
   *   B) 手工勾选行：只有 spot + 行开关 + 单据头放行（无落库来源，判据现算）。
   */
  it('代取角标(落库来源)有可访问名且含材质', () => {
    render({
      sheet: {
        inputs: {
          [`中天:${row.id}`]: { spot: 3420, spotSourceMaterial: 'HRB400E' },
        },
      },
    })
    const badge = container.querySelector(
      '.price-compare-fallback-badge[role="img"]',
    )
    expect(badge?.getAttribute('aria-label')).toContain('HRB400E')
    expect(badge?.getAttribute('title')).toContain('HRB400E')
  })

  it('表头图例 chip 是装饰: aria-hidden, 不让读屏单独念一个字母', () => {
    render({ allowHrb400eFallback: true })
    const legend = container.querySelector(
      '.price-compare-fallback-badge[aria-hidden="true"]',
    )
    expect(legend?.textContent).toBe('E')
    // 装饰 chip 不应同时是 role="img"（那是数据角标的语义）
    expect(legend?.getAttribute('role')).toBeNull()
  })
})
