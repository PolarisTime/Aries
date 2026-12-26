// @vitest-environment jsdom

import { Form } from 'antd'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { AppAntdProvider } from '@/components/AppAntdProvider'
import { customerStatementPageConfig } from '@/config/business-pages/finance/customer-statement-page'
import { customersPageConfig } from '@/config/business-pages/master/customer-page'
import { freightOperationsPageConfigs } from '@/config/business-pages/operations/freight-operations'
import { purchaseOrdersPageConfig } from '@/config/business-pages/operations/purchase-order-page'
import { salesOrdersPageConfig } from '@/config/business-pages/operations/sales-order-page'
import { partitionEditorDocumentHeaderFields } from '@/views/modules/editor-wizard'
import { EditorDocumentMetaStrip } from './EditorDocumentMetaStrip'
import {
  EditorFooterSummary,
  resolveEditorFooterSummaryModel,
} from './EditorFooterSummary'
import { ModuleEditorRemarkBar } from './ModuleEditorRemarkBar'
import { ModuleEditorWorkspaceTitle } from './ModuleEditorWorkspaceTitle'

describe('融合推荐版单据顶栏元信息、底部备注与底栏实时汇总', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('partitionEditorDocumentHeaderFields 按融合版拆离顶栏元信息、底栏汇总与底部备注，主数据保持原样', () => {
    const salesPartition = partitionEditorDocumentHeaderFields({
      config: salesOrdersPageConfig,
      moduleKey: 'sales-order',
      visibleFields: salesOrdersPageConfig.formFields ?? [],
    })
    expect(salesPartition.metaFields.map((field) => field.key)).toEqual([
      'orderNo',
      'purchaseOrderNo',
      'salesName',
    ])
    expect(salesPartition.footerRemarkField?.key).toBe('remark')
    expect(salesPartition.bodyFields.map((field) => field.key)).toEqual([
      'customerId',
      'projectId',
      'orderDate',
      'deliveryDate',
    ])

    const purchasePartition = partitionEditorDocumentHeaderFields({
      config: purchaseOrdersPageConfig,
      moduleKey: 'purchase-order',
      visibleFields: purchaseOrdersPageConfig.formFields ?? [],
    })
    expect(purchasePartition.metaFields.map((field) => field.key)).toEqual([
      'orderNo',
      'buyerName',
    ])
    expect(
      purchasePartition.hiddenDerivedFields.map((field) => field.key),
    ).toEqual(['totalWeight', 'totalAmount'])
    expect(purchasePartition.footerRemarkField?.key).toBe('remark')
    expect(purchasePartition.bodyFields.map((field) => field.key)).toEqual([
      'supplierId',
      'settlementCompanyId',
      'orderDate',
    ])

    const masterPartition = partitionEditorDocumentHeaderFields({
      config: customersPageConfig,
      moduleKey: 'customer',
      visibleFields: customersPageConfig.formFields ?? [],
    })
    expect(masterPartition.metaFields).toEqual([])
    expect(masterPartition.hiddenDerivedFields).toEqual([])
    expect(masterPartition.footerRemarkField).toBeUndefined()
    expect(masterPartition.bodyFields.length).toBe(
      customersPageConfig.formFields?.length ?? 0,
    )
  })

  it('新建态主单号显示「系统自动生成」标签，未关联来源单号时不渲染空占位', () => {
    const { metaFields } = partitionEditorDocumentHeaderFields({
      config: salesOrdersPageConfig,
      moduleKey: 'sales-order',
      visibleFields: salesOrdersPageConfig.formFields ?? [],
    })

    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(EditorDocumentMetaStrip, {
            fields: metaFields,
            primaryNoKey: salesOrdersPageConfig.primaryNoKey,
            parentImport: salesOrdersPageConfig.parentImport,
            formValues: { salesName: '张明' },
          }),
        ),
      )
    })

    const strip = container.querySelector('.editor-doc-meta-strip')
    expect(strip).not.toBeNull()
    expect(strip?.textContent).toContain('订单编号')
    expect(strip?.textContent).toContain('系统自动生成')
    expect(strip?.textContent).toContain('张明')
    expect(strip?.textContent).not.toContain('采购订单号')
  })

  it('编辑态顶栏合一模式展示可复制主单号/来源单号、经手人与项目带出的结算主体', () => {
    const { metaFields } = partitionEditorDocumentHeaderFields({
      config: salesOrdersPageConfig,
      moduleKey: 'sales-order',
      visibleFields: salesOrdersPageConfig.formFields ?? [],
    })

    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(EditorDocumentMetaStrip, {
            variant: 'header',
            fields: metaFields,
            primaryNoKey: salesOrdersPageConfig.primaryNoKey,
            parentImport: salesOrdersPageConfig.parentImport,
            showSettlementCompanySnapshot: true,
            formValues: {
              orderNo: 'SO-20261226-001',
              purchaseOrderNo: 'PO-20261225-008',
              salesName: '张明',
              settlementCompanyName: '熠祺建材',
            },
          }),
        ),
      )
    })

    const strip = container.querySelector('.editor-doc-meta-strip--header')
    expect(strip).not.toBeNull()
    expect(strip?.textContent).toContain('SO-20261226-001')
    expect(strip?.textContent).toContain('PO-20261225-008')
    expect(strip?.textContent).toContain('张明')
    expect(strip?.textContent).toContain('熠祺建材')
    expect(
      strip?.querySelectorAll('.editor-doc-meta-strip__value.tabular-nums'),
    ).toHaveLength(2)
  })

  it('对账单顶栏自动合并起止日期为「对账期间」，并过滤重复状态字段', () => {
    const { metaFields, hiddenDerivedFields } =
      partitionEditorDocumentHeaderFields({
        config: customerStatementPageConfig,
        moduleKey: 'customer-statement',
        visibleFields: customerStatementPageConfig.formFields ?? [],
      })
    expect(hiddenDerivedFields.map((field) => field.key)).toEqual([
      'salesAmount',
      'closingAmount',
      'status',
    ])

    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(EditorDocumentMetaStrip, {
            variant: 'header',
            fields: metaFields,
            primaryNoKey: customerStatementPageConfig.primaryNoKey,
            parentImport: customerStatementPageConfig.parentImport,
            formValues: {
              statementNo: 'CS-20261226-001',
              settlementCompanyId: '2001',
              settlementCompanyName: '熠祺建材',
              startDate: '2026-12-01',
              endDate: '2026-12-26',
              direction: '蓝字',
            },
          }),
        ),
      )
    })

    const strip = container.querySelector('.editor-doc-meta-strip--header')
    expect(strip?.textContent).toContain('对账期间')
    expect(strip?.textContent).toContain('2026-12-01 ~ 2026-12-26')
    expect(strip?.textContent).toContain('熠祺建材')
    expect(strip?.textContent).toContain('蓝字')
  })

  it('物流单顶栏展示 parentImport 派生的关联销售单号，且底栏按结算方式实时汇总总运费', () => {
    const freightConfig = freightOperationsPageConfigs['freight-bill']
    const { metaFields } = partitionEditorDocumentHeaderFields({
      config: freightConfig,
      moduleKey: 'freight-bill',
      visibleFields: freightConfig.formFields ?? [],
    })

    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(EditorDocumentMetaStrip, {
            variant: 'header',
            fields: metaFields,
            primaryNoKey: freightConfig.primaryNoKey,
            parentImport: freightConfig.parentImport,
            formValues: {
              billNo: 'FB-20261226-001',
              sourceOrderNos: 'SO-20261226-001',
              carrierCode: 'CAR-0018',
              settlementCompanyId: '2001',
              settlementCompanyName: '熠祺建材',
            },
          }),
        ),
      )
    })

    expect(container.textContent).toContain('SO-20261226-001')
    expect(container.textContent).toContain('CAR-0018')
    expect(container.textContent).toContain('熠祺建材')

    const freightModel = resolveEditorFooterSummaryModel({
      moduleKey: 'freight-bill',
      items: [{ id: '1', quantity: 5, weightTon: 10.25 }],
      expenseItems: [{ chargeName: '吊装费', amount: 200 }],
      formValues: { settlementMode: 'FIXED', totalFreight: 3800 },
    })
    expect(freightModel).toMatchObject({
      kind: 'freight',
      rowCount: 1,
      totalCount: 5,
      totalWeight: 10.25,
      primaryAmount: 3800,
      expenseTotalAmount: 200,
    })

    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(EditorFooterSummary, {
            moduleKey: 'freight-bill',
            items: [{ id: '1', quantity: 5, weightTon: 10.25 }],
            expenseItems: [{ chargeName: '吊装费', amount: 200 }],
            formValues: { settlementMode: 'FIXED', totalFreight: 3800 },
          }),
        ),
      )
    })
    expect(container.textContent).toContain('10.250')
    expect(container.textContent).toContain('¥3800.00')
    expect(container.textContent).toContain('固定运费')
  })

  it('底部备注栏与主 Form 双向同步并触发 onValuesChange', () => {
    const onValuesChange = vi.fn()
    const { footerRemarkField } = partitionEditorDocumentHeaderFields({
      config: salesOrdersPageConfig,
      moduleKey: 'sales-order',
      visibleFields: salesOrdersPageConfig.formFields ?? [],
    })
    expect(footerRemarkField).toBeDefined()

    let formApi: ReturnType<typeof Form.useForm>[0] | undefined
    function Harness() {
      const [form] = Form.useForm()
      formApi = form
      return createElement(ModuleEditorRemarkBar, {
        field: footerRemarkField!,
        form,
        formValues: { remark: '初始备注' },
        disabled: false,
        onValuesChange,
      })
    }

    act(() => {
      root.render(createElement(AppAntdProvider, null, createElement(Harness)))
    })

    const input = container.querySelector<HTMLInputElement>(
      'input.editor-bottom-remark__input, .editor-bottom-remark__input input',
    )
    expect(input?.value).toBe('初始备注')

    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )
    act(() => {
      descriptor?.set?.call(input, '工地东门卸货')
      input?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(formApi?.getFieldValue('remark')).toBe('工地东门卸货')
    expect(onValuesChange).toHaveBeenCalledWith({ remark: '工地东门卸货' })
  })

  it('ModuleEditorWorkspaceTitle 对全部交易单据展示状态 Tag，基础资料不渲染伪草稿标签', () => {
    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(ModuleEditorWorkspaceTitle, {
            config: salesOrdersPageConfig,
            currentStatus: 'DRAFT',
            financeLayout: false,
            isEdit: true,
            moduleKey: 'sales-order',
          }),
        ),
      )
    })
    expect(container.querySelector('.ant-tag')?.textContent).toContain('草稿')

    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(ModuleEditorWorkspaceTitle, {
            config: customersPageConfig,
            currentStatus: 'DRAFT',
            financeLayout: false,
            isEdit: false,
            moduleKey: 'customer',
          }),
        ),
      )
    })
    expect(container.querySelector('.ant-tag')).toBeNull()
  })
})
