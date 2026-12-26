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
 * 打印选项区「明细方式」分段开关契约：将原「拆分打印」与「同款合并」两个复选框
 * 合并为一个原生 AntD Segmented 三态开关（同款合并 / 逐行明细 / 拆分打印），
 * 仅在布局声明 `options.merge` 或 `options.split` 的模块（当前为销售订单）出现。
 */
describe('打印选项区的「明细方式」分段开关', () => {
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

  const segmentedRoot = () =>
    container.querySelector<HTMLElement>(
      '.ant-segmented[aria-label="明细方式"]',
    )

  const segmentedOptionLabel = (text: string) =>
    Array.from(
      segmentedRoot()?.querySelectorAll<HTMLLabelElement>(
        '.ant-segmented-item',
      ) ?? [],
    ).find((label) => (label.textContent ?? '').includes(text))

  const segmentedRadio = (text: string) =>
    segmentedOptionLabel(text)?.querySelector<HTMLInputElement>(
      'input[type="radio"]',
    )

  const splitCountInput = () =>
    container.querySelector<HTMLInputElement>(
      'input[placeholder="请输入正整数"]',
    )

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

  it('销售订单布局：分段开关默认选中「同款合并」，不再渲染独立合并/拆分复选框', () => {
    render(getPrintJobLayout('sales-order').options)

    expect(segmentedRoot()).toBeTruthy()
    expect(segmentedRadio('同款合并')?.checked).toBe(true)
    expect(segmentedOptionLabel('逐行明细')).toBeTruthy()
    expect(segmentedOptionLabel('拆分打印')).toBeTruthy()
    expect(formRef?.getFieldValue('itemGroupingMode')).toBe('merge')
    expect(splitCountInput()).toBeNull()

    const checkboxLabels = Array.from(
      container.querySelectorAll('.ant-checkbox-wrapper'),
    ).map((el) => el.textContent ?? '')
    expect(checkboxLabels.some((text) => text.includes('同款合并'))).toBe(false)
    expect(checkboxLabels.some((text) => text.includes('拆分打印'))).toBe(false)
  })

  it('未声明 options.merge 与 options.split 的模块不出现该分段开关', () => {
    expect(DEFAULT_PRINT_JOB_LAYOUT.options.merge).toBe(false)
    expect(DEFAULT_PRINT_JOB_LAYOUT.options.split).toBe(false)

    render(DEFAULT_PRINT_JOB_LAYOUT.options)

    expect(segmentedRoot()).toBeNull()
  })

  const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

  it('切换「逐行明细」与「拆分打印」时联动表单值与每份件数输入框', async () => {
    render(getPrintJobLayout('sales-order').options)

    await act(async () => {
      segmentedRadio('逐行明细')?.click()
      await flush()
    })
    expect(segmentedRadio('逐行明细')?.checked).toBe(true)
    expect(formRef?.getFieldValue('itemGroupingMode')).toBe('detail')
    expect(splitCountInput()).toBeNull()

    await act(async () => {
      segmentedRadio('拆分打印')?.click()
      await flush()
    })
    expect(segmentedRadio('拆分打印')?.checked).toBe(true)
    expect(formRef?.getFieldValue('itemGroupingMode')).toBe('split')
    expect(splitCountInput()).toBeTruthy()

    await act(async () => {
      segmentedRadio('同款合并')?.click()
      await flush()
    })
    expect(segmentedRadio('同款合并')?.checked).toBe(true)
    expect(formRef?.getFieldValue('itemGroupingMode')).toBe('merge')
    expect(splitCountInput()).toBeNull()
  })
})
