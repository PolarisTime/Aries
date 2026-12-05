import { z } from 'zod'
import { apiGet, apiPost, downloadGet } from '@/api/core/client'
import { withIdempotencyKey } from '@/api/core/idempotency'
import { fetchGeneratedMasterDataCode } from '@/api/master/master-data-codes'
import { ENDPOINTS } from '@/constants/endpoints'
import { STATUS } from '@/constants/status-constants'
import {
  exactPageSchema,
  responseNonNegativeIntegerSchema,
} from '@/shared/schemas/api'
import type { EntityId } from '@/types/entity-id'
import { parseEntityId, parseOptionalEntityId } from '@/types/entity-id'
import type { ModuleRecord } from '@/types/module-page'
import { downloadBlob } from '@/utils/download'
import { logger } from '@/utils/logger'

const materialSearchRowSchema = z.looseObject({ id: z.unknown().optional() })

const materialSearchPageResponseSchema = exactPageSchema(
  materialSearchRowSchema,
)

const materialImportRowSchema = z.object({
  rowNumber: z.number(),
  materialCode: z.string().nullable(),
  brand: z.string().nullable(),
  material: z.string().nullable(),
  spec: z.string().nullable(),
  length: z.string().nullable(),
  outcome: z.enum(['CREATED', 'UPDATED', 'SKIPPED', 'FAILED']),
  reason: z.string().nullable(),
})

const materialImportResponseSchema = z.object({
  totalRows: z.number(),
  successCount: z.number(),
  createdCount: z.number(),
  updatedCount: z.number(),
  skippedCount: z.number(),
  failedCount: z.number(),
  /** 后端当前仅在历史记录中携带批次号；此处宽松兼容，缺失时优雅降级。 */
  importBatchNo: z.string().nullish(),
  failures: z.array(
    z.object({
      rowNumber: z.number(),
      materialCode: z.string().nullable(),
      reason: z.string(),
    }),
  ),
  rows: z.array(materialImportRowSchema),
})

export type MaterialImportResponse = z.infer<
  typeof materialImportResponseSchema
>
export type MaterialImportRowResult = z.infer<typeof materialImportRowSchema>
export type MaterialImportOutcome = MaterialImportRowResult['outcome']

export type MaterialSearchResponse = Omit<ModuleRecord, 'id'> & {
  id: EntityId
  materialCode?: string
  brand?: string
  category?: string
  material?: string
  spec?: string
  length?: string
  unit?: string
  quantityUnit?: string
  pieceWeightTon?: number
  piecesPerBundle?: number
  unitPrice?: number
  remark?: string
  materialType?: string
}

export type MaterialSearchPageResponse = {
  content: MaterialSearchResponse[]
  totalElements: number
  totalPages: number
  currentPage: number
  pageSize: number
  hasMore: boolean
}

type RawMaterialSearchResponse = Omit<MaterialSearchResponse, 'id'> & {
  id?: unknown
}

function normalizeMaterialSearchRows(
  rows: RawMaterialSearchResponse[],
): MaterialSearchResponse[] {
  return rows.map((row, index) => ({
    ...row,
    id: parseEntityId(row.id, `materials[${index}].id`),
  }))
}

export interface MaterialImportError {
  row: number
  field: string
  message: string
}

export interface MaterialImportResult {
  totalRows: number
  successCount: number
  createdCount: number
  updatedCount: number
  skippedCount: number
  failCount: number
  errors: MaterialImportError[]
  successRows?: unknown[]
}

/**
 * 单据/编辑器里的「选商品」搜索。
 *
 * <p>只返回**启用中**的商品：禁用商品不能再被新单据选中（历史单据里的名称快照不受影响）。
 * 商品资料主列表走通用分页接口，带自己的状态筛选，不经过这里。</p>
 */
export async function fetchMaterialSearch(
  keyword = '',
  limit = 200,
  materialType?: string,
  signal?: AbortSignal,
): Promise<MaterialSearchPageResponse> {
  const response = await apiGet(
    ENDPOINTS.MATERIALS,
    materialSearchPageResponseSchema,
    {
      params: {
        keyword,
        page: 0,
        // 后端 PageQuery 上限为 200，超出会返回 422
        size: Math.min(Math.max(limit, 1), 200),
        status: STATUS.NORMAL,
        ...(materialType ? { materialType } : {}),
      },
      ...(signal ? { signal } : {}),
    },
  )

  return {
    ...response,
    content: normalizeMaterialSearchRows(response.content),
  }
}

/** 商品选项分页拉全的页大小：与后端 PageQuery 上限保持一致。 */
const MATERIAL_OPTIONS_PAGE_SIZE = 200

/**
 * 商品选项分页拉全的最大页数。
 * 防御性上限：后端 `totalPages` 异常(如极端数据量、脏数据)时避免无限翻页拖垮前端。
 */
const MATERIAL_OPTIONS_MAX_PAGES = 50

/**
 * 分页拉取全部商品选项。
 * <p>
 * 商品下拉需要在本地做结构化/拼音过滤（如品牌“泸钢”用 “lg” 命中），
 * 只预加载首页 200 条会漏掉默认排序靠后的数据，因此按总页数拉全。
 */
export async function fetchAllMaterialOptions(
  materialType?: string,
  signal?: AbortSignal,
): Promise<MaterialSearchResponse[]> {
  const fetchPage = (page: number) =>
    apiGet(ENDPOINTS.MATERIALS, materialSearchPageResponseSchema, {
      params: {
        keyword: '',
        page,
        size: MATERIAL_OPTIONS_PAGE_SIZE,
        // 商品下拉与单据选商品同口径：只列启用商品
        status: STATUS.NORMAL,
        ...(materialType ? { materialType } : {}),
      },
      ...(signal ? { signal } : {}),
    })

  const firstPage = await fetchPage(0)
  const totalPages = Math.max(firstPage.totalPages, 1)
  const pagesToFetch = Math.min(totalPages, MATERIAL_OPTIONS_MAX_PAGES)
  if (totalPages > MATERIAL_OPTIONS_MAX_PAGES) {
    // 安全降级: 截断到上限并告警, 保证下拉可用而不是无限翻页
    logger.warn(
      `[materials] 商品选项共 ${totalPages} 页, 超过上限 ${MATERIAL_OPTIONS_MAX_PAGES} 页, 仅加载前 ${MATERIAL_OPTIONS_MAX_PAGES} 页`,
    )
  }
  const restPages = await Promise.all(
    Array.from({ length: pagesToFetch - 1 }, (_, index) =>
      fetchPage(index + 1),
    ),
  )
  return normalizeMaterialSearchRows(
    [firstPage, ...restPages].flatMap((page) => page.content),
  )
}

export async function downloadMaterialImportTemplate() {
  const blob = await downloadGet(ENDPOINTS.MATERIALS_TEMPLATE)
  downloadBlob(blob, '商品资料导入模板.xlsx')
}

export async function importMaterialFile(file: File) {
  const formData = new FormData()
  formData.append('file', file)
  if (file.name.toLowerCase().endsWith('.csv')) {
    formData.append('format', 'csv')
  }

  return apiPost(
    ENDPOINTS.MATERIAL_IMPORTS,
    materialImportResponseSchema,
    formData,
    withIdempotencyKey(),
  )
}

export interface MaterialFieldChange {
  field: string
  label?: string | null
  before?: string | null
  after?: string | null
}

export type MaterialImportPreviewOutcome =
  | 'CREATED'
  | 'UPDATED'
  | 'SKIPPED'
  | 'FAILED'

export interface MaterialImportPreviewRow {
  rowNumber: number
  materialCode: string | null
  brand: string | null
  material: string | null
  spec: string | null
  length: string | null
  outcome: MaterialImportPreviewOutcome
  materialId: EntityId | null
  changes: MaterialFieldChange[]
  reason: string | null
}

export interface MaterialImportPreviewResponse {
  totalRows: number
  createdCount: number
  updatedCount: number
  skippedCount: number
  failedCount: number
  rows: MaterialImportPreviewRow[]
}

export interface MaterialBatchRollbackResult {
  importBatchNo: string
  totalRows: number
  createdRolledBack: number
  updatedRestored: number
  missing: number
}

const materialFieldChangeSchema = z.looseObject({
  field: z.string(),
  label: z.string().nullish(),
  before: z.string().nullish(),
  after: z.string().nullish(),
})

const materialImportPreviewRowSchema = z.looseObject({
  rowNumber: z.number(),
  materialCode: z.string().nullish(),
  brand: z.string().nullish(),
  material: z.string().nullish(),
  spec: z.string().nullish(),
  length: z.string().nullish(),
  outcome: z.enum(['CREATED', 'UPDATED', 'SKIPPED', 'FAILED']),
  materialId: z.unknown().nullish(),
  changes: z.array(materialFieldChangeSchema).nullish(),
  reason: z.string().nullish(),
})

const materialImportPreviewResponseSchema = z.looseObject({
  totalRows: z.number(),
  createdCount: z.number(),
  updatedCount: z.number(),
  skippedCount: z.number(),
  failedCount: z.number(),
  rows: z.array(materialImportPreviewRowSchema),
})

const materialBatchRollbackResponseSchema = z.looseObject({
  importBatchNo: z.string(),
  // 后端字段为 totalRows；兼容旧文档/早期实现的 total 命名。
  totalRows: responseNonNegativeIntegerSchema.optional(),
  total: responseNonNegativeIntegerSchema.optional(),
  createdRolledBack: responseNonNegativeIntegerSchema,
  updatedRestored: responseNonNegativeIntegerSchema,
  missing: responseNonNegativeIntegerSchema,
})

function normalizeMaterialImportPreviewRow(
  row: z.infer<typeof materialImportPreviewRowSchema>,
  index: number,
): MaterialImportPreviewRow {
  return {
    rowNumber: row.rowNumber,
    materialCode: row.materialCode ?? null,
    brand: row.brand ?? null,
    material: row.material ?? null,
    spec: row.spec ?? null,
    length: row.length ?? null,
    outcome: row.outcome,
    materialId:
      row.materialId === null || row.materialId === undefined
        ? null
        : (parseOptionalEntityId(
            row.materialId,
            `materialImportPreviews[${index}].materialId`,
          ) ?? null),
    changes: (row.changes ?? []).map((change) => ({
      field: change.field,
      label: change.label ?? null,
      before: change.before ?? null,
      after: change.after ?? null,
    })),
    reason: row.reason ?? null,
  }
}

export async function previewMaterialImportFile(
  file: File,
): Promise<MaterialImportPreviewResponse> {
  const formData = new FormData()
  formData.append('file', file)
  if (file.name.toLowerCase().endsWith('.csv')) {
    formData.append('format', 'csv')
  }

  const response = await apiPost(
    ENDPOINTS.MATERIAL_IMPORT_PREVIEWS,
    materialImportPreviewResponseSchema,
    formData,
    withIdempotencyKey(),
  )

  return {
    ...response,
    rows: response.rows.map(normalizeMaterialImportPreviewRow),
  }
}

export async function rollbackMaterialImportBatch(
  importBatchNo: string,
): Promise<MaterialBatchRollbackResult> {
  const raw = await apiPost(
    ENDPOINTS.IMPORT_BATCH_ROLLBACKS(importBatchNo),
    materialBatchRollbackResponseSchema,
    undefined,
    withIdempotencyKey(),
  )

  return {
    importBatchNo: raw.importBatchNo,
    totalRows: raw.totalRows ?? raw.total ?? 0,
    createdRolledBack: raw.createdRolledBack,
    updatedRestored: raw.updatedRestored,
    missing: raw.missing,
  }
}

/** 单据费用下拉快捷新增返回的新主数据信息，用于回填当前费用行。 */
export interface CreatedExpenseMaterial {
  id: string
  name: string
  unit: string
}

/** 单据费用下拉快捷新增：静默创建附加费用类主数据。 */
export async function createExpenseMaterial(
  name: string,
): Promise<CreatedExpenseMaterial> {
  // 主数据编码必须由后端签发，否则会被 @NotBlank 与服务层签发校验拒绝。
  const materialCode = await fetchGeneratedMasterDataCode('material')
  const response = await apiPost(
    ENDPOINTS.MATERIALS,
    z.looseObject({ id: z.string() }),
    {
      materialCode,
      brand: '',
      material: name,
      category: '附加费用',
      spec: '',
      length: '',
      unit: '次',
      quantityUnit: '次',
      pieceWeightTon: 0,
      piecesPerBundle: 0,
      unitPrice: 0,
      remark: '单据录入快捷新增',
      materialType: '附加费用',
    },
    withIdempotencyKey(),
  )
  return { id: String(response.id), name, unit: '次' }
}
