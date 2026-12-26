import type { Brand, ProjectConfig } from './types'

/** 品牌未配置运费时的缺省运费（元/吨）。 */
export const DEFAULT_FREIGHT = 30

/**
 * 比价「配置」弹层的草稿：**只剩每品牌运费**。
 *
 * <p>2026-11-16 用户定稿：品牌、品种、规格、定尺加价、抗震代取、指定品牌都在
 * 「项目资料」维护；比价配置的 PUT 也只写运费（`{brands:[{brandName,freight}], remark?}`）。
 * 因此草稿不再承载品牌增删/品类/商品等结构，避免弹层里出现第二个配置点。</p>
 *
 * <p>品牌清单是**只读**的：来自 `GET /quote-project-configs/{id}`（后端由项目资料派生）。</p>
 */
export type FreightDraft = {
  /** 品牌清单（只读，顺序即服务端顺序）。 */
  brands: string[]
  /** 品牌 → 运费（元/吨）；`null` 表示用户主动清空，保存时落为 0。 */
  freightMap: Record<string, number | null>
}

/** 项目配置 → 运费草稿（缺省运费补齐 `DEFAULT_FREIGHT`）。 */
export function createFreightDraft(config: ProjectConfig): FreightDraft {
  const brands = config.brands.map((brand) => brand.name)
  const freightMap: Record<string, number | null> = {}
  for (const brand of config.brands) {
    freightMap[brand.name] = brand.freight
  }
  return { brands, freightMap }
}

/**
 * 运费草稿 → 项目配置。
 *
 * <p>只改回运费；用户显式清空（`null`）落为 `0`，仅在草稿缺失该品牌键（`undefined`）时
 * 回退配置值或 `DEFAULT_FREIGHT`。其它字段原样保留 —— 前端不参与它们的保存。</p>
 */
export function applyFreightDraft(
  config: ProjectConfig,
  draft: FreightDraft,
): ProjectConfig {
  const brands: Brand[] = draft.brands.map((name) => {
    const current = config.brands.find((brand) => brand.name === name)
    const draftValue = draft.freightMap[name]
    const freight =
      draftValue === null
        ? 0
        : draftValue !== undefined
          ? draftValue
          : (current?.freight ?? DEFAULT_FREIGHT)
    return {
      name,
      freight,
      ...(current?.categories ? { categories: current.categories } : {}),
    }
  })
  return { ...config, brands }
}

/** 运费草稿是否与服务端配置不同（用于「有未保存改动」确认）。 */
export function isFreightDraftDirty(
  config: ProjectConfig,
  draft: FreightDraft,
): boolean {
  const current = createFreightDraft(config)
  if (current.brands.join('|') !== draft.brands.join('|')) return true
  return draft.brands.some((name) => {
    const draftValue = draft.freightMap[name]
    const resolved = draftValue === null ? 0 : (draftValue ?? 0)
    return (current.freightMap[name] ?? 0) !== resolved
  })
}
