import i18next from 'i18next'
import { withDeletedDocumentStatus } from '@/constants/module-options'
import { INTERNAL_WEIGHT_PRECISION } from '@/constants/precision'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { getSettlementCompanyOptions } from '@/module-system/core/module-option-resolvers'
import { getCarrierEntityOptions } from '@/queries/master/carrier-options'
import type {
  ModuleItemColumnConfig,
  ModulePageConfig,
} from '@/types/module-page'
import { AUDIT_STATUS_LABEL, CARRIER_NAME_LABEL } from '../shared/filter-labels'
import { SETTLEMENT_COMPANY_LABEL } from '../shared/settlement-company'
import { statusMap } from '../shared/shared'
import { resolveModuleItemColumnConfig } from '../shared/shared-item-column-utils'
import {
  buildFreightStatementOverview,
  buildFreightStatementParentFilters,
  mapFreightBillToFreightStatementDraft,
  transformFreightBillItemsToFreightStatementItems,
  validateFreightStatementParentImport,
} from './freight-statement-rules'

// 物流对账单明细列：客户/项目在分组行展示，金额在分组行合计。
const freightStatementItemColumnConfig: ModuleItemColumnConfig = {
  include: [
    'sourceNo',
    'warehouseName',
    'brand',
    'spec',
    'material',
    'category',
    'length',
    'quantity',
    'quantityUnit',
    'pieceWeightTon',
    'weightTon',
  ],
  overrides: {
    sourceNo: { width: 180 },
    warehouseName: { labelKey: 'modules.columns.warehouse', width: 132 },
    brand: { width: 92 },
    spec: { width: 128 },
    material: { width: 92 },
    category: { width: 84 },
    length: { width: 70 },
    quantity: { width: 76 },
    pieceWeightTon: { width: 90 },
  },
  projections: {
    saveResult: [
      'brand',
      'material',
      'spec',
      'length',
      'quantity',
      'weightTon',
    ],
  },
}
const freightStatementItemColumnOutputs = resolveModuleItemColumnConfig(
  freightStatementItemColumnConfig,
)

export const freightStatementPageConfig: ModulePageConfig = {
  key: 'freight-statement',
  title: i18next.t('modules.pages.freightStatement.freightStatement'),
  kicker: 'Statements',
  description: i18next.t('modules.pages.freightStatement.freightStatementDesc'),
  primaryNoKey: 'statementNo',
  actions: [
    {
      key: 'generate_freight_statement',
      label: i18next.t(
        'modules.pages.freightStatement.generateFreightStatement',
      ),
      type: 'primary',
    },
    {
      key: 'view_freight_summary',
      label: i18next.t('modules.pages.freightStatement.viewFreightSummary'),
      type: 'default',
    },
  ],
  filters: [
    {
      key: 'carrierId',
      label: CARRIER_NAME_LABEL,
      type: 'select',
      options: getCarrierEntityOptions,
    },
    {
      key: 'settlementCompanyId',
      label: SETTLEMENT_COMPANY_LABEL,
      type: 'select',
      options: getSettlementCompanyOptions,
    },
    {
      key: 'status',
      label: AUDIT_STATUS_LABEL,
      type: 'select',
      options: withDeletedDocumentStatus([
        {
          label: i18next.t('modules.status.draft'),
          value: DOCUMENT_STATUS.DRAFT,
        },
        {
          label: i18next.t('modules.pages.freightStatement.audited'),
          value: DOCUMENT_STATUS.AUDITED,
        },
      ]),
    },
    {
      key: 'endDate',
      label: i18next.t('modules.pages.freightStatement.period'),
      type: 'dateRange',
      row: 1,
    },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.freightStatement.statementNo'),
      dataIndex: 'statementNo',
      width: 170,
    },
    {
      title: i18next.t('modules.pages.freightStatement.carrierCode'),
      dataIndex: 'carrierCode',
      width: 130,
    },
    {
      title: i18next.t('modules.pages.freightStatement.carrier'),
      dataIndex: 'carrierName',
      width: 150,
    },
    {
      title: i18next.t('modules.filter.relatedFreightBill'),
      dataIndex: 'sourceBillNos',
      width: 180,
    },
    {
      title: SETTLEMENT_COMPANY_LABEL,
      dataIndex: 'settlementCompanyName',
      width: 160,
    },
    {
      title: i18next.t('modules.pages.freightStatement.startDate'),
      dataIndex: 'startDate',
      width: 120,
      type: 'date',
    },
    {
      title: i18next.t('modules.pages.freightStatement.endDate'),
      dataIndex: 'endDate',
      width: 120,
      type: 'date',
    },
    {
      title: i18next.t('modules.pages.freightStatement.totalWeight'),
      dataIndex: 'totalWeight',
      width: 116,
      align: 'right',
      type: 'weight',
    },
    {
      title: i18next.t('modules.pages.freightStatement.totalFreight'),
      dataIndex: 'totalFreight',
      width: 110,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.pages.freightStatement.paidAmount'),
      dataIndex: 'paidAmount',
      width: 110,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.pages.freightStatement.unpaidAmount'),
      dataIndex: 'unpaidAmount',
      width: 110,
      align: 'right',
      type: 'amount',
    },
    {
      title: i18next.t('modules.pages.freightStatement.auditStatus'),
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
  defaultHiddenColumnKeys: ['carrierCode', 'remark', 'sourceBillNos'],
  /*
   * 只读详情面走方案 B（顶栏卡 + 业务信息卡 + 明细卡 + 极简表格）。
   * 分组明细由各自的明细分组表渲染，卡片结构同理。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.docInfoTitle'),
  detailInfoHiddenKeys: ['statementNo'],
  detailFields: [
    {
      label: i18next.t('modules.pages.freightStatement.statementNo'),
      key: 'statementNo',
    },
    {
      label: i18next.t('modules.pages.freightStatement.carrier'),
      key: 'carrierName',
    },
    {
      label: i18next.t('modules.filter.relatedFreightBill'),
      key: 'sourceBillNos',
    },
    {
      label: i18next.t('modules.pages.freightStatement.carrierCode'),
      key: 'carrierCode',
    },
    {
      label: SETTLEMENT_COMPANY_LABEL,
      key: 'settlementCompanyName',
    },
    {
      label: i18next.t('modules.pages.freightStatement.startDate'),
      key: 'startDate',
      type: 'date',
    },
    {
      label: i18next.t('modules.pages.freightStatement.endDate'),
      key: 'endDate',
      type: 'date',
    },
    {
      label: i18next.t('modules.pages.freightStatement.totalWeight'),
      key: 'totalWeight',
      type: 'weight',
    },
    {
      label: i18next.t('modules.pages.freightStatement.totalFreight'),
      key: 'totalFreight',
      type: 'amount',
      emphasis: true,
    },
    {
      label: i18next.t('modules.pages.freightStatement.paidAmount'),
      key: 'paidAmount',
      type: 'amount',
    },
    {
      // 后端已返回未付金额（= 总运费 − 已付），列表列默认展示，详情页此前漏配。
      label: i18next.t('modules.pages.freightStatement.unpaidAmount'),
      key: 'unpaidAmount',
      type: 'amount',
    },
    {
      label: i18next.t('modules.pages.freightStatement.auditStatus'),
      key: 'status',
      type: 'status',
    },
    {
      label: i18next.t('modules.pages.freightStatement.attachment'),
      key: 'attachment',
    },
    {
      label: i18next.t('modules.pages.freightStatement.remark'),
      key: 'remark',
      fullRow: true,
    },
  ],
  formFields: [
    {
      key: 'statementNo',
      label: i18next.t('modules.pages.freightStatement.statementNo'),
      type: 'input',
      required: true,
      row: 1,
      colSpan: 12,
    },
    {
      key: 'sourceBillNos',
      label: i18next.t('modules.filter.relatedFreightBill'),
      type: 'input',
      disabled: true,
      row: 1,
      colSpan: 12,
    },
    {
      key: 'carrierId',
      label: i18next.t('modules.pages.freightStatement.carrier'),
      type: 'select',
      required: true,
      options: getCarrierEntityOptions,
      masterOptionRequirements: { carriers: true },
      disabled: true,
      row: 2,
      colSpan: 8,
    },
    {
      key: 'carrierCode',
      label: i18next.t('modules.pages.freightStatement.carrierCode'),
      type: 'input',
      disabled: true,
      row: 2,
      colSpan: 4,
    },
    {
      key: 'settlementCompanyId',
      label: SETTLEMENT_COMPANY_LABEL,
      type: 'select',
      options: getSettlementCompanyOptions,
      disabled: true,
      row: 2,
      colSpan: 8,
    },
    {
      key: 'status',
      label: i18next.t('modules.pages.freightStatement.auditStatus'),
      type: 'select',
      defaultValue: DOCUMENT_STATUS.DRAFT,
      disabled: true,
      options: [
        {
          label: i18next.t('modules.status.draft'),
          value: DOCUMENT_STATUS.DRAFT,
        },
        {
          label: i18next.t('modules.pages.freightStatement.audited'),
          value: DOCUMENT_STATUS.AUDITED,
        },
      ],
      row: 2,
      colSpan: 4,
    },
    {
      key: 'startDate',
      label: i18next.t('modules.pages.freightStatement.startDate'),
      type: 'date',
      required: true,
      disabled: true,
      row: 3,
      colSpan: 6,
    },
    {
      key: 'endDate',
      label: i18next.t('modules.pages.freightStatement.endDate'),
      type: 'date',
      required: true,
      disabled: true,
      row: 3,
      colSpan: 6,
    },
    {
      key: 'totalWeight',
      label: i18next.t('modules.pages.freightStatement.totalWeight'),
      type: 'number',
      required: true,
      min: 0,
      precision: INTERNAL_WEIGHT_PRECISION,
      defaultValue: 0,
      disabled: true,
      row: 3,
      colSpan: 6,
    },
    {
      key: 'totalFreight',
      label: i18next.t('modules.pages.freightStatement.totalFreight'),
      type: 'number',
      required: true,
      min: 0,
      precision: 2,
      defaultValue: 0,
      disabled: true,
      row: 3,
      colSpan: 6,
    },
    {
      key: 'remark',
      label: i18next.t('modules.pages.freightStatement.remark'),
      type: 'textarea',
      row: 4,
      fullRow: true,
    },
  ],
  saveFields: {
    scalar: [
      'statementNo',
      'carrierId',
      'carrierCode',
      'carrierName',
      'settlementCompanyId',
      'settlementCompanyName',
      'startDate',
      'endDate',
      'totalWeight',
      'totalFreight',
      'paidAmount',
      'unpaidAmount',
      'status',
      'attachment',
      'remark',
    ],
    lineItem: ['id', 'sourceFreightBillId', 'sourceFreightBillItemId'],
  },
  parentImport: {
    parentModuleKey: 'freight-bill',
    label: i18next.t('modules.filter.freightBill'),
    parentFieldKey: 'sourceBillNos',
    parentDisplayFieldKey: 'billNo',
    candidateStatementModuleKey: 'freight-statement',
    buttonText: '选择物流单生成明细',
    allowMultipleSelection: true,
    buildParentFilters: buildFreightStatementParentFilters,
    mapParentToDraft: mapFreightBillToFreightStatementDraft,
    validateParentImport: validateFreightStatementParentImport,
    transformItems: transformFreightBillItemsToFreightStatementItems,
  },
  ...freightStatementItemColumnOutputs,
  data: [],
  buildOverview: buildFreightStatementOverview,
  statusMap,
  rowHighlightStatuses: [DOCUMENT_STATUS.DRAFT],
}
