import i18next from 'i18next'
import { createElement } from 'react'
import { RECEIPT_PURCHASE_RETURN_REFUND } from '@/config/business-pages/operations/purchase-return-rules'
import { isPurchaseReturnModuleEnabled } from '@/config/page-registry-operations'
import { withDeletedDocumentStatus } from '@/constants/module-options'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import {
  getCustomerProjectOptions,
  getSettlementAccountOptions,
  getSettlementCompanyOptions,
} from '@/module-system/core/module-option-resolvers'
import type { ModulePageConfig } from '@/types/module-page'
import { asString } from '@/utils/type-narrowing'
import { PurchaseReturnRefundSourceField } from '@/views/modules/components/PurchaseReturnRefundSourceField'
import { ReceiptAllocationField } from '@/views/modules/components/ReceiptAllocationField'
import { BILL_STATUS_LABEL } from '../shared/filter-labels'
import { SETTLEMENT_COMPANY_LABEL } from '../shared/settlement-company'
import { statusMap } from '../shared/shared'
import {
  buildReceiptOverview,
  getReceiptCounterpartyOptions,
} from './finance-page-rules'

/**
 * 收款用途枚举 → 中文文案。
 *
 * <p>唯一展示出口：详情表头（`detailFields`）只认「同 dataIndex 列的 render」，
 * 列表默认隐藏列、详情字段与**表单用途下拉的选项**全部从这份映射派生，
 * 不另写一份用途文案（否则下拉与详情迟早漂移）。取值与后端
 * `ReceiptPurposes` 的常量一一对应（`PURCHASE_RETURN_REFUND` 为采购退货退款），
 * 未知值原样回退（历史脏值不显示空白）。</p>
 */
const RECEIPT_PURPOSE_LABEL_KEYS: Record<string, string> = {
  CUSTOMER_STATEMENT_SETTLEMENT:
    'financeDetail.purposeCustomerStatementSettlement',
  SUPPLIER_PREPAYMENT_REFUND: 'financeDetail.purposeSupplierPrepaymentRefund',
  SUPPLIER_OTHER_RECEIPT: 'financeDetail.purposeSupplierOtherReceipt',
  [RECEIPT_PURCHASE_RETURN_REFUND]: 'financeDetail.purposePurchaseReturnRefund',
}

/**
 * 客户结算收款（新建收款单的默认用途），与 `module-behavior-editor.ts` 里
 * `receipt.defaultDraftValues` 的取值保持同一口径。
 */
const RECEIPT_PURPOSE_CUSTOMER_STATEMENT_SETTLEMENT =
  'CUSTOMER_STATEMENT_SETTLEMENT'

/**
 * 收款用途下拉选项：**从 {@link RECEIPT_PURPOSE_LABEL_KEYS} 派生**，
 * 保证下拉文案与列表/详情展示文案是同一份映射。
 */
const RECEIPT_PURPOSE_OPTIONS = Object.entries(RECEIPT_PURPOSE_LABEL_KEYS)
  .filter(
    ([value]) =>
      value !== RECEIPT_PURCHASE_RETURN_REFUND ||
      isPurchaseReturnModuleEnabled(),
  )
  .map(([value, labelKey]) => ({ label: i18next.t(labelKey), value }))

function renderReceiptPurpose(value: unknown) {
  const purpose = asString(value)
  if (!purpose) {
    return '-'
  }
  const labelKey = RECEIPT_PURPOSE_LABEL_KEYS[purpose]
  return labelKey ? i18next.t(labelKey) : purpose
}

export const receiptsPageConfig: ModulePageConfig = {
  key: 'receipt',
  title: i18next.t('modules.pages.receipt.receipt'),
  kicker: 'Finance',
  description: i18next.t('modules.pages.receipt.receiptDesc'),
  primaryNoKey: 'receiptNo',
  actions: [
    {
      key: 'create_receipt',
      label: i18next.t('modules.pages.receipt.createReceipt'),
      type: 'primary',
    },
  ],
  filters: [
    {
      key: 'keyword',
      label: i18next.t('modules.filter.documentOrCounterparty'),
      type: 'input',
    },
    {
      key: 'status',
      label: BILL_STATUS_LABEL,
      type: 'select',
      options: withDeletedDocumentStatus([
        {
          label: i18next.t('modules.pages.receipt.draft'),
          value: DOCUMENT_STATUS.DRAFT,
        },
        {
          label: i18next.t('modules.filter.auditStatus'),
          value: DOCUMENT_STATUS.AUDITED,
        },
      ]),
    },
    {
      key: 'settlementCompanyId',
      label: SETTLEMENT_COMPANY_LABEL,
      type: 'select',
      options: getSettlementCompanyOptions,
    },
    {
      key: 'receiptDate',
      label: i18next.t('modules.pages.receipt.receiptDate'),
      type: 'dateRange',
      row: 2,
    },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.receipt.receiptNo'),
      dataIndex: 'receiptNo',
      width: 170,
    },
    {
      title: i18next.t('modules.filter.counterpartyType'),
      dataIndex: 'counterpartyType',
      width: 100,
    },
    {
      title: i18next.t('modules.filter.counterpartyCode'),
      dataIndex: 'counterpartyCode',
      width: 130,
    },
    {
      title: i18next.t('modules.filter.counterparty'),
      dataIndex: 'counterpartyName',
      width: 180,
    },
    {
      /*
       * 默认隐藏的「收款用途」列：本身是详情表头的展示口径来源
       * （`detailFields` 复用同 dataIndex 列的 render，见 renderReceiptPurpose）。
       * 已在 defaultHiddenColumnKeys 声明，列表默认外观不变。
       */
      title: i18next.t('modules.pages.receipt.receiptPurpose'),
      dataIndex: 'receiptPurpose',
      width: 160,
      render: renderReceiptPurpose,
    },
    {
      title: SETTLEMENT_COMPANY_LABEL,
      dataIndex: 'settlementCompanyName',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.receipt.receiptDate'),
      dataIndex: 'receiptDate',
      width: 120,
      type: 'date',
    },
    {
      title: i18next.t('modules.pages.receipt.receiptMethod'),
      dataIndex: 'payType',
      width: 120,
    },
    {
      title: i18next.t('modules.pages.receipt.amount'),
      dataIndex: 'amount',
      width: 120,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.pages.receipt.status'),
      dataIndex: 'status',
      width: 110,
      type: 'status',
      align: 'center',
    },
    {
      title: i18next.t('modules.pages.receipt.operator'),
      dataIndex: 'operatorName',
      width: 120,
    },
    {
      title: i18next.t('modules.pages.receipt.remark'),
      dataIndex: 'remark',
      width: 180,
    },
  ],
  defaultHiddenColumnKeys: [
    'counterpartyCode',
    'payType',
    'receiptPurpose',
    'operatorName',
    'remark',
  ],
  /*
   * 只读详情面走方案 B（顶栏卡 + 业务信息卡 + 明细卡 + 极简表格）。
   * 收款单没有明细行，明细卡不会渲染；信息区与顶栏与其它模块一致。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.docInfoTitle'),
  detailInfoHiddenKeys: ['receiptNo'],
  detailItemTitle: i18next.t('openingBalance.receiptAllocationDetailTitle'),
  detailItemColumns: [
    {
      title: i18next.t('openingBalance.allocationType'),
      dataIndex: 'sourceOpeningBalanceId',
      width: 130,
      render: (_value, record) =>
        asString(record.sourceOpeningBalanceId).trim()
          ? i18next.t('openingBalance.allocationTypeOpening')
          : i18next.t('openingBalance.allocationTypeStatement'),
    },
    {
      title: i18next.t('openingBalance.allocationSourceNo'),
      dataIndex: 'statementNo',
      width: 180,
      render: (_value, record) =>
        asString(record.openingBalanceNo).trim() ||
        asString(record.statementNo).trim() ||
        '-',
    },
    {
      title: i18next.t('openingBalance.project'),
      dataIndex: 'projectName',
      width: 220,
    },
    {
      title: i18next.t('openingBalance.allocatedAmount'),
      dataIndex: 'allocatedAmount',
      width: 140,
      align: 'right',
      type: 'amount',
    },
  ],
  detailFields: [
    {
      label: i18next.t('modules.pages.receipt.receiptNo'),
      key: 'receiptNo',
      row: 1,
    },
    {
      label: i18next.t('modules.filter.counterpartyType'),
      key: 'counterpartyType',
      row: 1,
    },
    {
      label: i18next.t('modules.filter.counterparty'),
      key: 'counterpartyName',
      row: 1,
    },
    {
      label: i18next.t('modules.filter.counterpartyCode'),
      key: 'counterpartyCode',
      row: 1,
    },
    { label: SETTLEMENT_COMPANY_LABEL, key: 'settlementCompanyName', row: 2 },
    {
      label: i18next.t('modules.pages.receipt.receiptDate'),
      key: 'receiptDate',
      type: 'date',
      row: 2,
    },
    {
      label: i18next.t('modules.pages.receipt.receiptMethod'),
      key: 'payType',
      row: 2,
    },
    {
      label: i18next.t('modules.pages.receipt.amount'),
      key: 'amount',
      type: 'amount',
      row: 2,
      emphasis: true,
    },
    {
      // 后端新增的账户名称快照（accountName）：详情此前只能显示 accountId（雪花 ID）。
      // 放在金额之后，回答「这笔钱进了哪个账户」。
      label: i18next.t('modules.columns.account'),
      key: 'accountName',
      row: 3,
    },
    {
      label: i18next.t('modules.pages.receipt.status'),
      key: 'status',
      type: 'status',
      row: 3,
    },
    {
      // 收款用途由后端枚举返回，用于区分客户结算收款 / 供应商预付款退款等业务。
      label: i18next.t('modules.pages.receipt.receiptPurpose'),
      key: 'receiptPurpose',
      row: 3,
    },
    {
      label: i18next.t('modules.pages.receipt.operator'),
      key: 'operatorName',
      row: 3,
    },
    {
      /* 采购退货退款用途下由退货单带过来的来源单号（详情可追溯退款依据）。 */
      label: i18next.t('modules.pages.receipt.sourcePurchaseReturn'),
      key: 'sourcePurchaseReturnNo',
      row: 4,
    },
    {
      // 编辑页用关联项目下拉（projectId），详情展示后端快照的项目名称。
      label: i18next.t('modules.filter.relatedContractProject'),
      key: 'projectName',
      row: 4,
      fullRow: true,
      boxed: true,
    },
    {
      label: i18next.t('modules.pages.receipt.remark'),
      key: 'remark',
      row: 5,
      fullRow: true,
    },
  ],
  /*
   * 多步录入向导：对方与主体 → 金额与账户 → 凭证与确认。
   * 三段是「这笔钱跟谁有关 / 多少钱进哪个账户 / 凭什么入账」的自然顺序，
   * 与收款单同构（付款单只少了「关联合同项目」）。
   */
  formSteps: [
    {
      title: i18next.t('modules.editorForm.wizard.stepParty'),
    },
    {
      title: i18next.t('modules.editorForm.wizard.stepAmount'),
    },
    {
      title: i18next.t('modules.editorForm.wizard.stepAttachment'),
    },
  ],
  formFields: [
    {
      key: 'receiptNo',
      formStep: 1,
      label: i18next.t('modules.pages.receipt.receiptNo'),
      type: 'input',
      required: true,
      row: 1,
      colSpan: 24,
    },
    {
      key: 'counterpartyType',
      formStep: 1,
      label: i18next.t('modules.filter.counterpartyType'),
      type: 'select',
      required: true,
      allowClear: false,
      defaultValue: '客户',
      options: [
        {
          label: i18next.t('modules.filter.counterpartyCustomer'),
          value: '客户',
        },
        {
          label: i18next.t('modules.filter.counterpartySupplier'),
          value: '供应商',
        },
      ],
      row: 2,
      colSpan: 8,
    },
    {
      key: 'counterpartyId',
      formStep: 1,
      label: i18next.t('modules.filter.counterparty'),
      type: 'select',
      required: true,
      options: getReceiptCounterpartyOptions,
      masterOptionRequirements: { customers: true, suppliers: true },
      row: 2,
      colSpan: 16,
    },
    {
      /*
       * 收款用途：此前只能由后端/联动逻辑决定、编辑器里看不到，导致「采购退货退款」
       * 这类需要人工选择的用途无处可选。选项与列表/详情文案共用一份映射
       * （`RECEIPT_PURPOSE_LABEL_KEYS`），不另写一份用途文案。
       */
      key: 'receiptPurpose',
      formStep: 1,
      label: i18next.t('modules.pages.receipt.receiptPurpose'),
      type: 'select',
      required: true,
      allowClear: false,
      defaultValue: RECEIPT_PURPOSE_CUSTOMER_STATEMENT_SETTLEMENT,
      options: RECEIPT_PURPOSE_OPTIONS,
      row: 3,
      colSpan: 12,
    },
    {
      key: 'settlementCompanyId',
      formStep: 1,
      label: SETTLEMENT_COMPANY_LABEL,
      type: 'select',
      required: true,
      options: getSettlementCompanyOptions,
      masterOptionRequirements: { settlementCompanies: true },
      row: 3,
      colSpan: 12,
    },
    {
      /*
       * 来源采购退货单：仅「采购退货退款」用途下渲染（其余用途控件返回 null）。
       * 选中后由控件一次性联动填充供应商、结算主体、来源单号与退款金额，
       * 页面配置不再重复写映射（见 PurchaseReturnRefundSourceField）。
       */
      key: 'sourcePurchaseReturnId',
      formStep: 1,
      label: i18next.t('modules.pages.receipt.sourcePurchaseReturn'),
      type: 'input',
      fullRow: true,
      row: 4,
      /* 只有「采购退货退款」用途才需要来源退货单：其它用途整块不渲染，不留空字段。 */
      visibleWhen: (form) =>
        isPurchaseReturnModuleEnabled() &&
        asString(form?.receiptPurpose).trim() ===
          RECEIPT_PURCHASE_RETURN_REFUND,
      render: (context) =>
        createElement(PurchaseReturnRefundSourceField, {
          disabled: context.disabled,
        }),
      validate: (value, form) => {
        const purpose = asString(form?.receiptPurpose).trim()
        if (
          !isPurchaseReturnModuleEnabled() ||
          purpose !== RECEIPT_PURCHASE_RETURN_REFUND
        ) {
          return null
        }
        return asString(value).trim()
          ? null
          : i18next.t('modules.pages.receipt.sourcePurchaseReturnRequired')
      },
    },
    {
      key: 'projectId',
      formStep: 1,
      label: i18next.t('modules.filter.relatedContractProject'),
      type: 'select',
      options: getCustomerProjectOptions,
      masterOptionRequirements: { customers: true, projects: true },
      row: 5,
      colSpan: 24,
    },
    {
      key: 'receiptDate',
      formStep: 2,
      label: i18next.t('modules.pages.receipt.receiptDate'),
      type: 'date',
      required: true,
      row: 6,
      colSpan: 12,
    },
    {
      key: 'payType',
      formStep: 2,
      label: i18next.t('modules.pages.receipt.receiptMethod'),
      type: 'select',
      required: true,
      options: [
        {
          label: i18next.t('modules.pages.receipt.bankTransfer'),
          value: '银行转账',
        },
        {
          label: i18next.t('modules.pages.receipt.bankAcceptance'),
          value: '银行承兑',
        },
        {
          label: i18next.t('modules.pages.receipt.acceptanceBill'),
          value: '承兑汇票',
        },
        { label: i18next.t('modules.pages.receipt.cash'), value: '现金' },
      ],
      row: 6,
      colSpan: 12,
    },
    {
      key: 'amount',
      formStep: 2,
      label: i18next.t('modules.pages.receipt.amount'),
      type: 'number',
      required: true,
      min: 0.01,
      precision: 2,
      row: 7,
      colSpan: 12,
    },
    {
      key: 'operatorName',
      formStep: 2,
      label: i18next.t('modules.pages.receipt.operator'),
      type: 'input',
      required: true,
      row: 7,
      colSpan: 12,
    },
    {
      key: 'accountId',
      formStep: 2,
      label: i18next.t('modules.columns.account'),
      type: 'select',
      required: true,
      options: getSettlementAccountOptions,
      row: 8,
      colSpan: 24,
    },
    {
      key: 'status',
      label: i18next.t('modules.pages.receipt.status'),
      type: 'select',
      disabled: true,
      defaultValue: DOCUMENT_STATUS.DRAFT,
      visibleWhen: () => false,
      options: [
        {
          label: i18next.t('modules.pages.receipt.draft'),
          value: DOCUMENT_STATUS.DRAFT,
        },
        {
          label: i18next.t('modules.filter.auditStatus'),
          value: DOCUMENT_STATUS.AUDITED,
        },
      ],
      row: 8,
    },
    {
      key: 'receiptAllocations',
      formStep: 2,
      label: i18next.t('openingBalance.receiptAllocationFieldLabel'),
      type: 'input',
      fullRow: true,
      row: 9,
      visibleWhen: (form) => form?.counterpartyType !== '供应商',
      render: (context) =>
        createElement(ReceiptAllocationField, {
          disabled: context.disabled,
        }),
    },
    {
      key: 'remark',
      formStep: 3,
      label: i18next.t('modules.pages.receipt.remark'),
      type: 'textarea',
      row: 10,
      fullRow: true,
    },
    {
      key: 'attachments',
      formStep: 3,
      label: i18next.t('modules.filter.receiptVoucher'),
      type: 'upload',
      row: 11,
      fullRow: true,
    },
  ],
  saveFields: {
    scalar: [
      'receiptNo',
      'counterpartyType',
      'counterpartyId',
      'counterpartyCode',
      'counterpartyName',
      'receiptPurpose',
      'sourcePurchaseReturnId',
      'sourcePurchaseReturnNo',
      'customerId',
      'customerCode',
      'customerName',
      'projectId',
      'projectName',
      'settlementCompanyId',
      'settlementCompanyName',
      'receiptDate',
      'payType',
      'amount',
      'accountId',
      'status',
      'operatorName',
      'remark',
    ],
    lineItem: [
      'id',
      'sourceCustomerStatementId',
      'sourceOpeningBalanceId',
      'allocatedAmount',
    ],
  },
  data: [],
  buildOverview: buildReceiptOverview,
  statusMap,
  rowHighlightStatuses: [DOCUMENT_STATUS.DRAFT],
}
