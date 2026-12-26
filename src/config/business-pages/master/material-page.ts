import i18next from 'i18next'
import { INTERNAL_WEIGHT_PRECISION } from '@/constants/precision'
import { STATUS } from '@/constants/status-constants'
import {
  getLengthOptions,
  getMaterialCategoryOptions,
  materialCategoryOptions,
  materialGradeOptions,
} from '@/module-system/core/module-option-resolvers'
import type { ModulePageConfig } from '@/types/module-page'
import {
  buildEnabledStatusOptions,
  buildMasterActionSet,
  buildMasterStatusFilter,
  buildMasterStatusMap,
} from './master-shared'
import {
  buildMaterialOverview,
  isPhysicalMaterialFieldVisible,
} from './material-rules'

/**
 * 商品资料（`/material`）页面配置 —— **当前真实渲染路径的权威配置**。
 *
 * <p>主编码（`materialCode`）放列首位；筛选栏按高频顺序「关键字 → 类别 → 状态 → 商品类型 → 材质」
 * 排列，保证「状态」常驻主行不被折叠；表单每行严格 24 栅格（零 30 列溢出），「附加费用」下
 * `material` 字段标签由 `resolveMaterialFieldLabel` 动态切为「费用名称」。</p>
 */
export function createMaterialPageConfig(): ModulePageConfig {
  const basicSection = i18next.t('modules.formSections.basic')
  const weightPriceSection = i18next.t('modules.formSections.weightPrice')
  const otherSection = i18next.t('modules.formSections.other')
  const materialTypeOptions = [
    {
      label: i18next.t('modules.pages.material.materialTypePhysical'),
      value: '实体商品',
    },
    {
      label: i18next.t('modules.pages.material.materialTypeExpense'),
      value: '附加费用',
    },
  ]

  return {
    key: 'material',
    title: i18next.t('modules.pages.material.materials'),
    kicker: 'Master Data',
    description: i18next.t('modules.pages.material.materialDesc'),
    primaryNoKey: 'materialCode',
    showGeneratedPrimaryNoOnCreate: true,
    actions: buildMasterActionSet(),
    filters: [
      {
        key: 'keyword',
        label: i18next.t('modules.pages.material.keyword'),
        type: 'input',
        placeholder: i18next.t('modules.pages.material.materialPlaceholder'),
        row: 1,
      },
      {
        key: 'category',
        label: i18next.t('modules.pages.material.category'),
        type: 'select',
        options: materialCategoryOptions,
        row: 1,
      },
      buildMasterStatusFilter(1),
      {
        key: 'materialType',
        label: i18next.t('modules.pages.material.materialType'),
        type: 'select',
        options: materialTypeOptions,
        row: 1,
      },
      {
        key: 'material',
        label: i18next.t('modules.pages.material.material'),
        type: 'select',
        options: materialGradeOptions,
        row: 2,
      },
    ],
    columns: [
      {
        title: i18next.t('modules.pages.material.materialCode'),
        dataIndex: 'materialCode',
        width: 180,
      },
      {
        title: i18next.t('modules.pages.material.materialType'),
        dataIndex: 'materialType',
        width: 96,
      },
      {
        title: i18next.t('modules.pages.material.brand'),
        dataIndex: 'brand',
        width: 120,
      },
      {
        title: i18next.t('modules.pages.material.material'),
        dataIndex: 'material',
        width: 120,
      },
      {
        title: i18next.t('modules.pages.material.category'),
        dataIndex: 'category',
        width: 110,
      },
      {
        title: i18next.t('modules.pages.material.spec'),
        dataIndex: 'spec',
        width: 100,
      },
      {
        title: i18next.t('modules.pages.material.length'),
        dataIndex: 'length',
        width: 100,
      },
      {
        title: i18next.t('modules.pages.material.unit'),
        dataIndex: 'unit',
        width: 90,
      },
      {
        title: i18next.t('modules.pages.material.qtyUnit'),
        dataIndex: 'quantityUnit',
        width: 90,
      },
      {
        title: i18next.t('modules.pages.material.pieceWeightTon'),
        dataIndex: 'pieceWeightTon',
        width: 110,
        align: 'right',
        type: 'weight',
      },
      {
        title: i18next.t('modules.pages.material.pcsPerBundle'),
        dataIndex: 'piecesPerBundle',
        width: 110,
        align: 'right',
        type: 'count',
      },
      {
        title: i18next.t('modules.pages.material.unitPrice'),
        dataIndex: 'unitPrice',
        width: 100,
        align: 'right',
        type: 'amount',
      },
      {
        title: i18next.t('modules.columns.status'),
        dataIndex: 'status',
        width: 100,
        type: 'status',
        align: 'center',
      },
      {
        title: i18next.t('modules.pages.material.remark'),
        dataIndex: 'remark',
        width: 180,
      },
    ],
    defaultHiddenColumnKeys: [
      'pieceWeightTon',
      'piecesPerBundle',
      'unitPrice',
      'remark',
    ],
    detailFields: [
      {
        label: i18next.t('modules.pages.material.materialCode'),
        key: 'materialCode',
      },
      {
        label: i18next.t('modules.pages.material.materialType'),
        key: 'materialType',
      },
      { label: i18next.t('modules.pages.material.brand'), key: 'brand' },
      { label: i18next.t('modules.pages.material.material'), key: 'material' },
      { label: i18next.t('modules.pages.material.category'), key: 'category' },
      { label: i18next.t('modules.pages.material.spec'), key: 'spec' },
      { label: i18next.t('modules.pages.material.length'), key: 'length' },
      { label: i18next.t('modules.pages.material.unit'), key: 'unit' },
      {
        label: i18next.t('modules.pages.material.qtyUnit'),
        key: 'quantityUnit',
      },
      {
        label: i18next.t('modules.pages.material.pieceWeightTon'),
        key: 'pieceWeightTon',
        type: 'weight',
      },
      {
        label: i18next.t('modules.pages.material.pcsPerBundle'),
        key: 'piecesPerBundle',
        type: 'count',
      },
      {
        label: i18next.t('modules.pages.material.unitPrice'),
        key: 'unitPrice',
        type: 'amount',
      },
      {
        label: i18next.t('modules.columns.status'),
        key: 'status',
        type: 'status',
      },
      { label: i18next.t('modules.pages.material.remark'), key: 'remark' },
    ],
    detailLayout: 'inline',
    detailInfoTitle: i18next.t('modules.detailCards.masterInfoTitle'),
    detailInfoHiddenKeys: ['materialCode'],
    formFields: [
      {
        key: 'materialType',
        section: basicSection,
        label: i18next.t('modules.pages.material.materialType'),
        type: 'select',
        required: true,
        allowClear: false,
        defaultValue: '实体商品',
        options: materialTypeOptions,
        row: 1,
      },
      {
        key: 'category',
        section: basicSection,
        label: i18next.t('modules.pages.material.category'),
        type: 'select',
        required: true,
        options: getMaterialCategoryOptions,
        row: 1,
        visibleWhen: isPhysicalMaterialFieldVisible,
      },
      {
        key: 'brand',
        section: basicSection,
        label: i18next.t('modules.pages.material.brand'),
        type: 'input',
        required: true,
        // 与后端 MaterialRequest `@Size(max = 64)` 对齐。
        maxLength: 64,
        row: 1,
        visibleWhen: isPhysicalMaterialFieldVisible,
      },
      {
        key: 'material',
        section: basicSection,
        label: i18next.t('modules.pages.material.material'),
        type: 'input',
        required: true,
        // 与后端 MaterialRequest `@Size(max = 16)` 对齐。
        maxLength: 16,
        row: 1,
      },
      {
        key: 'spec',
        section: basicSection,
        label: i18next.t('modules.pages.material.spec'),
        type: 'input',
        required: true,
        // 与后端 MaterialRequest `@Size(max = 64)` 对齐。
        maxLength: 64,
        row: 2,
        visibleWhen: isPhysicalMaterialFieldVisible,
      },
      {
        key: 'length',
        section: basicSection,
        label: i18next.t('modules.pages.material.length'),
        type: 'select',
        required: true,
        options: getLengthOptions,
        row: 2,
        visibleWhen: isPhysicalMaterialFieldVisible,
      },
      {
        key: 'unit',
        section: basicSection,
        label: i18next.t('modules.pages.material.unit'),
        type: 'input',
        required: true,
        // 与后端 MaterialRequest `@Size(max = 8)` 对齐。
        maxLength: 8,
        row: 2,
      },
      {
        key: 'materialCode',
        section: basicSection,
        label: i18next.t('modules.pages.material.materialCode'),
        type: 'input',
        required: true,
        disabled: true,
        // 与后端 MaterialRequest `@Size(max = 64)`、md_material.material_code varchar(64) 对齐。
        maxLength: 64,
        placeholder: i18next.t(
          'modules.editorWorkspace.autoGeneratedPlaceholder',
        ),
        row: 2,
      },
      {
        key: 'quantityUnit',
        section: weightPriceSection,
        label: i18next.t('modules.pages.material.qtyUnit'),
        type: 'input',
        required: true,
        // 与后端 MaterialRequest `@Size(max = 8)` 对齐。
        maxLength: 8,
        row: 3,
        visibleWhen: isPhysicalMaterialFieldVisible,
      },
      {
        key: 'pieceWeightTon',
        section: weightPriceSection,
        label: i18next.t('modules.pages.material.pieceWeightTon'),
        type: 'number',
        required: true,
        min: 0,
        precision: INTERNAL_WEIGHT_PRECISION,
        defaultValue: 0,
        row: 3,
        visibleWhen: isPhysicalMaterialFieldVisible,
      },
      {
        key: 'piecesPerBundle',
        section: weightPriceSection,
        label: i18next.t('modules.pages.material.pcsPerBundle'),
        type: 'number',
        required: true,
        min: 0,
        precision: 0,
        defaultValue: 0,
        row: 3,
        visibleWhen: isPhysicalMaterialFieldVisible,
      },
      {
        key: 'unitPrice',
        section: weightPriceSection,
        label: i18next.t('modules.pages.material.unitPrice'),
        type: 'number',
        required: true,
        min: 0,
        precision: 2,
        defaultValue: 0,
        row: 3,
      },
      {
        key: 'status',
        section: otherSection,
        label: i18next.t('modules.columns.status'),
        type: 'select',
        required: true,
        allowClear: false,
        defaultValue: STATUS.NORMAL,
        options: buildEnabledStatusOptions(),
        colSpan: 12,
        row: 4,
      },
      {
        key: 'remark',
        section: otherSection,
        label: i18next.t('modules.pages.material.remark'),
        type: 'textarea',
        // 与后端 MaterialRequest `@Size(max = 255)` 对齐。
        maxLength: 255,
        row: 5,
        fullRow: true,
      },
    ],
    data: [],
    buildOverview: buildMaterialOverview,
    statusMap: buildMasterStatusMap(),
    // 禁用商品在列表里降级显示：仍可查看/编辑，但一眼看出不能再被单据选中
    rowHighlightStatuses: [STATUS.DISABLED],
  }
}

export const materialsPageConfig: ModulePageConfig = createMaterialPageConfig()
