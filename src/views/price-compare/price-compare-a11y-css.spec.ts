/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')

const sharedCss = read('./excel-workbench.css')
const pageCss = read('./price-compare.css')
const touchTargetsCss = read('../../styles/touch-targets.css')
const loadingCss = read('../../styles/loading.css')

/**
 * 样式层的无障碍契约（WCAG 2.2 AA）与共享 Excel 工作台皮肤契约。
 * 这些规则是纯 CSS、无法在 jsdom 里断言渲染结果，但一旦被回退就会静默失效
 * （对比度降到 3:1 以下、点击区域缩回 12px、落点线被边框压掉），因此按声明文本做回归保护。
 */
const blockOf = (css: string, selector: string) => {
  const index = css.indexOf(selector)
  expect(index, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
  const start = css.indexOf('{', index)
  return css.slice(start, css.indexOf('}', start))
}

describe('比价页样式无障碍契约', () => {
  /** 选择器特异性（ids, classes, elements），含 :is(...) 内最高特异性近似计数。 */
  const specificityOf = (selector: string): [number, number, number] => {
    const ids = (selector.match(/#[\w-]+/g) ?? []).length
    const classes = (selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[a-z-]+/g) ?? [])
      .length
    const types = (selector.match(/(?:^|[\s>+~,(])[a-z][\w-]*/g) ?? []).length
    return [ids, classes, types]
  }
  const atLeastAsSpecific = (
    a: [number, number, number],
    b: [number, number, number],
  ) =>
    a[0] > b[0] ||
    (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] >= b[2])))

  const ruleSelectorContaining = (css: string, fragment: string) => {
    const index = css.indexOf(fragment)
    expect(index, `未找到规则片段 ${fragment}`).toBeGreaterThan(-1)
    const start = Math.max(
      css.lastIndexOf('}', index),
      css.lastIndexOf('*/', index),
    )
    return css
      .slice(start + 1, css.indexOf('{', index))
      .trim()
      .replace(/\s+/g, ' ')
  }

  it('拖拽落点线的特异性高于 AntD bordered 单元格（0,5,4），无需 !important 即可压过 1px 灰线', () => {
    const antdBorderedSpecificity: [number, number, number] = [0, 5, 4]
    for (const marker of [
      'tr.price-compare-drop-after',
      'tr.price-compare-drop-before',
    ]) {
      const selector = ruleSelectorContaining(pageCss, marker)
      expect(selector).toContain('.ant-table.ant-table-bordered')
      expect(
        atLeastAsSpecific(specificityOf(selector), antdBorderedSpecificity),
        `${marker} 的选择器特异性不足: ${selector}`,
      ).toBe(true)
    }
  })

  it('sr-only 行操作触发器未聚焦时不画背景/投影（否则 1px 高会画成一条蓝色下横线）', () => {
    const block = blockOf(
      pageCss,
      '.price-compare-row-actions.aries-sr-only:not(:focus-visible)',
    )
    expect(block).toMatch(/background-color:\s*transparent/)
    expect(block).toMatch(/box-shadow:\s*none/)
    expect(block).not.toMatch(/background(-color)?:\s*var\(--ant-color-primary/)
  })

  it('锁定态触发器聚焦还原时给主色锁图标（白底上白字会看不见）', () => {
    const block = blockOf(
      pageCss,
      '.price-compare-row-actions--locked.aries-sr-only:focus-visible',
    )
    expect(block).toMatch(/color:\s*var\(--ant-color-primary/)
  })

  it('icon-only 按钮的触摸热区由 ::before 补足到至少 24×24（WCAG 2.5.8）', () => {
    expect(touchTargetsCss).toMatch(/width:\s*max\(100%,\s*24px\)/)
    expect(touchTargetsCss).toMatch(/height:\s*max\(100%,\s*24px\)/)
  })

  it('sr-only 触发器在键盘聚焦时还原为可见按钮（WCAG 2.4.7）', () => {
    const hidden = blockOf(loadingCss, '.aries-sr-only {')
    expect(hidden).toMatch(/clip:\s*rect\(0 0 0 0\)/)
    expect(hidden).toMatch(/width:\s*1px/)
    expect(hidden).toMatch(/height:\s*1px/)

    const restore = blockOf(loadingCss, '.aries-sr-only:focus-visible')
    expect(restore).toMatch(/position:\s*static/)
    expect(restore).toMatch(/width:\s*auto/)
    expect(restore).toMatch(/height:\s*auto/)
    expect(restore).toMatch(/clip:\s*auto/)
    expect(restore).toMatch(/clip-path:\s*none/)
    expect(restore).toMatch(
      /outline:\s*(?:var\(--focus-ring-width,\s*2px\)|2px)\s+solid/,
    )

    const cell = blockOf(pageCss, '.price-compare-row-select')
    expect(cell).toMatch(/position:\s*relative/)
    const overlay = blockOf(
      pageCss,
      '.price-compare-row-actions.aries-sr-only:focus-visible',
    )
    expect(overlay).toMatch(/position:\s*absolute/)
    expect(overlay).toMatch(/min-width:\s*24px/)
    expect(overlay).toMatch(/min-height:\s*24px/)
    expect(overlay).toMatch(/outline:\s*2px solid/)
  })

  it('行选择框可点区域不小于 24×24', () => {
    const block = blockOf(pageCss, '.price-compare-table .ant-checkbox-wrapper')
    expect(block).toMatch(/min-width:\s*24px/)
    expect(block).toMatch(/min-height:\s*24px/)
  })

  it('品牌列头触发器自身不小于 24×24，且不遮挡 draggable 标题', () => {
    const trigger = blockOf(
      pageCss,
      '.column-header-menu-trigger:has(> .price-compare-brand-name) {',
    )
    expect(trigger).toMatch(/min-width:\s*24px/)
    expect(trigger).toMatch(/min-height:\s*24px/)
    const hotZone = blockOf(
      pageCss,
      '.column-header-menu-trigger:has(> .price-compare-brand-name)::before',
    )
    expect(hotZone).toContain('pointer-events: none')
  })

  it('非最优品牌压暗度不低于 0.62（0.45 会把文字压到 2.8:1）', () => {
    const block = blockOf(pageCss, '.price-compare-dim {')
    const opacity = Number(block.match(/opacity:\s*([\d.]+)/)?.[1] ?? '0')
    expect(opacity).toBeGreaterThanOrEqual(0.62)
  })

  it('说明性文字不再使用 placeholder 级灰度', () => {
    for (const selector of ['.price-compare-sub', '.price-compare-add-row']) {
      const block = blockOf(pageCss, selector)
      expect(block, `${selector} 仍在使用低对比度色`).not.toContain(
        'var(--text-placeholder)',
      )
      expect(block).toContain('var(--text-secondary)')
    }
  })
})

/**
 * 共享类 Excel 工作台皮肤契约：报单比价与供应商价格表共用 `excel-workbench.css`。
 */
describe('报单比价表格皮肤契约', () => {
  it('共享网格配色令牌集中定义在 excel-workbench.css，浅深双主题完整对齐', () => {
    const lightVars = sharedCss.slice(
      0,
      sharedCss.indexOf('[data-theme="dark"]'),
    )
    const darkVars = sharedCss.slice(sharedCss.indexOf('[data-theme="dark"]'))
    for (const name of [
      '--sheet-grid: #e3e7ee',
      '--sheet-grid-strong: #d3d9e3',
      '--sheet-header-bg: #f8fafc',
      '--sheet-corner-bg: #f4f7fb',
      '--sheet-spec-bg: #fbfcfe',
      '--sheet-row-hover: #f1f5fb',
      '--sheet-selection-ring:',
      '--sheet-opened-full-bg:',
      '--sheet-opened-full-hover:',
    ]) {
      expect(lightVars, `浅色缺少共享表格令牌 ${name}`).toContain(name)
    }
    for (const name of [
      '--sheet-grid:',
      '--sheet-header-bg:',
      '--sheet-selection-ring:',
      '--sheet-opened-full-bg:',
      '--sheet-opened-full-hover:',
    ]) {
      expect(darkVars, `暗色缺少共享表格令牌 ${name}`).toContain(name)
    }
  })

  it('通过 AntD v6 Table CSS 变量驱动表头/网格/悬停，卡片紧贴列宽收束且零 !important', () => {
    const cssVarBlock = blockOf(
      sharedCss,
      '.excel-sheet-grid .ant-table-css-var',
    )
    expect(cssVarBlock).toContain('--ant-table-border-color: var(--sheet-grid)')
    expect(cssVarBlock).toContain(
      '--ant-table-header-bg: var(--sheet-header-bg)',
    )
    expect(cssVarBlock).toContain(
      '--ant-table-row-hover-bg: var(--sheet-row-hover)',
    )
    expect(blockOf(sharedCss, '.excel-sheet-grid table')).toContain(
      'min-width: 0 !important',
    )
    const card = blockOf(sharedCss, '.excel-sheet-card {')
    expect(card).toContain('width: fit-content')
    expect(card).toContain('border-radius:')
    expect(card).toContain('box-shadow: var(--sheet-card-shadow)')
    // price-compare.css 不再保留任何 !important 覆盖
    expect(pageCss).not.toContain('!important')
  })

  it('左侧行头区、品牌组加浓竖线、Excel 聚焦蓝框与不可用品类斜纹占位齐备', () => {
    expect(blockOf(pageCss, '> td.price-compare-meta-col {')).toContain(
      'var(--sheet-spec-bg)',
    )
    expect(
      blockOf(
        pageCss,
        ':is(.price-compare-section-end, .price-compare-brand-end)',
      ),
    ).toContain('var(--sheet-grid-strong)')
    expect(
      blockOf(pageCss, '.price-compare-table .price-compare-category,'),
    ).toContain('var(--sheet-spec-text)')
    const na = blockOf(sharedCss, '.price-compare-cell-na,')
    expect(na).toContain('repeating-linear-gradient')
    expect(na).toContain('cursor: not-allowed')
    expect(pageCss).toContain(
      'box-shadow: inset 0 0 0 2px var(--sheet-selection-ring)',
    )
  })

  it('规格列下拉箭头默认隐藏，只在悬停 / 聚焦 / 展开时显示', () => {
    const hidden = blockOf(
      pageCss,
      '.price-compare-table .price-compare-variety-cell .ant-select-suffix {',
    )
    expect(hidden).toMatch(/opacity:\s*0/)
    expect(hidden).toContain('transition: opacity')

    const visibleBlock = blockOf(pageCss, '.ant-select:focus-within')
    expect(visibleBlock).toMatch(/opacity:\s*1/)
    for (const state of [
      '.ant-select:hover',
      '.ant-select-focused',
      '.ant-select-open',
      '.ant-select:focus-within',
    ]) {
      expect(pageCss).toContain(state)
    }
  })

  it('已开完行背景与悬停走共享变量，特异性高于 meta-col 与默认 hover 且不盖掉拖拽底色', () => {
    const fullRow = blockOf(
      pageCss,
      'tr.price-compare-row-opened-full:not(.price-compare-dragging)\n  > td {',
    )
    expect(fullRow).toContain('var(--sheet-opened-full-bg)')
    const fullHover = blockOf(
      pageCss,
      'tr.price-compare-row-opened-full:not(.price-compare-dragging):hover\n  > td {',
    )
    expect(fullHover).toContain('var(--sheet-opened-full-hover)')
  })

  it('已开货浮层适配 antd v6 容器、portal 暗色变量、WCAG 对比度、零行高抖动与吸顶零透底契约', () => {
    expect(pageCss).not.toContain('.ant-popover-inner')
    expect(blockOf(pageCss, '.price-compare-opened-popover-body {')).toMatch(
      /width:\s*284px/,
    )
    const summaryBlock = blockOf(
      pageCss,
      '.price-compare-opened-popover-summary {',
    )
    expect(summaryBlock).toContain('var(--theme-surface-hover')
    expect(summaryBlock).toContain('var(--theme-overlay-text-muted')
    expect(pageCss).not.toContain('--text-tertiary')
    expect(
      blockOf(pageCss, '.price-compare-opened-trigger.is-full {'),
    ).toContain('var(--status-tag-green-text')
    expect(
      blockOf(pageCss, '.price-compare-summary-opened.is-all-full {'),
    ).toContain('var(--status-tag-green-text')

    const triggerBlock = blockOf(pageCss, '.price-compare-opened-trigger {')
    expect(triggerBlock).toContain('var(--sheet-row-height)')
    expect(triggerBlock).toContain('min-width: 4.5em')
    const barBlock = blockOf(pageCss, '.price-compare-opened-bar {')
    expect(barBlock).toMatch(/position:\s*absolute/)
    expect(barBlock).toMatch(/bottom:\s*1px/)
    expect(blockOf(pageCss, '.price-compare-sheet-card {')).toMatch(
      /overflow:\s*clip/,
    )
    expect(blockOf(pageCss, '#price-compare-root {')).toMatch(
      /padding-top:\s*0/,
    )
    expect(
      blockOf(pageCss, '#price-compare-root > .price-compare-context-bar {'),
    ).toMatch(/padding-top:\s*var\(--space-sm/)
    // sticky 表头注入的 ant-table-measure-row 在共享层清零高度/内边距/边框
    const measureReset = blockOf(
      sharedCss,
      'tr.ant-table-measure-row\n  > td {',
    )
    expect(measureReset).toMatch(/height:\s*0/)
    expect(measureReset).toMatch(/padding:\s*0/)
    expect(measureReset).toMatch(/border:\s*0/)
    expect(measureReset).toMatch(/line-height:\s*0/)
    expect(pageCss).toContain('.price-compare-opened-trigger:not(:disabled)')
    expect(pageCss).not.toContain('.ant-select-selector')
    expect(pageCss).not.toContain('.ant-select-selection-item')
    expect(pageCss).not.toContain('.ant-select-selection-placeholder')
    expect(pageCss).not.toContain('.ant-table-cell-fix-left-last')
  })
})
