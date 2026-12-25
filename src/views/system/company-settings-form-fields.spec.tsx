// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { Form } from 'antd'
import {
  CompanyRemarkField,
  SettlementAccountsTable,
  SubjectProfileFields,
} from './company-settings-form-fields'

describe('CompanySettings 表单字段渲染冒烟', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    vi.useFakeTimers()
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
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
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
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('SubjectProfileFields 渲染扁平分段小标题与单行 3 列基础字段', () => {
    act(() => {
      root.render(
        createElement(Form, null, createElement(SubjectProfileFields)),
      )
    })
    const inputs = container.querySelectorAll('input')
    expect(inputs.length).toBeGreaterThanOrEqual(2)
    expect(container.textContent).toContain('主体资料')
    expect(container.textContent).toContain('结算主体名称')
    expect(container.textContent).toContain('税号')
    // 3 个字段同一行等宽：span={8} → .ant-col-8
    expect(container.querySelectorAll('.ant-col-8').length).toBe(3)
  })

  it('SettlementAccountsTable 分段标题行固定渲染「新增银行」并支持添加行回调', () => {
    const onChange = vi.fn()
    act(() => {
      root.render(
        createElement(
          Form,
          null,
          createElement(SettlementAccountsTable, { onChange }),
        ),
      )
    })
    expect(container.textContent).toContain('结算银行')
    expect(container.querySelector('.ant-empty')).toBeTruthy()
    const addButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('新增银行'),
    )
    expect(addButton).toBeTruthy()
    act(() => {
      addButton?.click()
    })
    expect(onChange).toHaveBeenCalled()
  })

  it('SettlementAccountsTable 表格带边框且删除行前需 Popconfirm 二次确认', () => {
    const onChange = vi.fn()
    act(() => {
      root.render(
        createElement(
          Form,
          { initialValues: { settlementAccounts: [{ id: '9' }] } },
          createElement(SettlementAccountsTable, { onChange }),
        ),
      )
    })
    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()
    const dataRows = () =>
      container.querySelectorAll('.ant-table-tbody tr.ant-table-row')
    expect(dataRows().length).toBe(1)
    const deleteButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="删除"]',
    )
    expect(deleteButton).toBeTruthy()

    // 只点删除按钮：弹出确认框，尚未真正删除
    act(() => {
      deleteButton?.click()
      vi.runAllTimers()
    })
    expect(onChange).not.toHaveBeenCalled()
    expect(dataRows().length).toBe(1)

    const confirmButton = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.ant-popconfirm button'),
    ).find(
      (button) => (button.textContent ?? '').replace(/\s+/g, '') === '确认',
    )
    expect(confirmButton).toBeTruthy()
    expect(confirmButton?.className).toMatch(/ant-btn-(color-)?dangerous/)

    act(() => {
      confirmButton?.click()
      vi.runAllTimers()
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(dataRows().length).toBe(0)
  })

  it('CompanyRemarkField 在 Form 内渲染备注文本域', () => {
    act(() => {
      root.render(createElement(Form, null, createElement(CompanyRemarkField)))
    })
    expect(container.textContent).toContain('补充说明')
    expect(container.querySelector('textarea')).toBeTruthy()
  })
})
