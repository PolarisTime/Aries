import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function walkFiles(dir: string, ext: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, ext))
    } else if (
      entry.name.endsWith(ext) &&
      !entry.name.endsWith(`.spec${ext}`) &&
      !entry.name.endsWith(`.test${ext}`)
    ) {
      results.push(full)
    }
  }
  return results
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

/**
 * UI / 布局 / 无障碍契约守卫：
 * 将原先仅靠 AGENTS.md / aries/AGENTS.md / docs/antd-conventions.md 口头约束的硬规则
 * 固化为自动化静态测试，避免回归且允许删除冗长文字说明。
 */
describe('UI / 排版 / 无障碍静态契约门禁', () => {
  it('WorkspaceOverlay 样式禁止使用 100vh（覆盖层按内容区容器计算，避免裁掉底部操作栏）', () => {
    const css = stripCssComments(
      readFileSync(path.join(srcRoot, 'styles/workspace-overlay.css'), 'utf8'),
    )
    expect(css).not.toMatch(/\b100vh\b/i)
  })

  it('touch-targets.css 全局 button 热区补丁必须排除 .workspace-overlay-mask（防止遮罩塌陷为 0×0）', () => {
    const css = stripCssComments(
      readFileSync(path.join(srcRoot, 'styles/touch-targets.css'), 'utf8'),
    )
    const positionRuleMatch = css.match(
      /:where\([\s\S]*?\)\s*\{[^}]*position\s*:\s*relative/i,
    )
    expect(positionRuleMatch?.[0]).toContain('.workspace-overlay-mask')
    expect(css).toMatch(
      /button:not\([\s\S]*?\.workspace-overlay-mask[\s\S]*?\)::before/,
    )
  })

  it('主数据弹层对话框只允许使用 24 栅格整除列宽（6 / 12 / 24），禁止 4 / 5 / 7 / 8 等零碎列宽', () => {
    const masterDir = path.join(srcRoot, 'views/master-data')
    const violations: string[] = []
    for (const file of walkFiles(masterDir, '.tsx')) {
      const content = readFileSync(file, 'utf8')
      for (const match of content.matchAll(/<Col\b[^>]*\bspan=\{(\d+)\}/g)) {
        const span = Number(match[1])
        if (![6, 12, 24].includes(span)) {
          violations.push(`${path.relative(srcRoot, file)}: span={${span}}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('表单标签方向全站对齐 AntD v6 vertical：主数据弹层与单据编辑器外壳均使用 vertical', () => {
    const masterDialogs = [
      'views/master-data/QuoteRegionEditorDialog.tsx',
      'views/master-data/ValueAliasEditorDialog.tsx',
      'views/master-data/LengthPremiumEditorDialog.tsx',
    ]
    for (const rel of masterDialogs) {
      const content = readFileSync(path.join(srcRoot, rel), 'utf8')
      expect(content, `${rel} 应保持 layout="vertical"`).toContain(
        'layout="vertical"',
      )
    }

    const editorFormArea = readFileSync(
      path.join(srcRoot, 'views/modules/components/ModuleEditorFormArea.tsx'),
      'utf8',
    )
    expect(editorFormArea).toContain('layout="vertical"')
  })

  it('禁止业务组件绕过 <ContextMenu> 裸用 antd Dropdown contextMenu（保证 ARIA APG 键盘与焦点契约）', () => {
    const violations: string[] = []
    for (const file of walkFiles(srcRoot, '.tsx')) {
      const rel = path.relative(srcRoot, file)
      if (rel === 'components/ContextMenu.tsx') {
        continue
      }
      const content = readFileSync(file, 'utf8')
      if (
        /<Dropdown\b[\s\S]{0,400}trigger=\{\[[^\]]*['"]contextMenu['"]/.test(
          content,
        )
      ) {
        violations.push(rel)
      }
    }
    expect(violations).toEqual([])
  })
})
