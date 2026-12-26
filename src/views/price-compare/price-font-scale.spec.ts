/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * 报单比价 / 供应商报价表 / 共享工作台层的**字号跟随**契约。
 *
 * <p>背景：个人设置「字体大小」（11/12/13/14/16/18px）会改写 `--app-font-size` 与 antd 主题
 * token，业务样式绝不允许写死 `font-size: 12px` 一类绝对值 —— 否则正文放大后表格内次要文字
 * 仍卡在旧字号。</p>
 */
const cssFiles = [
  './excel-workbench.css',
  './price-compare.css',
  './supplier-price.css',
  './price-compare-context-bar.css',
  './collab/collab.css',
] as const

const readCss = (file: string) =>
  readFileSync(new URL(file, import.meta.url), 'utf8')

describe('比价页面：字号必须随个人设置缩放', () => {
  it.each(cssFiles)('%s 不出现绝对字号（font-size: <n>px）', (file) => {
    const source = readCss(file)
    const absolute = source.match(/font-size:\s*\d+(\.\d+)?px/g) ?? []
    expect(
      absolute,
      `${file} 里仍有绝对字号，应改用 --app-font-size* 变量`,
    ).toEqual([])
  })

  it.each(cssFiles)('%s 的字号只引用 --app-font-size 系列变量', (file) => {
    const source = readCss(file)
    const declarations = source.match(/font-size:\s*[^;]+;/g) ?? []
    for (const declaration of declarations) {
      if (/font-size:\s*inherit;/.test(declaration)) continue
      expect(declaration).toMatch(/--app-font-size/)
    }
  })

  it('字号阶梯变量定义在 variables.css，且基于 --app-font-size 计算', () => {
    const variables = readFileSync(
      new URL('../../styles/variables.css', import.meta.url),
      'utf8',
    )
    for (const token of [
      '--app-font-size-3xs',
      '--app-font-size-2xs',
      '--app-font-size-xs',
      '--app-font-size-sm',
      '--app-font-size-lg',
    ]) {
      expect(variables, `缺少字号变量 ${token}`).toContain(`${token}:`)
    }
    expect(variables).toMatch(
      /--app-font-size-xs:\s*calc\(var\(--app-font-size\)/,
    )
    expect(variables).toMatch(
      /--app-font-size-lg:\s*calc\(var\(--app-font-size\)/,
    )
  })

  it('表格行高与输入框高度随字号缩放（两张工作台共用 --sheet-row-height，大字号下不裁字）', () => {
    const shared = readCss('./excel-workbench.css')
    const tokenBlock = shared.slice(
      shared.indexOf('--sheet-em:'),
      shared.indexOf('}', shared.indexOf('--sheet-em:')),
    )
    expect(tokenBlock).toContain('var(--app-font-size')
    expect(tokenBlock).toContain('--sheet-row-height: calc(')

    const priceCompare = readCss('./price-compare.css')
    const pcInputBlock = priceCompare.slice(
      priceCompare.indexOf(
        '.price-compare-table .ant-table-small .ant-input {',
      ),
    )
    expect(pcInputBlock.slice(0, 220)).toContain(
      'height: var(--sheet-row-height)',
    )

    const supplierPrice = readCss('./supplier-price.css')
    const spInputBlock = supplierPrice.slice(
      supplierPrice.indexOf(
        '.supplier-price-board .ant-input.supplier-price-sheet-input {',
      ),
    )
    expect(spInputBlock.slice(0, 220)).toContain(
      'height: var(--sheet-row-height)',
    )
  })

  it('网价 / 现货 / 差价三个数字同字重（对齐供应商报价表常规 400，不靠字重区分）', () => {
    const source = readCss('./price-compare.css')
    const blockOf = (selector: string) => {
      const start = source.indexOf(selector)
      expect(start, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
      const open = source.indexOf('{', start)
      const close = source.indexOf('}', open)
      return source.slice(open, close)
    }
    for (const selector of [
      '.price-compare-net {',
      '.price-compare-spot {',
      '.price-compare-diff {',
    ]) {
      expect(blockOf(selector), `${selector} 的字重应与网价一致`).toContain(
        'font-weight: 400',
      )
    }
  })

  it('现货价格用块级盒（否则比网价/差价高 2px，三个数字不在同一水平线）', () => {
    const source = readCss('./price-compare.css')
    const start = source.indexOf('.price-compare-spot {')
    expect(start).toBeGreaterThan(-1)
    const block = source.slice(start, source.indexOf('}', start))
    expect(block).toContain('display: block')
    expect(block).not.toContain('display: inline-block')
  })
})
