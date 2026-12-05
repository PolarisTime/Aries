import dayjs from 'dayjs'
import { roundAmount } from '@/utils/money'
import { lengthRank } from './core'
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
const CATEGORY_ORDER = ['盘螺', '直条', '螺纹', '高线']

export function categoryRankOf(category: string): number {
  const index = CATEGORY_ORDER.indexOf((category ?? '').trim())
  return index >= 0 ? index : 50
}

/** 材质分组顺序：HRB400 → HRB400E → HRB500E → HPB300 → 其它（组内仍按规格数值排序）。 */
const MATERIAL_ORDER = ['HRB400', 'HRB400E', 'HRB500E', 'HPB300']

export function materialRankOf(material: string): number {
  const index = MATERIAL_ORDER.indexOf((material ?? '').trim().toUpperCase())
  return index >= 0 ? index : 50
}

/**
 * 品类报价模板：规格 / 定尺 / 材质**固定**，是报价表的骨架。
 *
 * <p>为什么固定：行如果按「该供应商各品牌商品资料的并集」算，商品资料缺一项（某品牌没维护
 * 36 规格、或只报 9 米）时整行/整列就会消失，两张表对不上、也没法横向比较；
 * 固定模板后，任何供应商打开都是同一副骨架，缺数据的格子在渲染时标成「不可填」。</p>
 *
 * <p>只覆盖业务确认的两个品类；其它品类（历史遗留 / 新品类）仍按商品资料派生，不硬编码。</p>
 */
export type CategorySpecTemplate = {
  /** 规格（升序），报价表固定行。 */
  specs: number[]
  /** 定尺（已按报价单习惯排序），报价表固定列。 */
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

/** 取品类模板；没有模板的品类返回 null（调用方回退到商品资料派生）。 */
export function categoryTemplateOf(
  category: string,
): CategorySpecTemplate | null {
  const name = (category ?? '').trim()
  return Object.hasOwn(CATEGORY_SPEC_TEMPLATES, name)
    ? (CATEGORY_SPEC_TEMPLATES[name] ?? null)
    : null
}

/**
 * 该品类的固定规格；无模板返回 null（调用方自行按商品资料算）。
 *
 * <p>返回副本，避免调用方排序/过滤时改到常量本身。</p>
 */
export function templateSpecsOf(category: string): number[] | null {
  const template = categoryTemplateOf(category)
  return template ? [...template.specs] : null
}

/** 该品类的固定定尺；无模板时回退到传入的“商品资料里出现过的定尺”。 */
export function templateLengthsOf(
  category: string,
  fallback: readonly string[],
): string[] {
  const template = categoryTemplateOf(category)
  return template ? [...template.lengths] : [...fallback]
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
    const key = `${row.category}|${row.material}|${row.spec}`
    const existing = grouped.get(key)
    if (existing) {
      if (!existing.lengths.includes(row.length)) {
        existing.lengths.push(row.length)
      }
    } else {
      grouped.set(key, {
        category: row.category,
        material: row.material,
        spec: row.spec,
        lengths: [row.length],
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
  return `${specRow.category}|${specRow.material}|${specRow.spec}|${length}`
}

/** 基价规则项（与后端/API 同构，避免 grid 模块依赖 api 层）。 */
export type BaseRuleItem = {
  material: string
  spec: number
  length: string
  delta: number
}

/** 基价规格引用。 */
export type BaseRuleRef = {
  material: string
  spec: number
  length: string
}

/** 规则键：材质|规格|定尺（不含类别，与后端规则项键一致）。 */
export const ruleKeyOfRef = (ref: BaseRuleRef): string =>
  `${ref.material}|${ref.spec}|${ref.length}`

/**
 * 按「基价 + 加价」计算应自动填入的空格。
 *
 * <p>只填空格子（`isFilled` 为 false 且规则里配了该规格），不覆盖业务员手工价；
 * 结果价格必须为正数，否则跳过（负价没有业务含义）。</p>
 */
export function buildBasePriceFillPlan(args: {
  base: BaseRuleRef
  basePrice: number
  items: readonly BaseRuleItem[]
  specRows: readonly SpecRow[]
  isFilled: (rowKey: string) => boolean
}): { rowKey: string; value: number }[] {
  if (!(args.basePrice > 0)) return []
  const baseKey = ruleKeyOfRef(args.base)
  const deltas = new Map<string, number>()
  for (const item of args.items) {
    deltas.set(ruleKeyOfRef(item), item.delta)
  }
  const result: { rowKey: string; value: number }[] = []
  for (const specRow of args.specRows) {
    for (const length of specRow.lengths) {
      const ref: BaseRuleRef = {
        material: specRow.material,
        spec: specRow.spec,
        length,
      }
      const ruleKey = ruleKeyOfRef(ref)
      if (ruleKey === baseKey) continue
      const delta = deltas.get(ruleKey)
      if (delta === undefined) continue
      // 草稿键必须带类别（与后端条目键一致），规则键只按 材质|规格|定尺 匹配
      const rowKey = rowKeyOfCell(specRow, length)
      if (args.isFilled(rowKey)) continue
      const value = args.basePrice + delta
      if (!(value > 0)) continue
      result.push({ rowKey, value })
    }
  }
  return result
}

/** 异常价预警阈值（唯一口径：高于同行最低价或偏离同行中位价超过 10% 即提醒；0 元不触发区间预警）。 */
export const OUTLIER_DEVIATION_RATIO = 0.1
export const OUTLIER_MIN_TYPICAL_PRICE = 1000
export const OUTLIER_MAX_TYPICAL_PRICE = 15000

export type PriceOutlierWarning =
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
 * <p>两层兜底，纯预警不阻断保存：</p>
 * <ol>
 *   <li>常规单价区间防少敲/多敲一位数（如 328 或 32800，即 &lt; 1000 或 &gt; 15000；0 除外）；</li>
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
  if (
    price > 0 &&
    (price < OUTLIER_MIN_TYPICAL_PRICE || price > OUTLIER_MAX_TYPICAL_PRICE)
  ) {
    return { kind: 'range', price }
  }
  const validPeers = peerPrices
    .filter((item) => Number.isFinite(item) && item > 0)
    .sort((left, right) => left - right)
  if (validPeers.length === 0 || price <= 0) return null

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
