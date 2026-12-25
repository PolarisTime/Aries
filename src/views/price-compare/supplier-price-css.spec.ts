/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
  new URL('./supplier-price.css', import.meta.url),
  'utf8',
)

/** 同一选择器可能出现在多个规则块（分组选择器/补充规则），逐个返回块内容。 */
const blocksOf = (selector: string): string[] => {
  const blocks: string[] = []
  let index = css.indexOf(selector)
  while (index > -1) {
    const start = css.indexOf('{', index)
    const end = css.indexOf('}', start)
    blocks.push(css.slice(start, end))
    index = css.indexOf(selector, end)
  }
  return blocks
}

const blockOf = (selector: string) => {
  const index = css.indexOf(selector)
  expect(index, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
  const start = css.indexOf('{', index)
  const end = css.indexOf('}', start)
  return css.slice(start, end)
}

describe('供应商报价表：Excel 式数字排版', () => {
  it('单元格更紧凑（表格软件的密度）', () => {
    const block = blockOf(
      '.supplier-price-sheet .ant-table-wrapper .ant-table-tbody > tr > td',
    )
    expect(block).toContain('padding:')
  })

  it('行高按 --app-font-size 换算：字号变化时行高自动跟着变', () => {
    // 行高不能写死 px：个人设置把字号从 14px 调到 20px 时，行高必须同比长高
    const vars = css.slice(
      css.indexOf('--supplier-price-em:'),
      css.indexOf('}', css.indexOf('--supplier-price-em:')),
    )
    expect(vars).toContain('var(--app-font-size')
    expect(vars).toContain('--supplier-price-row-height: calc(')
  })

  it('输入框高度与行高共用同一个变量，不再写死 30px', () => {
    expect(css).not.toMatch(
      /\.ant-input-number-input[^{}]*\{[^}]*height:\s*30px/,
    )
    const blocks = blocksOf('.supplier-price-sheet .ant-input-number-input')
    expect(
      blocks.some((block) =>
        block.includes('height: var(--supplier-price-row-height'),
      ),
    ).toBe(true)
  })

  it('内边距覆盖 antd css-in-js 时用 !important（同级特异性会被它后注入覆盖）', () => {
    const block = blockOf(
      '.supplier-price-sheet .ant-table-wrapper .ant-table-tbody > tr > td',
    )
    expect(block).toContain('!important')
  })

  it('单价右对齐，便于按列比较', () => {
    const blocks = blocksOf('.supplier-price-sheet .ant-input-number-input')
    expect(blocks.some((block) => block.includes('text-align: right'))).toBe(
      true,
    )
  })

  it('单价使用等宽数字（tabular-nums），列内位数对齐', () => {
    const blocks = blocksOf('.supplier-price-sheet .ant-input-number-input')
    expect(blocks.some((block) => block.includes('tabular-nums'))).toBe(true)
  })

  it('框线统一为报价表设计稿色：改写 antd 的表格边框变量', () => {
    const block = blockOf('.supplier-price-sheet .ant-table-css-var')
    expect(block).toContain('--ant-table-border-color')
    expect(block).toContain('var(--ant-color-border')
  })

  it('规格没有该定尺时用占位符，不给可编辑空框', () => {
    expect(blockOf('.supplier-price-cell-na')).toContain('text-align: center')
  })

  it('取消 rc-table 的 min-width:100%（否则固定列宽会被容器拉伸）', () => {
    const block = blockOf('.supplier-price-sheet table')
    expect(block).toContain('min-width: 0 !important')
  })

  /*
   * 不可填格子必须在视觉上「看得见」：斜纹 + 横杠，且原因写在 title/aria-label（组件侧），
   * 不靠颜色单独承载语义。表头对「整列不可填」的定尺划线，与格子表达同一件事。
   */
  it('不可填格子用斜纹 + 表头划线表达，配色走表内局部变量', () => {
    const na = blockOf('.supplier-price-cell-na')
    expect(na).toContain('repeating-linear-gradient')
    expect(na).toContain('text-align: center')
    expect(na).toContain('cursor: not-allowed')
    expect(blockOf('.supplier-price-col-head-na')).toContain('line-through')
  })

  it('列宽固定：不再提供列宽把手样式', () => {
    expect(css).not.toContain('.supplier-price-col-resize')
  })

  it('缺货单元格保留可读原价（删除线）+ 非纯色角标且不挡交互（WCAG 1.4.1）', () => {
    const oos = blockOf(
      '.ant-input.supplier-price-sheet-input.supplier-price-cell-oos',
    )
    expect(oos).toContain('line-through')
    expect(oos).toContain('--supplier-price-oos-bg')
    const badge = blockOf('.supplier-price-oos-badge')
    expect(badge).toContain('pointer-events: none')
    expect(badge).toContain('--supplier-price-oos-badge-text')
  })

  it('同行最低价弱提示样式存在', () => {
    const abovePeer = blockOf(
      '.ant-input.supplier-price-sheet-input.supplier-price-cell-above-peer',
    )
    expect(abovePeer).toContain('--supplier-price-above-peer-dot')
  })

  it('间距令牌均引用 tokens.css 已定义变量（不引用未定义 --space-1 或错位回退）', () => {
    expect(css).not.toContain('--space-1')
    expect(css).not.toContain('var(--space-2, 6px)')
  })
})
