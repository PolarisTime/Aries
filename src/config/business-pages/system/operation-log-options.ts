import i18next from 'i18next'
import type { SearchParams } from '@/types/api-raw'
import { asString } from '@/utils/type-narrowing'

const operationLogActionOptions = [
  {
    label: i18next.t('modules.pages.operationLogOptions.create'),
    value: '新增',
  },
  { label: i18next.t('modules.pages.operationLogOptions.edit'), value: '编辑' },
  {
    label: i18next.t('modules.pages.operationLogOptions.delete'),
    value: '删除',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.audit'),
    value: '审核',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.reverseAudit'),
    value: '反审核',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.statusChange'),
    value: '状态变更',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.completePurchase'),
    value: '完成采购',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.completeSales'),
    value: '完成销售',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.deliveryVerification'),
    value: '交付核定',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.returnToAudited'),
    value: '退回已审核',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.export'),
    value: '导出',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.print'),
    value: '打印',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.login'),
    value: '登录',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.loginFailed'),
    value: '登录失败',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.logout'),
    value: '退出登录',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.changePassword'),
    value: '修改密码',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.execute'),
    value: '执行',
  },
  { label: i18next.t('modules.pages.operationLogOptions.save'), value: '保存' },
  {
    label: i18next.t('modules.pages.operationLogOptions.saveAndAudit'),
    value: '保存并审核',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.saveAndConfirm'),
    value: '保存并确认',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.uploadJson'),
    value: '上传 JSON',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.exportBackup'),
    value: '导出备份',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.importBackup'),
    value: '导入备份',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.uploadAttachment'),
    value: '上传附件',
  },
  {
    label: i18next.t(
      'modules.pages.operationLogOptions.generateAttachmentUploadUrl',
    ),
    value: '生成附件直传地址',
  },
  {
    label: i18next.t(
      'modules.pages.operationLogOptions.completeAttachmentDirectUpload',
    ),
    value: '完成附件直传',
  },
  {
    label: i18next.t(
      'modules.pages.operationLogOptions.exportAttachmentRecoveryManifest',
    ),
    value: '导出附件恢复清单',
  },
  {
    label: i18next.t(
      'modules.pages.operationLogOptions.createAttachmentUploadSession',
    ),
    value: '创建附件直传会话',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.import'),
    value: '导入',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.manualSync'),
    value: '手动同步',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.saveQuotes'),
    value: '保存报价',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.addQuoteItem'),
    value: '新增商品行',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.editQuoteItem'),
    value: '编辑商品行',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.deleteQuoteItem'),
    value: '删除商品行',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.reorderItems'),
    value: '调整行序',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.toggleHrb400eFallback'),
    value: '切换代取开关',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.replaceContent'),
    value: '替换内容',
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.resetPassword'),
    value: '重置密码',
  },
]

const operationLogActionOptionsByModule: Record<
  string,
  ReadonlyArray<{ label: string; value: string }>
> = {
  身份认证: [
    {
      label: i18next.t('modules.pages.operationLogOptions.login'),
      value: '登录',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.loginFailed'),
      value: '登录失败',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.logout'),
      value: '退出登录',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.changePassword'),
      value: '修改密码',
    },
  ],
  个人账号: [
    {
      label: i18next.t('modules.pages.operationLogOptions.edit'),
      value: '编辑',
    },
  ],
  用户账号: [
    {
      label: i18next.t('modules.pages.operationLogOptions.create'),
      value: '新增',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.edit'),
      value: '编辑',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.delete'),
      value: '删除',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.statusChange'),
      value: '状态变更',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.resetPassword'),
      value: '重置密码',
    },
  ],
  数据库管理: [
    {
      label: i18next.t('modules.pages.operationLogOptions.exportBackup'),
      value: '导出备份',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.importBackup'),
      value: '导入备份',
    },
  ],
  结算主体: [
    {
      label: i18next.t('modules.pages.operationLogOptions.save'),
      value: '保存',
    },
  ],
  打印模板: [
    {
      label: i18next.t('modules.pages.operationLogOptions.create'),
      value: '新增',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.edit'),
      value: '编辑',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.replaceContent'),
      value: '替换内容',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.delete'),
      value: '删除',
    },
  ],
  附件管理: [
    {
      label: i18next.t('modules.pages.operationLogOptions.uploadAttachment'),
      value: '上传附件',
    },
    {
      label: i18next.t(
        'modules.pages.operationLogOptions.createAttachmentUploadSession',
      ),
      value: '创建附件直传会话',
    },
    {
      label: i18next.t(
        'modules.pages.operationLogOptions.generateAttachmentUploadUrl',
      ),
      value: '生成附件直传地址',
    },
    {
      label: i18next.t(
        'modules.pages.operationLogOptions.completeAttachmentDirectUpload',
      ),
      value: '完成附件直传',
    },
    {
      label: i18next.t(
        'modules.pages.operationLogOptions.exportAttachmentRecoveryManifest',
      ),
      value: '导出附件恢复清单',
    },
  ],
  报单比价: [
    {
      label: i18next.t('modules.pages.operationLogOptions.create'),
      value: '新增',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.edit'),
      value: '编辑',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.delete'),
      value: '删除',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.addQuoteItem'),
      value: '新增商品行',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.editQuoteItem'),
      value: '编辑商品行',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.deleteQuoteItem'),
      value: '删除商品行',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.reorderItems'),
      value: '调整行序',
    },
  ],
  比价项目配置: [
    {
      label: i18next.t('modules.pages.operationLogOptions.save'),
      value: '保存',
    },
    {
      label: i18next.t(
        'modules.pages.operationLogOptions.toggleHrb400eFallback',
      ),
      value: '切换代取开关',
    },
  ],
  供应商价格表: [
    {
      label: i18next.t('modules.pages.operationLogOptions.create'),
      value: '新增',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.saveQuotes'),
      value: '保存报价',
    },
    {
      label: i18next.t('modules.pages.operationLogOptions.delete'),
      value: '删除',
    },
  ],
  钢材行情同步: [
    {
      label: i18next.t('modules.pages.operationLogOptions.manualSync'),
      value: '手动同步',
    },
  ],
  商品资料导入: [
    {
      label: i18next.t('modules.pages.operationLogOptions.import'),
      value: '导入',
    },
  ],
}

export const operationLogModuleOptions = [
  {
    label: i18next.t('modules.pages.operationLogOptions.common'),
    options: [
      {
        label: i18next.t('modules.pages.operationLogOptions.authentication'),
        value: '身份认证',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.currentAccount'),
        value: '个人账号',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.userAccount'),
        value: '用户账号',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.database'),
        value: '数据库管理',
      },
    ],
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.system'),
    options: [
      {
        label: i18next.t('modules.pages.operationLogOptions.companyInfo'),
        value: '结算主体',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.printTemplates'),
        value: '打印模板',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.operationLog'),
        value: '操作日志',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.printModule'),
        value: '打印',
      },
      {
        label: i18next.t(
          'modules.pages.operationLogOptions.attachmentManagement',
        ),
        value: '附件管理',
      },
    ],
  },
  {
    label: i18next.t('modules.pages.operationLogOptions.business'),
    options: [
      {
        label: i18next.t('modules.pages.operationLogOptions.materials'),
        value: '商品资料',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.materialImport'),
        value: '商品资料导入',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.supplier'),
        value: '供应商',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.customer'),
        value: '客户',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.carrier'),
        value: '物流商',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.warehouse'),
        value: '仓库',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.priceCompare'),
        value: '报单比价',
      },
      {
        label: i18next.t(
          'modules.pages.operationLogOptions.quoteProjectConfig',
        ),
        value: '比价项目配置',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.supplierPriceList'),
        value: '供应商价格表',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.steelQuoteSync'),
        value: '钢材行情同步',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.purchaseOrder'),
        value: '采购订单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.purchaseInbound'),
        value: '采购入库',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.purchaseReturn'),
        value: '采购退货单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.salesOrder'),
        value: '销售订单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.salesOutbound'),
        value: '销售出库',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.salesReturn'),
        value: '销售退货单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.freightBill'),
        value: '物流单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.customerStatement'),
        value: '客户对账单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.freightStatement'),
        value: '物流对账单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.receipt'),
        value: '收款单',
      },
      {
        label: i18next.t('modules.pages.operationLogOptions.payment'),
        value: '付款单',
      },
    ],
  },
]

export function resolveOperationLogActionOptions(filters: SearchParams) {
  const moduleName = asString(filters.moduleName).trim()
  return [
    ...(operationLogActionOptionsByModule[moduleName] ||
      operationLogActionOptions),
  ]
}
