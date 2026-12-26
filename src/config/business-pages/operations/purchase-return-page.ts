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
import { BILL_STATUS_LABEL, SUPPLIER_NAME_LABEL } from '../shared/filter-labels'
import { actionSet, statusMap } from '../shared/shared'
import { resolveModuleItemColumnConfig } from '../shared/shared-item-column-utils'
import {
  buildPurchaseReturnOverview,
  renderPurchaseReturnRefundStatus,
} from './purchase-return-rules'

/*
 * 采购退货明细：复用交易基础列，并在重量之后插入「结算方式」——
 * 结算方式是**来源采购入库明细的快照**（理算 / 过磅 / 混合），决定吨位口径
 * （过磅行的实退磅重可在来源导入弹窗里改），只读展示，不进入可编辑列。
 */
const purchaseReturnItemColumnConfig: ModuleItemColumnConfig = {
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
    'settlementMode',
    'quantity',
    'quantityUnit',
    'pieceWeightTon',
    'weightTon',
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
const purchaseReturnItemColumnOutputs = resolveModuleItemColumnConfig(
  purchaseReturnItemColumnConfig,
)

export const purchaseReturnPageConfig: ModulePageConfig = {
  key: 'purchase-return',
  // 与菜单/页签共用同一个 `pages.purchase-return`，不另造一份页面标题文案。
  title: i18next.t('pages.purchase-return'),
  kicker: 'Purchase',
  description: i18next.t('modules.pages.purchaseReturn.description'),
  primaryNoKey: 'returnNo',
  /* 来源入库单号与采购订单号都是只读快照，显式声明让抬头排序把它们排到段末。 */
  sourceNoKeys: ['sourceInboundNo', 'purchaseOrderNo'],
  actions: actionSet,
  /*
   * 筛选器**只用契约白名单**（`operationModuleEndpointContracts['purchase-return']
   * .nativeFilterKeys`）：keyword / productKeyword / supplierId / supplierName /
   * settlementCompanyId / status + 退货日期区间（returnDate → startDate / endDate）。
   * 白名单外的 key 会被 `getUnsupportedFilterKeys` 直接抛错。
   *
   * `settlementCompanyId` 已在白名单登记、后端 `PurchaseReturnController#page` 也确实消费
   * （`@RequestParam(required = false) @Positive Long settlementCompanyId`）；
   * **当前页面没有放这个筛选器，是产品口径的选择，不是契约限制** —— 需要时直接加即可用。
   */
  filters: [
    {
      key: 'keyword',
      label: i18next.t('modules.pages.purchaseReturn.filterReturnNo'),
      type: 'input',
      placeholder: i18next.t(
        'modules.pages.purchaseReturn.placeholderReturnNo',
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
      ),
    },
    {
      key: 'returnDate',
      label: i18next.t('modules.pages.purchaseReturn.filterReturnDate'),
      type: 'dateRange',
      row: 2,
    },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.purchaseReturn.colReturnNo'),
      dataIndex: 'returnNo',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colSourceInboundNo'),
      dataIndex: 'sourceInboundNo',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colPurchaseOrderNo'),
      dataIndex: 'purchaseOrderNo',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colSupplier'),
      dataIndex: 'supplierName',
      width: 160,
    },
    {
      title: i18next.t('modules.columns.warehouse'),
      dataIndex: 'warehouseName',
      width: 120,
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colReturnDate'),
      dataIndex: 'returnDate',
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
      width: 120,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colRefundedAmount'),
      dataIndex: 'refundedAmount',
      width: 120,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colUnrefundedAmount'),
      dataIndex: 'unrefundedAmount',
      width: 120,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colRefundStatus'),
      dataIndex: 'refundStatus',
      width: 120,
      render: (value) =>
        renderPurchaseReturnRefundStatus(value, (key) => i18next.t(key)),
    },
    {
      title: i18next.t('modules.columns.status'),
      dataIndex: 'status',
      width: 110,
      type: 'status',
      align: 'center',
    },
    {
      title: i18next.t('modules.pages.purchaseReturn.colReason'),
      dataIndex: 'reason',
      width: 180,
    },
    {
      title: i18next.t('modules.columns.remark'),
      dataIndex: 'remark',
      width: 180,
    },
  ],
  defaultHiddenColumnKeys: ['purchaseOrderNo', 'reason', 'remark'],
  /*
   * 只读详情面走方案 B（顶栏卡 + 业务信息卡 + 明细卡 + 极简表格）；
   * 明细表尾合计与采购入库/销售退货共用同一口径（行数/数量/重量/金额）。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.docInfoTitle'),
  detailHeaderSource: {
    typeLabel: i18next.t('modules.pages.purchaseReturn.colSourceInboundNo'),
    key: 'sourceInboundNo',
  },
  detailInfoHiddenKeys: ['returnNo', 'sourceInboundNo'],
  detailSummary: ({ items }) => buildDefaultLineItemSummary(items),
  detailFields: [
    {
      label: i18next.t('modules.pages.purchaseReturn.colReturnNo'),
      key: 'returnNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colSourceInboundNo'),
      key: 'sourceInboundNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colPurchaseOrderNo'),
      key: 'purchaseOrderNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colSupplier'),
      key: 'supplierName',
      row: 1,
    },
    {
      label: i18next.t('modules.columns.settlementCompany'),
      key: 'settlementCompanyName',
      row: 2,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colReturnDate'),
      key: 'returnDate',
      type: 'date',
      row: 2,
    },
    {
      label: i18next.t('modules.columns.warehouse'),
      key: 'warehouseName',
      row: 2,
    },
    {
      label: i18next.t('modules.columns.status'),
      key: 'status',
      type: 'status',
      row: 2,
    },
    {
      label: i18next.t('modules.columns.totalWeight'),
      key: 'totalWeight',
      type: 'weight',
      row: 3,
    },
    {
      label: i18next.t('modules.columns.totalAmount'),
      key: 'totalAmount',
      type: 'amount',
      row: 3,
      emphasis: true,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colRefundedAmount'),
      key: 'refundedAmount',
      type: 'amount',
      row: 3,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colUnrefundedAmount'),
      key: 'unrefundedAmount',
      type: 'amount',
      row: 3,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colRefundStatus'),
      key: 'refundStatus',
      row: 4,
    },
    {
      label: i18next.t('modules.pages.purchaseReturn.colReason'),
      key: 'reason',
      row: 4,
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
      key: 'returnNo',
      label: i18next.t('modules.pages.purchaseReturn.colReturnNo'),
      type: 'input',
      disabled: true,
      placeholder: i18next.t(
        'modules.pages.purchaseReturn.placeholderReturnNoFromSource',
      ),
      row: 1,
      colSpan: 12,
    },
    {
      key: 'sourceInboundNo',
      label: i18next.t('modules.pages.purchaseReturn.colSourceInboundNo'),
      type: 'input',
      disabled: true,
      placeholder: i18next.t(
        'modules.pages.purchaseReturn.placeholderSourceInboundNo',
      ),
      row: 1,
      colSpan: 12,
    },
    {
      key: 'supplierId',
      label: i18next.t('modules.pages.purchaseReturn.colSupplier'),
      type: 'select',
      required: true,
      options: getSupplierOptions,
      row: 2,
      colSpan: 10,
    },
    {
      key: 'settlementCompanyId',
      label: i18next.t('modules.columns.settlementCompany'),
      type: 'select',
      options: getSettlementCompanyOptions,
      disabled: true,
      row: 2,
      colSpan: 9,
    },
    {
      key: 'returnDate',
      label: i18next.t('modules.pages.purchaseReturn.colReturnDate'),
      type: 'date',
      required: true,
      row: 2,
      colSpan: 5,
    },
    {
      key: 'reason',
      label: i18next.t('modules.pages.purchaseReturn.colReason'),
      type: 'input',
      row: 3,
      colSpan: 12,
    },
    {
      key: 'remark',
      label: i18next.t('modules.columns.remark'),
      type: 'input',
      row: 3,
      colSpan: 12,
    },
  ],
  ...purchaseReturnItemColumnOutputs,
  data: [],
  buildOverview: buildPurchaseReturnOverview,
  statusMap,
  rowHighlightStatuses: [DOCUMENT_STATUS.DRAFT],
}
