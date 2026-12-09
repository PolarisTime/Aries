/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
  new URL('./row-drag-sort.css', import.meta.url),
  'utf8',
)
/** 选择器/声明块按空白折叠后再匹配：本文件的选择器是多行书写的。 */
const flat = css.replace(/\s+/g, ' ')
/** 注释里会引用 `position: relative` / `::before` 作说明，断言"不得出现"前必须去掉注释。 */
const declarationsOnly = css.replace(/\/\*[\s\S]*?\*\//g, ' ')

function blockOf(selector: string) {
  const marker = selector.replace(/\s+/g, ' ')
  const index = flat.indexOf(`${marker} {`)
  expect(index, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
  const start = flat.indexOf('{', index)
  return flat.slice(start + 1, flat.indexOf('}', start))
}

/**
 * 明细行拖动样式契约。
 *
 * <p>两件事 jsdom 断不到、但线上真出过问题：</p>
 * <ol>
 *   <li><b>落位线必须画在单元格上</b>：表格行上的 `position: relative` 在 CSS 2.1 里是
 *       "未定义"，各浏览器实现不一致（用户实测：整行 1290px 时落位线却横穿整张卡片）。
 *       现在靠每格 `inset` 阴影首尾相接成线，不需要任何定位。</li>
 *   <li><b>文件里不允许出现定位声明或伪元素画线</b>：一旦有人把 `position: relative` /
 *       `::before` 加回来，上面那个跨浏览器差异会原样复发。</li>
 * </ol>
 */
describe('明细行拖动样式契约', () => {
  it('落位线画在单元格上：向下拖画上沿、向上拖画下沿', () => {
    expect(
      blockOf(
        '.row-drag-sort-scope .ant-table-tbody > tr.row-drag-sort-row--over-above > td',
      ),
    ).toMatch(/box-shadow: inset 0 2px 0 var\(--ant-color-primary, #1677ff\)/)
    expect(
      blockOf(
        '.row-drag-sort-scope .ant-table-tbody > tr.row-drag-sort-row--over-below > td',
      ),
    ).toMatch(/box-shadow: inset 0 -2px 0 var\(--ant-color-primary, #1677ff\)/)
  })

  it('表格行/单元格不靠定位画线（position 与伪元素一律不得出现）', () => {
    expect(declarationsOnly).not.toMatch(
      /position:\s*(relative|absolute|fixed|sticky)/,
    )
    expect(declarationsOnly).not.toMatch(/::(before|after)/)
  })

  it('拖起态保留"正在拖哪一行"的视觉线索：抓取光标、禁止划选、半透明', () => {
    const dragging = blockOf(
      '.row-drag-sort-scope .ant-table-tbody > tr.row-drag-sort-row--dragging',
    )
    expect(dragging).toMatch(/cursor:\s*grabbing/)
    expect(dragging).toMatch(/user-select:\s*none/)
    expect(dragging).toMatch(/opacity:\s*0?\.92/)
  })
})
