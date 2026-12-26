import i18next from 'i18next'
import { buildDocumentStatusOptions } from '@/constants/module-options'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import {
  getSettlementCompanyOptions,
  getSupplierOptions,
} from '@/module-system/core/module-option-resolvers'
import type {
  ModuleItemColumnConfig,
  ModulePageConfig,
} from '@/types/module-page'
import { buildDefaultLineItemSummary } from '@/views/modules/components/module-detail-summary'
import {
  BILL_STATUS_LABEL,
  INBOUND_NO_FILTER_LABEL,
  SUPPLIER_NAME_LABEL,
} from '../shared/filter-labels'
import { actionSet, statusMap } from '../shared/shared'
import { resolveModuleItemColumnConfig } from '../shared/shared-item-column-utils'
import {
  buildPurchaseInboundOverview,
  buildPurchaseInboundParentFilters,
  mapPurchaseOrderToInboundDraft,
  transformPurchaseOrderItemsToInboundItems,
  validatePurchaseInboundParentImport,
} from './purchase-inbound-rules'

// 采购入库明细列：采购列基础上增加结算方式、过磅、调重字段（位于重量吨之后、单价之前）。
const purchaseInboundItemColumnConfig: ModuleItemColumnConfig = {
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
    'settlementMode',
    'weighWeightTon',
    'weightAdjustmentTon',
    'weightAdjustmentAmount',
    'unitPrice',
    'amount',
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
    'settlementMode',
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
const purchaseInboundItemColumnOutputs = resolveModuleItemColumnConfig(
  purchaseInboundItemColumnConfig,
)

export const purchaseInboundsPageConfig: ModulePageConfig = {
  key: 'purchase-inbound',
  title: i18next.t('modules.pages.purchaseInbound.title'),
  kicker: 'Purchase',
  description: i18next.t('modules.pages.purchaseInbound.description'),
  primaryNoKey: 'inboundNo',
  actions: actionSet,
  filters: [
    {
      key: 'keyword',
      label: INBOUND_NO_FILTER_LABEL,
      type: 'input',
      placeholder: i18next.t(
        'modules.pages.purchaseInbound.placeholderInboundNo',
      ),
    },
    {
      key: 'productKeyword',
      label: i18next.t('moduleFilters.商品信息'),
      type: 'input',
    },
    {
      key: 'supplierId',
      label: SUPPLIER_NAME_LABEL,
      type: 'select',
      options: getSupplierOptions,
    },
    {
      key: 'status',
      label: BILL_STATUS_LABEL,
      type: 'segmented',
      options: buildDocumentStatusOptions(
        DOCUMENT_STATUS.DRAFT,
        DOCUMENT_STATUS.AUDITED,
        DOCUMENT_STATUS.INBOUND_COMPLETED,
      ),
    },
    {
      key: 'settlementCompanyId',
      label: i18next.t('modules.columns.settlementCompany'),
      type: 'segmented',
      options: getSettlementCompanyOptions,
    },
    {
      key: 'inboundDate',
      label: i18next.t('modules.pages.purchaseInbound.filterInboundDate'),
      type: 'dateRange',
      row: 2,
    },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.purchaseInbound.colInboundNo'),
      dataIndex: 'inboundNo',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.purchaseInbound.colPurchaseOrderNo'),
      dataIndex: 'purchaseOrderNo',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.purchaseInbound.colSupplier'),
      dataIndex: 'supplierName',
      width: 140,
    },
    {
      title: i18next.t('modules.columns.settlementCompany'),
      dataIndex: 'settlementCompanyName',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.purchaseInbound.colInboundDate'),
      dataIndex: 'inboundDate',
      width: 120,
      type: 'date',
    },
    {
      title: i18next.t('modules.columns.totalWeight'),
      dataIndex: 'totalWeight',
      width: 100,
      align: 'right',
      type: 'weight',
    },
    {
      title: i18next.t('modules.pages.purchaseInbound.colTotalWeighWeight'),
      dataIndex: 'totalWeighWeightTon',
      width: 110,
      align: 'right',
      type: 'weight',
    },
    {
      title: i18next.t('modules.pages.purchaseInbound.colWeightAdjustment'),
      dataIndex: 'totalWeightAdjustmentTon',
      width: 90,
      align: 'right',
      type: 'weight',
    },
    {
      title: i18next.t('modules.columns.totalAmount'),
      dataIndex: 'totalAmount',
      width: 100,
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
  defaultHiddenColumnKeys: [
    'settlementCompanyName',
    'totalWeightAdjustmentTon',
    'remark',
    'purchaseOrderNo',
  ],
  /*
   * 只读详情面走方案 B（顶栏卡 + 业务信息卡 + 明细卡 + 极简表格）。
   *
   * 本模块没有指标插槽，因此不渲染指标卡；其余结构与销售订单共用同一套组件，
   * 明细表的合计行按默认口径（行数/数量/重量/金额）由 `detailSummary` 提供。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.docInfoTitle'),
  detailHeaderSource: {
    typeLabel: i18next.t('modules.pages.purchaseInbound.colPurchaseOrderNo'),
    key: 'purchaseOrderNo',
  },
  detailInfoHiddenKeys: ['inboundNo', 'purchaseOrderNo'],
  // 明细表尾合计：与销售订单共用同一口径（行数/数量/重量/金额）
  detailSummary: ({ items }) => buildDefaultLineItemSummary(items),
  detailFields: [
    {
      label: i18next.t('modules.pages.purchaseInbound.colInboundNo'),
      key: 'inboundNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseInbound.colPurchaseOrderNo'),
      key: 'purchaseOrderNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseInbound.colSupplier'),
      key: 'supplierName',
      row: 1,
    },
    {
      label: i18next.t('modules.columns.settlementCompany'),
      key: 'settlementCompanyName',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseInbound.colInboundDate'),
      key: 'inboundDate',
      type: 'date',
      row: 1,
    },
    {
      label: i18next.t('modules.columns.totalWeight'),
      key: 'totalWeight',
      type: 'weight',
      row: 2,
    },
    {
      label: i18next.t('modules.pages.purchaseInbound.colTotalWeighWeight'),
      key: 'totalWeighWeightTon',
      type: 'weight',
      row: 3,
    },
    {
      label: i18next.t('modules.pages.purchaseInbound.colWeightAdjustment'),
      key: 'totalWeightAdjustmentTon',
      type: 'weight',
      row: 3,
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
      label: i18next.t('modules.columns.remark'),
      key: 'remark',
      row: 4,
      fullRow: true,
    },
  ],
  formFields: [
    {
      /*
       * 必须是 `inboundNo`：后端 PurchaseInboundResponse / 前端响应 schema 都只有
       * `inboundNo`，此前误写成 `orderNo`（采购订单的字段名），导致编辑页「入库单号」
       * 永远为空。单号由后端自动生成，在顶栏单据元信息回显。
       */
      key: 'inboundNo',
      label: i18next.t('modules.pages.purchaseInbound.formOrderNo'),
      type: 'input',
      disabled: true,
      row: 1,
      colSpan: 8,
    },
    {
      key: 'purchaseOrderNo',
      label: i18next.t('modules.pages.purchaseInbound.colPurchaseOrderNo'),
      type: 'input',
      disabled: true,
      placeholder: i18next.t(
        'modules.pages.purchaseInbound.placeholderParentImport',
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
      /* 唯一录入行（24 栅格）：供应商(16) + 入库日期(8)；只读结算主体上浮至顶栏。 */
      key: 'supplierId',
      label: i18next.t('modules.pages.purchaseInbound.colSupplier'),
      type: 'select',
      required: true,
      options: getSupplierOptions,
      row: 2,
      colSpan: 16,
    },
    {
      key: 'inboundDate',
      label: i18next.t('modules.pages.purchaseInbound.formInboundDate'),
      type: 'date',
      required: true,
      row: 2,
      colSpan: 8,
    },
    {
      key: 'totalWeight',
      label: i18next.t('modules.pages.purchaseInbound.formTotalWeight'),
      type: 'input',
      disabled: true,
      row: 3,
      colSpan: 12,
    },
    {
      key: 'totalAmount',
      label: i18next.t('modules.pages.purchaseInbound.formTotalAmount'),
      type: 'input',
      disabled: true,
      row: 3,
      colSpan: 12,
    },
    {
      key: 'remark',
      label: i18next.t('modules.columns.remark'),
      type: 'input',
      row: 4,
      colSpan: 24,
    },
  ],
  parentImport: {
    parentModuleKey: 'purchase-order',
    label: i18next.t('modules.pages.purchaseInbound.parentImportLabel'),
    parentFieldKey: 'purchaseOrderNo',
    parentDisplayFieldKey: 'orderNo',
    buttonText: i18next.t('modules.pages.purchaseInbound.parentImportButton'),
    candidateQueryType: 'purchase-order-import',
    /*
     * 单选导入：一张采购入库单只能关联一张采购订单。多选合并能力已下线
     * （不传 allowMultipleSelection 即弹层单选框 + 点行即选中）。
     * 后端与 module-editor-validation 的混来源校验是同一口径的兜底。
     */
    remainingQuantityKey: 'remainingQuantity',
    buildParentFilters: buildPurchaseInboundParentFilters,
    hiddenSelectorColumnKeys: ['status'],
    mapParentToDraft: mapPurchaseOrderToInboundDraft,
    validateParentImport: validatePurchaseInboundParentImport,
    transformItems: transformPurchaseOrderItemsToInboundItems,
  },
  ...purchaseInboundItemColumnOutputs,
  data: [],
  buildOverview: buildPurchaseInboundOverview,
  statusMap,
  rowHighlightStatuses: [DOCUMENT_STATUS.DRAFT],
}
