import { describe, expect, it } from 'vitest'
import '@/i18n'
import type { ModuleRecord } from '@/types/module-page'
import {
  buildMaterialOverview,
  isPhysicalMaterialFieldVisible,
  resolveMaterialFieldLabel,
} from './material-rules'

describe('material-rules', () => {
  describe('isPhysicalMaterialFieldVisible', () => {
    it('未选类型时可见', () => {
      expect(isPhysicalMaterialFieldVisible()).toBe(true)
      expect(isPhysicalMaterialFieldVisible({})).toBe(true)
    })

    it('实体商品可见，附加费用不可见', () => {
      expect(isPhysicalMaterialFieldVisible({ materialType: '实体商品' })).toBe(
        true,
      )
      expect(isPhysicalMaterialFieldVisible({ materialType: '附加费用' })).toBe(
        false,
      )
    })
  })

  describe('resolveMaterialFieldLabel', () => {
    it('附加费用下 material 字段动态显示为「费用名称」，实体商品保持「材质」', () => {
      expect(
        resolveMaterialFieldLabel('material', '材质', {
          materialType: '附加费用',
        }),
      ).toBe('费用名称')
      expect(
        resolveMaterialFieldLabel('material', '材质', {
          materialType: '实体商品',
        }),
      ).toBe('材质')
      expect(
        resolveMaterialFieldLabel('unit', '单位', { materialType: '附加费用' }),
      ).toBe('单位')
    })
  })

  describe('buildMaterialOverview', () => {
    it('空行集合返回三个零计数且首项标注 countsRows: true', () => {
      const overview = buildMaterialOverview([])
      expect(overview).toHaveLength(3)
      expect(overview[0].countsRows).toBe(true)
      expect(overview.every((item) => item.value === '0')).toBe(true)
    })

    it('按 canonicalCategory 统一把「螺纹钢」与「直条」都计入理算品类', () => {
      const rows = [
        { category: '螺纹钢' },
        { category: '直条' },
        { category: '盘螺' },
        {},
      ] as unknown as ModuleRecord[]
      const overview = buildMaterialOverview(rows)
      expect(overview[0].value).toBe('4')
      expect(overview[0].countsRows).toBe(true)
      expect(overview[1].value).toBe('2')
      expect(overview[2].value).toBe('2')
    })
  })
})
