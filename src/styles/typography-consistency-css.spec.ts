/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC_ROOT = fileURLToPath(new URL('..', import.meta.url))

function collectCssFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      collectCssFiles(fullPath, out)
    } else if (entry.name.endsWith('.css')) {
      out.push(fullPath)
    }
  }
  return out.sort()
}

function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '')
}

function blockOf(css: string, selector: string): string {
  const flat = stripCssComments(css).replace(/\s+/g, ' ')
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = flat.match(
    new RegExp(`(?:^|[};])\\s*${escaped}\\s*\\{([^}]*)\\}`),
  )
  expect(match, `未找到选择器 ${selector}`).not.toBeNull()
  return match?.[1] ?? ''
}

const layoutShellCss = readFileSync(
  new URL('./layout-shell.css', import.meta.url),
  'utf8',
)
const moduleTableCss = readFileSync(
  new URL('./module-table.css', import.meta.url),
  'utf8',
)
const moduleDetailCss = readFileSync(
  new URL('./module-detail.css', import.meta.url),
  'utf8',
)
const tokensCss = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')
const marketSyncCss = readFileSync(
  new URL('../views/market/market-sync.css', import.meta.url),
  'utf8',
)
const priceCompareViewTsx = readFileSync(
  new URL('../views/price-compare/PriceCompareView.tsx', import.meta.url),
  'utf8',
)

describe('全站字体与字号一致性契约', () => {
  it('全站业务 CSS 不再出现硬编码绝对像素字号（variables.css 基准除外）', () => {
    const cssFiles = collectCssFiles(SRC_ROOT)
    expect(cssFiles.length).toBeGreaterThan(10)

    const violations: string[] = []
    for (const file of cssFiles) {
      const rel = relative(SRC_ROOT, file)
      if (rel === 'styles/variables.css') continue
      const stripped = stripCssComments(readFileSync(file, 'utf8'))
      const matches = stripped.match(/font-size:\s*\d+(?:\.\d+)?px/g)
      if (matches?.length) {
        violations.push(`${rel}: ${matches.join(', ')}`)
      }
    }
    expect(violations).toEqual([])
  })

  it('tokens.css 字号阶梯桥接到 --app-font-size*（不再依赖会回落死值的 --ant-font-size*）', () => {
    const stripped = stripCssComments(tokensCss)
    for (const token of [
      '--font-size-xs',
      '--font-size-sm',
      '--font-size-base',
      '--font-size-lg',
      '--font-size-xl',
      '--font-size-2xl',
      '--font-size-3xl',
    ]) {
      const match = stripped.match(new RegExp(`${token}:\\s*([^;]+);`))
      expect(match?.[1], `${token} 必须桥接 --app-font-size*`).toMatch(
        /--app-font-size/,
      )
      expect(match?.[1]).not.toContain('--ant-font-size')
    }
  })

  it('筛选区控件与标签字号统一走 --app-font-size，附属角标/汇总走缩放阶梯', () => {
    for (const selector of [
      '.module-filter-field-label',
      '.module-filter-chip.module-filter-control',
      '.module-filter-link',
    ]) {
      expect(blockOf(layoutShellCss, selector)).toMatch(
        /font-size:\s*var\(--app-font-size\)/,
      )
    }

    for (const selector of [
      '.market-sync-head-label',
      '.market-sync-field-label',
    ]) {
      expect(blockOf(marketSyncCss, selector)).toMatch(
        /font-size:\s*var\(--app-font-size\)/,
      )
    }

    expect(blockOf(moduleTableCss, '.module-filter-active-summary')).toMatch(
      /font-size:\s*var\(--app-font-size-xs\)/,
    )
    expect(
      blockOf(moduleTableCss, '.module-filter-active-clear.ant-btn'),
    ).toMatch(/font-size:\s*var\(--app-font-size-xs\)/)
    expect(blockOf(layoutShellCss, '.module-table-selected-count')).toMatch(
      /font-size:\s*var\(--app-font-size-xs\)/,
    )
    expect(blockOf(layoutShellCss, '.keyboard-shortcut-hint')).toMatch(
      /font-size:\s*var\(--app-font-size-3xs\)/,
    )
    expect(blockOf(layoutShellCss, '.module-filter-chip-caret')).toMatch(
      /font-size:\s*var\(--app-font-size-3xs\)/,
    )
  })

  it('全局控件与弹层字体兜底不限 .app-shell，且不再覆盖 .ant-tag 字号', () => {
    const flatShell = stripCssComments(layoutShellCss).replace(/\s+/g, ' ')
    expect(flatShell).not.toContain('.app-shell .ant-tag')
    expect(flatShell).not.toContain('.app-shell .ant-modal')
    expect(flatShell).not.toContain('.app-shell .ant-dropdown-menu')

    const controlFontRule = flatShell.match(
      /input,\s*textarea,\s*select,\s*button,[^{]*\{([^}]*)\}/,
    )
    expect(controlFontRule?.[0]).toContain('.ant-select-input')
    expect(controlFontRule?.[0]).not.toContain(
      '.ant-select-selection-search-input',
    )
    expect(controlFontRule?.[0]).toContain('.ant-modal')
    expect(controlFontRule?.[0]).toContain('.ant-drawer')
    expect(controlFontRule?.[0]).toContain('.ant-popover')
    expect(controlFontRule?.[0]).toContain('.ant-dropdown-menu')
    expect(controlFontRule?.[1]).toMatch(
      /font-family:\s*var\(--app-font-family\)/,
    )
  })

  it('详情头部来源单号与报单水印统一使用主字体栈（不再退回 monospace / sans-serif）', () => {
    const strippedDetail = stripCssComments(moduleDetailCss)
    expect(strippedDetail).not.toContain('--font-family-code')
    expect(strippedDetail).not.toContain('ui-monospace')
    expect(strippedDetail).not.toContain('Menlo')
    expect(
      blockOf(moduleDetailCss, '.module-detail-header__source-no'),
    ).toMatch(/font-family:\s*var\(--app-font-family\)/)

    expect(priceCompareViewTsx).toContain('ANT_DESIGN_FONT_FAMILY')
    expect(priceCompareViewTsx).toMatch(/fontFamily:\s*ANT_DESIGN_FONT_FAMILY/)
  })
})
