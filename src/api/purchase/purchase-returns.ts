import { saveBusinessModule } from '@/api/business/business-crud'
import { getModuleConfig } from '@/api/contracts/module-contracts'
import { apiGet } from '@/api/core/client'
import type {
  PurchaseReturn,
  PurchaseReturnCandidates,
  PurchaseReturnSaveRequest,
} from '@/shared/schemas/module-record'
import { purchaseReturnCandidatesSchema } from '@/shared/schemas/module-record'
import type { MainFlowEditorDraft } from '@/types/module-record'

/*
 * 采购退货的增删改审走统一 module 通道（`business-crud` + 页面配置里的 actions），
 * 与销售退货同构：这里只保留两条**专属**接口 ——
 *
 * - 来源候选（按已审核/已完成的采购入库单读取可退明细）；
 * - 从来源候选直接生成退货草稿（请求体字段与统一保存契约不同，需要显式映射）。
 *
 * 不要再加回 list/get/create/update/audit/saveAndAudit/updateStatus/delete 逐单据包装：
 * 它们是 `business-crud` 的转发，只会多一份需要同步维护的签名。
 */
const MODULE_KEY = 'purchase-return' as const

/**
 * 候选端点：从模块契约的 `path` 派生，避免同一路径在 `constants/endpoints.ts`
 * 与模块契约里各写一份（两处不一致时只有运行期才会暴露）。
 */
const PURCHASE_RETURN_CANDIDATES_PATH = `${getModuleConfig(MODULE_KEY).path}/candidates`

/**
 * 采购退货来源候选：按已审核/已完成的采购入库单读取可退明细。
 *
 * <p>后端逐个入库行算出 `inboundQuantity` / `returnedQuantity` /
 * `salesAllocatedQuantity` / `returnableQuantity` 与剩余可退吨位、金额；
 * 前端只展示，不重算可退口径。</p>
 */
export function getPurchaseReturnCandidates(
  purchaseInboundId: string,
  signal?: AbortSignal,
): Promise<PurchaseReturnCandidates> {
  return apiGet(
    PURCHASE_RETURN_CANDIDATES_PATH,
    purchaseReturnCandidatesSchema,
    {
      params: { purchaseInboundId },
      signal,
    },
  )
}

/**
 * 来源候选请求体 → 统一保存通道的编辑草稿。
 *
 * <p>明细行 `id` 统一给空串：来源入库明细 id 不是本单明细的持久化 id，直接透传会被当成
 * 「本单已有明细 id」写进请求；空串经 `toPersistedLineItemId` 判定为非持久化 id，
 * 序列化时被丢弃，语义就是新增行（与 `createSalesReturnFromSource` 同一口径）。</p>
 */
function toPurchaseReturnEditorDraft(
  payload: PurchaseReturnSaveRequest,
): MainFlowEditorDraft<typeof MODULE_KEY> {
  return {
    // 逐字段透传：草稿类型由同一份保存契约派生，字段类型对不上时 tsc 会报错。
    ...payload,
    status: payload.status ?? undefined,
    items: payload.items.map((item) => ({ ...item, id: '' })),
  }
}

/**
 * 从采购入库来源候选直接创建采购退货草稿；请求体已按来源契约组装，
 * 经由统一保存通道完成字段白名单与实体 ID 序列化。
 */
export function createPurchaseReturnFromSource(
  payload: PurchaseReturnSaveRequest,
  idempotencyKey?: string,
): Promise<PurchaseReturn> {
  return saveBusinessModule(
    MODULE_KEY,
    toPurchaseReturnEditorDraft(payload),
    idempotencyKey,
  )
}
