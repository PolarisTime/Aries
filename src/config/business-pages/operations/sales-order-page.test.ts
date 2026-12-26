import i18next from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import '@/i18n'
import { moveDocumentNoFieldsToSectionEnd } from '@/module-system/presentation/module-field-layout'
import type { ModulePageConfig } from '@/types/module-page'
import { renderProjectNameCell } from '@/utils/project-display'

let salesOrdersPageConfig: ModulePageConfig

describe('销售订单报单日期配置', () => {
  beforeAll(async () => {
    await i18next.changeLanguage('zh-CN')
    ;({ salesOrdersPageConfig } = await import(
      '@/config/business-pages/operations/sales-order-page'
    ))
  })

  it('表单提供必填的报单日期，且与交货日期、销售员、备注同处第 2 录入行（24 栅格满行）', () => {
    const formFields = salesOrdersPageConfig.formFields ?? []
    const keys = formFields.map((field) => field.key)

    expect(formFields.find((field) => field.key === 'orderDate')).toMatchObject(
      {
        label: '报单日期',
        type: 'date',
        required: true,
        row: 3,
        colSpan: 5,
      },
    )
    expect(keys.indexOf('orderDate')).toBeLessThan(keys.indexOf('deliveryDate'))
  })

  /**
   * 抬头不再分区（2026-11）：原先「基本信息 / 日期与经手」两个 Divider 各占一行、
   * 信息量为零，用户要求移除。配置侧一条 section 都不能留 —— 留下任意一条，
   * `ModuleEditorFormSection` 就会把该段重新渲染成带标题的区块。
   */
  it('抬头不声明任何分区，因此不渲染「基本信息 / 日期与经手」标题', () => {
    const formFields = salesOrdersPageConfig.formFields ?? []
    expect(formFields.length).toBeGreaterThan(0)
    for (const field of formFields) {
      expect(field.section, `${field.key} 不应声明 section`).toBeUndefined()
    }
  })

  /**
   * 表头顺序契约（AntD v6 重设计）：
   * - 顶部单据标识条（row 1）：订单编号 + 采购订单号；
   * - 第 1 录入行（row 2，10+14=24）：客户名称 → 项目名称；
   * - 第 2 录入行（row 3，5+5+4+10=24）：报单日期 → 交货日期 → 销售员 → 备注。
   */
  it('表头行内顺序符合 AntD v6 比例 24 栅格与标识条口径', () => {
    const formFields = salesOrdersPageConfig.formFields ?? []
    const ordered = moveDocumentNoFieldsToSectionEnd(
      formFields,
      [
        salesOrdersPageConfig.primaryNoKey,
        salesOrdersPageConfig.parentImport?.parentFieldKey,
      ].filter((key): key is string => Boolean(key)),
    )
    const keysOfRow = (row: number) =>
      ordered.filter((field) => field.row === row).map((field) => field.key)

    expect(keysOfRow(1)).toEqual(['orderNo', 'purchaseOrderNo'])
    expect(keysOfRow(2)).toEqual(['customerId', 'projectId'])
    expect(keysOfRow(3)).toEqual([
      'orderDate',
      'deliveryDate',
      'salesName',
      'remark',
    ])
  })

  /**
   * 顶栏去重契约（2026-11）：来源单据只放顶栏（chip），关联项目只放信息区。
   *
   * 两条都不允许回退：`detailHeaderMeta` 一旦重新配置，关联项目就会在顶栏与信息区各出现一次；
   * `detailInfoHiddenKeys` 少了 `purchaseOrderNo`，顶栏 chip 与信息区字段又会重复。
   */
  it('顶栏只放来源单据 chip 与单据链入口，关联项目只在信息区', () => {
    expect(salesOrdersPageConfig.detailHeaderSource).toEqual({
      typeLabel: '采购订单号',
      key: 'purchaseOrderNo',
    })
    expect(salesOrdersPageConfig.detailHeaderDocumentFlow).toBe(true)
    expect(salesOrdersPageConfig.detailHeaderMeta).toBeUndefined()
    expect(salesOrdersPageConfig.detailInfoHiddenKeys).toContain(
      'purchaseOrderNo',
    )
  })

  it('列表在交货日期之前展示报单日期列', () => {
    const keys = salesOrdersPageConfig.columns.map((column) => column.dataIndex)

    expect(
      salesOrdersPageConfig.columns.find(
        (column) => column.dataIndex === 'orderDate',
      ),
    ).toMatchObject({ title: '报单日期', width: 120, type: 'date' })
    expect(keys.indexOf('orderDate')).toBeLessThan(keys.indexOf('deliveryDate'))
  })

  it('详情在交货日期之前展示报单日期', () => {
    const keys = salesOrdersPageConfig.detailFields.map((field) => field.key)

    expect(
      salesOrdersPageConfig.detailFields.find(
        (field) => field.key === 'orderDate',
      ),
    ).toMatchObject({ label: '报单日期', type: 'date' })
    expect(keys.indexOf('orderDate')).toBeLessThan(keys.indexOf('deliveryDate'))
  })

  it('筛选栏不新增报单日期条件（保持范围最小）', () => {
    expect(
      salesOrdersPageConfig.filters.some(
        (filter) => filter.key === 'orderDate',
      ),
    ).toBe(false)
  })

  /**
   * 项目下拉的空态必须说明前置条件。
   *
   * <p>项目按客户过滤(未选客户时列表必然为空)。antd 默认只说"暂无数据", 用户分不清是确实
   * 没有项目还是要先选客户 —— 实测新建销售订单时项目下拉就是 0 项, 只报"暂无数据"。
   * 空态写成"请先选择客户"才指向可执行的下一步。</p>
   */
  it('项目字段的下拉空态说明"先选客户"这一前置条件', () => {
    const projectField = (salesOrdersPageConfig.formFields ?? []).find(
      (field) => field.key === 'projectId',
    )
    expect(projectField, '项目字段必须存在').toBeTruthy()
    expect(projectField?.emptyHint).toBeTruthy()
    expect(projectField?.emptyHint).toContain('客户')
  })

  it('「项目名称」列显示「简称（全称）」，无简称时只显示全称', () => {
    const column = salesOrdersPageConfig.columns.find(
      (item) => item.dataIndex === 'projectName',
    )

    expect(column?.render).toBe(renderProjectNameCell)
    expect(column?.width).toBe(240)
    expect(
      column?.render?.(undefined, {
        id: '1',
        projectNameAbbr: '东钢',
        projectName: '广东东钢供应链有限公司',
      }),
    ).toBe('东钢（广东东钢供应链有限公司）')
    expect(
      column?.render?.(undefined, {
        id: '1',
        projectName: '广东东钢供应链有限公司',
      }),
    ).toBe('广东东钢供应链有限公司')
  })
})

/**
 * 交付核定后不再显示「导入采购订单明细」（2026-11-19 用户反馈）。
 *
 * 交付核定与完成销售两个状态下明细已锁定，导入入口必须消失；其余状态行为不变。
 */
describe('销售订单导入采购订单入口的状态门禁', () => {
  it('交付核定与完成销售状态隐藏导入入口', () => {
    expect(salesOrdersPageConfig.parentImport?.hiddenStatuses).toEqual([
      'DELIVERY_VERIFICATION',
      'SALES_COMPLETED',
    ])
  })

  it('状态门禁不依赖表单字段：status 不在 formFields 里注册', () => {
    const keys = (salesOrdersPageConfig.formFields ?? []).map(
      (field) => field.key,
    )
    expect(keys).not.toContain('status')
  })
})
