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
import { renderDocumentReferenceNo } from '../shared/document-reference'
import {
  BILL_STATUS_LABEL,
  ORDER_NO_FILTER_LABEL,
  SUPPLIER_NAME_LABEL,
} from '../shared/filter-labels'
import { actionSet } from '../shared/shared'
import { resolveModuleItemColumnConfig } from '../shared/shared-item-column-utils'
import { statusMap as sharedStatusMap } from '../shared/shared-status'
import {
  buildPurchaseOrderOverview,
  renderPurchaseOrderAmount,
  renderPurchaseOrderAmountDifference,
  renderPurchaseOrderReceiptProgress,
  renderPurchaseOrderWeightVariance,
} from './purchase-order-rules'
import { renderDerivedQuantity } from './sales-order-rules'

// 行尾只读派生列：未入库件数由后端聚合返回，仅用于展示。
type PurchaseOrderDerivedItemColumnKey =
  'remainingQuantity' | 'weightVarianceTon'

// 采购订单明细列：批号版结构 + 实际重量列（位于重量吨之后、单价之前）。
// 行尾追加只读「未入库」件数（订单量 − 已入库量），仅用于展示。
const purchaseOrderItemColumnConfig: ModuleItemColumnConfig<PurchaseOrderDerivedItemColumnKey> =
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
      'actualWeightTon',
      'weightVarianceTon',
      'unitPrice',
      'amount',
      'remainingQuantity',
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
    // 采购专属语义：暂定件重/暂定重量按计划计，码头过磅重为实测结果。
    overrides: {
      pieceWeightTon: {
        labelKey: 'modules.pages.purchaseOrder.itemLabelPieceWeightTon',
      },
      weightTon: {
        labelKey: 'modules.pages.purchaseOrder.itemLabelWeightTon',
      },
      actualWeightTon: {
        labelKey: 'modules.pages.purchaseOrder.itemLabelActualWeightTon',
      },
    },
    privateColumns: [
      {
        title: i18next.t('modules.pages.purchaseOrder.weightVarianceTon'),
        dataIndex: 'weightVarianceTon',
        width: 96,
        align: 'right',
        type: 'weight',
        render: renderPurchaseOrderWeightVariance,
      },
      {
        title: i18next.t('modules.columns.remainingQuantity'),
        dataIndex: 'remainingQuantity',
        width: 96,
        align: 'right',
        type: 'count',
        render: renderDerivedQuantity,
      },
    ],
    // 未入库件数与磅差列仅在只读展示场景暴露，采购订单编辑器默认隐藏，避免干扰录单。
    hiddenByDefault: ['remainingQuantity', 'weightVarianceTon'],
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
const purchaseOrderItemColumnOutputs = resolveModuleItemColumnConfig(
  purchaseOrderItemColumnConfig,
)

// 采购订单整单交付：已审核=等待入库（未发货），完成采购=已全部入库（由入库审核自动触发）。
const purchaseOrderStatusMap = {
  ...sharedStatusMap,
  草稿: { ...sharedStatusMap.草稿, hint: '未审核，可编辑' },
  已审核: { ...sharedStatusMap.已审核, hint: '已审核，等待入库（未发货）' },
  完成采购: { ...sharedStatusMap.完成采购, hint: '已全部入库，采购完成' },
}

export const purchaseOrdersPageConfig: ModulePageConfig = {
  key: 'purchase-order',
  title: i18next.t('modules.pages.purchaseOrder.title'),
  kicker: 'Purchase',
  description: i18next.t('modules.pages.purchaseOrder.description'),
  primaryNoKey: 'orderNo',
  actions: actionSet,
  filters: [
    {
      key: 'keyword',
      label: ORDER_NO_FILTER_LABEL,
      type: 'input',
      placeholder: i18next.t('modules.pages.purchaseOrder.placeholderOrderNo'),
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
        DOCUMENT_STATUS.PURCHASE_COMPLETED,
      ),
      // 让位给第一行行尾的订单日期：状态与结算主体一起下移到第二行
      row: 2,
    },
    {
      key: 'settlementCompanyId',
      label: i18next.t('modules.pages.purchaseOrder.colSettlementCompany'),
      type: 'segmented',
      options: getSettlementCompanyOptions,
      row: 2,
    },
    {
      key: 'orderDate',
      label: i18next.t('modules.pages.purchaseOrder.filterOrderDate'),
      type: 'dateRange',
      showQuickDateFilter: false,
      row: 1,
      defaultDateRange: false,
    },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.purchaseOrder.colOrderNo'),
      dataIndex: 'orderNo',
      width: 190,
      render: renderDocumentReferenceNo,
    },
    {
      title: i18next.t('modules.pages.purchaseOrder.colSupplier'),
      dataIndex: 'supplierName',
      width: 140,
    },
    {
      title: i18next.t('modules.pages.purchaseOrder.colSettlementCompany'),
      dataIndex: 'settlementCompanyName',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.purchaseOrder.colBuyer'),
      dataIndex: 'buyerName',
      width: 110,
    },
    {
      title: i18next.t('modules.pages.purchaseOrder.colOrderDate'),
      dataIndex: 'orderDate',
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
      /*
       * 「金额」一列按状态显示：未过磅=暂定总金额（带橙色标签），已过磅=实际货值。
       * 暂定与实际互斥（后端 totalActualAmount 未过磅时为 null），此前两列并列会让
       * 已结算的行同时挂着「暂定」标签，语义矛盾且多占 110px。
       * dataIndex 仍取 totalAmount：未过磅行按它排序，已过磅行由渲染函数改读实际值。
       */
      title: i18next.t('modules.pages.purchaseOrder.colAmount'),
      dataIndex: 'totalAmount',
      width: 150,
      align: 'right',
      type: 'amount',
      render: renderPurchaseOrderAmount,
    },
    {
      title: i18next.t('modules.pages.purchaseOrder.colAmountDifference'),
      dataIndex: 'totalAmountDifference',
      // 「需补款 / 需退款 + 金额」为书面表述, 比单字标签更长, 120 会截断
      width: 150,
      align: 'right',
      type: 'amount',
      render: renderPurchaseOrderAmountDifference,
    },
    {
      /*
       * 「入库进度」吞掉原「未入库」列：剩余件数是「总件数 − 已入库」的减法结果，
       * 合并后（部分入库 · 还剩 3）既省 96px，也不用用户自己相减。
       * 收满时只显示「已全部入库」（已含收满之意），悬浮显示「已入库 12 / 20」。
       */
      title: i18next.t('modules.pages.purchaseOrder.colReceiptProgress'),
      dataIndex: 'totalReceivedQuantity',
      // 「未入库 · 还剩 20」比旧的"已入 0 / 20"更长，太窄会截断件数
      width: 200,
      align: 'center',
      render: renderPurchaseOrderReceiptProgress,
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
      width: 120,
    },
  ],
  defaultHiddenColumnKeys: ['buyerName', 'remark'],
  /*
   * 只读详情面走方案 B（顶栏卡 + 业务信息卡 + 明细卡 + 极简表格）。
   * 明细合计与销售订单同一口径（行数/数量/重量/金额）。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.docInfoTitle'),
  detailInfoHiddenKeys: ['orderNo'],
  detailSummary: ({ items }) => buildDefaultLineItemSummary(items),
  detailFields: [
    {
      label: i18next.t('modules.pages.purchaseOrder.colSupplier'),
      key: 'supplierName',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseOrder.colSettlementCompany'),
      key: 'settlementCompanyName',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseOrder.colOrderNo'),
      key: 'orderNo',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseOrder.colOrderDate'),
      key: 'orderDate',
      type: 'date',
      row: 1,
    },
    {
      label: i18next.t('modules.pages.purchaseOrder.colBuyer'),
      key: 'buyerName',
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
    /*
     * 行 3：后端聚合返回的只读派生量（实际货值 / 差额 / 入库进度 / 未入库件数）。
     * 与列表同口径：key 与列一致，详情取值自动复用列 render（空值补「-」、差额标注补退款、
     * 入库进度三态、强制结单留痕），不在配置里另写一份展示口径。
     */
    {
      label: i18next.t('modules.pages.purchaseOrder.colActualAmount'),
      key: 'totalActualAmount',
      type: 'amount',
      row: 3,
    },
    {
      label: i18next.t('modules.pages.purchaseOrder.colAmountDifference'),
      key: 'totalAmountDifference',
      type: 'amount',
      row: 3,
    },
    {
      label: i18next.t('modules.pages.purchaseOrder.colReceiptProgress'),
      key: 'totalReceivedQuantity',
      row: 3,
    },
    {
      label: i18next.t('modules.columns.remainingQuantity'),
      key: 'totalRemainingQuantity',
      row: 3,
    },
    {
      label: i18next.t('modules.columns.remark'),
      key: 'remark',
      row: 4,
      fullRow: true,
    },
  ],
  formFields: [
    /*
     * 融合推荐版表头：
     * - 顶栏元信息（row 1）：订单编号 + 采购员（自动上浮至弹层顶栏）；
     * - 唯一录入行（row 2，24 栅格）：供应商(10) + 结算主体(8) + 订单日期(6)；
     * - 底栏汇总（row 3）：总重量 + 总金额（仅隐藏保值，由固定底栏实时展示）；
     * - 底部备注（row 4）：自动下沉至明细表下方。
     */
    {
      key: 'orderNo',
      label: i18next.t('modules.pages.purchaseOrder.colOrderNo'),
      type: 'input',
      required: true,
      row: 1,
      colSpan: 12,
    },
    {
      key: 'buyerName',
      label: i18next.t('modules.pages.purchaseOrder.colBuyer'),
      type: 'input',
      required: true,
      disabled: true,
      row: 1,
      colSpan: 12,
    },
    {
      key: 'supplierId',
      label: i18next.t('modules.pages.purchaseOrder.colSupplier'),
      type: 'select',
      required: true,
      options: getSupplierOptions,
      row: 2,
      colSpan: 10,
    },
    {
      /* 结算主体紧跟供应商：两者回答同一个问题「这笔钱跟谁结算」。 */
      key: 'settlementCompanyId',
      label: i18next.t('modules.pages.purchaseOrder.colSettlementCompany'),
      type: 'select',
      required: true,
      options: getSettlementCompanyOptions,
      row: 2,
      colSpan: 8,
    },
    {
      key: 'orderDate',
      label: i18next.t('modules.pages.purchaseOrder.colOrderDate'),
      type: 'date',
      required: true,
      row: 2,
      colSpan: 6,
    },
    {
      key: 'totalWeight',
      label: i18next.t('modules.pages.purchaseOrder.formTotalWeight'),
      type: 'input',
      disabled: true,
      row: 3,
      colSpan: 12,
    },
    {
      key: 'totalAmount',
      label: i18next.t('modules.pages.purchaseOrder.formTotalAmount'),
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
  ...purchaseOrderItemColumnOutputs,
  data: [],
  buildOverview: buildPurchaseOrderOverview,
  statusMap: purchaseOrderStatusMap,
  rowHighlightStatuses: [DOCUMENT_STATUS.DRAFT],
}
