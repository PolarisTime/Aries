/**
 * 页面级 per-module 行为表：列表页/提交流程中按模块 key 分叉的特殊逻辑
 * 全部收敛到这里，消费方只查表，不再书写 `moduleKey === 'xxx'` 字面量比较。
 * 键为 ModuleKey，值通过 `satisfies Partial<Record<ModuleKey, ...>>` 保证类型安全。
 */

import { completeSalesOrder } from '@/api/sales/document-flow-commands'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import type { ModuleKey } from '@/module-system/core/module-key'
import { isModuleKey } from '@/module-system/core/module-key'
import type { RuntimeFeatureConfig } from '@/types/runtime-config'

/**
 * 专用状态变更命令：命中 `status` 时先确认，再走 `execute` 命令接口，
 * 而不是通用的 updateBusinessModuleStatus。
 */
export interface ModuleStatusCommand {
  status: string
  confirmTitle: string
  confirmContent: string
  okText: string
  successMessage: string
  execute: (recordId: string) => Promise<unknown>
}

/** 交付核定特例：从 sourceStatus 的“保存并审核”切换为 targetStatus 命令流程。 */
export interface ModuleDeliveryVerification {
  sourceStatus: string
  targetStatus: string
}

export interface ModulePageBehavior {
  statusCommands?: Readonly<Record<string, ModuleStatusCommand>>
  deliveryVerification?: ModuleDeliveryVerification
  /** 保存前统计 0 单价明细并弹“待定价”确认（销售订单）。 */
  confirmsZeroPriceItems?: boolean
  /** 禁止手工新建（对账单类模块仅由系统生成）。 */
  disablesManualCreate?: boolean
  /** 仅称重视图的运行时特性开关。 */
  weightOnlyFeatureKey?: keyof RuntimeFeatureConfig
  /** 状态变更后需要连带刷新列表查询的关联模块。 */
  relatedRefreshModuleKeys?: readonly ModuleKey[]
  /** master options 刷新策略：project 需要同时失效衍生简称缓存。 */
  masterOptionRefreshMode?: 'project' | 'reload'
  /** 批量审核/反审核仅允许单选（采购入库）。 */
  limitsBulkAuditToSingleSelection?: boolean
  /** 新建草稿时自动填充默认结算主体（采购订单）。 */
  autoFillSettlementCompanyOnCreate?: boolean
}

const MODULE_PAGE_BEHAVIORS = {
  'sales-order': {
    deliveryVerification: {
      sourceStatus: DOCUMENT_STATUS.DELIVERY_VERIFICATION,
      targetStatus: DOCUMENT_STATUS.SALES_COMPLETED,
    },
    confirmsZeroPriceItems: true,
    statusCommands: {
      [DOCUMENT_STATUS.SALES_COMPLETED]: {
        status: DOCUMENT_STATUS.SALES_COMPLETED,
        confirmTitle: '确认完成销售',
        confirmContent:
          '完成销售后将按最终交付结果进入结算，请确认销售出库和实际重量已经核定。',
        okText: '完成销售',
        successMessage: '完成销售成功',
        execute: (recordId: string) => completeSalesOrder(recordId),
      },
    },
  },
  'purchase-inbound': {
    weightOnlyFeatureKey: 'weightOnlyPurchaseInbound',
    relatedRefreshModuleKeys: ['purchase-order'],
    limitsBulkAuditToSingleSelection: true,
  },
  /*
   * 采购退货审核/反审核会同时改变三处口径：
   * ① 来源入库单的可退量与来源采购订单的 `actualWeightTon`（purchase-inbound / purchase-order）；
   * ② 供应商预付池与应收应付（由 receipt 列表与财务总览读取）。
   * 库存余额/流水与财务总览不是 ModuleKey（不在 MODULE_KEYS 内），无法登记在这里，
   * 由对应视图自身的查询失效策略处理。
   */
  'purchase-return': {
    relatedRefreshModuleKeys: ['purchase-inbound', 'purchase-order', 'receipt'],
  },
  /*
   * 反向失效：收款单是上游「采购退货」的退款来源。
   *
   * <p>审核/反审一张 `PURCHASE_RETURN_REFUND` 收款单会改变对应退货单的
   * `refundedAmount / unrefundedAmount / refundStatus`（后端
   * `PurchaseReturnRefundSummaryQuery` 汇总已审退款）。若这里不登记，
   * 采购退货列表只能靠 `staleTime` 过期 + 重新挂载兜底 —— 用户刚审完退款单切回退货列表，
   * 看到的仍是旧的「未退款」状态。</p>
   *
   * <p><b>有意的粗粒度</b>：当前 behavior 机制只能按模块 key 整体失效，无法按 `receiptPurpose`
   * 条件化，所以**审核任何收款单都会连带失效采购退货列表**（含与退货无关的
   * `CUSTOMER_STATEMENT_SETTLEMENT` 等）。代价是一次多余的列表 refetch，换掉的是一次状态不一致。
   * 若要精确化，需要在 refresh 机制里支持谓词（例如按记录字段决定是否失效），
   * 那是机制层改动，不在此处逐个模块打补丁。</p>
   */
  receipt: {
    relatedRefreshModuleKeys: ['purchase-return'],
  },
  'purchase-order': {
    autoFillSettlementCompanyOnCreate: true,
  },
  'sales-outbound': {
    weightOnlyFeatureKey: 'weightOnlySalesOutbound',
  },
  project: {
    masterOptionRefreshMode: 'project',
  },
  'customer-statement': {
    disablesManualCreate: true,
  },
  'freight-statement': {
    disablesManualCreate: true,
  },
} satisfies Partial<Record<ModuleKey, ModulePageBehavior>>

/** 未知模块 key（不在 MODULE_KEYS 内）回退为 undefined，消费方按默认行为处理。 */
export function getModulePageBehavior(
  moduleKey: string,
): ModulePageBehavior | undefined {
  if (!isModuleKey(moduleKey)) return undefined
  return (
    MODULE_PAGE_BEHAVIORS as Partial<Record<ModuleKey, ModulePageBehavior>>
  )[moduleKey]
}

export function getModuleStatusCommand(
  moduleKey: string,
  status: string,
): ModuleStatusCommand | undefined {
  return getModulePageBehavior(moduleKey)?.statusCommands?.[status]
}

export function getModuleDeliveryVerification(
  moduleKey: string,
): ModuleDeliveryVerification | undefined {
  return getModulePageBehavior(moduleKey)?.deliveryVerification
}

/** 当前状态是否命中该模块的交付核定特例；未配置特例的模块恒为 false。 */
export function isDeliveryVerificationStatus(
  moduleKey: string,
  status: string,
): boolean {
  const deliveryVerification = getModuleDeliveryVerification(moduleKey)
  if (!deliveryVerification) return false
  return status === deliveryVerification.sourceStatus
}

/** 批量审核/反审核是否仅允许单选；未配置的模块允许多选。 */
export function limitsBulkAuditToSingleSelection(moduleKey: string): boolean {
  return (
    getModulePageBehavior(moduleKey)?.limitsBulkAuditToSingleSelection === true
  )
}

/** 新建草稿时是否自动填充默认结算主体。 */
export function shouldAutoFillSettlementCompanyOnCreate(
  moduleKey: string,
): boolean {
  return (
    getModulePageBehavior(moduleKey)?.autoFillSettlementCompanyOnCreate === true
  )
}
