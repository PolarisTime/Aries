/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./layout-shell.css', import.meta.url), 'utf8')
const layoutCss = readFileSync(new URL('./layout.css', import.meta.url), 'utf8')
const variablesCss = readFileSync(
  new URL('./variables.css', import.meta.url),
  'utf8',
)
const pagesCss = readFileSync(new URL('./pages.css', import.meta.url), 'utf8')

/** 取某条规则的声明块；选择器按出现顺序匹配（含折行写法）。 */
const blockOf = (selector: string, source = css) => {
  const flat = source.replace(/\n\s*/g, ' ')
  const marker = `${selector} {`
  const index = flat.indexOf(marker)
  expect(index, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
  const start = flat.indexOf('{', index)
  return flat.slice(start + 1, flat.indexOf('}', start))
}

/**
 * 导航从「多标签页签条」改为「页眉导航面包屑」后的顶部对齐契约。
 *
 * <p>面包屑改为轻量浅灰过渡带（--theme-shell-bg + 1px 底边框 + --app-font-size-xs），
 * 在白底顶栏与白底业务工作区之间建立柔和的明暗层次；下方贴边业务工作区去掉外框圆角，
 * 与页眉自然衔接。</p>
 */
describe('面包屑替代页签条后的顶部对齐', () => {
  it('面包屑采用轻量浅灰过渡带：画布浅灰底 + 底部分隔线 + 随字号缩放 + 500 末项', () => {
    const block = blockOf('.leo-breadcrumb')
    expect(block).toMatch(/background:\s*var\(--theme-shell-bg\)/)
    expect(block).toMatch(
      /border-bottom:\s*1px solid var\(--theme-border-subtle\)/,
    )
    expect(block).toMatch(/font-size:\s*var\(--app-font-size-xs\)/)
    expect(block).toMatch(/padding:\s*var\(--space-xxs\) var\(--space-md\)/)
    expect(block).not.toContain('font-size: 12px')

    const currentBlock = blockOf(
      '.leo-breadcrumb li:last-child .ant-breadcrumb-link, .leo-breadcrumb .leo-breadcrumb-current',
    )
    expect(currentBlock).toMatch(/color:\s*var\(--text-primary\)/)
    expect(currentBlock).toMatch(/font-weight:\s*500/)

    const hoverBlock = blockOf('.leo-breadcrumb a.leo-breadcrumb-anchor:hover')
    expect(hoverBlock).toMatch(/color:\s*var\(--theme-primary-text\)/)
    expect(hoverBlock).toMatch(/background:\s*var\(--theme-primary-soft\)/)
  })

  it('贴边业务工作区无外框与顶圆角，与页眉导航条无缝衔接', () => {
    const workspace = blockOf('.module-grid-workspace')
    expect(workspace).toMatch(/background:\s*var\(--theme-surface\)/)
    expect(workspace).toMatch(/border:\s*0;/)
    expect(workspace).toMatch(/border-radius:\s*0;/)
  })

  it('内容区四边内边距归零（面包屑下方直接是页面内容）', () => {
    const block = blockOf('.leo-content-inner')
    expect(block).toMatch(/padding:\s*0;/)
  })

  it('页面容器四边内边距归零（业务窗口铺到内容区四边，不再有 8px/16px 的缝）', () => {
    const block = blockOf(
      '.leo-content-inner .ant-pro-page-container-children-container',
    )
    expect(block).toMatch(/padding:\s*0;/)
  })
})

describe('页头排布契约', () => {
  it('顶栏保留 16px 左缘', () => {
    expect(blockOf('.app-header-bar-top')).toMatch(
      /padding:\s*0 var\(--space-md\)/,
    )
  })

  it('顶部导航统一为圆角浅蓝胶囊、顶栏高 52px 且无 layout.css 冲突规则', () => {
    expect(variablesCss).toMatch(/--app-header-height:\s*52px;/)
    expect(pagesCss).not.toContain('--app-header-height: 56px')

    const headerBlock = blockOf('.leo-header')
    expect(headerBlock).toMatch(/box-shadow:\s*none/)

    expect(layoutCss).not.toContain('.leo-top-menu')
    expect(layoutCss).not.toContain('.app-top-menu-shell')

    const itemBlock = blockOf(
      '.leo-top-menu.ant-menu-horizontal > .ant-menu-item, .leo-top-menu.ant-menu-horizontal > .ant-menu-submenu',
    )
    expect(itemBlock).toMatch(/height:\s*var\(--app-control-height\)/)
    expect(itemBlock).toMatch(
      /border-radius:\s*var\(--ant-border-radius,\s*6px\)/,
    )

    const afterBlock = blockOf(
      '.leo-top-menu.ant-menu-horizontal::after, .leo-top-menu.ant-menu-horizontal > .ant-menu-item::after, .leo-top-menu.ant-menu-horizontal > .ant-menu-submenu::after',
    )
    expect(afterBlock).toMatch(/display:\s*none !important/)
    expect(afterBlock).toMatch(/border-bottom:\s*none !important/)
  })
})
