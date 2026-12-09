import i18next from 'i18next'
import { enabledStatusOptions } from '@/constants/module-options'
import { STATUS } from '@/constants/status-constants'
import type { ModulePageConfig } from '@/types/module-page'
import { actionSet, buildMasterOverview, statusMap } from '../shared/shared'
import { masterStatusFilter } from '../shared/shared-filters'

export const masterWarehousePageConfigs: Record<string, ModulePageConfig> = {
  warehouse: {
    key: 'warehouse',
    title: i18next.t('modules.pages.masterWarehouse.warehouseMaster'),
    kicker: 'Master Data',
    description: i18next.t('modules.pages.masterWarehouse.warehouseDesc'),
    primaryNoKey: 'warehouseCode',
    showGeneratedPrimaryNoOnCreate: true,
    actions: actionSet,
    filters: [
      {
        key: 'keyword',
        label: i18next.t('modules.pages.masterWarehouse.keyword'),
        type: 'input',
        placeholder: i18next.t(
          'modules.pages.masterWarehouse.warehousePlaceholder',
        ),
      },
      {
        key: 'warehouseType',
        label: i18next.t('modules.pages.masterWarehouse.warehouseType'),
        type: 'select',
        options: [
          {
            label: i18next.t('modules.pages.masterWarehouse.ownWarehouse'),
            value: '自营仓',
          },
          {
            label: i18next.t('modules.pages.masterWarehouse.partnerWarehouse'),
            value: '合作仓',
          },
          {
            label: i18next.t('modules.pages.masterWarehouse.transitWarehouse'),
            value: '中转仓',
          },
          {
            label: i18next.t(
              'modules.pages.masterWarehouse.thirdPartyWarehouse',
            ),
            value: '第三方仓',
          },
        ],
      },
      { ...masterStatusFilter },
    ],
    columns: [
      {
        title: i18next.t('modules.pages.masterWarehouse.warehouseCode'),
        dataIndex: 'warehouseCode',
        width: 140,
      },
      {
        title: i18next.t('modules.pages.masterWarehouse.warehouseName'),
        dataIndex: 'warehouseName',
        width: 160,
        /* 弹性列：宽屏时由「名称」吃掉富余，其余列宽度不变（见 distributeSurplusWidth） */
        flex: 1,
      },
      {
        title: i18next.t('modules.pages.masterWarehouse.warehouseType'),
        dataIndex: 'warehouseType',
        width: 110,
      },
      {
        title: i18next.t('modules.pages.masterWarehouse.contact'),
        dataIndex: 'contactName',
        width: 110,
      },
      {
        title: i18next.t('modules.pages.masterWarehouse.phone'),
        dataIndex: 'contactPhone',
        width: 140,
      },
      {
        title: i18next.t('modules.pages.masterWarehouse.address'),
        dataIndex: 'address',
        width: 240,
      },
      {
        title: i18next.t('modules.pages.masterWarehouse.status'),
        dataIndex: 'status',
        width: 100,
        type: 'status',
        align: 'center',
      },
      {
        title: i18next.t('modules.pages.masterWarehouse.remark'),
        dataIndex: 'remark',
        width: 180,
      },
    ],
    defaultHiddenColumnKeys: ['contactPhone', 'address', 'remark'],
    detailFields: [
      {
        label: i18next.t('modules.pages.masterWarehouse.warehouseCode'),
        key: 'warehouseCode',
      },
      {
        label: i18next.t('modules.pages.masterWarehouse.warehouseName'),
        key: 'warehouseName',
      },
      {
        label: i18next.t('modules.pages.masterWarehouse.warehouseType'),
        key: 'warehouseType',
      },
      {
        label: i18next.t('modules.pages.masterWarehouse.contact'),
        key: 'contactName',
      },
      {
        label: i18next.t('modules.pages.masterWarehouse.phone'),
        key: 'contactPhone',
      },
      {
        label: i18next.t('modules.pages.masterWarehouse.address'),
        key: 'address',
      },
      {
        label: i18next.t('modules.pages.masterWarehouse.status'),
        key: 'status',
        type: 'status',
      },
      {
        label: i18next.t('modules.pages.masterWarehouse.remark'),
        key: 'remark',
      },
    ],
    detailColumnCount: 4,
    /*
     * 主数据详情切「卡片式版式」（方案 B）：顶栏身份卡 + 无边框字段网格。
     * 顶栏已承担「编码 + 状态 + 名称」，字段网格里不再重复这三项。
     */
    detailLayout: 'inline',
    detailInfoTitle: i18next.t('modules.detailCards.masterInfoTitle'),
    detailHeaderMeta: {
      label: `${i18next.t('modules.pages.masterWarehouse.warehouseName')}：`,
      key: 'warehouseName',
    },
    detailInfoHiddenKeys: ['warehouseCode', 'warehouseName'],
    /*
     * 字段长度上限逐字段来自后端 `WarehouseRequest` 的 @Size
     * （leo: src/main/java/com/leo/erp/master/warehouse/web/dto/WarehouseRequest.java）：
     * warehouse_code 64 / warehouse_name 128 / contact_name 32 / contact_phone 20 /
     * address 255 / remark 255，与 md_warehouse 列宽一致。仓库类型是固定枚举(select)，不声明 maxLength。
     */
    formFields: [
      {
        key: 'warehouseCode',
        label: i18next.t('modules.pages.masterWarehouse.warehouseCode'),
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
        key: 'warehouseName',
        label: i18next.t('modules.pages.masterWarehouse.warehouseName'),
        type: 'input',
        maxLength: 128,
        required: true,
        row: 1,
      },
      {
        key: 'warehouseType',
        label: i18next.t('modules.pages.masterWarehouse.warehouseType'),
        type: 'select',
        required: true,
        row: 1,
        options: [
          {
            label: i18next.t('modules.pages.masterWarehouse.ownWarehouse'),
            value: '自营仓',
          },
          {
            label: i18next.t('modules.pages.masterWarehouse.partnerWarehouse'),
            value: '合作仓',
          },
          {
            label: i18next.t('modules.pages.masterWarehouse.transitWarehouse'),
            value: '中转仓',
          },
          {
            label: i18next.t(
              'modules.pages.masterWarehouse.thirdPartyWarehouse',
            ),
            value: '第三方仓',
          },
        ],
      },
      {
        key: 'contactName',
        label: i18next.t('modules.pages.masterWarehouse.contact'),
        type: 'input',
        maxLength: 32,
        row: 1,
      },
      {
        key: 'contactPhone',
        label: i18next.t('modules.pages.masterWarehouse.phone'),
        type: 'input',
        maxLength: 20,
        row: 2,
      },
      {
        key: 'address',
        label: i18next.t('modules.pages.masterWarehouse.address'),
        type: 'input',
        maxLength: 255,
        row: 2,
        fullRow: true,
      },
      {
        key: 'status',
        label: i18next.t('modules.pages.masterWarehouse.status'),
        type: 'select',
        defaultValue: STATUS.NORMAL,
        options: enabledStatusOptions,
        row: 3,
      },
      {
        key: 'remark',
        label: i18next.t('modules.pages.masterWarehouse.remark'),
        type: 'textarea',
        maxLength: 255,
        row: 4,
        fullRow: true,
      },
    ],
    data: [],
    buildOverview: buildMasterOverview,
    statusMap,
    rowHighlightStatuses: [STATUS.DISABLED],
  },
}
