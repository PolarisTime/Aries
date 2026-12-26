import i18next from 'i18next'
import { createElement } from 'react'
import { STATUS } from '@/constants/status-constants'
import { getSettlementCompanyOptions } from '@/module-system/core/module-option-resolvers'
import type { ModulePageConfig } from '@/types/module-page'
import { CarrierVehiclesField } from '@/views/modules/components/CarrierVehiclesField'
import { buildMasterOverview } from '../shared/shared'
import { formatCarrierVehicles } from './carrier-vehicle-adapter'
import {
  buildEnabledStatusOptions,
  buildMasterActionSet,
  buildMasterStatusFilter,
  buildMasterStatusMap,
} from './master-shared'

export function createCarrierPageConfig(): ModulePageConfig {
  const basicSection = i18next.t('modules.formSections.basic')
  const settlementSection = i18next.t('modules.formSections.settlement')
  const vehicleSection = i18next.t('modules.formSections.vehicle')
  const otherSection = i18next.t('modules.formSections.other')

  return {
    key: 'carrier',
    title: i18next.t('modules.pages.carrier.title'),
    kicker: 'Master Data',
    description: i18next.t('modules.pages.carrier.description'),
    primaryNoKey: 'carrierCode',
    showGeneratedPrimaryNoOnCreate: true,
    actions: buildMasterActionSet(),
    filters: [
      {
        key: 'keyword',
        label: i18next.t('modules.filter.keyword'),
        type: 'input',
        placeholder: i18next.t('modules.pages.carrier.placeholderKeyword'),
      },
      buildMasterStatusFilter(),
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
        title: i18next.t('modules.pages.carrier.colVehicles', {
          defaultValue: '登记车辆',
        }),
        dataIndex: 'vehicles',
        width: 240,
        render: formatCarrierVehicles,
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
    defaultHiddenColumnKeys: [
      'contactPhone',
      'vehicleType',
      'vehicles',
      'remark',
    ],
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
        label: i18next.t('modules.pages.carrier.colVehicleType'),
        key: 'vehicleType',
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
      {
        label: i18next.t('modules.pages.carrier.colVehicles', {
          defaultValue: '登记车辆',
        }),
        key: 'vehicles',
        fullRow: true,
      },
      {
        label: i18next.t('modules.columns.remark'),
        key: 'remark',
        fullRow: true,
      },
    ],
    detailColumnCount: 4,
    detailLayout: 'inline',
    detailInfoTitle: i18next.t('modules.detailCards.masterInfoTitle'),
    detailHeaderMeta: {
      label: `${i18next.t('modules.pages.carrier.colCarrierName')}：`,
      key: 'carrierName',
    },
    detailInfoHiddenKeys: ['carrierCode', 'carrierName'],
    /*
     * 取消笨重的 2 步向导与 3 辆车硬编码槽位：改用单页分区弹窗（基本信息 → 结算与计价 → 动态车辆清单 → 备注），
     * 支持 0..N 辆车自由增删，彻底消除第 4 辆起不可见的问题。
     */
    formFields: [
      {
        key: 'carrierCode',
        section: basicSection,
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
        section: basicSection,
        label: i18next.t('modules.pages.carrier.colCarrierName'),
        type: 'input',
        maxLength: 128,
        required: true,
        row: 1,
      },
      {
        key: 'contactName',
        section: basicSection,
        label: i18next.t('modules.pages.carrier.colContactName'),
        type: 'input',
        maxLength: 32,
        row: 1,
      },
      {
        key: 'contactPhone',
        section: basicSection,
        label: i18next.t('modules.pages.carrier.colContactPhone'),
        type: 'input',
        maxLength: 20,
        row: 1,
      },
      {
        key: 'defaultSettlementCompanyId',
        section: settlementSection,
        label: i18next.t('modules.pages.carrier.colDefaultSettlementCompany'),
        type: 'select',
        required: true,
        allowClear: false,
        options: getSettlementCompanyOptions,
        row: 2,
      },
      {
        key: 'priceMode',
        section: settlementSection,
        label: i18next.t('modules.pages.carrier.colPriceMode'),
        type: 'input',
        maxLength: 32,
        row: 2,
      },
      {
        key: 'vehicleType',
        section: settlementSection,
        label: i18next.t('modules.pages.carrier.colVehicleType'),
        type: 'input',
        maxLength: 64,
        row: 2,
      },
      {
        key: 'status',
        section: settlementSection,
        label: i18next.t('modules.columns.status'),
        type: 'select',
        required: true,
        allowClear: false,
        defaultValue: STATUS.NORMAL,
        options: buildEnabledStatusOptions(),
        row: 2,
      },
      {
        key: 'vehicles',
        section: vehicleSection,
        label: i18next.t('modules.pages.carrier.colVehicles', {
          defaultValue: '登记车辆',
        }),
        type: 'input',
        colSpan: 24,
        row: 3,
        render: (context) =>
          createElement(CarrierVehiclesField, {
            disabled: context.disabled,
            label: context.label,
          }),
      },
      {
        key: 'remark',
        section: otherSection,
        label: i18next.t('modules.columns.remark'),
        type: 'textarea',
        maxLength: 255,
        row: 4,
        fullRow: true,
      },
    ],
    data: [],
    buildOverview: buildMasterOverview,
    statusMap: buildMasterStatusMap(),
    rowHighlightStatuses: [STATUS.DISABLED],
  }
}

export const carriersPageConfig: ModulePageConfig = createCarrierPageConfig()
