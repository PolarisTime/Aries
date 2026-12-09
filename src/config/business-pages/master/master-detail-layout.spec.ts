import { describe, expect, it } from 'vitest'
import { carriersPageConfig } from '@/config/business-pages/master/carrier-page'
import { customersPageConfig } from '@/config/business-pages/master/customer-page'
import { masterWarehousePageConfigs } from '@/config/business-pages/master/master-warehouse-pages'
import { materialCategoriesPageConfig } from '@/config/business-pages/master/material-categories-page'
import { materialsPageConfig } from '@/config/business-pages/master/material-page'
import { masterProjectPageConfigs } from '@/config/business-pages/master/project-page'
import { suppliersPageConfig } from '@/config/business-pages/master/supplier-page'
import type { ModulePageConfig } from '@/types/module-page'

/**
 * 主数据详情「卡片式版式（方案 B）」的配置守卫。
 *
 * <p>背景：这 7 个主数据模块原先走缺省 `descriptions` 分支（带边框的双列 `Descriptions`），
 * 与交易单据的卡片式详情是两种观感。改成方案 B 只是**配置开关**（`detailLayout: 'inline'`），
 * 没有类型层面的约束 —— 谁把这个字段删掉，页面会静默退回旧版外观且所有测试仍然绿。
 * 因此这里把「已迁方案 B」这件事固化成断言。</p>
 *
 * <p>同时锁住两条容易漂移的口径：</p>
 * <ul>
 *   <li>这 7 个模块**没有明细列** —— 一旦某个模块加上 `itemColumns`，方案 B 的明细卡就会
 *       出现，`{hasItemColumns ? null : detailActions}` 的按钮落点也随之切换，外观与按钮位置
 *       都会变；</li>
 *   <li>`detailInfoHiddenKeys` 必须覆盖主单号，否则同一个编号会在顶栏与字段网格里各出现一次
 *       （顶栏已在 `ModuleDetailHeader` 里用 `getPrimaryNo` 渲染）。</li>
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

describe('主数据详情已统一为卡片式版式（方案 B）', () => {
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

  it('主数据没有明细列，方案 B 下不会多出一张空的明细卡', () => {
    for (const { name, config } of MASTER_CONFIGS) {
      expect(config.itemColumns, `${name} 不应有 itemColumns`).toBeUndefined()
      expect(
        config.detailItemColumns,
        `${name} 不应有 detailItemColumns`,
      ).toBeUndefined()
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
      // 隐藏键必须真的出现在 detailFields 里，否则是「藏了一个不存在的字段」的死配置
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
        // 物料没有单一「名称」字段（身份 = 材质 + 品牌 + 规格），有意不配 meta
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
