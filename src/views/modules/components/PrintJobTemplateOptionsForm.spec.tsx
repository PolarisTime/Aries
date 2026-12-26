// @vitest-environment jsdom

import type { FormInstance } from 'antd'
import { Form } from 'antd'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import {
  DEFAULT_PRINT_JOB_LAYOUT,
  getPrintJobLayout,
  type PrintJobOptionsSpec,
} from '@/utils/print-job-layout'
import { PrintJobTemplateOptionsForm } from './PrintJobTemplateOptionsForm'
import type { PrintJobFormValues } from './print-job-modal-state'

/**
 * 顶部配置栏分层契约：顶部只保留「打印模板」与直接控制纸面内容的版面开关
 * （不打印单价 / 不打印单据备注）；与下方明细表强联动的控制（同款合并、快捷分批、
 * 替换打印品牌、直接勾选明细）全部归位到明细表工具栏与表格行内。
 */
describe('打印作业顶部版面配置栏', () => {
  let container: HTMLDivElement
  let root: Root
  let formRef: FormInstance<PrintJobFormValues> | undefined

  function Harness({ options }: { options: PrintJobOptionsSpec }) {
    const [form] = Form.useForm<PrintJobFormValues>()
    formRef = form
    return createElement(PrintJobTemplateOptionsForm, {
      form,
      options,
      templates: [],
      templateOptions: [],
    })
  }

  const render = (options: PrintJobOptionsSpec) => {
    act(() => {
      root.render(createElement(Harness, { options }))
    })
  }

  const checkboxByText = (text: string) =>
    Array.from(container.querySelectorAll('label'))
      .find((label) => (label.textContent ?? '').includes(text))
      ?.querySelector<HTMLInputElement>('input[type="checkbox"]')

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    if (!window.matchMedia) {
      window.matchMedia = (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })
    }
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    formRef = undefined
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('销售订单布局：顶部只展示不打印单价与不打印单据备注，不混入明细表操作开关', () => {
    render(getPrintJobLayout('sales-order').options)

    expect(checkboxByText('不打印单价')).toBeTruthy()
    expect(checkboxByText('不打印单据备注')).toBeTruthy()
    expect(checkboxByText('同款合并')).toBeUndefined()
    expect(checkboxByText('拆分打印')).toBeUndefined()
    expect(checkboxByText('替换打印品牌')).toBeUndefined()
    expect(checkboxByText('选择打印明细')).toBeUndefined()

    act(() => {
      checkboxByText('不打印单价')?.click()
    })
    expect(formRef?.getFieldValue('printOptions')).toEqual(['hideUnitPrice'])
  })

  it('通用模块布局：只渲染布局声明的版面开关（不显示不打印单价）', () => {
    render(DEFAULT_PRINT_JOB_LAYOUT.options)

    expect(checkboxByText('不打印单价')).toBeUndefined()
    expect(checkboxByText('不打印单据备注')).toBeTruthy()
  })
})
