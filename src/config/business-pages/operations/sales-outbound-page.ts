import i18next from 'i18next'
import { buildDocumentStatusOptions } from '@/constants/module-options'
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
import { buildDefaultLineItemSummary } from '@/views/modules/components/module-detail-summary'
import {
  BILL_STATUS_LABEL,
  CUSTOMER_NAME_LABEL,
  OUTBOUND_NO_FILTER_LABEL,
} from '../shared/filter-labels'
import { actionSet, statusMap } from '../shared/shared'
import { resolveModuleItemColumnConfig } from '../shared/shared-item-column-utils'
import { renderDerivedQuantity } from './sales-order-rules'
import {
  buildSalesOutboundOverview,
  buildSalesOutboundParentFilters,
  mapSalesOrderToOutboundDraft,
  transformSalesOrderItemsToOutboundItems,
} from './sales-outbound-rules'

// 销售出库明细列：复用采购基础列（商品编码、批号可见），无仓库前置要求。
// 出库剩余可出数量为导入销售订单时后端返回的只读派生列。
type SalesOutboundPrivateItemColumnKey = 'outboundRemainingQuantity'

const salesOutboundItemColumnConfig: ModuleItemColumnConfig<SalesOutboundPrivateItemColumnKey> =
  {
    include: [
      'materialCode',
      'brand',
      'category',
      'material',
      'spec',
      'length',
      'unit',
      'warehouseName',
      'batchNo',
      'quantity',
      'quantityUnit',
      'pieceWeightTon',
      'weightTon',
      'unitPrice',
      'amount',
      'outboundRemainingQuantity',
    ],
    requiredFieldKeys: [
      'materialCode',
      'brand',
      'category',
      'material',
      'spec',
      'unit',
      'warehouseName',
      'quantity',
      'pieceWeightTon',
      'weightTon',
      'unitPrice',
      'amount',
    ],
    privateColumns: [
      {
        title: i18next.t('modules.columns.outboundRemainingQuantity'),
        dataIndex: 'outboundRemainingQuantity',
        width: 116,
        align: 'right',
        type: 'count',
        render: renderDerivedQuantity,
      },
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
const salesOutboundItemColumnOutputs = resolveModuleItemColumnConfig(
  salesOutboundItemColumnConfig,
)

export const salesOutboundsPageConfig: ModulePageConfig = {
  key: 'sales-outbound',
  title: i18next.t('modules.pages.salesOutbound.title'),
  kicker: 'Sales',
  description: i18next.t('modules.pages.salesOutbound.description'),
  primaryNoKey: 'outboundNo',
  actions: actionSet,
  filters: [
    {
      key: 'keyword',
      label: OUTBOUND_NO_FILTER_LABEL,
      type: 'input',
      placeholder: i18next.t(
        'modules.pages.salesOutbound.placeholderOutboundNo',
      ),
    },
    {
      key: 'customerId',
      label: CUSTOMER_NAME_LABEL,
      type: 'select',
      options: getCustomerOptions,
      resetKeysOnChange: ['projectId'],
    },
    {
      key: 'status',
      label: BILL_STATUS_LABEL,
      type: 'segmented',
      options: buildDocumentStatusOptions(
        DOCUMENT_STATUS.DRAFT,
        DOCUMENT_STATUS.AUDITED,
      ),
    },
    {
      key: 'projectId',
      label: i18next.t('modules.pages.salesOutbound.filterProjectName'),
      type: 'select',
      options: getCustomerProjectOptions,
    },
    {
      key: 'outboundDate',
      label: i18next.t('modules.pages.salesOutbound.filterOutboundDate'),
      type: 'dateRange',
      row: 2,
    },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.salesOutbound.colOutboundNo'),
      dataIndex: 'outboundNo',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.salesOutbound.colSalesOrderNo'),
      dataIndex: 'salesOrderNo',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.salesOutbound.colCustomerName'),
      dataIndex: 'customerName',
      width: 140,
    },
    {
      title: i18next.t('modules.pages.salesOutbound.colProjectName'),
      dataIndex: 'projectName',
      width: 240,
      render: renderProjectNameCell,
    },
    {
      title: i18next.t('modules.columns.warehouse'),
      dataIndex: 'warehouseName',
      width: 140,
    },
    {
      title: i18next.t('modules.columns.settlementCompany'),
      dataIndex: 'settlementCompanyName',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.salesOutbound.colOutboundDate'),
      dataIndex: 'outboundDate',
      width: 120,
      type: 'date',
    },
    {
      title: i18next.t('modules.columns.totalWeight'),
      dataIndex: 'totalWeight',
      width: 116,
      align: 'right',
      type: 'weight',
    },
    {
      title: i18next.t('modules.columns.totalAmount'),
      dataIndex: 'totalAmount',
      width: 110,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.columns.status'),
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
  defaultHiddenColumnKeys: ['remark', 'salesOrderNo'],
  /*
   * 只读详情面走方案 B（顶栏卡 + 业务信息卡 + 明细卡 + 极简表格）。
   * 本模块没有指标插槽，因此不渲染指标卡。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.docInfoTitle'),
  detailHeaderSource: {
    typeLabel: i18next.t('modules.pages.salesOutbound.colSalesOrderNo'),
    key: 'salesOrderNo',
  },
  detailInfoHiddenKeys: ['outboundNo', 'salesOrderNo'],
  // 明细表尾合计：与销售订单共用同一口径（行数/数量/重量/金额）
  detailSummary: ({ items }) => buildDefaultLineItemSummary(items),
  detailFields: [
    {
      label: i18next.t('modules.pages.salesOutbound.colOutboundNo'),
      key: 'outboundNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.salesOutbound.colSalesOrderNo'),
      key: 'salesOrderNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.salesOutbound.colCustomerName'),
      key: 'customerName',
      row: 1,
    },
    {
      label: i18next.t('modules.columns.settlementCompany'),
      key: 'settlementCompanyName',
      row: 2,
    },
    {
      label: i18next.t('modules.pages.salesOutbound.colOutboundDate'),
      key: 'outboundDate',
      type: 'date',
      row: 2,
    },
    {
      // 后端响应已带 warehouseName（出库仓库），列表有列、详情此前漏配。
      label: i18next.t('modules.columns.warehouse'),
      key: 'warehouseName',
      row: 2,
    },
    {
      label: i18next.t('modules.columns.totalWeight'),
      key: 'totalWeight',
      type: 'weight',
      row: 2,
    },
    {
      label: i18next.t('modules.columns.totalAmount'),
      key: 'totalAmount',
      type: 'amount',
      row: 2,
      emphasis: true,
    },
    {
      label: i18next.t('modules.columns.status'),
      key: 'status',
      type: 'status',
      row: 2,
    },
    {
      label: i18next.t('modules.pages.salesOutbound.colProjectName'),
      key: 'projectName',
      row: 3,
      fullRow: true,
      boxed: true,
    },
    {
      label: i18next.t('modules.columns.remark'),
      key: 'remark',
      row: 4,
      fullRow: true,
    },
  ],
  formFields: [
    {
      key: 'outboundNo',
      label: i18next.t('modules.pages.salesOutbound.colOutboundNo'),
      type: 'input',
      required: true,
      row: 1,
      colSpan: 8,
    },
    {
      key: 'salesOrderNo',
      label: i18next.t('modules.pages.salesOutbound.colSalesOrderNo'),
      type: 'input',
      disabled: true,
      placeholder: i18next.t(
        'modules.pages.salesOutbound.placeholderParentImport',
      ),
      row: 1,
      colSpan: 8,
    },
    {
      key: 'settlementCompanyId',
      label: i18next.t('modules.columns.settlementCompany'),
      type: 'select',
      options: getSettlementCompanyOptions,
      disabled: true,
      row: 1,
      colSpan: 8,
    },
    {
      key: 'customerId',
      label: i18next.t('modules.pages.salesOutbound.colCustomerName'),
      type: 'select',
      required: true,
      options: getCustomerOptions,
      row: 2,
      colSpan: 8,
    },
    {
      key: 'projectId',
      label: i18next.t('modules.pages.salesOutbound.colProjectName'),
      type: 'select',
      required: true,
      options: getCustomerProjectOptions,
      placeholder: i18next.t(
        'modules.pages.salesOrder.placeholderProjectDirectSearch',
      ),
      row: 2,
      colSpan: 11,
    },
    {
      key: 'outboundDate',
      label: i18next.t('modules.pages.salesOutbound.colOutboundDate'),
      type: 'date',
      required: true,
      row: 2,
      colSpan: 5,
    },
    {
      key: 'remark',
      label: i18next.t('modules.columns.remark'),
      type: 'input',
      row: 3,
      colSpan: 24,
    },
  ],
  parentImport: {
    parentModuleKey: 'sales-order',
    label: i18next.t('modules.pages.salesOutbound.parentImportLabel'),
    parentFieldKey: 'salesOrderNo',
    parentDisplayFieldKey: 'orderNo',
    candidateQueryType: 'sales-order-outbound-import',
    buttonText: i18next.t('modules.pages.salesOutbound.parentImportButton'),
    buildParentFilters: buildSalesOutboundParentFilters,
    hiddenSelectorColumnKeys: ['status'],
    mapParentToDraft: mapSalesOrderToOutboundDraft,
    transformItems: transformSalesOrderItemsToOutboundItems,
  },
  ...salesOutboundItemColumnOutputs,
  data: [],
  buildOverview: buildSalesOutboundOverview,
  statusMap,
  rowHighlightStatuses: [DOCUMENT_STATUS.DRAFT],
}
