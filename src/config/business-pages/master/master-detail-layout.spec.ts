import i18next from 'i18next'
import { describe, expect, it } from 'vitest'
import '@/i18n'
import { carriersPageConfig } from '@/config/business-pages/master/carrier-page'
import { customersPageConfig } from '@/config/business-pages/master/customer-page'
import { buildMasterPageConfig } from '@/config/business-pages/master/master-page-config-factory'
import { masterWarehousePageConfigs } from '@/config/business-pages/master/master-warehouse-pages'
import { materialCategoriesPageConfig } from '@/config/business-pages/master/material-categories-page'
import { materialsPageConfig } from '@/config/business-pages/master/material-page'
import { masterProjectPageConfigs } from '@/config/business-pages/master/project-page'
import { suppliersPageConfig } from '@/config/business-pages/master/supplier-page'
import { groupFieldsByRow } from '@/module-system/presentation/module-field-layout'
import type { ModulePageConfig } from '@/types/module-page'
import { getModuleFormFieldSpan } from '@/views/modules/editor-wizard'

/**
 * 7 个配置驱动主数据页面的布局、详情 Modal、表单 24 栅格与实时多语言守卫。
 *
 * <p>核心契约：</p>
 * <ul>
 *   <li>7 个主数据均无 `itemColumns` —— 列表行不再渲染空白「+」展开按钮，改为通过
 *       「眼睛」按钮与右键菜单「查看详情」打开 AntD v6 居中详情 Modal（方案 B 卡片版式）；</li>
 *   <li>全部表单行按 24 栅格排布零溢出（`rowSpan <= 24`），状态下拉均必填且禁止清空；</li>
 *   <li>`buildMasterPageConfig` 随 `i18next` 语言实时切换中/英文。</li>
 * </ul>
 */
const MASTER_CONFIGS: { name: string; config: ModulePageConfig }[] = [
  { name: 'customer', config: customersPageConfig },
  { name: 'supplier', config: suppliersPageConfig },
  { name: 'carrier', config: carriersPageConfig },
  {
    name: 'project',
    config: masterProjectPageConfigs.project,
  },
  {
    name: 'warehouse',
    config: masterWarehousePageConfigs.warehouse,
  },
  { name: 'material', config: materialsPageConfig },
  { name: 'material-categories', config: materialCategoriesPageConfig },
]

describe('主数据详情已统一为卡片式版式（方案 B · AntD v6 Modal）', () => {
  it('7 个主数据模块都声明了 detailLayout: inline 与信息卡标题', () => {
    expect(MASTER_CONFIGS).toHaveLength(7)
    for (const { name, config } of MASTER_CONFIGS) {
      expect(config, `${name} 缺少页面配置`).toBeTruthy()
      expect(config.detailLayout, `${name} 未声明 detailLayout`).toBe('inline')
      expect(
        config.detailInfoTitle,
        `${name} 缺少信息卡标题（detailInfoTitle）`,
      ).toBeTruthy()
    }
  })

  it('主数据没有明细列（不渲染空白 + 行展开，改为打开居中详情 Modal）', () => {
    for (const { name, config } of MASTER_CONFIGS) {
      expect(config.itemColumns, `${name} 不应有 itemColumns`).toBeUndefined()
      expect(
        config.detailItemColumns,
        `${name} 不应有 detailItemColumns`,
      ).toBeUndefined()
      expect(
        config.detailFields.length,
        `${name} 必须声明 detailFields 以供详情 Modal 展示`,
      ).toBeGreaterThan(0)
    }
  })

  it('主单号被 detailInfoHiddenKeys 隐藏，避免顶栏与字段网格重复同一串编码', () => {
    for (const { name, config } of MASTER_CONFIGS) {
      const primaryNoKey = config.primaryNoKey
      expect(primaryNoKey, `${name} 缺少 primaryNoKey`).toBeTruthy()
      expect(
        config.detailInfoHiddenKeys,
        `${name} 缺少 detailInfoHiddenKeys`,
      ).toContain(primaryNoKey as string)
      const detailKeys = (config.detailFields ?? []).map((field) => field.key)
      for (const hiddenKey of config.detailInfoHiddenKeys ?? []) {
        expect(
          detailKeys,
          `${name} 的隐藏键 ${hiddenKey} 不在 detailFields 里`,
        ).toContain(hiddenKey)
      }
    }
  })

  it('除物料外，顶栏都通过 detailHeaderMeta 承担名称，字段网格里不再重复', () => {
    for (const { name, config } of MASTER_CONFIGS) {
      if (name === 'material') {
        expect(config.detailHeaderMeta).toBeUndefined()
        continue
      }
      expect(
        config.detailHeaderMeta,
        `${name} 缺少 detailHeaderMeta`,
      ).toBeTruthy()
      const nameKey = config.detailHeaderMeta?.key as string
      expect(
        config.detailInfoHiddenKeys,
        `${name} 的名称字段未从字段网格隐藏`,
      ).toContain(nameKey)
    }
  })
})

describe('7 个主数据表单与列表结构契约（AntD v6 24 栅格 / 状态不可清空 / 实时 i18n）', () => {
  it('所有主数据表单每行严格 ≤ 24 栅格（零 30 列溢出）且状态下拉必填不可清空', () => {
    for (const { name, config } of MASTER_CONFIGS) {
      const formFields = config.formFields ?? []
      const rows = groupFieldsByRow(formFields)
      for (const row of rows) {
        const span = row.reduce(
          (sum, field) => sum + getModuleFormFieldSpan(field, 'default'),
          0,
        )
        expect(
          span,
          `${name} 行 [${row.map((f) => f.key).join(', ')}] 栅格总宽 ${span} 超过 24`,
        ).toBeLessThanOrEqual(24)
      }

      const statusField = formFields.find((field) => field.key === 'status')
      expect(statusField, `${name} 缺少 status 字段`).toBeDefined()
      expect(statusField?.required, `${name}.status 必须必填`).toBe(true)
      expect(statusField?.allowClear, `${name}.status 禁止 allowClear`).toBe(
        false,
      )
    }
  })

  it('商品资料：商品编码放首位列，筛选主行包含关键字/类别/状态/类型', () => {
    expect(materialsPageConfig.columns[0]?.dataIndex).toBe('materialCode')
    const row1Keys = materialsPageConfig.filters
      .filter((f) => f.row === 1)
      .map((f) => f.key)
    expect(row1Keys).toEqual(['keyword', 'category', 'status', 'materialType'])
  })

  it('项目资料：3 个筛选项均显式声明 row: 1，顺序稳定为 关键字 → 客户 → 状态', () => {
    expect(
      masterProjectPageConfigs.project.filters.map((f) => ({
        key: f.key,
        row: f.row,
      })),
    ).toEqual([
      { key: 'keyword', row: 1 },
      { key: 'customerId', row: 1 },
      { key: 'status', row: 1 },
    ])
  })

  it('物流方：移除 2 步向导，改为动态 1..N 车辆列表并在详情页展示全部车辆', () => {
    expect(carriersPageConfig.formSteps).toBeUndefined()
    const vehiclesField = (carriersPageConfig.formFields ?? []).find(
      (f) => f.key === 'vehicles',
    )
    expect(vehiclesField?.colSpan).toBe(24)
    expect(typeof vehiclesField?.render).toBe('function')
    expect(
      carriersPageConfig.detailFields.some((f) => f.key === 'vehicles'),
    ).toBe(true)
  })

  it('buildMasterPageConfig 随语言切换实时产出中/英文配置', async () => {
    try {
      await i18next.changeLanguage('en-US')
      for (const { name } of MASTER_CONFIGS) {
        const enConfig = buildMasterPageConfig(name)
        expect(enConfig).toBeDefined()
        expect(enConfig?.statusMap?.NORMAL?.text).toBe('Normal')
        expect(enConfig?.statusMap?.DISABLED?.text).toBe('Disabled')
      }
      expect(buildMasterPageConfig('customer')?.title).toBe('Customers')
      expect(buildMasterPageConfig('material')?.title).toBe('Materials')

      await i18next.changeLanguage('zh-CN')
      expect(buildMasterPageConfig('customer')?.title).toBe('客户资料')
      expect(buildMasterPageConfig('material')?.title).toBe('商品资料')
      expect(buildMasterPageConfig('customer')?.statusMap?.NORMAL?.text).toBe(
        '正常',
      )
    } finally {
      await i18next.changeLanguage('zh-CN')
    }
  })
})
