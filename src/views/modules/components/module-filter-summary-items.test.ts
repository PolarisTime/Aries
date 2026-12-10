import { describe, expect, it } from 'vitest'
import '@/i18n'
import i18n from 'i18next'
import type { ModulePageConfig } from '@/types/module-page'
import { buildActiveFilterSummaryItems } from './module-filter-summary-items'

const TEST_CONFIG: Pick<ModulePageConfig, 'filters'> = {
  filters: [
    { key: 'orderNo', label: '单据编号', type: 'input' },
    {
      key: 'status',
      label: '单据状态',
      type: 'segmented',
      options: [
        { label: '草稿', value: 'DRAFT' },
        { label: '完成销售', value: 'SALES_COMPLETED' },
      ],
    },
    { key: 'deliveryDate', label: '送货日期', type: 'dateRange' },
  ],
}

describe('buildActiveFilterSummaryItems', () => {
  it('只提取与默认值不同的条件并解析可读展示值', async () => {
    await i18n.changeLanguage('zh-CN')
    const defaultFilters = {
      deliveryDate: ['2026-09-08', '2027-01-08'],
    }
    const items = buildActiveFilterSummaryItems({
      config: TEST_CONFIG,
      defaultFilters,
      submittedFilters: {
        deliveryDate: ['2026-09-08', '2027-01-08'],
        status: 'DRAFT',
        orderNo: 'SO-2026',
        keyword: '',
      },
      t: i18n.t,
    })

    expect(items).toEqual([
      { key: 'status', label: '单据状态', value: '草稿' },
      { key: 'orderNo', label: '单据编号', value: 'SO-2026' },
    ])
  })

  it('日期区间被改为非默认值时格式化为 ISO 短区间文本', async () => {
    await i18n.changeLanguage('zh-CN')
    const items = buildActiveFilterSummaryItems({
      config: TEST_CONFIG,
      defaultFilters: {
        deliveryDate: ['2026-09-08', '2027-01-08'],
      },
      submittedFilters: {
        deliveryDate: ['2026-11-09', '2026-12-08'],
      },
      t: i18n.t,
    })

    expect(items).toEqual([
      {
        key: 'deliveryDate',
        label: '送货日期',
        value: '2026-11-09 ~ 2026-12-08',
      },
    ])
  })
})
