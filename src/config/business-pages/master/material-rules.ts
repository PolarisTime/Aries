import i18next from 'i18next'
import type {
  ModuleOverviewItem,
  ModuleRecord,
  ModuleRecordInput,
} from '@/types/module-page'
import { canonicalCategory } from '@/views/price-compare/core'
import { formatInteger } from '../shared/shared'

export function isPhysicalMaterialFieldVisible(
  form?: ModuleRecordInput,
): boolean {
  return form?.materialType !== '附加费用'
}

/**
 * 商品资料表单字段动态标签（唯一出口）：
 * 附加费用场景下 `material` 字段承载的是「费用名称」而非钢材「材质」，
 * 动态切回正确标签可同时修正标题、占位符与必填提示，消除业务措辞错位。
 */
export function resolveMaterialFieldLabel(
  fieldKey: string,
  defaultLabel: string,
  form?: ModuleRecordInput,
): string {
  if (fieldKey === 'material' && form?.materialType === '附加费用') {
    return i18next.t('modules.pages.material.expenseName', {
      defaultValue: '费用名称',
    })
  }
  return defaultLabel
}

export function buildMaterialOverview(
  rows: ModuleRecord[],
): ModuleOverviewItem[] {
  const isCalculated = (row: ModuleRecord) =>
    canonicalCategory(String(row.category ?? '').trim()) === '螺纹钢'

  return [
    {
      label: i18next.t('modules.pages.material.materialCount'),
      value: formatInteger(rows.length),
      countsRows: true,
    },
    {
      label: i18next.t('modules.pages.material.calculated'),
      value: formatInteger(rows.filter(isCalculated).length),
    },
    {
      label: i18next.t('modules.pages.material.weighed'),
      value: formatInteger(rows.filter((row) => !isCalculated(row)).length),
    },
  ]
}
