/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), 'utf8')

const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '')

const variablesCss = stripComments(read('./variables.css'))
const tokensCss = stripComments(read('./tokens.css'))
const moduleTableCss = stripComments(read('./module-table.css'))
const layoutShellCss = stripComments(read('./layout-shell.css'))
const pagesCss = stripComments(read('./pages.css'))
const utilitiesCss = stripComments(read('./utilities.css'))
const marketSyncCss = stripComments(read('../views/market/market-sync.css'))
const masterHostTabsCss = stripComments(
  read('../views/master-data/master-host-tabs.css'),
)
const operationLogCss = stripComments(
  read('../views/system/operation-log-page.css'),
)
const priceCompareCss = stripComments(
  read('../views/price-compare/price-compare.css'),
)

describe('Wave 2 Layer 1 全局令牌与壳层样式契约', () => {
  it('浅/深色表格表面与暗色阴影令牌合法且对比清晰', () => {
    expect(variablesCss).toMatch(/--theme-table-header-bg:\s*#f8fafc;/)
    expect(variablesCss).toMatch(/--theme-table-header-bg:\s*#1d222b;/)
    expect(variablesCss).toMatch(/--theme-table-header-text:\s*#2b3444;/)
    expect(variablesCss).toMatch(/--theme-table-header-text:\s*#e2e8f0;/)
    expect(variablesCss).toMatch(/--theme-table-row-hover:\s*#f1f5fb;/)
    expect(variablesCss).toMatch(/--theme-table-row-hover:\s*#222936;/)

    const darkBlock = variablesCss.slice(
      variablesCss.indexOf('[data-theme="dark"]'),
    )
    expect(darkBlock).toMatch(/--theme-shadow-sm:\s*0\s+1px\s+2px\s+rgba\(/)
    expect(darkBlock).toMatch(/--theme-shadow-md:\s*0\s+6px\s+16px\s+rgba\(/)
  })

  it('tokens.css 在深色主题下覆盖全部 4 组语义背景令牌（不闪浅白底）', () => {
    const darkIdx = tokensCss.indexOf('[data-theme="dark"]')
    expect(darkIdx).toBeGreaterThan(-1)
    const darkBlock = tokensCss.slice(darkIdx)
    for (const token of [
      '--color-danger-bg:',
      '--color-success-bg:',
      '--color-warning-bg:',
      '--color-info-bg:',
    ]) {
      expect(darkBlock).toContain(token)
    }
  })

  it('已彻底清理 5 处未定义 CSS 变量及 .overlay-action-button 浅蓝覆盖', () => {
    expect(pagesCss).not.toContain('--theme-sider-bg')
    expect(marketSyncCss).not.toContain('--theme-text-primary')
    expect(moduleTableCss).not.toContain('--theme-text-secondary')
    expect(moduleTableCss).not.toContain('--ease-out')
    expect(priceCompareCss).not.toContain('--radius-xs')
    expect(moduleTableCss).not.toContain('.overlay-action-button')
  })

  it('pages.css 明细表表头/悬停接入冷灰令牌且不再强行全列居中', () => {
    const detailHeader = pagesCss.slice(
      pagesCss.indexOf('.module-detail-table thead > tr > th'),
      pagesCss.indexOf('.module-detail-table tbody > tr > td'),
    )
    expect(detailHeader).toContain('var(--theme-table-header-bg)')
    expect(detailHeader).not.toContain('text-align: center !important')

    const detailBody = pagesCss.slice(
      pagesCss.indexOf('.module-detail-table tbody > tr > td'),
      pagesCss.indexOf(
        '.module-detail-table .ant-table-tbody .ant-table-cell > *',
      ),
    )
    expect(detailBody).not.toContain('text-align: center !important')

    expect(pagesCss).toMatch(
      /\.module-detail-table tbody > tr:hover > td[\s\S]*?var\(--theme-table-row-hover/,
    )
  })

  it('utilities.css 收进 @layer utilities 且不与 Tailwind v4 的 -4 刻度冲突', () => {
    expect(utilitiesCss).toMatch(/@layer\s+utilities\s*\{/)
    for (const cls of ['.mt-4', '.mb-4', '.py-4', '.gap-4']) {
      expect(utilitiesCss).not.toMatch(new RegExp(`\\${cls}\\s*\\{`))
    }
    // 仍保留历史像素宽度与大间距类，避免旧页面布局突变
    expect(utilitiesCss).toContain('.w-160')
    expect(utilitiesCss).toContain('.mt-96')
    expect(utilitiesCss).toContain('.py-64')
  })

  it('顶栏触发器、主数据宿主页签、操作日志单滚动条与工作台样式到位', () => {
    expect(layoutShellCss).toMatch(
      /\.app-top-user-trigger\s*\{[^}]*min-height:\s*var\(--app-control-height\)/,
    )
    expect(variablesCss).toMatch(/:root\s*\{[^}]*color-scheme:\s*light;/)
    expect(variablesCss).toMatch(
      /\[data-theme="dark"\]\s*\{[^}]*color-scheme:\s*dark;/,
    )
    expect(variablesCss).toMatch(
      /\[data-theme="dark"\]\s*\{[^}]*--theme-error:\s*#/,
    )
    expect(variablesCss).toMatch(
      /\[data-theme="dark"\]\s*\{[^}]*--theme-success:\s*#/,
    )
    expect(tokensCss).toMatch(
      /--focus-ring-color:\s*var\(--theme-primary,\s*#0958d9\);/,
    )
    expect(tokensCss).toMatch(
      /\[data-theme="dark"\]\s*\{[^}]*--focus-ring-color:\s*#58a6ff;/,
    )
    expect(layoutShellCss).toMatch(
      /\.dashboard-greeting-avatar\s*\{[^}]*color:\s*var\(--ant-color-text-light-solid,\s*#fff\)/,
    )
    expect(layoutShellCss).toMatch(
      /\.dashboard-recent-badge\.is-pending\s*\{[^}]*color:\s*var\(--status-tag-gold-text\)/,
    )
    expect(layoutShellCss).toContain(
      '.dashboard-module-grid > .dashboard-module-tile-wrap:nth-child(odd):last-child',
    )
    expect(masterHostTabsCss).toMatch(
      /\.master-host-tabs > \.ant-tabs > \.ant-tabs-nav \.ant-tabs-tab\s*\{[^}]*padding:\s*var\(--space-xs\)\s+0/,
    )
    expect(operationLogCss).toMatch(
      /\.surface-panel__body\.oplog-panel-body\s*\{[^}]*overflow:\s*visible/,
    )
  })
})
