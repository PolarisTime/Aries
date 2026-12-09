import i18next from 'i18next'
import { enabledStatusOptions } from '@/constants/module-options'
import { STATUS } from '@/constants/status-constants'
import { getSettlementCompanyOptions } from '@/module-system/core/module-option-resolvers'
import type { ModulePageConfig } from '@/types/module-page'
import { actionSet, buildMasterOverview, statusMap } from '../shared/shared'
import { masterStatusFilter } from '../shared/shared-filters'

export const carriersPageConfig: ModulePageConfig = {
  key: 'carrier',
  title: i18next.t('modules.pages.carrier.title'),
  kicker: 'Master Data',
  description: i18next.t('modules.pages.carrier.description'),
  primaryNoKey: 'carrierCode',
  showGeneratedPrimaryNoOnCreate: true,
  actions: actionSet,
  filters: [
    {
      key: 'keyword',
      label: i18next.t('modules.filter.keyword'),
      type: 'input',
      placeholder: i18next.t('modules.pages.carrier.placeholderKeyword'),
    },
    { ...masterStatusFilter },
  ],
  columns: [
    {
      title: i18next.t('modules.pages.carrier.colCarrierCode'),
      dataIndex: 'carrierCode',
      width: 140,
    },
    {
      title: i18next.t('modules.pages.carrier.colCarrierName'),
      dataIndex: 'carrierName',
      width: 180,
      /* 弹性列：宽屏时由「名称」吃掉富余，其余列宽度不变（见 distributeSurplusWidth） */
      flex: 1,
    },
    {
      title: i18next.t('modules.pages.carrier.colContactName'),
      dataIndex: 'contactName',
      width: 110,
    },
    {
      title: i18next.t('modules.pages.carrier.colContactPhone'),
      dataIndex: 'contactPhone',
      width: 140,
    },
    {
      title: i18next.t('modules.pages.carrier.colVehicleType'),
      dataIndex: 'vehicleType',
      width: 120,
    },
    {
      title: i18next.t('modules.pages.carrier.colPriceMode'),
      dataIndex: 'priceMode',
      width: 100,
      align: 'center',
    },
    {
      title: i18next.t('modules.pages.carrier.colDefaultSettlementCompany'),
      dataIndex: 'defaultSettlementCompanyName',
      width: 180,
    },
    {
      title: i18next.t('modules.columns.status'),
      dataIndex: 'status',
      width: 100,
      type: 'status',
      align: 'center',
    },
    {
      title: i18next.t('modules.columns.remark'),
      dataIndex: 'remark',
      width: 180,
    },
  ],
  defaultHiddenColumnKeys: ['contactPhone', 'vehicleType', 'remark'],
  detailFields: [
    {
      label: i18next.t('modules.pages.carrier.colCarrierCode'),
      key: 'carrierCode',
    },
    {
      label: i18next.t('modules.pages.carrier.colCarrierName'),
      key: 'carrierName',
    },
    {
      label: i18next.t('modules.pages.carrier.colContactName'),
      key: 'contactName',
    },
    {
      label: i18next.t('modules.pages.carrier.colContactPhone'),
      key: 'contactPhone',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehiclePlate'),
      key: 'vehiclePlate',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehicleContact'),
      key: 'vehicleContact',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehiclePhone'),
      key: 'vehiclePhone',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehiclePlate2'),
      key: 'vehiclePlate2',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehicleContact2'),
      key: 'vehicleContact2',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehiclePhone2'),
      key: 'vehiclePhone2',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehiclePlate3'),
      key: 'vehiclePlate3',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehicleContact3'),
      key: 'vehicleContact3',
    },
    {
      label: i18next.t('modules.pages.carrier.colVehiclePhone3'),
      key: 'vehiclePhone3',
    },
    {
      label: i18next.t('modules.pages.carrier.colPriceMode'),
      key: 'priceMode',
    },
    {
      label: i18next.t('modules.pages.carrier.colDefaultSettlementCompany'),
      key: 'defaultSettlementCompanyName',
    },
    {
      label: i18next.t('modules.columns.status'),
      key: 'status',
      type: 'status',
    },
    { label: i18next.t('modules.columns.remark'), key: 'remark' },
  ],
  detailColumnCount: 4,
  /*
   * 主数据详情切「卡片式版式」（方案 B）：顶栏身份卡 + 无边框字段网格。
   * 顶栏已承担「编码 + 状态 + 名称」，字段网格里不再重复这三项。
   */
  detailLayout: 'inline',
  detailInfoTitle: i18next.t('modules.detailCards.masterInfoTitle'),
  detailHeaderMeta: {
    label: `${i18next.t('modules.pages.carrier.colCarrierName')}：`,
    key: 'carrierName',
  },
  detailInfoHiddenKeys: ['carrierCode', 'carrierName'],
  /*
   * 字段长度上限：标量字段来自后端 `CarrierRequest` 的 @Size；三辆车的扁平字段
   * (vehiclePlate/Contact/Phone/Remark 各 1~3) 由 carrier-vehicle-adapter 组装成
   * `VehicleItem`，上限取其 @Size —— plate 16 / contact 32 / phone 20 / remark 64
   * （leo: master/carrier/web/dto/CarrierRequest.java、VehicleItem.java），与 md_carrier / md_vehicle 列宽一致。
   * 默认结算主体是 select、状态是固定枚举，不声明 maxLength。
   */
  /*
   * 两步录入：21 个字段一屏放得下，但「基本信息」和「车辆/报价」是两类心智模型，
   * 分两步可以让第一步只留必填与常用字段。字段少（≤10）时不要这么做。
   */
  formSteps: [
    { title: i18next.t('modules.formSections.basic') },
    { title: i18next.t('modules.formSections.vehicle') },
  ],
  formFields: [
    {
      key: 'carrierCode',
      colSpan: 12,
      formStep: 1,
      section: i18next.t('modules.formSections.basic'),
      label: i18next.t('modules.pages.carrier.colCarrierCode'),
      type: 'input',
      maxLength: 64,
      required: true,
      disabled: true,
      placeholder: i18next.t(
        'modules.editorWorkspace.autoGeneratedPlaceholder',
      ),
      row: 1,
    },
    {
      key: 'carrierName',
      colSpan: 12,
      formStep: 1,
      section: i18next.t('modules.formSections.basic'),
      label: i18next.t('modules.pages.carrier.colCarrierName'),
      type: 'input',
      maxLength: 128,
      required: true,
      row: 1,
    },
    {
      key: 'contactName',
      colSpan: 12,
      formStep: 1,
      section: i18next.t('modules.formSections.basic'),
      label: i18next.t('modules.pages.carrier.colContactName'),
      type: 'input',
      maxLength: 32,
      row: 1,
    },
    {
      key: 'contactPhone',
      colSpan: 12,
      formStep: 1,
      section: i18next.t('modules.formSections.basic'),
      label: i18next.t('modules.pages.carrier.colContactPhone'),
      type: 'input',
      maxLength: 20,
      row: 1,
    },
    {
      key: 'vehiclePlate',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehiclePlate'),
      type: 'input',
      maxLength: 16,
      row: 2,
    },
    {
      key: 'vehicleContact',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehicleContact'),
      type: 'input',
      maxLength: 32,
      row: 2,
    },
    {
      key: 'vehiclePhone',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehiclePhone'),
      type: 'input',
      maxLength: 20,
      row: 2,
    },
    {
      key: 'vehicleRemark',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehicleRemark'),
      type: 'input',
      maxLength: 64,
      row: 2,
    },
    {
      key: 'vehiclePlate2',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehiclePlate2'),
      type: 'input',
      maxLength: 16,
      row: 3,
    },
    {
      key: 'vehicleContact2',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehicleContact2'),
      type: 'input',
      maxLength: 32,
      row: 3,
    },
    {
      key: 'vehiclePhone2',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehiclePhone2'),
      type: 'input',
      maxLength: 20,
      row: 3,
    },
    {
      key: 'vehicleRemark2',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehicleRemark2'),
      type: 'input',
      maxLength: 64,
      row: 3,
    },
    {
      key: 'vehiclePlate3',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehiclePlate3'),
      type: 'input',
      maxLength: 16,
      row: 4,
    },
    {
      key: 'vehicleContact3',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehicleContact3'),
      type: 'input',
      maxLength: 32,
      row: 4,
    },
    {
      key: 'vehiclePhone3',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehiclePhone3'),
      type: 'input',
      maxLength: 20,
      row: 4,
    },
    {
      key: 'vehicleRemark3',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.formVehicleRemark3'),
      type: 'input',
      maxLength: 64,
      row: 4,
    },
    {
      // 后端 CarrierRequest 有 vehicleType，列表列也展示了它，但此前表单没有该字段
      // （只能看到、不能改）。接入通用列表页时一并补上，与结算方式同排。
      key: 'vehicleType',
      colSpan: 12,
      formStep: 2,
      section: i18next.t('modules.formSections.vehicle'),
      label: i18next.t('modules.pages.carrier.colVehicleType'),
      type: 'input',
      maxLength: 64,
      row: 5,
    },
    {
      key: 'defaultSettlementCompanyId',
      colSpan: 12,
      formStep: 1,
      section: i18next.t('modules.formSections.settlement'),
      label: i18next.t('modules.pages.carrier.colDefaultSettlementCompany'),
      type: 'select',
      required: true,
      options: getSettlementCompanyOptions,
      row: 5,
    },
    {
      key: 'priceMode',
      colSpan: 12,
      formStep: 1,
      section: i18next.t('modules.formSections.settlement'),
      label: i18next.t('modules.pages.carrier.colPriceMode'),
      type: 'input',
      maxLength: 32,
      row: 5,
    },
    {
      key: 'status',
      colSpan: 12,
      formStep: 1,
      section: i18next.t('modules.formSections.settlement'),
      label: i18next.t('modules.columns.status'),
      type: 'select',
      defaultValue: STATUS.NORMAL,
      options: enabledStatusOptions,
      row: 5,
    },
    {
      key: 'remark',
      formStep: 1,
      section: i18next.t('modules.formSections.settlement'),
      label: i18next.t('modules.columns.remark'),
      type: 'textarea',
      maxLength: 255,
      row: 6,
      fullRow: true,
    },
  ],
  data: [],
  buildOverview: buildMasterOverview,
  statusMap,
  rowHighlightStatuses: [STATUS.DISABLED],
  /*
   * saveFields 已收敛到 `config/module-page-schema.ts`（schema 优先于配置，两处并存时
   * 改这里不会生效）。那里按**后端契约**声明：vehicles 是聚合数组，不是 16 个扁平字段。
   */
}
