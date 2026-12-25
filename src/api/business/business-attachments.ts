import { z } from 'zod'
import type {
  AttachmentAccessUrlRecord,
  AttachmentBindingCountRecord,
  AttachmentDirectUploadPrepareRecord,
} from '@/api/business/business-types'
import { apiGet, apiPost, apiPut, downloadGet } from '@/api/core/client'
import { withIdempotencyKey } from '@/api/core/idempotency'
import { ENDPOINTS } from '@/constants/endpoints'
import { HTTP_STATUS } from '@/constants/http-status'
import { rawRecordSchema, responseEntityIdSchema } from '@/shared/schemas/api'

const optionalNullableString = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined)
const optionalNullableNumber = z
  .number()
  .nullish()
  .transform((value) => value ?? undefined)
const optionalNullableBoolean = z
  .boolean()
  .nullish()
  .transform((value) => value ?? undefined)

const attachmentRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  fileName: z.string(),
  originalFileName: optionalNullableString,
  contentType: optionalNullableString,
  fileSize: optionalNullableNumber,
  sourceType: optionalNullableString,
  uploader: optionalNullableString,
  uploadTime: optionalNullableString,
  previewSupported: optionalNullableBoolean,
  previewType: optionalNullableString,
  /** 非图片/PDF 附件（如 .xlsx/.docx/.zip）后端返回 previewUrl: null。 */
  previewUrl: optionalNullableString,
  downloadUrl: optionalNullableString,
  storageType: optionalNullableString,
  storageLabel: optionalNullableString,
})
/**
 * `POST /attachments` 的 201 响应（后端 `AttachmentUploadResponse`）。
 *
 * <p>调用方只依赖 `id`（随后据此绑定附件），其余展示字段按可选校验，
 * 避免服务端补齐/省略某个展示字段时把一次成功的上传判成契约失败。</p>
 */
const attachmentUploadResponseSchema = attachmentRecordSchema.extend({
  name: optionalNullableString,
  fileName: optionalNullableString,
})
const attachmentBindingSchema = z.object({
  moduleKey: z.string(),
  recordId: z.string(),
  attachments: z.array(attachmentRecordSchema),
})
const attachmentBindingResponseSchema = attachmentBindingSchema
const attachmentCountsResponseSchema = z.object({
  moduleKey: z.string(),
  counts: z.record(z.string(), z.number()),
})
const attachmentAccessResponseSchema = z.object({
  url: z.string().nullable().optional(),
  inline: z.boolean(),
  presigned: z.boolean(),
})
const directUploadPrepareResponseSchema = z.object({
  attachmentId: responseEntityIdSchema,
  token: z.string(),
  objectKey: z.string().optional(),
  storagePath: z.string().optional(),
  uploadUrl: z.url(),
  method: z.string().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  expiresAt: z.union([z.string(), z.number()]).optional(),
})

// 后端在 OSS 仅允许后端中转时返回 422（VALIDATION_ERROR），文案不固定，
// 因此回退判断以状态码/业务码为主，文案匹配仅作为无状态信息时的兜底。
const DIRECT_UPLOAD_UNSUPPORTED_BUSINESS_CODES = new Set([4000])
const DIRECT_UPLOAD_UNSUPPORTED_MESSAGE_PATTERNS = [
  '不支持直传',
  '仅允许后端中转',
  '仅允许服务端中转',
  'direct upload is not supported',
  'server proxy only',
] as const
// 附件上传的错误提示统一由调用方呈现；关闭全局拦截器提示，避免直传预检
// 失败与回退 multipart 失败时同一错误被多层 message.error 重复弹出。
const ATTACHMENT_UPLOAD_SUPPRESSED_ERROR_STATUSES: readonly number[] =
  Array.from({ length: 200 }, (_, index) => 400 + index)
const FORBIDDEN_UPLOAD_HEADERS = new Set(['host', 'content-length'])
const INTERNAL_ATTACHMENT_URL_PATTERN =
  /^\/api\/v2\.0\/attachments\/([^/?#]+)\/(preview|download|content)(?:\?([^#]*))?(?:#.*)?$/
type InternalAttachmentAction = 'preview' | 'download'

export interface AttachmentUploadOptions {
  onProgress?: (percent: number) => void
}

export async function uploadAttachment(
  file: File,
  moduleKey: string,
  sourceType = 'PAGE_UPLOAD',
  options: AttachmentUploadOptions = {},
) {
  try {
    const prepared = await prepareDirectUpload(file, moduleKey, sourceType)
    await putDirectUpload(file, prepared, options)
    reportUploadProgress(options, 100)
    return completeDirectUpload(
      prepared.attachmentId,
      prepared.token,
      moduleKey,
    )
  } catch (err) {
    if (!isDirectUploadUnsupported(err)) {
      throw err
    }
    const result = await uploadAttachmentMultipart(
      file,
      moduleKey,
      sourceType,
      options,
    )
    reportUploadProgress(options, 100)
    return result
  }
}

async function prepareDirectUpload(
  file: File,
  moduleKey: string,
  sourceType = 'PAGE_UPLOAD',
) {
  const sha256Hex = await calculateFileSha256Hex(file)

  return apiPost(
    ENDPOINTS.ATTACHMENT_UPLOAD_SESSIONS,
    directUploadPrepareResponseSchema,
    {
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      fileSize: file.size,
      sourceType,
      sha256Hex,
    },
    {
      ...withIdempotencyKey({ params: { moduleKey } }),
      suppressGlobalErrorStatuses: ATTACHMENT_UPLOAD_SUPPRESSED_ERROR_STATUSES,
    },
  )
}

async function completeDirectUpload(
  sessionId: string | number,
  token: string,
  moduleKey: string,
) {
  return apiPost(
    ENDPOINTS.ATTACHMENT_UPLOAD_SESSION_COMPLETIONS(sessionId),
    rawRecordSchema,
    {
      token,
    },
    {
      ...withIdempotencyKey({ params: { moduleKey } }),
      suppressGlobalErrorStatuses: ATTACHMENT_UPLOAD_SUPPRESSED_ERROR_STATUSES,
    },
  )
}

async function putDirectUpload(
  file: File,
  prepared: AttachmentDirectUploadPrepareRecord,
  options: AttachmentUploadOptions,
) {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(prepared.method || 'PUT', prepared.uploadUrl)
    const headers = normalizeDirectUploadHeaders(prepared.headers)
    for (const [key, value] of Object.entries(headers)) {
      xhr.setRequestHeader(key, value)
    }
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !event.total) {
        return
      }
      reportUploadProgress(
        options,
        Math.min(99, Math.round((event.loaded / event.total) * 100)),
      )
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
        return
      }
      reject(new Error(`S3 直传失败: ${xhr.status} ${xhr.statusText}`.trim()))
    }
    xhr.onerror = () => {
      reject(new Error('S3 直传失败'))
    }
    xhr.send(file)
  })
}

function uploadAttachmentMultipart(
  file: File,
  moduleKey: string,
  sourceType: string,
  options: AttachmentUploadOptions,
) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('moduleKey', moduleKey)
  formData.append('sourceType', sourceType)

  // 附件上传已资源化：POST /attachments 创建附件资源（201 + Location(/attachments/{id})），
  // 旧的 POST /attachments/upload 动作端点已删除，统一走资源创建端点。
  return apiPost(
    ENDPOINTS.ATTACHMENTS,
    attachmentUploadResponseSchema,
    formData,
    {
      ...withIdempotencyKey({
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (event) => {
          if (!event.total) {
            return
          }
          reportUploadProgress(
            options,
            Math.min(99, Math.round((event.loaded / event.total) * 100)),
          )
        },
      }),
      suppressGlobalErrorStatuses: ATTACHMENT_UPLOAD_SUPPRESSED_ERROR_STATUSES,
    },
  )
}

function reportUploadProgress(
  options: AttachmentUploadOptions,
  percent: number,
) {
  options.onProgress?.(Math.max(0, Math.min(100, Math.round(percent))))
}

function normalizeDirectUploadHeaders(headers?: Record<string, string>) {
  if (!headers) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(headers).filter(
      ([key]) => !FORBIDDEN_UPLOAD_HEADERS.has(key.toLowerCase()),
    ),
  )
}

async function calculateFileSha256Hex(file: File) {
  const buffer = await file.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(hashBuffer), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

function toFiniteErrorNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

function readErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') {
    return undefined
  }
  const source = err as {
    status?: unknown
    response?: { status?: unknown }
  }
  return (
    toFiniteErrorNumber(source.status) ??
    toFiniteErrorNumber(source.response?.status)
  )
}

function readErrorBusinessCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') {
    return undefined
  }
  const source = err as {
    code?: unknown
    response?: { data?: { code?: unknown } }
  }
  return (
    toFiniteErrorNumber(source.response?.data?.code) ??
    toFiniteErrorNumber(source.code)
  )
}

function collectErrorMessages(err: unknown): string {
  if (typeof err === 'string') {
    return err
  }
  if (!err || typeof err !== 'object') {
    return ''
  }
  const source = err as {
    message?: unknown
    response?: {
      data?: { message?: unknown; detail?: unknown; title?: unknown }
    }
  }
  const data = source.response?.data
  return [source.message, data?.message, data?.detail, data?.title]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
}

function isDirectUploadUnsupported(err: unknown) {
  if (readErrorStatus(err) === HTTP_STATUS.UNPROCESSABLE_ENTITY) {
    return true
  }

  const businessCode = readErrorBusinessCode(err)
  if (
    businessCode !== undefined &&
    DIRECT_UPLOAD_UNSUPPORTED_BUSINESS_CODES.has(businessCode)
  ) {
    return true
  }

  const message = collectErrorMessages(err)
  return DIRECT_UPLOAD_UNSUPPORTED_MESSAGE_PATTERNS.some((pattern) =>
    message.includes(pattern),
  )
}

export async function getAttachmentBindings(
  moduleKey: string,
  recordId: string | number,
) {
  return apiGet(
    ENDPOINTS.ATTACHMENTS_BINDINGS,
    attachmentBindingResponseSchema,
    {
      params: {
        moduleKey,
        recordId,
      },
    },
  )
}

export async function fetchAttachmentCounts(
  moduleKey: string,
  recordIds: Array<string | number>,
): Promise<AttachmentBindingCountRecord> {
  const normalizedRecordIds = normalizeRecordIds(recordIds)
  if (!normalizedRecordIds.length) {
    return { moduleKey, counts: {} }
  }

  return apiGet(
    ENDPOINTS.ATTACHMENTS_BINDING_COUNTS,
    attachmentCountsResponseSchema,
    {
      params: {
        moduleKey,
        recordIds: normalizedRecordIds.join(','),
      },
    },
  )
}

export async function resolveAttachmentAccessUrl(
  url: string,
  moduleKey: string,
  inline: boolean,
): Promise<AttachmentAccessUrlRecord> {
  const parsed = parseInternalAttachmentUrl(url)
  if (!parsed) {
    return {
      inline,
      presigned: true,
      url,
    }
  }

  const resolvedModuleKey = moduleKey.trim() || parsed.moduleKey
  const response = await apiGet(
    ENDPOINTS.ATTACHMENT_ACCESS_URL(parsed.id),
    attachmentAccessResponseSchema,
    {
      params: {
        accessKey: parsed.accessKey,
        inline,
        moduleKey: resolvedModuleKey,
      },
    },
  )
  return response
}

export async function getAttachmentBlob(url: string): Promise<Blob> {
  const parsed = parseInternalAttachmentUrl(url)
  if (!parsed) {
    return fetchExternalAttachmentBlob(url)
  }

  return downloadGet(ENDPOINTS.ATTACHMENT_CONTENT(parsed.id), {
    params: {
      accessKey: parsed.accessKey,
      moduleKey: parsed.moduleKey,
      disposition: parsed.action === 'preview' ? 'inline' : 'attachment',
    },
  })
}

export async function getPresignedAttachmentBlob(
  url: string,
  moduleKey: string,
  inline: boolean,
): Promise<Blob> {
  const access = await resolveAttachmentAccessUrl(url, moduleKey, inline)
  if (access.url) {
    return fetchExternalAttachmentBlob(access.url)
  }
  return getAttachmentBlob(url)
}

export async function updateAttachmentBindings(
  moduleKey: string,
  recordId: string | number,
  attachmentIds: Array<string | number>,
) {
  const normalizedAttachmentIds = attachmentIds.flatMap((item) => {
    const v = String(item).trim()
    return /^\d+$/.test(v) && v !== '0' ? [v] : []
  })

  return apiPut(
    ENDPOINTS.ATTACHMENTS_BINDINGS,
    attachmentBindingResponseSchema,
    {
      moduleKey,
      recordId: String(recordId).trim(),
      attachmentIds: normalizedAttachmentIds,
    },
    withIdempotencyKey(),
  )
}

function parseInternalAttachmentUrl(url: string) {
  const trimmed = url.trim()
  const match = INTERNAL_ATTACHMENT_URL_PATTERN.exec(trimmed)
  if (!match) {
    return null
  }

  const params = new URLSearchParams(match[3] || '')
  const segment = match[2]
  const action: InternalAttachmentAction =
    segment === 'content'
      ? params.get('disposition') === 'inline'
        ? 'preview'
        : 'download'
      : (segment as InternalAttachmentAction)
  return {
    action,
    accessKey: params.get('accessKey') || '',
    id: decodeURIComponent(match[1]),
    moduleKey: params.get('moduleKey') || '',
  }
}

async function fetchExternalAttachmentBlob(url: string) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(
      `附件读取失败: ${response.status} ${response.statusText}`.trim(),
    )
  }
  return response.blob()
}

function normalizeRecordIds(recordIds: Array<string | number>) {
  return [
    ...new Set(
      recordIds.flatMap((item) => {
        const v = String(item).trim()
        return /^\d+$/.test(v) && v !== '0' ? [v] : []
      }),
    ),
  ]
}
