/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./layout-shell.css', import.meta.url), 'utf8')

/** 取某条规则的声明块；选择器按出现顺序匹配（含折行写法）。 */
const blockOf = (selector: string) => {
  const flat = css.replace(/\n\s*/g, ' ')
  const marker = `${selector} {`
  const index = flat.indexOf(marker)
  expect(index, `未找到选择器 ${selector}`).toBeGreaterThan(-1)
  const start = flat.indexOf('{', index)
  return flat.slice(start + 1, flat.indexOf('}', start))
}

/**
 * 页头两层的排布契约（顶栏 / 标签栏 → 内容卡）。面包屑已整体移除。
 *
 * <p>使用者反馈「几个区域的边距不好看」。根因是左缘各走各的（顶栏 logo 12、标签块 8、
 * 卡片内文字 33），这里锁定统一后的口径：</p>
 * <ol>
 *   <li>左缘统一走 `--space-md`(16px)：顶栏内边距、标签栏 nav 内边距；</li>
 *   <li>标签栏铺浅灰底 + 一条下边框，作为唯一的页眉条；</li>
 *   <li>选中的标签是"抬起的文件夹页签"（白底 + 可见边框 + 主色顶条）。</li>
 * </ol>
 */
/**
 * 导航从「多标签页签条」改为「页眉导航面包屑」后的顶部对齐契约。
 *
 * <p>面包屑升级为与顶栏、筛选区同材质的白底页眉导航条（--theme-surface + 1px 底边框），
 * 字号随个人设置缩放（--app-font-size-sm），末项走有效令牌 --text-primary 加粗；
 * 下方贴边业务工作区去掉外框圆角，与页眉无缝衔接。</p>
 */
describe('面包屑替代页签条后的顶部对齐', () => {
  it('面包屑采用同材质页眉条：白底 + 底部分隔线 + 随字号缩放 + 有效主文字色末项', () => {
    const block = blockOf('.leo-breadcrumb')
    expect(block).toMatch(/background:\s*var\(--theme-surface\)/)
    expect(block).toMatch(
      /border-bottom:\s*1px solid var\(--theme-border-subtle\)/,
    )
    expect(block).toMatch(/font-size:\s*var\(--app-font-size-sm\)/)
    expect(block).toMatch(/padding:\s*var\(--space-6\) var\(--space-md\)/)
    expect(block).not.toContain('font-size: 12px')

    const currentBlock = blockOf(
      '.leo-breadcrumb li:last-child .ant-breadcrumb-link, .leo-breadcrumb .leo-breadcrumb-current',
    )
    expect(currentBlock).toMatch(/color:\s*var\(--text-primary\)/)
    expect(currentBlock).toMatch(/font-weight:\s*600/)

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
  it('顶栏 / 标签栏共用 16px 左缘（面包屑已移除）', () => {
    expect(blockOf('.app-header-bar-top')).toMatch(
      /padding:\s*0 var\(--space-md\)/,
    )
    expect(blockOf('.leo-tabbar .ant-tabs-nav')).toMatch(
      /padding:\s*0 var\(--space-md\)/,
    )
  })

  it('标签栏读成"页签条": 底色 + 可见底部分隔线(不再与页面同色)', () => {
    const strip = blockOf('.leo-tabbar-keyboard-host')
    expect(strip).toMatch(/background:\s*var\(--theme-surface-hover\)/)
    // 分隔线用 ant-color-border(#d9d9d9)：原来用 border-secondary(#f0f0f0) 与页面同色，
    // 整条读成"一行文字"，这正是"标签页不明显"的根因
    expect(strip).toMatch(/border-bottom:\s*1px solid var\(--ant-color-border/)
  })

  it('选中页签: 白底 + 主色顶条 + 抬高 2px(Excel 工作表标签的观感)', () => {
    const active = blockOf(
      '.leo-tabbar.ant-tabs-card.ant-tabs-top > .ant-tabs-nav .ant-tabs-tab.ant-tabs-tab-active',
    )
    expect(active).toMatch(/background:\s*var\(--theme-surface\)/)
    // 抬高：比未选中页签高 2px，视觉上"浮起来"
    expect(active).toMatch(/height:\s*34px/)
    // 不再用卡片阴影：阴影会让页签读成"卡片"，与 Excel 页签的"贴条"语义相反
    expect(active).not.toMatch(/box-shadow/)

    const accent = blockOf(
      '.leo-tabbar.ant-tabs-card.ant-tabs-top > .ant-tabs-nav .ant-tabs-tab.ant-tabs-tab-active::after',
    )
    expect(accent).toMatch(/height:\s*2px/)
    expect(accent).toMatch(/background:\s*var\(--theme-primary\)/)
  })

  it('未选中页签也有可见边框(不再是一串裸文字)', () => {
    const tab = blockOf(
      '.leo-tabbar.ant-tabs-card.ant-tabs-top > .ant-tabs-nav .ant-tabs-tab',
    )
    expect(tab).toMatch(/border:\s*1px solid var\(--ant-color-border-secondary/)
    expect(tab).toMatch(/background:\s*var\(--ant-color-fill-quaternary/)
  })

  it('标签之间留缝、上圆角下直边(文件夹页签)', () => {
    expect(
      blockOf('.leo-tabbar.ant-tabs-card > .ant-tabs-nav .ant-tabs-nav-list'),
    ).toMatch(/gap:\s*var\(--space-xxs\)/)
    expect(
      blockOf(
        '.leo-tabbar.ant-tabs-card.ant-tabs-top > .ant-tabs-nav .ant-tabs-tab',
      ),
    ).toMatch(
      /border-radius:\s*var\(--ant-border-radius,\s*6px\)\s+var\(--ant-border-radius,\s*6px\)\s+0\s+0/,
    )
  })
})
