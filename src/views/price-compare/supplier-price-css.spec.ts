/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sharedCss = readFileSync(
  new URL('./excel-workbench.css', import.meta.url),
  'utf8',
)
const css = readFileSync(
  new URL('./supplier-price.css', import.meta.url),
  'utf8',
)

const blockOf = (source: string, selector: string) => {
  const index = source.indexOf(selector)
  expect(index, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
  const start = source.indexOf('{', index)
  const end = source.indexOf('}', start)
  return source.slice(start, end)
}

describe('供应商报价表：共享类 Excel 网格与数字排版', () => {
  it('共享层统一提供紧凑单元格留白（通过高特异性与 AntD v6 CSS 变量，零 !important）', () => {
    const cssVarBlock = blockOf(
      sharedCss,
      '.excel-sheet-grid .ant-table-css-var',
    )
    expect(cssVarBlock).toContain(
      '--ant-table-cell-padding-block-sm: var(--sheet-cell-pad-block)',
    )
    expect(cssVarBlock).toContain(
      '--ant-table-cell-padding-inline-sm: var(--sheet-cell-pad-inline)',
    )
    expect(css).not.toContain('!important')
  })

  it('行高按 --app-font-size 换算：字号变化时行高自动跟着变', () => {
    const vars = sharedCss.slice(
      sharedCss.indexOf('--sheet-em:'),
      sharedCss.indexOf('}', sharedCss.indexOf('--sheet-em:')),
    )
    expect(vars).toContain('var(--app-font-size')
    expect(vars).toContain('--sheet-row-height: calc(')
  })

  it('价格格输入框高度与共享行高同源，并使用等宽数字（tabular-nums）与居中排版', () => {
    const inputBlock = blockOf(
      css,
      '.supplier-price-board .ant-input.supplier-price-sheet-input {',
    )
    expect(inputBlock).toContain('height: var(--sheet-row-height)')
    expect(inputBlock).toContain('font-variant-numeric: tabular-nums')
    expect(inputBlock).toContain('text-align: center')
  })

  it('框线、表头底色、行悬停统一通过 AntD v6 Table CSS 变量接入共享令牌', () => {
    const block = blockOf(sharedCss, '.excel-sheet-grid .ant-table-css-var')
    expect(block).toContain('--ant-table-border-color: var(--sheet-grid)')
    expect(block).toContain('--ant-table-header-bg: var(--sheet-header-bg)')
    expect(block).toContain('--ant-table-row-hover-bg: var(--sheet-row-hover)')
  })

  it('取消 rc-table 的 min-width:100%（否则固定列宽会被容器拉伸）', () => {
    const block = blockOf(sharedCss, '.excel-sheet-grid table')
    expect(block).toContain('min-width: 0 !important')
  })

  it('不可填格子用斜纹 + 表头划线表达，配色走共享令牌', () => {
    const na = blockOf(sharedCss, '.supplier-price-cell-na {')
    expect(na).toContain('repeating-linear-gradient')
    expect(na).toContain('text-align: center')
    expect(na).toContain('cursor: not-allowed')
    expect(blockOf(css, '.supplier-price-col-head-na')).toContain(
      'line-through',
    )
  })

  it('列宽固定：不再提供列宽把手样式', () => {
    expect(css).not.toContain('.supplier-price-col-resize')
  })

  it('缺货单元格保留可读原价（删除线）+ 非纯色角标且不挡交互（WCAG 1.4.1）', () => {
    const oos = blockOf(
      css,
      '.ant-input.supplier-price-sheet-input.supplier-price-cell-oos {',
    )
    expect(oos).toContain('line-through')
    expect(oos).toContain('--sheet-oos-bg')
    const badge = blockOf(css, '.supplier-price-oos-badge {')
    expect(badge).toContain('pointer-events: none')
    expect(badge).toContain('--sheet-oos-badge-text')
  })

  it('同行最低价弱提示样式存在', () => {
    const abovePeer = blockOf(
      css,
      '.ant-input.supplier-price-sheet-input.supplier-price-cell-above-peer',
    )
    expect(abovePeer).toContain('--sheet-above-peer-dot')
  })

  it('间距令牌均引用 tokens.css 已定义变量（不引用未定义 --space-1 或错位回退）', () => {
    expect(css).not.toContain('--space-1')
    expect(css).not.toContain('var(--space-2, 6px)')
    expect(sharedCss).not.toContain('--space-1')
    expect(sharedCss).not.toContain('var(--space-2, 6px)')
  })
})
