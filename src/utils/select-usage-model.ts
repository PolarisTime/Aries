import {
  isSmartSelectDomain,
  type SmartSelectDomain,
} from '@/module-system/core/smart-select-domain-tag'

/**
 * 下拉智能排序的个人使用频次（Frecency）纯数据模型与合并算法。
 *
 * <p>零外部状态依赖：同步引擎（`user-settings-sync.ts`）与本地存储层
 * （`select-usage-store.ts`）共用这一份模型与合并口径，避免循环依赖与两处分叉。</p>
 *
 * <p>算法：指数时间衰减（半衰期 14 天）：
 * <code>effective(now) = s * 0.5^((now - t) / HALF_LIFE_MS)</code>；
 * 每次用户主动选中时：<code>s' = round3(effective(now) + 1)</code>、<code>t' = now</code>。
 * 这样「最近刚用过」与「长期高频使用」自然平衡，旧习惯会随时间平滑淡出，无需全量保存历史事件流。</p>
 */

/** 跨端同步分片名（`sys_user.preferences_json.sections.selectUsage`，单分片上限 32KB）。 */
export const SELECT_USAGE_SECTION = 'selectUsage'

/** 衰减半衰期：14 天（毫秒）。 */
export const FRECENCY_HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000

/** 每个实体域最多持久化的条目数（12 域 × 40 条约 3~5KB，远低于 32KB 分片上限）。 */
export const MAX_USAGE_ENTRIES_PER_DOMAIN = 40

/** 低于此有效分的陈旧低频项在写入/合并时淘汰（约 60 天未再选用且仅选过 1 次）。 */
export const MIN_RETAINED_FRECENCY_SCORE = 0.05

/** 单条实体 ID 长度上限，防止异常长文本挤爆同步分片。 */
const MAX_USAGE_KEY_LENGTH = 128

/** 单条实体的紧缩衰减记录（短键名降低云端同步 JSON 体积）。 */
export interface SelectUsageEntry {
  /** 在 `t` 时刻折算后的累积频次分（> 0）。 */
  s: number
  /** 最近一次主动选中的 Unix 毫秒时间戳。 */
  t: number
}

export type DomainUsageMap = Record<string, SelectUsageEntry>

export interface SelectUsageSectionValue {
  v: 1
  domains: Partial<Record<SmartSelectDomain, DomainUsageMap>>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function roundScore(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** 校验可记录的选项值键（空白串或超长文本不记入）。 */
export function normalizeUsageValueKey(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null
  }
  const normalized = String(value).trim()
  if (!normalized || normalized.length > MAX_USAGE_KEY_LENGTH) {
    return null
  }
  return normalized
}

/** 计算单条记录在 `now` 时刻的衰减后有效分。 */
export function computeDecayedScore(
  entry: SelectUsageEntry,
  now: number,
): number {
  if (!Number.isFinite(entry.s) || entry.s <= 0) {
    return 0
  }
  if (!Number.isFinite(entry.t)) {
    return 0
  }
  const elapsedMs = Math.max(0, now - entry.t)
  if (elapsedMs === 0) {
    return entry.s
  }
  return entry.s * 0.5 ** (elapsedMs / FRECENCY_HALF_LIFE_MS)
}

function parseEntry(raw: unknown): SelectUsageEntry | null {
  if (!isPlainObject(raw)) return null
  const score = raw.s
  const timestamp = raw.t
  if (
    typeof score !== 'number' ||
    !Number.isFinite(score) ||
    score <= 0 ||
    typeof timestamp !== 'number' ||
    !Number.isFinite(timestamp) ||
    timestamp <= 0
  ) {
    return null
  }
  return { s: roundScore(score), t: Math.trunc(timestamp) }
}

/** 裁剪单个域：过滤已衰减殆尽的条目，并按 `now` 时刻有效分降序截断到上限。 */
export function pruneDomainUsage(
  entries: DomainUsageMap,
  now: number,
  maxEntries: number = MAX_USAGE_ENTRIES_PER_DOMAIN,
): DomainUsageMap {
  const scored: Array<{
    key: string
    entry: SelectUsageEntry
    effective: number
  }> = []
  for (const [rawKey, entry] of Object.entries(entries)) {
    const key = normalizeUsageValueKey(rawKey)
    if (!key) continue
    const effective = computeDecayedScore(entry, now)
    if (effective < MIN_RETAINED_FRECENCY_SCORE) continue
    scored.push({ key, entry, effective })
  }
  scored.sort((left, right) => {
    if (right.effective !== left.effective) {
      return right.effective - left.effective
    }
    if (right.entry.t !== left.entry.t) {
      return right.entry.t - left.entry.t
    }
    return left.key.localeCompare(right.key)
  })
  const pruned: DomainUsageMap = {}
  for (const item of scored.slice(0, maxEntries)) {
    pruned[item.key] = {
      s: roundScore(item.entry.s),
      t: Math.trunc(item.entry.t),
    }
  }
  return pruned
}

/** 解析并清洗任意来源（本地镜像 / 服务端 / 跨标签页）的 `selectUsage` 分片。 */
export function normalizeSelectUsageSection(
  raw: unknown,
  now?: number,
): SelectUsageSectionValue {
  const domains: Partial<Record<SmartSelectDomain, DomainUsageMap>> = {}
  if (!isPlainObject(raw) || !isPlainObject(raw.domains)) {
    return { v: 1, domains }
  }
  for (const [domainKey, rawMap] of Object.entries(raw.domains)) {
    if (!isSmartSelectDomain(domainKey) || !isPlainObject(rawMap)) continue
    const parsedMap: DomainUsageMap = {}
    for (const [itemKey, rawEntry] of Object.entries(rawMap)) {
      const normalizedKey = normalizeUsageValueKey(itemKey)
      const parsedEntry = parseEntry(rawEntry)
      if (!normalizedKey || !parsedEntry) continue
      parsedMap[normalizedKey] = parsedEntry
    }
    const finalMap =
      typeof now === 'number' ? pruneDomainUsage(parsedMap, now) : parsedMap
    if (Object.keys(finalMap).length > 0) {
      domains[domainKey] = finalMap
    }
  }
  return { v: 1, domains }
}

/** 记录一次实体选中（纯函数，返回新分片对象）。 */
export function recordSelectUsageInSection(
  current: unknown,
  domain: SmartSelectDomain,
  rawValue: unknown,
  now: number,
): SelectUsageSectionValue | null {
  const key = normalizeUsageValueKey(rawValue)
  if (!key) return null

  const normalized = normalizeSelectUsageSection(current)
  const existingDomain = normalized.domains[domain] ?? {}
  const prev = existingDomain[key]
  const decayedPrev = prev ? computeDecayedScore(prev, now) : 0
  const nextEntry: SelectUsageEntry = {
    s: roundScore(decayedPrev + 1),
    t: Math.trunc(now),
  }
  const nextDomain = pruneDomainUsage(
    { ...existingDomain, [key]: nextEntry },
    now,
  )
  return {
    v: 1,
    domains: {
      ...normalized.domains,
      [domain]: nextDomain,
    },
  }
}

/**
 * 合并两份 `selectUsage` 分片（用于防抖窗口内连续写、跨端启动协调）：
 * - 按域并集合并，不同域互不覆盖；
 * - 同域同 ID：折算到共同参考时间 `max(a.t, b.t)` 后取较大有效分（防旧数据把高频降权，
 *   也防重复合并把分值无限翻倍），时间戳取较新者；
 * - 每域按上限裁剪，保证体积恒控在 32KB 以内。
 */
export function mergeSelectUsageSections(
  baseRaw: unknown,
  overlayRaw: unknown,
  now: number = Date.now(),
): SelectUsageSectionValue {
  const base = normalizeSelectUsageSection(baseRaw)
  const overlay = normalizeSelectUsageSection(overlayRaw)
  const domainKeys = new Set<SmartSelectDomain>([
    ...(Object.keys(base.domains) as SmartSelectDomain[]),
    ...(Object.keys(overlay.domains) as SmartSelectDomain[]),
  ])
  const mergedDomains: Partial<Record<SmartSelectDomain, DomainUsageMap>> = {}

  for (const domain of domainKeys) {
    const leftMap = base.domains[domain] ?? {}
    const rightMap = overlay.domains[domain] ?? {}
    const itemKeys = new Set([
      ...Object.keys(leftMap),
      ...Object.keys(rightMap),
    ])
    const combined: DomainUsageMap = {}

    for (const key of itemKeys) {
      const left = leftMap[key]
      const right = rightMap[key]
      if (!left) {
        if (right) combined[key] = right
        continue
      }
      if (!right) {
        combined[key] = left
        continue
      }
      const refTime = Math.max(left.t, right.t)
      const leftAtRef = computeDecayedScore(left, refTime)
      const rightAtRef = computeDecayedScore(right, refTime)
      combined[key] = {
        s: roundScore(Math.max(leftAtRef, rightAtRef)),
        t: refTime,
      }
    }

    const pruned = pruneDomainUsage(combined, now)
    if (Object.keys(pruned).length > 0) {
      mergedDomains[domain] = pruned
    }
  }

  return { v: 1, domains: mergedDomains }
}

/** 判断两份规范化后的分片语义是否一致（用于避免无意义的脏标记与冗余 PUT）。 */
export function areSelectUsageSectionsEqual(
  leftRaw: unknown,
  rightRaw: unknown,
): boolean {
  const left = normalizeSelectUsageSection(leftRaw)
  const right = normalizeSelectUsageSection(rightRaw)
  const leftDomains = Object.keys(left.domains) as SmartSelectDomain[]
  const rightDomains = Object.keys(right.domains) as SmartSelectDomain[]
  if (leftDomains.length !== rightDomains.length) return false

  for (const domain of leftDomains) {
    const leftMap = left.domains[domain]
    const rightMap = right.domains[domain]
    if (!leftMap || !rightMap) return false
    const leftKeys = Object.keys(leftMap)
    const rightKeys = Object.keys(rightMap)
    if (leftKeys.length !== rightKeys.length) return false
    for (const key of leftKeys) {
      const l = leftMap[key]
      const r = rightMap[key]
      if (!l || !r || l.s !== r.s || l.t !== r.t) return false
    }
  }
  return true
}

/** 提取指定域在 `now` 时刻的「选项值 → 有效 Frecency 分」映射（供下拉排序直接消费）。 */
export function buildDomainScoreMap(
  section: SelectUsageSectionValue,
  domain: SmartSelectDomain,
  now: number,
): ReadonlyMap<string, number> {
  const domainMap = section.domains[domain]
  if (!domainMap) {
    return new Map()
  }
  const scores = new Map<string, number>()
  for (const [key, entry] of Object.entries(domainMap)) {
    const effective = computeDecayedScore(entry, now)
    if (effective >= MIN_RETAINED_FRECENCY_SCORE) {
      scores.set(key, effective)
    }
  }
  return scores
}
