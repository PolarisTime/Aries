import { z } from 'zod'
import { apiGet, apiPost } from '@/api/core/client'
import { withIdempotencyKey } from '@/api/core/idempotency'
import { ENDPOINTS } from '@/constants/endpoints'

export const materialPriceMatchSchema = z.looseObject({
  materialId: z.union([z.string(), z.number()]).nullable().optional(),
  materialCode: z.string().nullable().optional(),
  brand: z.string().nullable(),
  material: z.string().nullable(),
  category: z.string().nullable(),
  spec: z.string().nullable(),
  length: z.string().nullable(),
  status: z.string(),
  factory: z.string().nullable().optional(),
  matchedSpec: z.string().nullable().optional(),
  singleSpecPrice: z.boolean().optional(),
  basePrice: z.union([z.number(), z.string()]).nullable(),
  price: z.union([z.number(), z.string()]).nullable(),
  priceType: z.string().nullable().optional(),
  changeVal: z.string().nullable().optional(),
  remark: z.string().nullable().optional(),
  quoteDate: z.string(),
  period: z.string(),
})

export type MaterialPriceMatch = z.infer<typeof materialPriceMatchSchema>

const PAGE_SIZE = 200

/**
 * 拉取商品行情匹配结果(自动翻页)。
 * 后端已按品牌别名/品名映射/规格区间/长度加价完成匹配, 返回每条商品的 basePrice。
 */
export type MaterialPriceMatchOptions = {
  /** 数据源: MYSTEEL(默认)/STEELX。 */
  source?: 'MYSTEEL' | 'STEELX'
  /** 西本地区(城市中文名)。 */
  region?: string
}

export async function fetchMaterialPriceMatches(
  quoteDate: string,
  period?: string,
  options: MaterialPriceMatchOptions = {},
  signal?: AbortSignal,
): Promise<MaterialPriceMatch[]> {
  const all: MaterialPriceMatch[] = []
  for (let page = 0; page <= 50; page += 1) {
    const rows = await apiGet(
      ENDPOINTS.MATERIAL_PRICE_MATCHES,
      z.array(materialPriceMatchSchema),
      {
        params: {
          ...(quoteDate ? { quoteDate } : {}),
          ...(period ? { period } : {}),
          source: options.source,
          region: options.region,
          page,
          size: PAGE_SIZE,
        },
        signal,
      },
    )
    all.push(...rows)
    if (rows.length < PAGE_SIZE) break
  }
  return all
}

export const marketReconciliationSchema = z.looseObject({
  quoteDate: z.string().nullable().optional(),
  period: z.string().nullable().optional(),
  source: z.string(),
  market: z.string(),
  totalQuotes: z.number(),
  totalMaterials: z.number(),
  matchedMaterials: z.number(),
  unmatchedMaterials: z.number(),
  quoteOptions: z.object({
    factories: z.array(z.string()),
    breeds: z.array(z.string()),
    materials: z.array(z.string()),
    specs: z.array(z.string()),
  }),
  systemOptions: z.object({
    brands: z.array(z.string()),
    categories: z.array(z.string()),
    materials: z.array(z.string()),
    lengths: z.array(z.string()),
  }),
  unmatchedQuoteValues: z.array(
    z.object({
      dimension: z.string(),
      quoteValue: z.string(),
      quoteCount: z.number(),
      sampleFactory: z.string().nullable().optional(),
      sampleBreed: z.string().nullable().optional(),
      sampleMaterial: z.string().nullable().optional(),
      sampleSpec: z.string().nullable().optional(),
    }),
  ),
  unmatchedMaterialItems: z.array(
    z.object({
      materialCode: z.string().nullable().optional(),
      brand: z.string().nullable().optional(),
      category: z.string().nullable().optional(),
      material: z.string().nullable().optional(),
      spec: z.string().nullable().optional(),
      length: z.string().nullable().optional(),
      reason: z.string(),
    }),
  ),
})

export type MarketReconciliation = z.infer<typeof marketReconciliationSchema>

/**
 * 拉取网价差异对账数据：用于「值映射」双侧下拉候选与未命中/新名称发现。
 */
export async function fetchMarketReconciliation(
  options: {
    quoteDate?: string
    period?: string
    source?: 'MYSTEEL' | 'STEELX'
    region?: string
  } = {},
  signal?: AbortSignal,
): Promise<MarketReconciliation> {
  return apiGet(
    ENDPOINTS.MATERIAL_PRICE_MATCH_RECONCILIATION,
    marketReconciliationSchema,
    {
      params: {
        ...(options.quoteDate ? { quoteDate: options.quoteDate } : {}),
        ...(options.period ? { period: options.period } : {}),
        source: options.source ?? 'MYSTEEL',
        ...(options.region ? { region: options.region } : {}),
      },
      signal,
    },
  )
}

const steelQuoteCalendarSchema = z.array(
  z.looseObject({
    quoteDate: z.string(),
    periods: z.array(z.string()),
    periodRows: z.record(z.string(), z.number()).optional(),
    /**
     * 该日站点未发布行情(休市/节假日): 由后端在同步/补数判定后落库, 前端无法自行推算 ——
     * 法定节假日与调休并不服从「周六周日无行情」的直觉。
     */
    closed: z.boolean().optional(),
    /**
     * 该日是否交易日; 来自后端年度交易日例外日历(法定节假日/调休上班)。为空表示无例外记录,
     * 前端退回「周末即休市」的兜底规则。调休上班的周六日靠这个字段才不会被误判成休市。
     */
    tradingDay: z.boolean().nullish(),
  }),
)

export type SteelQuoteCalendarItem = z.infer<
  typeof steelQuoteCalendarSchema
>[number]

/** 行情数据源(Mysteel/西本)。 */
export type MarketQuoteSource = 'MYSTEEL' | 'STEELX'

/** 行情日历: 指定区间内有行情的日期与可用时段(含休市日标记); 可按数据源/地区过滤。 */
export function fetchSteelQuoteCalendars(
  from: string,
  to: string,
  signal?: AbortSignal,
  source?: MarketQuoteSource,
  region?: string,
): Promise<SteelQuoteCalendarItem[]> {
  return apiGet(ENDPOINTS.STEEL_QUOTE_CALENDARS, steelQuoteCalendarSchema, {
    params: { from, to, source, region },
    signal,
  })
}

const pageSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.looseObject({
    content: z.array(item),
    totalElements: z.union([z.number(), z.string()]),
    totalPages: z.number(),
    currentPage: z.number(),
    pageSize: z.number(),
    hasMore: z.boolean(),
  })

/** 同步记录(文章)。 */
export const steelQuoteSyncRecordSchema = z.looseObject({
  articleId: z.union([z.string(), z.number()]).nullable().optional(),
  articleUrl: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  articleDate: z.string(),
  articleTime: z.string().nullable().optional(),
  period: z.string().nullable().optional(),
  rowCount: z.number().nullable().optional(),
  market: z.string().nullable().optional(),
  fetchedAt: z.string().nullable().optional(),
})
export type SteelQuoteSyncRecord = z.infer<typeof steelQuoteSyncRecordSchema>

export const steelQuoteSyncResponseSchema = z.looseObject({
  articleId: z.union([z.string(), z.number()]).nullable().optional(),
  articleUrl: z.string().nullable().optional(),
  articleDate: z.string(),
  articleTime: z.string().nullable().optional(),
  period: z.string(),
  periods: z.array(z.string()).optional(),
  rowCount: z.number(),
  created: z.boolean(),
})
export type SteelQuoteSyncResult = z.infer<typeof steelQuoteSyncResponseSchema>

/** 行情明细。 */
export const steelQuoteSchema = z.looseObject({
  id: z.union([z.string(), z.number()]).nullable().optional(),
  market: z.string().nullable().optional(),
  quoteDate: z.string(),
  period: z.string().nullable().optional(),
  breed: z.string().nullable().optional(),
  spec: z.string().nullable().optional(),
  material: z.string().nullable().optional(),
  factory: z.string().nullable().optional(),
  price: z.union([z.number(), z.string()]).nullable().optional(),
  changeVal: z.string().nullable().optional(),
  remark: z.string().nullable().optional(),
})
export type SteelQuote = z.infer<typeof steelQuoteSchema>

/** 手动触发后端行情同步; periods 为空表示同步当天全部时段; 传 articleUrl 时按单篇链接直接导入。 */
export function syncSteelQuotes(
  date?: string,
  periods?: string[],
  options: {
    source?: MarketQuoteSource
    region?: string
    articleUrl?: string
  } = {},
): Promise<SteelQuoteSyncResult> {
  const body: {
    date?: string
    periods?: string[]
    source?: MarketQuoteSource
    region?: string
    articleUrl?: string
  } = {}
  const trimmedUrl = options.articleUrl?.trim()
  if (trimmedUrl) {
    body.articleUrl = trimmedUrl
  } else {
    if (date) body.date = date
    if (periods && periods.length > 0) body.periods = periods
  }
  if (options.source) body.source = options.source
  if (options.region) body.region = options.region
  return apiPost(
    ENDPOINTS.STEEL_QUOTE_SYNCS,
    steelQuoteSyncResponseSchema,
    body,
    withIdempotencyKey(),
  )
}

/** 行情明细分页。 */
export async function fetchSteelQuotes(
  params: {
    quoteDate?: string
    period?: string
    breed?: string
    spec?: string
    material?: string
    factory?: string
    change?: string
    sortBy?: string
    direction?: string
    page?: number
    size?: number
    source?: MarketQuoteSource
    region?: string
  },
  signal?: AbortSignal,
): Promise<{ rows: SteelQuote[]; total: number }> {
  const res = await apiGet(
    ENDPOINTS.STEEL_QUOTES,
    pageSchema(steelQuoteSchema),
    {
      params,
      signal,
    },
  )
  return { rows: res.content, total: Number(res.totalElements) }
}

const steelQuoteBackfillResponseSchema = z.looseObject({
  from: z.string(),
  to: z.string(),
  days: z.number(),
  accepted: z.boolean(),
})
export type SteelQuoteBackfillResult = z.infer<
  typeof steelQuoteBackfillResponseSchema
>

/** 触发区间补数(后台异步执行)。 */
export function backfillSteelQuotes(
  days: number,
  options: { source?: MarketQuoteSource; region?: string } = {},
): Promise<SteelQuoteBackfillResult> {
  return apiPost(
    ENDPOINTS.STEEL_QUOTE_BACKFILLS,
    steelQuoteBackfillResponseSchema,
    { days, source: options.source, region: options.region },
    withIdempotencyKey(),
  )
}

const steelQuoteBackfillStatusSchema = z.looseObject({
  running: z.boolean(),
  from: z.string().nullable().optional(),
  to: z.string().nullable().optional(),
  startedAt: z.string().nullable().optional(),
  finishedAt: z.string().nullable().optional(),
  syncedDays: z.number(),
  /** 跳过天数(站点该日未发布行情: 休市/节假日)。 */
  skippedDays: z.number().optional(),
  failedDays: z.number(),
  totalRows: z.number(),
  /** 跳过的日期明细(便于核对是休市日还是漏数)。 */
  skippedDates: z.array(z.string()).optional(),
  failures: z
    .array(z.looseObject({ date: z.string(), message: z.string() }))
    .optional(),
})
export type SteelQuoteBackfillStatus = z.infer<
  typeof steelQuoteBackfillStatusSchema
>

/** 当前/最近一次补数任务状态。 */
export function fetchBackfillStatus(
  signal?: AbortSignal,
): Promise<SteelQuoteBackfillStatus> {
  return apiGet(
    `${ENDPOINTS.STEEL_QUOTE_BACKFILLS}/current`,
    steelQuoteBackfillStatusSchema,
    { signal },
  )
}
