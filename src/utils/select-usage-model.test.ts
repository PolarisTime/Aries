import { describe, expect, it } from 'vitest'
import {
  areSelectUsageSectionsEqual,
  buildDomainScoreMap,
  computeDecayedScore,
  FRECENCY_HALF_LIFE_MS,
  MAX_USAGE_ENTRIES_PER_DOMAIN,
  mergeSelectUsageSections,
  normalizeSelectUsageSection,
  recordSelectUsageInSection,
} from './select-usage-model'

const BASE_TIME = Date.UTC(2026, 10, 1, 8, 0, 0)

describe('select-usage-model —— 个人常用 Frecency 衰减与跨端合并', () => {
  it('按 14 天半衰期做指数时间衰减，时间倒流不放大分值', () => {
    const entry = { s: 4, t: BASE_TIME }
    expect(computeDecayedScore(entry, BASE_TIME)).toBe(4)
    expect(
      computeDecayedScore(entry, BASE_TIME + FRECENCY_HALF_LIFE_MS),
    ).toBeCloseTo(2, 6)
    expect(
      computeDecayedScore(entry, BASE_TIME + 2 * FRECENCY_HALF_LIFE_MS),
    ).toBeCloseTo(1, 6)
    expect(computeDecayedScore(entry, BASE_TIME - 60_000)).toBe(4)
  })

  it('重复选中在衰减后的旧分基础上累加 +1', () => {
    const afterFirst = recordSelectUsageInSection(
      null,
      'customer',
      'c1',
      BASE_TIME,
    )
    expect(afterFirst?.domains.customer?.c1).toEqual({ s: 1, t: BASE_TIME })

    const afterHalfLife = recordSelectUsageInSection(
      afterFirst,
      'customer',
      'c1',
      BASE_TIME + FRECENCY_HALF_LIFE_MS,
    )
    expect(afterHalfLife?.domains.customer?.c1).toEqual({
      s: 1.5,
      t: BASE_TIME + FRECENCY_HALF_LIFE_MS,
    })
  })

  it('忽略空白串、非法值与超长键，避免污染同步分片', () => {
    expect(
      recordSelectUsageInSection(null, 'customer', '', BASE_TIME),
    ).toBeNull()
    expect(
      recordSelectUsageInSection(null, 'customer', '   ', BASE_TIME),
    ).toBeNull()
    expect(
      recordSelectUsageInSection(null, 'customer', 'x'.repeat(129), BASE_TIME),
    ).toBeNull()
    expect(
      recordSelectUsageInSection(null, 'customer', null, BASE_TIME),
    ).toBeNull()
  })

  it('每域最多保留 40 条并淘汰衰减殆尽的陈旧低频项', () => {
    let section = recordSelectUsageInSection(
      null,
      'customer',
      'stale',
      BASE_TIME,
    )
    const farLater = BASE_TIME + FRECENCY_HALF_LIFE_MS * 6 // 1 * 0.5^6 = 0.0156 < 0.05

    for (let i = 1; i <= MAX_USAGE_ENTRIES_PER_DOMAIN + 8; i += 1) {
      section = recordSelectUsageInSection(
        section,
        'customer',
        `c-${i}`,
        farLater + i * 1000,
      )
    }

    const customerMap = section?.domains.customer ?? {}
    expect(Object.keys(customerMap).length).toBe(MAX_USAGE_ENTRIES_PER_DOMAIN)
    expect(customerMap.stale).toBeUndefined()
    // 较晚选中的最后 40 条被保留（同分下按时间降序截断）
    expect(customerMap[`c-${MAX_USAGE_ENTRIES_PER_DOMAIN + 8}`]).toBeDefined()
  })

  it('跨设备无损合并：不同域并集，同域同项折算到共同参考时间取高分且不重复叠加', () => {
    const deviceA = {
      v: 1,
      domains: {
        customer: {
          c1: { s: 4, t: BASE_TIME },
          c2: { s: 2, t: BASE_TIME },
        },
        supplier: {
          s1: { s: 3, t: BASE_TIME },
        },
      },
    }
    const deviceB = {
      v: 1,
      domains: {
        customer: {
          // 14 天后 deviceA 的 c1 折算为 2；deviceB 为 5 ⇒ 应取 5，不是 2+5=7
          c1: { s: 5, t: BASE_TIME + FRECENCY_HALF_LIFE_MS },
          c3: { s: 1, t: BASE_TIME + FRECENCY_HALF_LIFE_MS },
        },
        project: {
          p1: { s: 2, t: BASE_TIME + FRECENCY_HALF_LIFE_MS },
        },
      },
    }

    const merged = mergeSelectUsageSections(
      deviceA,
      deviceB,
      BASE_TIME + FRECENCY_HALF_LIFE_MS,
    )
    expect(merged.domains.customer?.c1).toEqual({
      s: 5,
      t: BASE_TIME + FRECENCY_HALF_LIFE_MS,
    })
    expect(merged.domains.customer?.c2).toEqual({ s: 2, t: BASE_TIME })
    expect(merged.domains.customer?.c3).toEqual({
      s: 1,
      t: BASE_TIME + FRECENCY_HALF_LIFE_MS,
    })
    expect(merged.domains.supplier?.s1).toEqual({ s: 3, t: BASE_TIME })
    expect(merged.domains.project?.p1).toEqual({
      s: 2,
      t: BASE_TIME + FRECENCY_HALF_LIFE_MS,
    })

    // 再次合并幂等
    const mergedAgain = mergeSelectUsageSections(
      merged,
      deviceB,
      BASE_TIME + FRECENCY_HALF_LIFE_MS,
    )
    expect(areSelectUsageSectionsEqual(merged, mergedAgain)).toBe(true)
  })

  it('清洗外部脏数据：未知域（含已移除的 material）、非法分值或损坏结构一律安全降级', () => {
    const normalized = normalizeSelectUsageSection({
      v: 1,
      domains: {
        unknownDomain: { x: { s: 10, t: BASE_TIME } },
        material: { m1: { s: 5, t: BASE_TIME } },
        customer: {
          ok: { s: 2.3456, t: BASE_TIME },
          badScore: { s: -1, t: BASE_TIME },
          badTime: { s: 1, t: 0 },
          badShape: 'oops',
        },
      },
    })
    expect(Object.keys(normalized.domains)).toEqual(['customer'])
    expect(normalized.domains.customer).toEqual({
      ok: { s: 2.346, t: BASE_TIME },
    })

    const scores = buildDomainScoreMap(normalized, 'customer', BASE_TIME)
    expect(scores.get('ok')).toBe(2.346)
    expect(scores.size).toBe(1)
  })
})
