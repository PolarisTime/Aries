// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '@/i18n'
import { AppAntdProvider } from '@/components/AppAntdProvider'
import { customersPageConfig } from '@/config/business-pages/master/customer-page'
import { salesOrdersPageConfig } from '@/config/business-pages/operations/sales-order-page'
import { partitionEditorDocumentHeaderFields } from '@/views/modules/editor-wizard'
import { EditorDocumentMetaStrip } from './EditorDocumentMetaStrip'
import { ModuleEditorWorkspaceTitle } from './ModuleEditorWorkspaceTitle'

describe('EditorDocumentMetaStrip 与交易单据表头标识条', () => {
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

  it('partitionEditorDocumentHeaderFields 只拆离交易单据系统单号，主数据表单原样保留', () => {
    const salesPartition = partitionEditorDocumentHeaderFields({
      config: salesOrdersPageConfig,
      moduleKey: 'sales-order',
      visibleFields: salesOrdersPageConfig.formFields ?? [],
    })
    expect(salesPartition.metaFields.map((field) => field.key)).toEqual([
      'orderNo',
      'purchaseOrderNo',
    ])
    expect(salesPartition.bodyFields.map((field) => field.key)).not.toContain(
      'orderNo',
    )
    expect(salesPartition.bodyFields.map((field) => field.key)).not.toContain(
      'purchaseOrderNo',
    )

    const masterPartition = partitionEditorDocumentHeaderFields({
      config: customersPageConfig,
      moduleKey: 'customer',
      visibleFields: customersPageConfig.formFields ?? [],
    })
    expect(masterPartition.metaFields).toEqual([])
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
            formValues: {},
          }),
        ),
      )
    })

    const strip = container.querySelector('.editor-doc-meta-strip')
    expect(strip).not.toBeNull()
    expect(strip?.textContent).toContain('订单编号')
    expect(strip?.textContent).toContain('系统自动生成')
    expect(strip?.textContent).not.toContain('采购订单号')
  })

  it('编辑态展示可复制等宽主单号与来源单号', () => {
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
            formValues: {
              orderNo: 'SO-20261226-001',
              purchaseOrderNo: 'PO-20261225-008',
            },
          }),
        ),
      )
    })

    const strip = container.querySelector('.editor-doc-meta-strip')
    expect(strip?.textContent).toContain('SO-20261226-001')
    expect(strip?.textContent).toContain('PO-20261225-008')
    expect(
      strip?.querySelectorAll('.editor-doc-meta-strip__value.tabular-nums'),
    ).toHaveLength(2)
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
