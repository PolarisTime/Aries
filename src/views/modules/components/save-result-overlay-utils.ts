import type { TableColumnsType } from 'antd'
import type { TFunction } from 'i18next'
import { masterModuleEndpointContracts } from '@/api/contracts/module-contracts-master'
import {
  resolveStatusChangeActionLabelKey,
  type StatusChangeActionKind,
} from '@/module-system/adapter/module-adapter-actions'
import { readModuleRecordField } from '@/module-system/record/module-record-fields'
import type { ModulePageConfig } from '@/types/module-page'
import type { ModuleLineItem } from '@/types/module-record'
import type { SubmissionAction } from '@/views/modules/module-editor-workspace-support'

/**
 * SaveResultOverlay 的纯计算部分。
 *
 * <p>抽出原因：保存结果弹窗把「明细提取 → 只读列构建 → 标题文案选取」与三块
 * 渲染塞在同一个函数里，控制流复杂度远超 react-doctor 阈值
 * (no-high-complexity-react-function)。这些都是无 React 依赖的映射，
 * 搬成纯函数后组件只剩「按状态渲染哪一块」。</p>
 */

/**
 * 保存回执里的明细：后端回执的 items 可能是任意对象数组，
 * 逐项浅拷贝成 ModuleLineItem，非对象项直接丢弃（与改造前一致）。
 */
export function resolveSaveResultItems(record: object | null | undefined) {
  const rawItems = readModuleRecordField(record, 'items')
  return Array.isArray(rawItems)
    ? rawItems.flatMap((item) =>
        item && typeof item === 'object'
          ? [Object.fromEntries(Object.entries(item)) as ModuleLineItem]
          : [],
      )
    : []
}

/**
 * 只读明细列：由模块配置的保存结果摘要投影提供，组件不再维护模块字段白名单，
 * 与编辑器表格共用 formatCellValue 渲染。
 */
export function buildSaveResultItemColumns(
  config: ModulePageConfig,
  formatCellValue: (value: unknown, columnType?: string) => string,
): TableColumnsType<ModuleLineItem> {
  return (config.saveResultItemColumns ?? config.itemColumns ?? []).map(
    (column) => ({
      title: column.title,
      dataIndex: column.dataIndex,
      ellipsis: true,
      align: column.align || ('center' as const),
      render: (value: unknown) =>
        value == null || value === ''
          ? '-'
          : formatCellValue(value, column.type),
    }),
  )
}

/**
 * 是否为主数据模块（商品 / 商品类别 / 客户 / 供应商 / 项目 / 物流商 / 仓库 …）。
 *
 * <p>主数据**没有草稿与审核流程**：保存即生效，不存在"尚未提交审核"这个后续阶段。
 * 回执若套用单据文案（「已保存为草稿，尚未提交审核」），用户会以为保存没真正完成 ——
 * 这正是「选了经营品牌保存后像是没存上」的来源。判据取端点契约表：主数据模块在那里
 * 逐一登记，业务单据不在。</p>
 */
export function isMasterDataModuleKey(moduleKey: string): boolean {
  return Object.hasOwn(masterModuleEndpointContracts, moduleKey)
}

export interface SaveResultTitleInput {
  config: ModulePageConfig
  isConflict: boolean
  isSuccess: boolean
  t: TFunction
  /** 本次提交动作；缺省表示来源不明，退回通用成功文案。 */
  action?: SubmissionAction
  /**
   * 「保存并审核」这一类动作的具体种类（audit / confirm / approve）。
   * 与编辑器主按钮取词同源（同一 `resolveStatusChangeActionLabelKey`），
   * 因此回执标题里的动作词永远等于按钮上的动作词，不会各写一份。
   */
  auditActionKind?: StatusChangeActionKind
  /** 保存后的主单号，用于文案里点明「刚存的是哪一张」。 */
  documentNo?: string
  /** 主数据模块：没有草稿/审核流程，标题用「已保存」而不是「已保存为草稿」。 */
  isMasterData?: boolean
}

/**
 * 回执标题：按「本次动作 + 单据变成什么状态」区分，而不是三种动作共用一句「保存成功」。
 *
 * <p>草稿保存、保存并审核、核定并完成销售在回执里必须一眼可区分：用户要知道自己刚才只是存了
 * 草稿，还是已经提交了审核/确认。文案带上单号，避免连点多次后分不清是哪一张。</p>
 *
 * <p>「保存并审核」这一类的动作词不写死「审核」：它取决于该模块的审核目标状态
 * （`已确认` → 确认、`已核准` → 核准、其余 → 审核），因此复用编辑器主按钮的同一取词函数
 * `resolveStatusChangeActionLabelKey`。客户对账单等模块的按钮是「保存并确认」，
 * 回执若写死「提交审核」就与按钮自相矛盾。</p>
 */
export function resolveSaveResultTitle({
  config,
  isConflict,
  isSuccess,
  t,
  action,
  auditActionKind,
  documentNo,
  isMasterData,
}: SaveResultTitleInput) {
  if (isSuccess) {
    const params = { title: config.title, no: documentNo || '' }
    if (action === 'save-and-audit') {
      return t('modules.saveResult.savedAndAction', {
        ...params,
        action: t(
          resolveStatusChangeActionLabelKey(auditActionKind || 'audit'),
        ),
      })
    }
    if (action === 'save-and-complete') {
      // 交付核定特例：动作（确认核定）与结果状态（完成销售）都唯一，保留专用文案。
      return t('modules.saveResult.verifiedAndCompleted', params)
    }
    if (action === 'save') {
      return isMasterData
        ? t('modules.saveResult.saved', params)
        : t('modules.saveResult.savedAsDraft', params)
    }
    return t('modules.saveResult.pageSuccess', { title: config.title })
  }
  if (isConflict) {
    return t('modules.saveResult.conflict')
  }
  return t('modules.saveResult.error')
}

export interface SaveResultSubtitleInput {
  /** 本次提交动作；缺省表示来源不明，沿用通用文案。 */
  action?: SubmissionAction
  /** 「保存并审核」这类动作的具体种类，与主按钮取词同源。 */
  auditActionKind?: StatusChangeActionKind
  /** 通用回退文案（新增成功 / 编辑成功，或错误原文）。 */
  fallback: string
  isSuccess: boolean
  t: TFunction
  /** 主数据模块：没有「尚未提交审核」这一阶段，副标题退回通用成功文案。 */
  isMasterData?: boolean
}

/**
 * 回执副标题：说明「这次动作意味着什么」。
 *
 * <p>标题只回答「哪张单发生了什么」，副标题补上「单据接下来处于什么阶段」。
 * 三种动作若共用「新增成功 / 编辑成功」，用户在回执里仍然看不出草稿保存与提交审核的区别
 * （需求原话就是「按钮与文字都是一样的」）——所以这里按动作给三套文案。
 * 失败/冲突不套用，仍展示后端原文或通用失败文案。</p>
 */
export function resolveSaveResultSubtitle({
  action,
  auditActionKind,
  fallback,
  isSuccess,
  t,
  isMasterData,
}: SaveResultSubtitleInput): string {
  if (!isSuccess) {
    return fallback
  }
  if (action === 'save') {
    // 主数据保存即生效：没有"尚未提交审核"，退回「新增成功 / 编辑成功」。
    return isMasterData ? fallback : t('modules.saveResult.subtitleDraft')
  }
  if (action === 'save-and-audit') {
    return t('modules.saveResult.subtitleSavedAndAction', {
      action: t(resolveStatusChangeActionLabelKey(auditActionKind || 'audit')),
    })
  }
  if (action === 'save-and-complete') {
    return t('modules.saveResult.subtitleVerifiedAndCompleted')
  }
  return fallback
}

/** 回执操作区可出现的动作种类（顺序由 {@link resolveSaveResultActions} 决定）。 */
export type SaveResultActionKind =
  | 'upload-attachment'
  | 'next-module'
  | 'continue-edit'
  | 'create-another'
  | 'close'

/** 回执里「创建下一模块」的快捷入口：只有该模块存在明确的下一环时才注册。 */
export const NEXT_MODULE_PATHS: Record<
  string,
  { labelKey: string; path: string }
> = {
  'purchase-order': {
    labelKey: 'modules.nextModule.createPurchaseInbound',
    path: '/purchase-inbound',
  },
  'sales-order': {
    labelKey: 'modules.nextModule.createSalesOutbound',
    path: '/sales-outbound',
  },
}

export interface SaveResultActionsInput {
  action?: SubmissionAction
  canCreateAnother: boolean
  canUploadAttachment: boolean
  /** 新建项目后一步进入编辑态配置附属资源（如价格规定），不再强迫关闭后重新搜索。 */
  canContinueEdit?: boolean
  /** 当前模块配置了「下一模块」快捷入口。 */
  hasNextModule: boolean
  isSuccess: boolean
}

/**
 * 回执按钮集合：只给**该状态下合法**的下一步。
 *
 * <p>关键取舍：下游单据只能关联**已生效**的单据，因此草稿回执不给「创建下一模块」；
 * 草稿态也不提供任何审核类动作——草稿的下一步是回到编辑器补全后再次提交，而不是在回执上
 * 直接审核（审核入口仍在编辑器与列表工具栏，权限判定不变）。</p>
 */
export function resolveSaveResultActions({
  action,
  canCreateAnother,
  canUploadAttachment,
  canContinueEdit = false,
  hasNextModule,
  isSuccess,
}: SaveResultActionsInput): SaveResultActionKind[] {
  if (!isSuccess) {
    // 失败/冲突：只能返回编辑或重载最新，没有任何推进动作。
    return ['close']
  }

  const isEffective =
    action === 'save-and-audit' || action === 'save-and-complete'
  const actions: SaveResultActionKind[] = []
  if (canUploadAttachment) {
    actions.push('upload-attachment')
  }
  if (isEffective && hasNextModule) {
    actions.push('next-module')
  }
  if (canContinueEdit) {
    actions.push('continue-edit')
  }
  if (canCreateAnother) {
    actions.push('create-another')
  }
  actions.push('close')
  return actions
}
