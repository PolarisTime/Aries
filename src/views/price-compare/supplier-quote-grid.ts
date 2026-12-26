import dayjs from 'dayjs'
import { normalizeSupplierPriceLength } from '@/api/market/supplier-price-lists'
import { roundAmount } from '@/utils/money'
import { canonicalCategory, lengthRank } from './core'
import type { QuoteRow } from './supplier-price-list-model'

/**
 * 解析 Excel 剪贴板文本。
 *
 * <p>Excel 复制多格时是「行用 \n、列用 \t」；末尾常带一个空行，需要去掉。
 * 单元格里的千分位逗号会被去掉（`3,280.00` → `3280.00`），其余按原样解析。</p>
 */
export function parseClipboardGrid(text: string): string[][] {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  if (!normalized.trim()) return []
  return normalized
    .split('\n')
    .map((line) => line.split('\t').map((cell) => cell.trim()))
}

/**
 * 金额四舍五入到「分」—— **唯一出口**。
 *
 * <p>为什么要有它：输入框不再用 `precision={2}`（那会把 3350 显示成 `3350.00`，
 * 一列铺满 `.00` 既噪声又撑宽），所以小数位改由这里收敛：手录 `3350.555` 落库成 3350.56，
 * 整数仍原样显示（不带 `.00`），一列 5 位数放得下。</p>
 */
export function roundPrice(value: number): number {
  return roundAmount(value)
}

/** 一行规格：定尺收进格子里（同一规格的 9米/12米 是同一行的两个价格）。 */
export type SpecRow = {
  category: string
  material: string
  spec: number
  /** 该规格在商品资料里存在的定尺，已按报价单习惯排序（9米 → 12米 → 无定尺）。 */
  lengths: string[]
}

/**
 * 定尺排序的唯一实现在 `core.ts` 的 {@link lengthRank}（定尺主数据 sortOrder 优先，
 * 其次按名称里的米数，`''`/`'-'` 最后）。这里重新导出，保持既有调用方的导入路径不变。
 */
export { lengthRank }

/**
 * 类别分组顺序：盘螺单独一组放最前，螺纹(直条)在后，其余类别再靠后。
 *
 * <p>报价单的阅读习惯是「先盘螺、再螺纹」，而且螺纹要按材质分成 HRB400 / HRB400E 两组
 * （见 {@link materialRankOf}）——所以类别是**粗分组**、材质是**细分组**，规格在组内按数值升序。</p>
 */
const CATEGORY_ORDER = ['盘螺', '螺纹钢', '螺纹', '高线']

export function categoryRankOf(category: string): number {
  const canonical = canonicalCategory((category ?? '').trim())
  const index = CATEGORY_ORDER.indexOf(canonical)
  return index >= 0 ? index : 50
}

/** 材质分组顺序：HRB400 → HRB400E → HRB500E → HPB300 → 其它（组内仍按规格数值排序）。 */
const MATERIAL_ORDER = ['HRB400', 'HRB400E', 'HRB500E', 'HPB300']

export function materialRankOf(material: string): number {
  const index = MATERIAL_ORDER.indexOf((material ?? '').trim().toUpperCase())
  return index >= 0 ? index : 50
}

/**
 * 品类报价模板：规格 / 定尺 / 材质**固定骨架**，并与商品资料里的扩展规格/定尺取并集。
 *
 * <p>固定骨架让两家供应商的表结构对齐、便于横向对比；同时并入商品主数据里配置的额外定尺/规格
 * （如 `6米`/`10米` 或扩展直径），不再静默截断。</p>
 */
export type CategorySpecTemplate = {
  /** 规格（升序），报价表固定行骨架。 */
  specs: number[]
  /** 定尺（已按报价单习惯排序），报价表固定列骨架。 */
  lengths: string[]
  /** 材质（顺序即表内顺序）。 */
  materials: string[]
}

export const CATEGORY_SPEC_TEMPLATES: Readonly<
  Record<string, CategorySpecTemplate>
> = {
  直条: {
    specs: [10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 36, 40],
    lengths: ['9米', '12米'],
    materials: ['HRB400', 'HRB400E', 'HRB500E'],
  },
  盘螺: {
    specs: [6, 8, 10],
    lengths: ['-'],
    materials: ['HRB400', 'HRB400E'],
  },
}

/** 取品类模板（同时识别 `直条` 与 `螺纹钢`）；没有模板的品类返回 null。 */
export function categoryTemplateOf(
  category: string,
): CategorySpecTemplate | null {
  const name = (category ?? '').trim()
  if (Object.hasOwn(CATEGORY_SPEC_TEMPLATES, name)) {
    return CATEGORY_SPEC_TEMPLATES[name] ?? null
  }
  const canonical = canonicalCategory(name)
  if (canonical === '螺纹钢') {
    return CATEGORY_SPEC_TEMPLATES.直条 ?? null
  }
  return Object.hasOwn(CATEGORY_SPEC_TEMPLATES, canonical)
    ? (CATEGORY_SPEC_TEMPLATES[canonical] ?? null)
    : null
}

/**
 * 该品类的规格行（固定模板骨架 ∪ 商品资料实际规格，升序去重）；无模板返回 null。
 *
 * <p>返回新数组副本，避免调用方排序/过滤时改到常量本身。</p>
 */
export function templateSpecsOf(
  category: string,
  actualSpecs: readonly number[] = [],
): number[] | null {
  const template = categoryTemplateOf(category)
  if (!template) return null
  const merged = new Set<number>(template.specs)
  for (const spec of actualSpecs) {
    if (Number.isInteger(spec) && spec > 0) merged.add(spec)
  }
  return [...merged].sort((left, right) => left - right)
}

/**
 * 该品类的定尺列（固定模板骨架 ∪ 商品资料实际定尺，去重并归一盘螺定尺）；
 * 无模板时回退到商品资料里出现过的定尺。
 */
export function templateLengthsOf(
  category: string,
  fallback: readonly string[],
): string[] {
  const normalizedFallback = fallback
    .map((length) => normalizeSupplierPriceLength(category, length))
    .filter(Boolean)
  const template = categoryTemplateOf(category)
  if (!template) {
    return [...new Set(normalizedFallback)]
  }
  const merged = new Set<string>(template.lengths)
  for (const length of normalizedFallback) {
    merged.add(length)
  }
  return [...merged]
}

/**
 * 把「一个定尺一行」的原始行合并成「一个规格一行、定尺在格子里」。
 *
 * @param sortOrderOf 定尺主数据的排序号表，决定同一规格内定尺列的先后。
 */
export function groupSpecRows(
  rows: readonly QuoteRow[],
  sortOrderOf?: Readonly<Record<string, number>>,
): SpecRow[] {
  const grouped = new Map<string, SpecRow>()
  for (const row of rows) {
    const length = normalizeSupplierPriceLength(row.category, row.length)
    const key = `${row.category}|${row.material}|${row.spec}`
    const existing = grouped.get(key)
    if (existing) {
      if (!existing.lengths.includes(length)) {
        existing.lengths.push(length)
      }
    } else {
      grouped.set(key, {
        category: row.category,
        material: row.material,
        spec: row.spec,
        lengths: [length],
      })
    }
  }
  const result = [...grouped.values()]
  for (const row of result) {
    row.lengths.sort(
      (left, right) =>
        lengthRank(left, sortOrderOf) - lengthRank(right, sortOrderOf),
    )
  }
  return result.sort(
    (left, right) =>
      categoryRankOf(left.category) - categoryRankOf(right.category) ||
      materialRankOf(left.material) - materialRankOf(right.material) ||
      left.spec - right.spec,
  )
}

/** 规格行 + 定尺 → 后端条目键（与 supplier-price-list-model 的行键同构）。 */
export function rowKeyOfCell(specRow: SpecRow, length: string): string {
  return `${specRow.category}|${specRow.material}|${specRow.spec}|${normalizeSupplierPriceLength(specRow.category, length)}`
}

/** 基价规则项（与后端/API 同构，避免 grid 模块依赖 api 层）。 */
export type BaseRuleItem = {
  category?: string
  material: string
  spec: number
  length: string
  delta: number
}

/** 基价规格引用。 */
export type BaseRuleRef = {
  category?: string
  material: string
  spec: number
  length: string
}

/** 不含类别的旧版规则键（用于兼容尚未带 `category` 的历史基价规则）。 */
export const legacyRuleKeyOfRef = (ref: BaseRuleRef): string =>
  `${ref.material}|${ref.spec}|${normalizeSupplierPriceLength(ref.category, ref.length)}`

/** 规则键：带类别时含规范类别，避免同一品牌跨品类共享 (材质, 规格, 定尺) 冲突。 */
export const ruleKeyOfRef = (ref: BaseRuleRef): string => {
  const category = ref.category?.trim()
  const length = normalizeSupplierPriceLength(category, ref.length)
  if (category) {
    return `${canonicalCategory(category)}|${ref.material}|${ref.spec}|${length}`
  }
  return `${ref.material}|${ref.spec}|${length}`
}

/** 判断目标单元格是否命中某条基价引用（兼容带 `category` 的新规则与不带 `category` 的历史规则）。 */
export function matchesBaseRuleRef(
  ruleRef: BaseRuleRef,
  target: BaseRuleRef,
): boolean {
  if (ruleRef.material !== target.material || ruleRef.spec !== target.spec) {
    return false
  }
  const effectiveCategory = target.category?.trim() || ruleRef.category?.trim()
  const ruleLength = normalizeSupplierPriceLength(
    effectiveCategory,
    ruleRef.length,
  )
  const targetLength = normalizeSupplierPriceLength(
    effectiveCategory,
    target.length,
  )
  if (ruleLength !== targetLength) return false
  const ruleCategory = ruleRef.category?.trim()
  const targetCategory = target.category?.trim()
  if (ruleCategory && targetCategory) {
    return canonicalCategory(ruleCategory) === canonicalCategory(targetCategory)
  }
  return true
}

/**
 * 按「基价 + 加价」计算应自动填入的空格。
 *
 * <p>规则：</p>
 * <ul>
 *   <li>基价单元格缺货（`baseOutOfStock`）或基价非正时直接跳过，不铺货；</li>
 *   <li>只填空格子（`isFilled` 为 false 且规则里配了该规格），不覆盖业务员手工价与已标缺货格；</li>
 *   <li>支持 `delta = 0`（如 Φ18/20/22/25 平价规格组）；结果经 {@link roundPrice} 舍入避免浮点尾差。</li>
 * </ul>
 */
export function buildBasePriceFillPlan(args: {
  base: BaseRuleRef
  basePrice: number
  baseOutOfStock?: boolean
  items: readonly BaseRuleItem[]
  specRows: readonly SpecRow[]
  isFilled: (rowKey: string) => boolean
}): { rowKey: string; value: number }[] {
  if (args.baseOutOfStock || !(args.basePrice > 0)) return []
  const deltasByCategory = new Map<string, number>()
  const deltasLegacy = new Map<string, number>()
  for (const item of args.items) {
    if (item.category?.trim()) {
      deltasByCategory.set(ruleKeyOfRef(item), item.delta)
    } else {
      deltasLegacy.set(legacyRuleKeyOfRef(item), item.delta)
    }
  }
  const result: { rowKey: string; value: number }[] = []
  for (const specRow of args.specRows) {
    for (const rawLength of specRow.lengths) {
      const length = normalizeSupplierPriceLength(specRow.category, rawLength)
      const ref: BaseRuleRef = {
        category: specRow.category,
        material: specRow.material,
        spec: specRow.spec,
        length,
      }
      if (matchesBaseRuleRef(args.base, ref)) continue
      const delta =
        deltasByCategory.get(ruleKeyOfRef(ref)) ??
        deltasLegacy.get(legacyRuleKeyOfRef(ref))
      if (delta === undefined) continue
      const rowKey = rowKeyOfCell(specRow, length)
      if (args.isFilled(rowKey)) continue
      const value = roundPrice(args.basePrice + delta)
      if (!(value > 0)) continue
      result.push({ rowKey, value })
    }
  }
  return result
}

/** 异常价预警阈值（唯一口径：<= 0 单独预警，高于同行最低价或偏离同行中位价超过 10% 即提醒）。 */
export const OUTLIER_DEVIATION_RATIO = 0.1
export const OUTLIER_MIN_TYPICAL_PRICE = 1000
export const OUTLIER_MAX_TYPICAL_PRICE = 15000

export type PriceOutlierWarning =
  | {
      kind: 'non-positive'
      price: number
    }
  | {
      kind: 'range'
      price: number
    }
  | {
      kind: 'high'
      diffPercent: number
      referencePrice: number
    }
  | {
      kind: 'low'
      diffPercent: number
      referencePrice: number
    }

/**
 * 供应商报价异常检测 —— **防误录预警的唯一纯函数**。
 *
 * <p>三层兜底，纯预警不阻断保存：</p>
 * <ol>
 *   <li>非正单价（`<= 0`）：明确预警该价不参与报单比价最低价，防 0 元误录；</li>
 *   <li>常规单价区间防少敲/多敲一位数（如 328 或 32800，即 &lt; 1000 或 &gt; 15000）；</li>
 *   <li>横向对比同品牌同规格其它供应商报价：高于同行最低价超过 10%，或低于同行中位价超过 10%。</li>
 * </ol>
 */
export function detectPriceOutlier(args: {
  price: number | null | undefined
  peerPrices: readonly number[]
}): PriceOutlierWarning | null {
  const { price, peerPrices } = args
  if (price === null || price === undefined || !Number.isFinite(price)) {
    return null
  }
  if (price <= 0) {
    return { kind: 'non-positive', price }
  }
  if (price < OUTLIER_MIN_TYPICAL_PRICE || price > OUTLIER_MAX_TYPICAL_PRICE) {
    return { kind: 'range', price }
  }
  const validPeers = peerPrices
    .filter((item) => Number.isFinite(item) && item > 0)
    .sort((left, right) => left - right)
  if (validPeers.length === 0) return null

  const minPeer = validPeers[0]
  if (price > minPeer * (1 + OUTLIER_DEVIATION_RATIO)) {
    return {
      kind: 'high',
      diffPercent: Math.round(((price - minPeer) / minPeer) * 100),
      referencePrice: minPeer,
    }
  }
  const mid = Math.floor(validPeers.length / 2)
  const medianPeer =
    validPeers.length % 2 === 1
      ? validPeers[mid]
      : (validPeers[mid - 1] + validPeers[mid]) / 2
  if (price < medianPeer * (1 - OUTLIER_DEVIATION_RATIO)) {
    return {
      kind: 'low',
      diffPercent: Math.round(((medianPeer - price) / medianPeer) * 100),
      referencePrice: roundPrice(medianPeer),
    }
  }
  return null
}

/**
 * 报价过期判定 —— **唯一口径**：钢材行情按日更新，最后编辑/报价时间早于当日零点即为过期。
 *
 * <p>从未报价（null/undefined）返回 false，不与「未建列/未报价」混为一谈。</p>
 */
export function isQuoteStale(
  lastEdit: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastEdit) return false
  const parsed = dayjs(lastEdit)
  if (!parsed.isValid()) return false
  return parsed.isBefore(dayjs(now).startOf('day'))
}
