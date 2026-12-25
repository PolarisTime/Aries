import type {
  SupplierPriceCellInput,
  SupplierPriceColumn,
  SupplierPriceGrid,
  SupplierPriceSpecRow,
} from '@/api/market/supplier-price-lists'
import {
  type SupplierBrandSpecItem,
  supplierBrandSpecKey,
} from '@/api/master/supplier-brand-specs'
import { canonicalCategory } from './core'

/** 一行 = 一个商品规格；键与后端条目键同构（类别|材质|规格|定尺）。 */
export type QuoteRow = SupplierPriceSpecRow

export const quoteRowKey = (row: QuoteRow): string =>
  `${row.category}|${row.material}|${row.spec}|${row.length}`

/**
 * 供应商下拉排序（唯一口径）：已有有效报价的供应商排在前面，未报价的排在后面，
 * 两组内部均保持主数据返回的原始相对顺序（稳定划分）。
 */
export function sortSuppliersByQuoted<T extends { value: string }>(
  suppliers: readonly T[],
  quotedSupplierIds: ReadonlySet<string>,
): T[] {
  if (quotedSupplierIds.size === 0 || suppliers.length <= 1) {
    return [...suppliers]
  }
  const quoted: T[] = []
  const unquoted: T[] = []
  for (const supplier of suppliers) {
    if (quotedSupplierIds.has(supplier.value)) {
      quoted.push(supplier)
    } else {
      unquoted.push(supplier)
    }
  }
  return [...quoted, ...unquoted]
}

/** 报价状态：正常在售（参与报单比价）。 */
export const PRICE_STATUS_NORMAL = 'NORMAL'

/** 报价状态：缺货（保留原价但不参与报单比价）。 */
export const PRICE_STATUS_OUT_OF_STOCK = 'OUT_OF_STOCK'

/** 规范化报价状态：空值一律按 NORMAL 处理（唯一口径）。 */
export function normalizePriceStatus(
  priceStatus: string | null | undefined,
): string {
  const trimmed = priceStatus?.trim()
  return trimmed ? trimmed : PRICE_STATUS_NORMAL
}

/** 该报价状态是否为缺货（唯一口径：UI 展示、同行比价过滤、异常价抑制共用）。 */
export function isPriceOutOfStock(
  priceStatus: string | null | undefined,
): boolean {
  return normalizePriceStatus(priceStatus) === PRICE_STATUS_OUT_OF_STOCK
}

/** 单格草稿补丁：支持只改状态、只改价或同时改价并恢复状态。 */
export type CellDraftPatch = {
  /** undefined = 沿用服务端价；number = 改为该价；null = 明确清空。 */
  price?: number | null
  /** undefined = 沿用服务端状态；string = 改为该状态（如 OUT_OF_STOCK / NORMAL）。 */
  priceStatus?: string
}

/**
 * 单格草稿值：
 * - `number | null`：只改价格（含显式清空），与历史 localStorage JSON 完全同构；
 * - {@link CellDraftPatch}：包含价格状态变更（可保留原价仅标缺货，也可改价并同步恢复 NORMAL）。
 */
export type BrandDraftEntry = number | null | CellDraftPatch

/**
 * 一个品牌列的草稿：`rowKey → 价格 / 价格+状态补丁`。
 *
 * <p>三种价格状态必须分开，否则「清空一个格子」会保存不了：</p>
 * <ul>
 *   <li>键存在且为数字（或补丁含数字 price）：本页改成这个价；</li>
 *   <li>键存在且为 <b>null</b>：本页明确清空（保存时该行省略，服务端整组替换即删除条目）；</li>
 *   <li>键不存在（或补丁未含 price）：价格未改动，沿用服务端值。</li>
 * </ul>
 *
 * <p>历史实现把「清空」做成删键，于是渲染时又回落到服务端价格 —— 界面上看不出、保存也清不掉。
 * 因此这里用显式 `null` 表达清空，并由 {@link buildColumnSavePlan} 负责落库。</p>
 */
export type BrandDraft = Record<string, BrandDraftEntry>

/** 判断一条草稿项是否为对象补丁。 */
export function isCellDraftPatch(
  entry: BrandDraftEntry | undefined,
): entry is CellDraftPatch {
  return typeof entry === 'object' && entry !== null
}

/** 比较两条草稿项是否等价（用于自动保存完成后只清已提交快照、保留并发新输入）。 */
export function draftEntryEquals(
  left: BrandDraftEntry | undefined,
  right: BrandDraftEntry | undefined,
): boolean {
  if (left === right) return true
  if (!isCellDraftPatch(left) || !isCellDraftPatch(right)) return false
  return left.price === right.price && left.priceStatus === right.priceStatus
}

/** 服务端某一格的报价与附加字段（状态/备注要原样带回去，见 buildColumnSavePlan）。 */
export type ServerCell = {
  price: number
  priceStatus?: string
  remark?: string
}

/** 一个品牌列的保存计划；`column === null` 表示该品牌下这家供应商还没有价格表，保存时先建列。 */
export type ColumnSavePlan = {
  brandName: string
  column: SupplierPriceColumn | null
  items: SupplierPriceCellInput[]
}

/** 当前应显示的价格：草稿优先（含清空），否则服务端，最后为 null（空格子）。 */
export function draftPrice(
  draft: BrandDraft | undefined,
  rowKey: string,
  serverPrice: number | undefined,
): number | null {
  if (draft && rowKey in draft) {
    const value = draft[rowKey]
    if (isCellDraftPatch(value)) {
      if ('price' in value) {
        return value.price === null || value.price === undefined
          ? null
          : value.price
      }
      return serverPrice === undefined ? null : serverPrice
    }
    return value === null || value === undefined ? null : value
  }
  return serverPrice === undefined ? null : serverPrice
}

/** 读取草稿里显式写入的价格状态；未在草稿中改状态时返回 undefined。 */
export function explicitDraftPriceStatus(
  draft: BrandDraft | undefined,
  rowKey: string,
): string | undefined {
  if (!draft || !(rowKey in draft)) return undefined
  const value = draft[rowKey]
  if (isCellDraftPatch(value)) return value.priceStatus
  return undefined
}

/** 当前应生效的价格状态：草稿优先，否则服务端；若草稿已显式清空价格则回落 NORMAL。 */
export function draftPriceStatus(
  draft: BrandDraft | undefined,
  rowKey: string,
  serverStatus: string | undefined,
): string {
  if (draft && rowKey in draft) {
    const value = draft[rowKey]
    if (value === null) return PRICE_STATUS_NORMAL
    if (isCellDraftPatch(value)) {
      if (value.price === null) return PRICE_STATUS_NORMAL
      if (value.priceStatus !== undefined) {
        return normalizePriceStatus(value.priceStatus)
      }
    }
  }
  return normalizePriceStatus(serverStatus)
}

/**
 * 写入一格补丁（价格与/或状态）。返回新草稿，不修改入参。
 *
 * <p>纯价格改动且无草稿态状态时继续写成紧凑的 `number | null`，保持草稿与历史结构同构；
 * 清空价格（`price: null`）时一并清除草稿态状态（服务端整列替换会删除该条目）。</p>
 */
export function setDraftCell(
  draft: BrandDraft | undefined,
  rowKey: string,
  patch: CellDraftPatch,
): BrandDraft {
  const existing = draft?.[rowKey]
  let price: number | null | undefined = isCellDraftPatch(existing)
    ? existing.price
    : existing
  let priceStatus: string | undefined = isCellDraftPatch(existing)
    ? existing.priceStatus
    : undefined

  if ('price' in patch) {
    price = patch.price
    if (price === null) {
      priceStatus = undefined
    }
  }
  if ('priceStatus' in patch && price !== null) {
    priceStatus = patch.priceStatus
  }

  if (priceStatus !== undefined) {
    const entry: CellDraftPatch = {
      ...(price !== undefined ? { price } : {}),
      priceStatus,
    }
    return { ...(draft ?? {}), [rowKey]: entry }
  }
  if (price !== undefined) {
    return { ...(draft ?? {}), [rowKey]: price }
  }
  const rest = { ...(draft ?? {}) }
  delete rest[rowKey]
  return rest
}

/** 写入一格（`null` = 清空）。返回新草稿，不修改入参；保留该格已草稿化的价格状态（清空除外）。 */
export function setDraftPrice(
  draft: BrandDraft | undefined,
  rowKey: string,
  price: number | null,
): BrandDraft {
  return setDraftCell(draft, rowKey, { price })
}

/** 写入一格的价格状态（不改价格）。返回新草稿，不修改入参。 */
export function setDraftPriceStatus(
  draft: BrandDraft | undefined,
  rowKey: string,
  priceStatus: string,
): BrandDraft {
  return setDraftCell(draft, rowKey, { priceStatus })
}

/** 该列有几处未保存改动。 */
export function draftCount(draft: BrandDraft | undefined): number {
  return draft ? Object.keys(draft).length : 0
}

/**
 * 从品牌网格里取出「该供应商这一列」的服务端数据：`rowKey → {price,status,remark}`。
 *
 * <p>网格行的 `prices` 是 `listId → 价格` 的稀疏表：缺少某列键 = 该供应商不报这个规格。
 * 这里只收敛本列，避免页面每格都做一次 `rows.find`（行数上百时会退化成 O(行²)）。</p>
 */
export function serverCellsOf(
  grid: SupplierPriceGrid | undefined,
  column: SupplierPriceColumn | null,
): Map<string, ServerCell> {
  const cells = new Map<string, ServerCell>()
  if (!column) return cells
  for (const row of grid?.rows ?? []) {
    const price = row.prices[column.listId]
    if (typeof price !== 'number') continue
    const priceStatus = row.priceStatuses[column.listId]
    const remark = row.remarks[column.listId]
    cells.set(quoteRowKey(row), {
      price,
      ...(priceStatus ? { priceStatus } : {}),
      ...(remark ? { remark } : {}),
    })
  }
  return cells
}

/** 一个品牌的列结构：材质 → 定尺 → 该定尺下这个品牌真实经营过的规格。 */
export type BrandCatalog = {
  /** 材质 → 定尺 → 规格集合 */
  materials: Map<string, Map<string, Set<number>>>
}

/** 一个类别（盘螺 / 直条）的完整目录：行是规格，列是「品牌 × 材质 × 定尺」。 */
export type CategoryCatalog = {
  category: string
  /** 表格行：该类别的全部规格（升序、去重） */
  specs: number[]
  /** 品牌 → 目录；只含该品牌在商品资料里**真实存在**的组合 */
  byBrand: Map<string, BrandCatalog>
}

/**
 * 从商品资料构建按品牌切分的报价目录 —— 报价表的行/列口径**唯一来源**。
 *
 * <p>商品资料的每条记录都带 `brand`，所以「某品牌经营哪些 材质 × 定尺 × 规格」是确切已知的。
 * 叠加 {@code brandSpecs}（`md_supplier_brand_spec`，供应商品牌规格白名单）时遵循单一口径：</p>
 * <ul>
 *   <li>某品牌在 {@code brandSpecs} 里**没有任何条目** = 未限定，沿用商品资料里该品牌全量组合；</li>
 *   <li>某品牌在 {@code brandSpecs} 里**有配置条目** = 只允许白名单内的 `(品牌, 类别, 材质, 规格, 定尺)`
 *       进入目录（其余格在界面标不可填，历史已存报价仍由 {@link buildColumnSavePlan} 保留）。</li>
 * </ul>
 */
export function buildBrandCatalog(
  rows: readonly QuoteRow[],
  brandSpecs?: readonly SupplierBrandSpecItem[],
): Map<string, CategoryCatalog> {
  const configuredBrands = new Set<string>()
  const allowedKeys = new Set<string>()
  for (const spec of brandSpecs ?? []) {
    const brandName = spec.brandName.trim()
    if (!brandName) continue
    configuredBrands.add(brandName)
    allowedKeys.add(
      supplierBrandSpecKey({
        brandName,
        category: canonicalCategory(spec.category.trim()),
        material: spec.material.trim(),
        spec: spec.spec,
        length: spec.length.trim(),
      }),
    )
  }

  const result = new Map<string, CategoryCatalog>()
  for (const row of rows) {
    const brand = (row.brand ?? '').trim()
    if (!brand) continue
    if (configuredBrands.has(brand)) {
      const key = supplierBrandSpecKey({
        brandName: brand,
        category: canonicalCategory(row.category.trim()),
        material: row.material.trim(),
        spec: row.spec,
        length: row.length.trim(),
      })
      if (!allowedKeys.has(key)) continue
    }
    let category = result.get(row.category)
    if (!category) {
      category = { category: row.category, specs: [], byBrand: new Map() }
      result.set(row.category, category)
    }
    let catalog = category.byBrand.get(brand)
    if (!catalog) {
      catalog = { materials: new Map() }
      category.byBrand.set(brand, catalog)
    }
    let lengths = catalog.materials.get(row.material)
    if (!lengths) {
      lengths = new Map()
      catalog.materials.set(row.material, lengths)
    }
    let specs = lengths.get(row.length)
    if (!specs) {
      specs = new Set()
      lengths.set(row.length, specs)
    }
    specs.add(row.spec)
  }
  for (const category of result.values()) {
    const specs = new Set<number>()
    for (const catalog of category.byBrand.values()) {
      for (const lengths of catalog.materials.values()) {
        for (const values of lengths.values()) {
          for (const spec of values) specs.add(spec)
        }
      }
    }
    category.specs = [...specs].sort((left, right) => left - right)
  }
  return result
}

/** 该品牌在该类别下是否经营这个组合（决定格子在不在、能不能填）。 */
export function catalogHas(
  category: CategoryCatalog | undefined,
  brand: string,
  material: string,
  spec: number,
  length: string,
): boolean {
  return (
    category?.byBrand
      .get(brand)
      ?.materials.get(material)
      ?.get(length)
      ?.has(spec) ?? false
  )
}

/**
 * 规格行去重（**含品牌**）。
 *
 * <p>报价表的行来源必须保留品牌：同一组「类别|材质|规格|定尺」在不同品牌下是不同商品，
 * 用 {@link quoteRowKey} 去重会把中天的 HRB400 12 和萍钢的 HRB400 12 合并成一条，
 * 目录里就会丢掉一个品牌。</p>
 */
export function mergeSpecRows(rows: readonly QuoteRow[]): QuoteRow[] {
  const seen = new Map<string, QuoteRow>()
  for (const row of rows) {
    const key = `${(row.brand ?? '').trim()}\u0000${quoteRowKey(row)}`
    if (!seen.has(key)) seen.set(key, row)
  }
  return [...seen.values()]
}

/**
 * 把保存条目键（`类别|材质|规格|定尺`）解析回行。
 *
 * <p>「商品资料里已经没有、但该列还存着价格」的历史行只能从 {@link ServerCell} 的键还原；
 * 规格口径与商品资料一致（正整数），解析不出来的键丢弃 —— 宁可少一条条目，也不造非法商品组合。</p>
 */
export function quoteRowFromKey(key: string): QuoteRow | null {
  const [category, material, specText, ...rest] = key.split('|')
  if (category === undefined || material === undefined) return null
  const spec = Number(specText)
  if (!Number.isInteger(spec) || spec <= 0) return null
  return { category, material, spec, length: rest.join('|') }
}

/**
 * 生成某一品牌列的保存计划；无改动返回 null。
 *
 * <p><b>条目集合 = 可见行 ∪ 服务端已有条目</b>（不是 `rows` 单侧）。保存接口是
 * `PUT .../items` 的**整列替换**：只提交 `rows` 会把「商品资料里已停用/删除、但该列还存着价格」
 * 的历史行从服务端删掉 —— 那是静默数据丢失。历史行只能从 {@link ServerCell} 的键还原成行。</p>
 *
 * <p>四条硬性规则：</p>
 * <ol>
 *   <li><b>只提交价格非空的条目</b>：服务端按整组替换处理，「清空」= 省略该行；</li>
 *   <li><b>原样带回状态与备注</b>：接口未在编辑器里暴露这两项，若不回传，服务端会把
 *       「无货/待定/搭配」重置成 NORMAL、备注清空 —— 那是静默数据丢失；</li>
 *   <li><b>历史行即使不在可见行里也必须提交</b>（见上）；</li>
 *   <li><b>新列且一个价都没有时不建列</b>：避免留下空价格表。</li>
 * </ol>
 */
export function buildColumnSavePlan(args: {
  brandName: string
  column: SupplierPriceColumn | null
  rows: readonly QuoteRow[]
  draft: BrandDraft | undefined
  serverCells: ReadonlyMap<string, ServerCell>
}): ColumnSavePlan | null {
  if (draftCount(args.draft) === 0) return null

  /*
   * 先按「可见行」定基调，再把服务端有、可见行没有的历史条目补进来。
   * 用 Map 而不是数组拼接：同一键只留一份（可见行与历史行重叠时以可见行为准，两者内容相同）。
   */
  const rowsByKey = new Map<string, QuoteRow>()
  for (const row of args.rows) rowsByKey.set(quoteRowKey(row), row)
  for (const key of args.serverCells.keys()) {
    if (rowsByKey.has(key)) continue
    const row = quoteRowFromKey(key)
    if (row) rowsByKey.set(key, row)
  }

  const draft = args.draft ?? {}
  const items: SupplierPriceCellInput[] = []
  for (const [key, row] of rowsByKey) {
    const server = args.serverCells.get(key)
    const price = draftPrice(draft, key, server?.price)
    if (price === null) continue
    const explicitStatus = explicitDraftPriceStatus(draft, key)
    const priceStatus = explicitStatus ?? server?.priceStatus
    items.push({
      category: row.category,
      material: row.material,
      spec: row.spec,
      length: row.length,
      price,
      ...(priceStatus ? { priceStatus } : {}),
      ...(server?.remark ? { remark: server.remark } : {}),
    })
  }

  if (!args.column && items.length === 0) return null
  return { brandName: args.brandName, column: args.column, items }
}
