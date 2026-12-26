import i18next from 'i18next'
import {
  statementStatusOptions,
  withDeletedDocumentStatus,
} from '@/constants/module-options'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import {
  getCustomerOptions,
  getCustomerProjectOptions,
  getSettlementCompanyOptions,
} from '@/module-system/core/module-option-resolvers'
import type {
  ModuleItemColumnConfig,
  ModulePageConfig,
} from '@/types/module-page'
import { renderProjectNameCell } from '@/utils/project-display'
import { BILL_STATUS_LABEL, CUSTOMER_NAME_LABEL } from '../shared/filter-labels'
import { SETTLEMENT_COMPANY_LABEL } from '../shared/settlement-company'
import { statusMap } from '../shared/shared'
import { resolveModuleItemColumnConfig } from '../shared/shared-item-column-utils'
import {
  buildCustomerStatementOverview,
  buildCustomerStatementParentFilters,
  mapSalesOrderToCustomerStatementDraft,
  renderStatementAmount,
  renderStatementDirection,
  renderStatementWeight,
  transformSalesOrderItemsToCustomerStatementItems,
  validateCustomerStatementBeforeOpen,
  validateCustomerStatementParentImport,
} from './customer-statement-rules'

// 客户对账单明细列：金额类字段右对齐展示。
const customerStatementItemColumnConfig: ModuleItemColumnConfig = {
  include: [
    'brand',
    'category',
    'material',
    'spec',
    'length',
    'quantity',
    'quantityUnit',
    'pieceWeightTon',
    'weightTon',
    'unitPrice',
    'amount',
  ],
  overrides: {
    brand: { width: 86 },
    category: { width: 72 },
    material: { width: 82 },
    spec: { width: 100 },
    length: { width: 70 },
    quantity: { width: 76 },
    quantityUnit: { width: 76 },
    pieceWeightTon: { width: 92, align: 'right' },
    weightTon: { align: 'right', render: renderStatementWeight },
    unitPrice: { width: 88, align: 'right' },
    amount: { width: 100, align: 'right', render: renderStatementAmount },
  },
  requiredFieldKeys: [
    'brand',
    'category',
    'material',
    'spec',
    'quantity',
    'pieceWeightTon',
    'weightTon',
    'unitPrice',
    'amount',
  ],
  projections: {
    saveResult: [
      'brand',
      'material',
      'spec',
      'length',
      'quantity',
      'weightTon',
      'unitPrice',
      'amount',
    ],
  },
}
const customerStatementItemColumnOutputs = resolveModuleItemColumnConfig(
  customerStatementItemColumnConfig,
)

export const customerStatementPageConfig: ModulePageConfig = {
  key: 'customer-statement',
  title: i18next.t('modules.pages.customerStatement.customerStatement'),
  kicker: 'Statements',
  description: i18next.t(
    'modules.pages.customerStatement.customerStatementDesc',
  ),
  primaryNoKey: 'statementNo',
  hideKeywordFilter: true,
  actions: [
    {
      key: 'generate_statement',
      label: i18next.t('modules.pages.customerStatement.generateStatement'),
      type: 'primary',
    },
    {
      key: 'view_customer_summary',
      label: i18next.t('modules.pages.customerStatement.viewCustomerSummary'),
      type: 'default',
    },
  ],
  filters: [
    {
      key: 'customerId',
      label: CUSTOMER_NAME_LABEL,
      type: 'select',
      options: getCustomerOptions,
      resetKeysOnChange: ['projectId'],
    },
    {
      key: 'projectId',
      label: i18next.t('modules.pages.customerStatement.project'),
      type: 'select',
      options: getCustomerProjectOptions,
    },
    {
      key: 'settlementCompanyId',
      label: SETTLEMENT_COMPANY_LABEL,
      type: 'select',
      options: getSettlementCompanyOptions,
    },
    {
      key: 'status',
      label: BILL_STATUS_LABEL,
      type: 'select',
      options: withDeletedDocumentStatus(statementStatusOptions),
    },
    {
      key: 'billDirection',
      label: i18next.t('modules.pages.customerStatement.direction'),
      type: 'segmented',
      row: 2,
      options: [
        {
          label: i18next.t('modules.pages.customerStatement.blueDirection'),
          value: '蓝字',
        },
        {
          label: i18next.t('modules.pages.customerStatement.redDirection'),
          value: '红字',
        },
      ],
    },
    {
      key: 'endDate',
      label: i18next.t('modules.pages.customerStatement.period'),
      type: 'dateRange',
      row: 2,
    },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.customerStatement.statementNo'),
      dataIndex: 'statementNo',
      width: 170,
    },
    {
      title: i18next.t('modules.pages.customerStatement.customerCode'),
      dataIndex: 'customerCode',
      width: 130,
    },
    {
      title: i18next.t('modules.pages.customerStatement.customer'),
      dataIndex: 'customerName',
      width: 140,
    },
    {
      title: i18next.t('modules.pages.customerStatement.relatedSalesOrders'),
      dataIndex: 'sourceOrderNos',
      width: 180,
    },
    {
      title: i18next.t('modules.pages.customerStatement.project'),
      dataIndex: 'projectName',
      width: 240,
      render: renderProjectNameCell,
    },
    {
      title: SETTLEMENT_COMPANY_LABEL,
      dataIndex: 'settlementCompanyName',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.customerStatement.startDate'),
      dataIndex: 'startDate',
      width: 120,
      type: 'date',
    },
    {
      title: i18next.t('modules.pages.customerStatement.endDate'),
      dataIndex: 'endDate',
      width: 120,
      type: 'date',
    },
    {
      title: i18next.t('modules.pages.customerStatement.salesAmount'),
      dataIndex: 'salesAmount',
      width: 110,
      align: 'right',
      type: 'amount',
      render: renderStatementAmount,
    },
    {
      title: i18next.t('modules.pages.customerStatement.receiptAmount'),
      dataIndex: 'receiptAmount',
      width: 110,
      align: 'right',
      type: 'amount',
      render: renderStatementAmount,
    },
    {
      title: i18next.t('modules.pages.customerStatement.closingBalance'),
      dataIndex: 'closingAmount',
      width: 110,
      align: 'right',
      type: 'amount',
      render: renderStatementAmount,
    },
    {
      title: i18next.t('openingBalance.statementOpeningNetBalance'),
      dataIndex: 'projectOpeningNetBalance',
      width: 120,
      align: 'right',
      type: 'amount',
      render: renderStatementAmount,
    },
    {
      title: i18next.t('openingBalance.statementCumulativeDebt'),
      dataIndex: 'projectCumulativeDebtAmount',
      width: 120,
      align: 'right',
      type: 'amount',
      render: renderStatementAmount,
    },
    {
      title: i18next.t('modules.pages.customerStatement.direction'),
      dataIndex: 'direction',
      width: 90,
      align: 'center',
      render: renderStatementDirection,
    },
    {
      title: i18next.t('modules.pages.customerStatement.status'),
      dataIndex: 'status',
      width: 110,
      type: 'status',
      align: 'center',
    },
    {
      title: i18next.t('modules.columns.remark'),
      dataIndex: 'remark',
      width: 180,
    },
  ],
  defaultHiddenColumnKeys: [
    'customerCode',
    'remark',
    'sourceOrderNos',
    'projectOpeningNetBalance',
    'projectCumulativeDebtAmount',
  ],
  /*
   * 只读详情面走方案 B（顶栏卡 + 业务信息卡 + 明细卡 + 极简表格）。
   * 客户对账单与物流对账单一样按分组渲染明细，组头已有本组合计，不接整单表尾合计。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.docInfoTitle'),
  detailInfoHiddenKeys: ['statementNo'],
  detailFields: [
    {
      label: i18next.t('modules.pages.customerStatement.statementNo'),
      key: 'statementNo',
    },
    {
      label: i18next.t('modules.pages.customerStatement.customer'),
      key: 'customerName',
    },
    {
      label: i18next.t('modules.pages.customerStatement.relatedSalesOrders'),
      key: 'sourceOrderNos',
    },
    {
      label: i18next.t('modules.pages.customerStatement.customerCode'),
      key: 'customerCode',
    },
    {
      label: SETTLEMENT_COMPANY_LABEL,
      key: 'settlementCompanyName',
    },
    {
      label: i18next.t('modules.pages.customerStatement.startDate'),
      key: 'startDate',
      type: 'date',
    },
    {
      label: i18next.t('modules.pages.customerStatement.endDate'),
      key: 'endDate',
      type: 'date',
    },
    {
      label: i18next.t('modules.pages.customerStatement.salesAmount'),
      key: 'salesAmount',
      type: 'amount',
    },
    {
      label: i18next.t('modules.pages.customerStatement.receiptAmount'),
      key: 'receiptAmount',
      type: 'amount',
    },
    {
      label: i18next.t('modules.pages.customerStatement.closingBalance'),
      key: 'closingAmount',
      type: 'amount',
      emphasis: true,
    },
    {
      label: i18next.t('openingBalance.statementOpeningNetBalance'),
      key: 'projectOpeningNetBalance',
      type: 'amount',
    },
    {
      label: i18next.t('openingBalance.statementCumulativeDebt'),
      key: 'projectCumulativeDebtAmount',
      type: 'amount',
    },
    {
      label: i18next.t('modules.pages.customerStatement.direction'),
      key: 'direction',
    },
    {
      label: i18next.t('modules.pages.customerStatement.sourceSalesReturnNo'),
      key: 'sourceSalesReturnNo',
    },
    {
      label: i18next.t('modules.pages.customerStatement.status'),
      key: 'status',
      type: 'status',
    },
    {
      label: i18next.t('modules.pages.customerStatement.project'),
      key: 'projectName',
      fullRow: true,
      boxed: true,
    },
    {
      label: i18next.t('modules.pages.customerStatement.remark'),
      key: 'remark',
      fullRow: true,
    },
  ],
  /*
   * 融合推荐版客户对账单表头（AntD v6 纵向布局，零置灰假输入框）：
   * - 顶栏元信息（row 1/3）：对账单号 + 关联销售订单 + 结算主体 + 客户编码 + 方向 + 对账期间（自动上浮至弹层顶栏）；
   * - 唯一录入行（row 2，24 栅格）：客户(10) + 项目(14，支持直搜反带客户)；
   * - 底栏汇总（row 3）：销售金额 + 期末余额（仅隐藏保值，由固定底栏实时展示）；
   * - 底部备注（row 4）：自动下沉至明细表下方。
   */
  formFields: [
    {
      key: 'statementNo',
      label: i18next.t('modules.pages.customerStatement.statementNo'),
      type: 'input',
      required: true,
      disabled: true,
      row: 1,
      colSpan: 6,
    },
    {
      key: 'sourceOrderNos',
      label: i18next.t('modules.pages.customerStatement.relatedSalesOrders'),
      type: 'input',
      disabled: true,
      row: 1,
      colSpan: 6,
    },
    {
      key: 'settlementCompanyId',
      label: SETTLEMENT_COMPANY_LABEL,
      type: 'select',
      options: getSettlementCompanyOptions,
      disabled: true,
      row: 1,
      colSpan: 6,
    },
    {
      key: 'customerCode',
      label: i18next.t('modules.pages.customerStatement.customerCode'),
      type: 'input',
      disabled: true,
      row: 1,
      colSpan: 6,
    },
    {
      key: 'customerId',
      label: i18next.t('modules.pages.customerStatement.customer'),
      type: 'select',
      required: true,
      options: getCustomerOptions,
      row: 2,
      colSpan: 10,
    },
    {
      key: 'projectId',
      label: i18next.t('modules.pages.customerStatement.project'),
      type: 'select',
      required: true,
      options: getCustomerProjectOptions,
      placeholder: i18next.t(
        'modules.pages.salesOrder.placeholderProjectDirectSearch',
      ),
      row: 2,
      colSpan: 14,
    },
    {
      key: 'startDate',
      label: i18next.t('modules.pages.customerStatement.startDate'),
      type: 'date',
      required: true,
      disabled: true,
      row: 3,
      colSpan: 4,
    },
    {
      key: 'endDate',
      label: i18next.t('modules.pages.customerStatement.endDate'),
      type: 'date',
      required: true,
      disabled: true,
      row: 3,
      colSpan: 4,
    },
    {
      key: 'salesAmount',
      label: i18next.t('modules.pages.customerStatement.salesAmount'),
      type: 'number',
      required: true,
      precision: 2,
      defaultValue: 0,
      disabled: true,
      row: 3,
      colSpan: 4,
    },
    {
      key: 'closingAmount',
      label: i18next.t('modules.pages.customerStatement.closingBalance'),
      type: 'number',
      required: true,
      precision: 2,
      defaultValue: 0,
      disabled: true,
      row: 3,
      colSpan: 4,
    },
    {
      key: 'direction',
      label: i18next.t('modules.pages.customerStatement.direction'),
      type: 'select',
      defaultValue: '蓝字',
      disabled: true,
      row: 3,
      colSpan: 4,
      options: [
        {
          label: i18next.t('modules.pages.customerStatement.blueDirection'),
          value: '蓝字',
        },
        {
          label: i18next.t('modules.pages.customerStatement.redDirection'),
          value: '红字',
        },
      ],
    },
    {
      key: 'status',
      label: i18next.t('modules.pages.customerStatement.status'),
      type: 'select',
      defaultValue: DOCUMENT_STATUS.PENDING_CONFIRM,
      options: statementStatusOptions,
      disabled: true,
      row: 3,
      colSpan: 4,
    },
    {
      key: 'remark',
      label: i18next.t('modules.pages.customerStatement.remark'),
      type: 'textarea',
      row: 4,
      fullRow: true,
    },
  ],
  saveFields: {
    scalar: [
      'statementNo',
      'sourceOrderNos',
      'customerId',
      'customerCode',
      'customerName',
      'projectId',
      'projectName',
      'settlementCompanyId',
      'settlementCompanyName',
      'startDate',
      'endDate',
      'salesAmount',
      'receiptAmount',
      'closingAmount',
      'direction',
      'status',
      'remark',
    ],
    lineItem: ['id', 'sourceSalesOrderItemId'],
  },
  parentImport: {
    parentModuleKey: 'sales-order',
    label: i18next.t('modules.pages.customerStatement.parentImportLabel'),
    parentFieldKey: 'sourceOrderNos',
    parentDisplayFieldKey: 'orderNo',
    candidateStatementModuleKey: 'customer-statement',
    buttonText: i18next.t('modules.pages.customerStatement.parentImportButton'),
    allowMultipleSelection: true,
    buildParentFilters: buildCustomerStatementParentFilters,
    validateBeforeOpen: validateCustomerStatementBeforeOpen,
    mapParentToDraft: mapSalesOrderToCustomerStatementDraft,
    validateParentImport: validateCustomerStatementParentImport,
    transformItems: transformSalesOrderItemsToCustomerStatementItems,
  },
  ...customerStatementItemColumnOutputs,
  data: [],
  buildOverview: buildCustomerStatementOverview,
  statusMap,
  rowHighlightStatuses: [DOCUMENT_STATUS.PENDING_CONFIRM],
}
