#!/usr/bin/env node
/**
 * Executable gate wrapper for `@ant-design/cli` (`antd lint`).
 *
 * `@ant-design/cli` returns exit code 0 even when violations exist, so raw
 * `antd lint && ...` is a false-green gate. This wrapper runs `antd lint` with
 * `--format json`, parses structured summary counts (with `⚠` fallback), and
 * exits non-zero whenever any violation or parse error occurs.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const repoRoot = path.resolve(__dirname, '..')

export function resolveAntdCli(cwd = repoRoot) {
  const localBin = path.join(cwd, 'node_modules', '.bin', 'antd')
  if (existsSync(localBin)) {
    return localBin
  }
  const probe = spawnSync('sh', ['-c', 'command -v antd'], { encoding: 'utf8' })
  if (probe.status === 0 && probe.stdout.trim()) {
    return probe.stdout.trim()
  }
  return null
}

/**
 * Evaluate raw stdout/stderr from `antd lint --format json`.
 * Returns `{ ok, total, summary, issues, error }`.
 */
export function evaluateAntdLintOutput(stdout, stderr = '') {
  const trimmed = String(stdout ?? '').trim()
  const combined = `${stdout ?? ''}\n${stderr ?? ''}`

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed)
      const summary = parsed?.summary ?? {}
      const total = Number(summary.total ?? 0)
      const issues = Array.isArray(parsed?.issues) ? parsed.issues : []
      if (!Number.isFinite(total)) {
        return {
          ok: false,
          total: -1,
          summary,
          issues,
          error: 'antd lint JSON summary.total is not a finite number',
        }
      }
      return {
        ok: total === 0 && issues.length === 0,
        total: Math.max(total, issues.length),
        summary,
        issues,
        error: null,
      }
    } catch (err) {
      return {
        ok: false,
        total: -1,
        summary: {},
        issues: [],
        error: `failed to parse antd lint JSON output: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }

  // Fallback for non-JSON output (e.g. --staged with no matching staged files or older CLI text output)
  if (combined.includes('⚠')) {
    return {
      ok: false,
      total: 1,
      summary: {},
      issues: [],
      error: 'antd lint text output contains warning marker ⚠',
    }
  }

  if (
    trimmed === '' ||
    /No staged files|No files to lint|0 issues/i.test(combined)
  ) {
    return {
      ok: true,
      total: 0,
      summary: { total: 0 },
      issues: [],
      error: null,
    }
  }

  return {
    ok: false,
    total: -1,
    summary: {},
    issues: [],
    error: `unexpected non-JSON antd lint output: ${trimmed.slice(0, 200)}`,
  }
}

export function runAntdLintGate(argv = process.argv.slice(2), cwd = repoRoot) {
  const strictCli = argv.includes('--strict-cli')
  const passArgs = argv.filter((arg) => arg !== '--strict-cli')
  const targetArgs = passArgs.length > 0 ? passArgs : ['src']
  const cli = resolveAntdCli(cwd)

  if (!cli) {
    process.stderr.write(
      'antd lint: 未安装 @ant-design/cli，跳过 antd 检查（pnpm add -D @ant-design/cli）\n',
    )
    return strictCli ? 1 : 0
  }

  const finalArgs = ['lint', ...targetArgs]
  if (!finalArgs.includes('--format')) {
    finalArgs.push('--format', 'json')
  }

  const env = {
    ...process.env,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || os.tmpdir(),
  }

  const result = spawnSync(cli, finalArgs, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  })

  const evaluation = evaluateAntdLintOutput(result.stdout, result.stderr)
  if (!evaluation.ok) {
    if (evaluation.error) {
      process.stderr.write(`antd-lint-gate error: ${evaluation.error}\n`)
    }
    if (evaluation.issues.length > 0) {
      for (const issue of evaluation.issues) {
        process.stderr.write(
          `⚠ ${issue.file ?? '?'}:${issue.line ?? '?'} [${issue.category ?? issue.rule ?? 'antd'}] ${issue.message ?? JSON.stringify(issue)}\n`,
        )
      }
    } else if (result.stdout) {
      process.stderr.write(`${result.stdout}\n`)
    }
    if (result.stderr) {
      process.stderr.write(`${result.stderr}\n`)
    }
    process.stderr.write(
      `antd lint failed: total=${evaluation.total} summary=${JSON.stringify(evaluation.summary)}\n`,
    )
    return 1
  }

  process.stdout.write(
    `antd lint passed: total=0 (${JSON.stringify(evaluation.summary)})\n`,
  )
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  process.exit(runAntdLintGate())
}
