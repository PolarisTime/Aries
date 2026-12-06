export interface AntdLintIssue {
  file?: string
  line?: number
  category?: string
  rule?: string
  message?: string
}

export interface AntdLintSummary {
  total?: number
  deprecated?: number
  a11y?: number
  usage?: number
  performance?: number
  skipped?: number
}

export interface AntdLintEvaluation {
  ok: boolean
  total: number
  summary: AntdLintSummary
  issues: AntdLintIssue[]
  error: string | null
}

export function resolveAntdCli(cwd?: string): string | null
export function evaluateAntdLintOutput(
  stdout: string,
  stderr?: string,
): AntdLintEvaluation
export function runAntdLintGate(argv?: string[], cwd?: string): number
