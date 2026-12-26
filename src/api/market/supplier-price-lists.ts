import { z } from 'zod'
import { apiGet, apiPost, apiPut } from '@/api/core/client'
import {
  withIdempotencyKey,
  withIdempotencyKeySuppressingGlobalErrors,
} from '@/api/core/idempotency'
import { ENDPOINTS } from '@/constants/endpoints'
import { STATUS } from '@/constants/status-constants'
import type { EntityId } from '@/types/entity-id'

/**
 * 供应商价格表（比价一手价）客户端。
 *
 * <p>业务形态：**一个品牌一张表，规格做行、供应商做列**，格子里是该供应商对该规格的报价。
 * 存储侧是「(品牌, 供应商) 一条表头 + 该供应商的规格条目」，前端只关心网格。</p>
 *
 * <p>价格用 `number | null`：`null` 表示**不报价**，与 0 元严格区分（0 元是真实价格）。
 * 提交时省略 `null` 的格子，服务端据此删除条目 —— 这是"清空一个格子的价"能真正落库的前提。</p>
 */

/** 一列 = 一家供应商在这张品牌表里的价格表头。 */
export type SupplierPriceColumn = {
  listId: EntityId
  supplierId: EntityId
  supplierName: string
  quotedOn: string | null
  updatedAt: string | null
  warehouse: string | null
  /** 乐观锁版本号：保存该列格子时必须回传，冲突后端返回 409。 */
  version: number
}

/** 一行 = 一个商品规格；`prices` 缺少某列键表示该供应商不报这个规格。 */
export type SupplierPriceRow = {
  category: string
  material: string
  spec: number
  length: string
  prices: Record<string, number>
  priceStatuses: Record<string, string>
  remarks: Record<string, string>
}

export type SupplierPriceGrid = {
  brandName: string
  columns: SupplierPriceColumn[]
  rows: SupplierPriceRow[]
}

/** 提交给保存接口的单个格子（仅 `priceStatus === 'OUT_OF_STOCK'` 时允许 `price: null` 表示无价缺货）。 */
export type SupplierPriceCellInput = {
  category: string
  material: string
  spec: number
  length: string
  price: number | null
  priceStatus?: string
  remark?: string
}

const numberLike = z.union([z.number(), z.string()])

const columnSchema = z.looseObject({
  listId: z.unknown(),
  supplierId: z.unknown(),
  supplierName: z.string().nullish(),
  quotedOn: z.string().nullish(),
  updatedAt: z.string().nullish(),
  warehouse: z.string().nullish(),
  version: numberLike.nullish(),
})

const rowSchema = z.looseObject({
  category: z.string().nullish(),
  material: z.string().nullish(),
  spec: numberLike.nullish(),
  length: z.string().nullish(),
  prices: z.record(z.string(), numberLike.nullish()).nullish(),
  priceStatuses: z.record(z.string(), z.string().nullish()).nullish(),
  remarks: z.record(z.string(), z.string().nullish()).nullish(),
})

const gridSchema = z.looseObject({
  brandName: z.string().nullish(),
  columns: z.array(columnSchema).nullish(),
  rows: z.array(rowSchema).nullish(),
})

const tiedSupplierSchema = z.looseObject({
  supplierId: z.unknown(),
  supplierName: z.string().nullish(),
  shortName: z.string().nullish(),
  priceListId: z.unknown(),
  updatedAt: z.string().nullish(),
  priceStatus: z.string().nullish(),
  remark: z.string().nullish(),
})

const lowestQuoteSchema = z.looseObject({
  brandName: z.string().nullish(),
  category: z.string().nullish(),
  material: z.string().nullish(),
  spec: numberLike.nullish(),
  length: z.string().nullish(),
  price: numberLike.nullish(),
  priceListId: z.unknown().optional(),
  supplierId: z.unknown().optional(),
  supplierName: z.string().nullish(),
  /* 供应商简称（主数据 md_supplier.short_name）：报单比价「简称」列优先展示它。 */
  supplierShortName: z.string().nullish(),
  /* 该现货价最后一次修改时间：报单比价界面要显示「取到的现货价修改时间」。 */
  updatedAt: z.string().nullish(),
  /* 主胜出供应商的报价状态（NORMAL / PENDING / BUNDLED / NEGOTIABLE）。 */
  priceStatus: z.string().nullish(),
  /* 主胜出供应商的报价备注。 */
  remark: z.string().nullish(),
  /* 并列最低价的全部供应商（按更新时间降序，首项即主胜出者）。 */
  tiedSuppliers: z.array(tiedSupplierSchema).nullish(),
})

/** 已有有效报价的供应商摘要（用于供应商报价表下拉优先排序与有价图标展示）。 */
export type QuotedSupplierSummary = {
  supplierId: EntityId
  quotedItemCount: number
}

const quotedSupplierSchema = z.looseObject({
  supplierId: z.string(),
  quotedItemCount: numberLike.nullish(),
})

/** 并列最低价的单个供应商明细（所有雪花 ID 保持十进制字符串）。 */
export type TiedSupplier = {
  supplierId: EntityId
  supplierName: string
  shortName: string | null
  priceListId: EntityId
  updatedAt: string | null
  priceStatus: string
  remark: string | null
}

/** 批量最低价的一行：报单比价按 (品牌, 商品) 直接落到格子上。 */
export type BrandLowestQuote = {
  brandName: string
  category: string
  material: string
  spec: number
  length: string
  price: number
  priceListId: EntityId
  supplierId: EntityId
  supplierName: string
  /** 供应商简称；主数据未维护时缺省，展示端回退全称。 */
  supplierShortName?: string
  /** 该现货价最后一次修改时间（ISO 8601）；历史数据可能缺省。 */
  updatedAt?: string
  /** 主胜出供应商的报价状态（如 NORMAL / PENDING / BUNDLED / NEGOTIABLE）。 */
  priceStatus?: string
  /** 主胜出供应商的报价备注。 */
  remark?: string | null
  /** 并列最低价的全部供应商（按更新时间降序，首项为主胜出者）。 */
  tiedSuppliers?: TiedSupplier[]
}

/**
 * 规范化供应商价格表定尺（唯一口径）：
 * `盘螺` 不分定尺，空串 / 空白 / `null` / `undefined` / `'-'` 一律归一为 `'-'`，
 * 避免商品资料留空与模板 `'-'` 失配导致盘螺整列被锁成不可填「—」。
 */
export function normalizeSupplierPriceLength(
  category: string | null | undefined,
  length: string | null | undefined,
): string {
  const trimmed = (length ?? '').trim()
  if ((category ?? '').trim() === '盘螺') {
    return !trimmed || trimmed === '-' ? '-' : trimmed
  }
  return trimmed
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const toId = (value: unknown): EntityId =>
  value === null || value === undefined ? '' : String(value)

export async function fetchSupplierPriceGrid(
  brandName: string,
  signal?: AbortSignal,
): Promise<SupplierPriceGrid> {
  const payload = await apiGet(
    `${ENDPOINTS.SUPPLIER_PRICE_LISTS}/grid`,
    gridSchema,
    { params: { brandName }, ...(signal ? { signal } : {}) },
  )
  const rowsByKey = new Map<string, SupplierPriceRow>()
  for (const row of payload.rows ?? []) {
    const category = (row.category ?? '').trim()
    const material = (row.material ?? '').trim()
    const spec = toNumber(row.spec) ?? 0
    const length = normalizeSupplierPriceLength(category, row.length)
    const prices: Record<string, number> = {}
    for (const [key, value] of Object.entries(row.prices ?? {})) {
      const price = toNumber(value)
      if (price !== null) prices[key] = price
    }
    const priceStatuses: Record<string, string> = {}
    for (const [key, value] of Object.entries(row.priceStatuses ?? {})) {
      if (typeof value === 'string' && value.trim()) {
        priceStatuses[key] = value
      }
    }
    const remarks: Record<string, string> = {}
    for (const [key, value] of Object.entries(row.remarks ?? {})) {
      if (typeof value === 'string' && value) {
        remarks[key] = value
      }
    }
    const key = `${category}|${material}|${spec}|${length}`
    const existing = rowsByKey.get(key)
    if (existing) {
      Object.assign(existing.prices, prices)
      Object.assign(existing.priceStatuses, priceStatuses)
      Object.assign(existing.remarks, remarks)
    } else {
      rowsByKey.set(key, {
        category,
        material,
        spec,
        length,
        prices,
        priceStatuses,
        remarks,
      })
    }
  }
  return {
    brandName: payload.brandName ?? brandName,
    columns: (payload.columns ?? []).map((column) => ({
      listId: toId(column.listId),
      supplierId: toId(column.supplierId),
      supplierName: column.supplierName ?? '',
      quotedOn: column.quotedOn ?? null,
      updatedAt: column.updatedAt ?? null,
      warehouse: column.warehouse ?? null,
      version: toNumber(column.version) ?? 0,
    })),
    rows: [...rowsByKey.values()],
  }
}

/** 增加一列：某品牌下接入一家供应商。 */
export async function addSupplierPriceColumn(input: {
  brandName: string
  supplierId: EntityId
  quotedOn?: string
  warehouse?: string
}): Promise<SupplierPriceColumn> {
  // 写操作必须带幂等键：后端 V2SupplierPriceListController 类级 @IdempotencyRequired
  const payload = await apiPost(
    ENDPOINTS.SUPPLIER_PRICE_LISTS,
    columnSchema,
    input,
    withIdempotencyKey(),
  )
  return {
    listId: toId(payload.listId),
    supplierId: toId(payload.supplierId),
    supplierName: payload.supplierName ?? '',
    quotedOn: payload.quotedOn ?? null,
    updatedAt: payload.updatedAt ?? null,
    warehouse: payload.warehouse ?? null,
    version: toNumber(payload.version) ?? 0,
  }
}

/** 保存某一列的全部格子（整组替换；`expectedVersion` 冲突时后端返回 409）。 */
export async function saveSupplierPriceColumnItems(
  listId: EntityId,
  expectedVersion: number,
  items: SupplierPriceCellInput[],
  options?: { suppressGlobalErrorToast?: boolean },
): Promise<SupplierPriceColumn> {
  const normalizedItems = items.map((item) => ({
    ...item,
    length: normalizeSupplierPriceLength(item.category, item.length),
  }))
  const payload = await apiPut(
    `${ENDPOINTS.SUPPLIER_PRICE_LISTS}/${listId}/items`,
    columnSchema,
    { expectedVersion, items: normalizedItems },
    options?.suppressGlobalErrorToast
      ? withIdempotencyKeySuppressingGlobalErrors()
      : withIdempotencyKey(),
  )
  return {
    listId: toId(payload.listId),
    supplierId: toId(payload.supplierId),
    supplierName: payload.supplierName ?? '',
    quotedOn: payload.quotedOn ?? null,
    updatedAt: payload.updatedAt ?? null,
    warehouse: payload.warehouse ?? null,
    version: toNumber(payload.version) ?? 0,
  }
}

/** 批量最低价：按 (品牌, 商品) 各取最低的一家，供报单比价一次填满整张表。 */
export async function fetchLowestBrandQuotes(
  brandName?: string,
  signal?: AbortSignal,
): Promise<BrandLowestQuote[]> {
  const payload = await apiGet(
    `${ENDPOINTS.SUPPLIER_PRICE_LISTS}/lowest-quotes`,
    z.array(lowestQuoteSchema),
    {
      ...(brandName ? { params: { brandName } } : {}),
      ...(signal ? { signal } : {}),
    },
  )
  const quotes: BrandLowestQuote[] = []
  for (const row of payload) {
    const price = toNumber(row.price)
    const spec = toNumber(row.spec)
    // 价格缺失 / <= 0 或规格缺失的行不参与报单比价最低价，直接跳过
    if (price === null || price <= 0 || spec === null) continue
    const category = (row.category ?? '').trim()
    const tiedSuppliers: TiedSupplier[] | undefined = row.tiedSuppliers
      ? row.tiedSuppliers
          .map((item) => ({
            supplierId: toId(item.supplierId),
            supplierName: item.supplierName ?? '',
            shortName: item.shortName?.trim() ? item.shortName.trim() : null,
            priceListId: toId(item.priceListId),
            updatedAt: item.updatedAt ?? null,
            priceStatus: item.priceStatus?.trim() || 'NORMAL',
            remark: item.remark?.trim() ? item.remark : null,
          }))
          .filter((item) => Boolean(item.supplierId || item.supplierName))
      : undefined
    quotes.push({
      brandName: row.brandName ?? '',
      category,
      material: (row.material ?? '').trim(),
      spec,
      length: normalizeSupplierPriceLength(category, row.length),
      price,
      priceListId: toId(row.priceListId),
      supplierId: toId(row.supplierId),
      supplierName: row.supplierName ?? '',
      ...(row.supplierShortName
        ? { supplierShortName: row.supplierShortName }
        : {}),
      ...(row.updatedAt ? { updatedAt: row.updatedAt } : {}),
      ...(row.priceStatus?.trim()
        ? { priceStatus: row.priceStatus.trim() }
        : {}),
      ...(row.remark?.trim() ? { remark: row.remark } : {}),
      ...(tiedSuppliers && tiedSuppliers.length > 0 ? { tiedSuppliers } : {}),
    })
  }
  return quotes
}

/**
 * 查询当前已有有效报价（至少一条非空单价条目）的供应商清单。
 *
 * <p>作为供应商报价表下拉「有价格的先显示 + 图标标识」的唯一后端口径，
 * 避免前端逐品牌发 N+1 网格请求。</p>
 */
export async function fetchQuotedSuppliers(
  signal?: AbortSignal,
  options?: { suppressGlobalErrorToast?: boolean },
): Promise<QuotedSupplierSummary[]> {
  const payload = await apiGet(
    `${ENDPOINTS.SUPPLIER_PRICE_LISTS}/quoted-suppliers`,
    z.array(quotedSupplierSchema),
    {
      ...(signal ? { signal } : {}),
      ...(options?.suppressGlobalErrorToast
        ? { suppressGlobalErrorToast: true }
        : {}),
    },
  )
  const result: QuotedSupplierSummary[] = []
  for (const row of payload) {
    const supplierId = row.supplierId.trim()
    const quotedItemCount = toNumber(row.quotedItemCount) ?? 0
    if (!supplierId || quotedItemCount <= 0) continue
    result.push({ supplierId, quotedItemCount })
  }
  return result
}

/**
 * 商品规格行（「规格列满」的数据来源：商品资料全量规格）。
 *
 * <p>{@code brand} 是商品资料自己的品牌字段 —— 有了它，报价表才能只给某个品牌列出它
 * **真实经营**的「材质 × 定尺 × 规格」，而不是把所有品牌的组合并成一张全量表。</p>
 */
export type SupplierPriceSpecRow = {
  /** 商品资料的品牌；历史价格表行来自后端时可能没有该字段。 */
  brand?: string
  category: string
  material: string
  spec: number
  length: string
}

const specRowSchema = z.looseObject({
  brand: z.string().nullish(),
  category: z.string().nullish(),
  material: z.string().nullish(),
  spec: numberLike.nullish(),
  length: z.string().nullish(),
})

const specPageSchema = z.looseObject({
  content: z.array(specRowSchema).nullish(),
})

/**
 * 拉取商品资料里的全部规格，作为品牌价格表的行。
 *
 * <p>「规格列满」的含义就是：表里把所有规格都列出来，供应商报了哪个就填哪个 —— 因此行不能只
 * 取"已有报价"的那些。</p>
 *
 * <p>这是报价表**唯一**的行来源：历史价格表只用来往回填价格，不建行。所以 `status=正常` 是硬条件 ——
 * 商品被停用后它的旧报价不再出现在表里；那些历史价格仍随保存整列提交而保留
 * （见 `buildColumnSavePlan` 的「可见行 ∪ 服务端条目」）。</p>
 *
 * <p><b>页大小必须 ≤ 200</b>：后端分页校验是「size 必须在 1 到 200 之间」，超过直接 422；
 * 用 500 时整个查询失败，页面会显示"没有可录入的规格"（实测踩过）。这里按 200/页翻页，
 * 最多 50 页（1 万行）兜底，避免数据异常时无限翻页。</p>
 */
export async function fetchSpecRows(
  signal?: AbortSignal,
): Promise<SupplierPriceSpecRow[]> {
  const rows: SupplierPriceSpecRow[] = []
  const size = 200
  for (let page = 0; page < 50; page += 1) {
    const payload = await apiGet(ENDPOINTS.MATERIALS, specPageSchema, {
      // 行只取「正常」商品：停用商品的旧报价不再出现在表里（保存仍会原样带上，见 buildColumnSavePlan）
      params: { keyword: '', page, size, status: STATUS.NORMAL },
      ...(signal ? { signal } : {}),
    })
    const content = payload.content ?? []
    for (const row of content) {
      const spec = toNumber(row.spec)
      // 规格必须是正整数（后端条目表 spec 是 integer）；杂费类等无规格的行不参与价格表
      if (spec === null || !Number.isInteger(spec) || spec <= 0) continue
      const category = (row.category ?? '').trim()
      rows.push({
        brand: (row.brand ?? '').trim(),
        category,
        material: (row.material ?? '').trim(),
        spec,
        length: normalizeSupplierPriceLength(category, row.length),
      })
    }
    if (content.length < size) break
  }
  return rows
}
