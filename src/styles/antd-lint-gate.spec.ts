import { describe, expect, it } from 'vitest'
import { evaluateAntdLintOutput } from '../../scripts/antd-lint-gate.mjs'

describe('antd-lint-gate 输出判定（防 exit 0 假绿）', () => {
  it('JSON summary.total === 0 且 issues 为空时通过', () => {
    const out = JSON.stringify({
      issues: [],
      summary: {
        total: 0,
        deprecated: 0,
        a11y: 0,
        usage: 0,
        performance: 0,
      },
    })
    expect(evaluateAntdLintOutput(out)).toMatchObject({ ok: true, total: 0 })
  })

  it('发现任意 a11y / deprecated 违规时必须失败（即使 CLI 退出码为 0）', () => {
    const out = JSON.stringify({
      issues: [
        {
          file: 'src/Demo.tsx',
          line: 12,
          category: 'deprecated',
          message: 'bodyStyle is deprecated',
        },
      ],
      summary: { total: 1, deprecated: 1, a11y: 0, usage: 0, performance: 0 },
    })
    expect(evaluateAntdLintOutput(out)).toMatchObject({ ok: false, total: 1 })
  })

  it('文本降级输出含 ⚠ 标记时必须失败', () => {
    expect(
      evaluateAntdLintOutput('src/Demo.tsx\n  ⚠ deprecated prop'),
    ).toMatchObject({ ok: false })
  })

  it('无暂存匹配文件提示时安全通过，异常非 JSON 文本必须失败', () => {
    expect(evaluateAntdLintOutput('No staged files to lint.')).toMatchObject({
      ok: true,
      total: 0,
    })
    expect(evaluateAntdLintOutput('unexpected crash output')).toMatchObject({
      ok: false,
    })
  })
})
