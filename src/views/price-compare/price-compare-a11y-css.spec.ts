/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')

const pageCss = read('./price-compare.css')
const touchTargetsCss = read('../../styles/touch-targets.css')
const loadingCss = read('../../styles/loading.css')

/**
 * 样式层的无障碍契约(WCAG 2.2 AA)。
 * 这些规则是纯 CSS、无法在 jsdom 里断言渲染结果, 但一旦被回退就会静默失效
 * (对比度降到 3:1 以下、点击区域缩回 12px), 因此按声明文本做回归保护。
 */
/** 取某条规则的声明块(按选择器字面量定位)。 */
const blockOf = (css: string, selector: string) => {
  const index = css.indexOf(selector)
  expect(index, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
  const start = css.indexOf('{', index)
  return css.slice(start, css.indexOf('}', start))
}

describe('比价页样式无障碍契约', () => {
  /**
   * 选择器特异性(ids, classes, elements 的粗略计数)。
   *
   * <p>这里只用于比较"谁是 `!important` 之争的胜者": 两条都是 `!important` 时,
   * 特异性高者生效 —— 拖拽落点线就曾因此永远画不出来。</p>
   */
  const specificityOf = (selector: string): [number, number, number] => {
    const ids = (selector.match(/#[\w-]+/g) ?? []).length
    const classes = (
      selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[a-z-]+(?:\([^)]*\))?/g) ?? []
    ).length
    const types = (selector.match(/(?:^|[\s>+~])[a-z][\w-]*/g) ?? []).length
    return [ids, classes, types]
  }
  const atLeastAsSpecific = (
    a: [number, number, number],
    b: [number, number, number],
  ) =>
    a[0] > b[0] ||
    (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] >= b[2])))

  /** 取包含某片段的那条规则的选择器(规则块从上一个 } 或注释结束处开始)。 */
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

  it('拖拽落点线的特异性不低于通用单元格边框(否则 2px 主色线被 1px 灰线压掉, 落点线画不出来)', () => {
    const genericRule = ruleSelectorContaining(
      pageCss,
      'ant-table-bordered\n  > .ant-table-container',
    )
    const generic = genericRule
      .split(',')
      .map((part) => part.trim())
      .find((part) => part.includes('tbody'))
    expect(generic).toBeTruthy()
    for (const marker of [
      'tr.price-compare-drop-after',
      'tr.price-compare-drop-before',
    ]) {
      const selector = ruleSelectorContaining(pageCss, marker)
      expect(selector).toContain('.ant-table.ant-table-bordered')
      expect(
        atLeastAsSpecific(specificityOf(selector), specificityOf(generic!)),
        `${marker} 的选择器特异性不足: ${selector}`,
      ).toBe(true)
    }
  })

  it('sr-only 行操作触发器未聚焦时不画背景/投影(否则 1px 高会画成一条蓝色下横线)', () => {
    const block = blockOf(
      pageCss,
      '.price-compare-row-actions.aries-sr-only:not(:focus-visible)',
    )
    // 真机实测: 锁定态该触发器 rect 24×1, position:relative 让 clip 失效 → 背景成线
    expect(block).toMatch(/background-color:\s*transparent/)
    expect(block).toMatch(/box-shadow:\s*none/)
    // 不允许再有"主色实心背景"这类会被画成细线的声明
    expect(block).not.toMatch(/background(-color)?:\s*var\(--ant-color-primary/)
  })

  it('锁定态触发器聚焦还原时给主色锁图标(白底上白字会看不见)', () => {
    const block = blockOf(
      pageCss,
      '.price-compare-row-actions--locked.aries-sr-only:focus-visible',
    )
    expect(block).toMatch(/color:\s*var\(--ant-color-primary/)
  })

  it('icon-only 按钮的触摸热区由 ::before 补足到至少 24×24(WCAG 2.5.8)', () => {
    expect(touchTargetsCss).toMatch(/width:\s*max\(100%,\s*24px\)/)
    expect(touchTargetsCss).toMatch(/height:\s*max\(100%,\s*24px\)/)
  })

  it('sr-only 触发器在键盘聚焦时还原为可见按钮(WCAG 2.4.7)', () => {
    // 默认仍是视觉隐藏: 裁剪必须保留, 否则全仓 sr-only 文本会直接显示出来
    const hidden = blockOf(loadingCss, '.aries-sr-only {')
    expect(hidden).toMatch(/clip:\s*rect\(0 0 0 0\)/)
    expect(hidden).toMatch(/width:\s*1px/)
    expect(hidden).toMatch(/height:\s*1px/)

    // 聚焦还原: 解除 1×1 裁剪并给出可见焦点环, 否则焦点落在看不见的位置
    const restore = blockOf(loadingCss, '.aries-sr-only:focus-visible')
    expect(restore).toMatch(/position:\s*static/)
    expect(restore).toMatch(/width:\s*auto/)
    expect(restore).toMatch(/height:\s*auto/)
    expect(restore).toMatch(/clip:\s*auto/)
    expect(restore).toMatch(/clip-path:\s*none/)
    expect(restore).toMatch(
      /outline:\s*(?:var\(--focus-ring-width,\s*2px\)|2px)\s+solid/,
    )

    // 比价页覆盖落位: 勾选+拖拽合并列只有 40px, 还原后的按钮必须绝对定位(布局零位移)且 ≥24×24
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

  it('品牌列头触发器自身不小于 24×24, 且不遮挡 draggable 标题', () => {
    const trigger = blockOf(
      pageCss,
      '.column-header-menu-trigger:has(> .price-compare-brand-name) {',
    )
    expect(trigger).toMatch(/min-width:\s*24px/)
    expect(trigger).toMatch(/min-height:\s*24px/)
    // 触摸热区伪元素若参与命中测试, HTML5 拖拽就找不到 draggable 的品牌名
    const hotZone = blockOf(
      pageCss,
      '.column-header-menu-trigger:has(> .price-compare-brand-name)::before',
    )
    expect(hotZone).toContain('pointer-events: none')
  })

  it('非最优品牌压暗度不低于 0.62(0.45 会把文字压到 2.8:1)', () => {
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
 * 表格观感契约：报单比价复用「供应商报价表」的工作台表格皮肤。
 *
 * <p>用户要求把报价表的表格样式替换到比价页；这组断言锁住"浅灰表头 / 细网格 /
 * 极浅行标签列 / 卡片化外框"的关键声明，避免以后被回退成默认 antd 表格。</p>
 */
describe('报单比价表格皮肤契约', () => {
  it('配色收敛到页面级局部变量，不散落色值', () => {
    const vars = blockOf(pageCss, '.price-compare-page {')
    for (const name of [
      '--price-compare-grid: #e3e7ee',
      '--price-compare-grid-strong: #d3d9e3',
      '--price-compare-header-bg: #f8fafc',
      '--price-compare-corner-bg: #f4f7fb',
      '--price-compare-spec-bg: #fbfcfe',
      '--price-compare-row-hover: #f1f5fb',
    ]) {
      expect(vars, `缺少表格皮肤变量 ${name}`).toContain(name)
    }
  })

  it('表头 / 行标签列 / 悬停底色都走局部变量', () => {
    expect(
      blockOf(pageCss, '.price-compare-table .ant-table-thead > tr > th {'),
    ).toMatch(/background:\s*var\(--price-compare-header-bg/)
    expect(
      blockOf(pageCss, '.price-compare-table .ant-table-tbody > tr:hover > td'),
    ).toContain('var(--price-compare-row-hover')
    expect(
      blockOf(pageCss, '.price-compare-table .price-compare-category,'),
    ).toContain('var(--price-compare-spec-text')
  })

  it('网格线用比 antd 默认更清晰的浅灰，独立表格卡片紧贴列宽收束', () => {
    expect(
      blockOf(pageCss, '.price-compare-table .ant-table-css-var'),
    ).toContain('--ant-table-border-color: var(--price-compare-grid')
    expect(blockOf(pageCss, '.price-compare-table table')).toContain(
      'min-width: 0 !important',
    )
    const card = blockOf(pageCss, '.price-compare-sheet-card {')
    expect(card).toContain('width: fit-content')
    expect(card).toMatch(/border-radius:\s*8px/)
    expect(card).toContain('box-shadow')
  })

  it('左侧行头区、品牌组加浓竖线、Excel 聚焦蓝框与不可用品类斜纹占位齐备', () => {
    expect(
      blockOf(
        pageCss,
        '.price-compare-table .ant-table-tbody > tr > td.price-compare-meta-col',
      ),
    ).toContain('var(--price-compare-spec-bg')
    expect(blockOf(pageCss, 'th.price-compare-section-end')).toContain(
      'var(--price-compare-grid-strong',
    )
    const na = blockOf(pageCss, '.price-compare-cell-na {')
    expect(na).toContain('repeating-linear-gradient')
    expect(na).toContain('cursor: not-allowed')
    expect(pageCss).toContain(
      'box-shadow: inset 0 0 0 2px var(--ant-color-primary',
    )
  })

  it('规格列下拉箭头默认隐藏，只在悬停 / 聚焦 / 展开时显示', () => {
    const hidden = blockOf(
      pageCss,
      '.price-compare-table .price-compare-variety-cell .ant-select-suffix {',
    )
    expect(hidden).toMatch(/opacity:\s*0/)
    // 只改 opacity、保留占位：箭头出现/消失时不会把规格文字挤动
    expect(hidden).toContain('transition: opacity')

    // 显示规则是「状态 + .ant-select-suffix」分组，按带后缀的完整选择器定位，
    // 避免命中前面只做颜色继承的同名状态块。
    for (const state of [
      '.ant-select:hover\n  .ant-select-suffix',
      '.ant-select-focused\n  .ant-select-suffix',
      '.ant-select-open\n  .ant-select-suffix',
      '.ant-select:focus-within\n  .ant-select-suffix',
    ]) {
      expect(blockOf(pageCss, state), `缺少 ${state} 的显示规则`).toMatch(
        /opacity:\s*1/,
      )
    }
  })

  it('已开完行背景与悬停走页面变量并用 !important 覆盖左侧固定列，且拖拽时不盖掉拖拽底色', () => {
    const lightVars = blockOf(pageCss, '.price-compare-page {')
    expect(lightVars).toContain('--price-compare-opened-full-bg:')
    expect(lightVars).toContain('--price-compare-opened-full-hover:')
    const darkVars = blockOf(pageCss, '[data-theme="dark"] .price-compare-page')
    expect(darkVars).toContain('--price-compare-opened-full-bg:')
    expect(darkVars).toContain('--price-compare-opened-full-hover:')

    const fullRow = blockOf(
      pageCss,
      'tr.price-compare-row-opened-full:not(.price-compare-dragging)\n  > td.price-compare-meta-col',
    )
    expect(fullRow).toMatch(
      /background:\s*var\(--price-compare-opened-full-bg[^;]+!important/,
    )
    const fullHover = blockOf(
      pageCss,
      'tr.price-compare-row-opened-full:not(.price-compare-dragging):hover\n  > td.price-compare-meta-col',
    )
    expect(fullHover).toMatch(
      /background:\s*var\(--price-compare-opened-full-hover[^;]+!important/,
    )
  })

  it('已开货浮层适配 antd v6 容器、portal 暗色变量、WCAG 对比度、零行高抖动与吸顶零透底契约', () => {
    // antd v6 Popover 不存在 .ant-popover-inner，定宽改由内容体承载
    expect(pageCss).not.toContain('.ant-popover-inner')
    expect(blockOf(pageCss, '.price-compare-opened-popover-body {')).toMatch(
      /width:\s*284px/,
    )
    // portal 到 body 的浮层汇总走 --theme-*，不依赖子树内 --ant-*
    const summaryBlock = blockOf(
      pageCss,
      '.price-compare-opened-popover-summary {',
    )
    expect(summaryBlock).toContain('var(--theme-surface-hover')
    expect(summaryBlock).toContain('var(--theme-overlay-text-muted')
    // 不允许出现未定义的 --text-tertiary
    expect(pageCss).not.toContain('--text-tertiary')
    // 已开完芯片与表尾汇总走高对比 --status-tag-green-text（浅色 ≥ 4.5:1，暗色自动切换）
    expect(
      blockOf(pageCss, '.price-compare-opened-trigger.is-full {'),
    ).toContain('var(--status-tag-green-text')
    expect(
      blockOf(pageCss, '.price-compare-summary-opened.is-all-full {'),
    ).toContain('var(--status-tag-green-text')

    // 进度条绝对定位到底边，按钮高度锁定在行高内（零行高抖动）
    const triggerBlock = blockOf(pageCss, '.price-compare-opened-trigger {')
    expect(triggerBlock).toContain('var(--price-compare-row-height)')
    expect(triggerBlock).toContain('min-width: 4.5em')
    const barBlock = blockOf(pageCss, '.price-compare-opened-bar {')
    expect(barBlock).toMatch(/position:\s*absolute/)
    expect(barBlock).toMatch(/bottom:\s*1px/)
    // 卡片采用 overflow: clip 保留圆角裁切的同时不阻断 sticky 表头；滚动容器顶留白归零防透底缝
    expect(blockOf(pageCss, '.price-compare-sheet-card {')).toMatch(
      /overflow:\s*clip/,
    )
    expect(blockOf(pageCss, '#price-compare-root {')).toMatch(
      /padding-top:\s*0/,
    )
    expect(
      blockOf(pageCss, '#price-compare-root > .price-compare-context-bar {'),
    ).toMatch(/padding-top:\s*var\(--space-sm/)
    // sticky 表头注入的 ant-table-measure-row 必须清零高度/内边距/边框
    const measureReset = blockOf(pageCss, 'tr.ant-table-measure-row\n  > td {')
    expect(measureReset).toMatch(/height:\s*0\s*!important/)
    expect(measureReset).toMatch(/padding:\s*0\s*!important/)
    expect(measureReset).toMatch(/border-bottom:\s*0\s*!important/)
    expect(measureReset).toMatch(/border-inline-end:\s*0\s*!important/)
    // 已开货按钮纳入 Excel 2px 单元格聚焦框
    expect(pageCss).toContain('.price-compare-opened-trigger:not(:disabled)')
    // 不允许残存 AntD v5 已移除的 Select / 固定列类名
    expect(pageCss).not.toContain('.ant-select-selector')
    expect(pageCss).not.toContain('.ant-select-selection-item')
    expect(pageCss).not.toContain('.ant-select-selection-placeholder')
    expect(pageCss).not.toContain('.ant-table-cell-fix-left-last')
  })
})
