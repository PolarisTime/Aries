// @vitest-environment jsdom

import { Form } from 'antd'
import dayjs from 'dayjs'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { createSalesContract } from '@/api/sales/sales-contracts'
import { SalesContractEditorOverlay } from './SalesContractEditorOverlay'
import type { SalesContractFormValues } from './sales-contract-model'

vi.mock('@/api/sales/sales-contracts', () => ({
  createSalesContract: vi.fn(),
  updateSalesContract: vi.fn(),
}))

function OverlayHost({
  open = true,
  initialValues,
  onSaved = vi.fn().mockResolvedValue(undefined),
  onClose = vi.fn(),
}: {
  open?: boolean
  initialValues?: Partial<SalesContractFormValues>
  onSaved?: () => Promise<void>
  onClose?: () => void
}) {
  const [form] = Form.useForm<SalesContractFormValues>()
  if (initialValues && !form.getFieldValue('name')) {
    form.setFieldsValue(initialValues)
  }
  return createElement(SalesContractEditorOverlay, {
    open,
    editorBaseRecord: null,
    form,
    customerOptions: [
      {
        id: '1001',
        value: '1001',
        label: '客户甲',
        customerName: '客户甲',
        customerCode: 'C001',
      },
    ],
    projectOptions: [
      {
        id: '2001',
        value: '2001',
        label: '项目一',
        customerId: '1001',
        projectCode: 'P001',
        projectName: '项目一',
        allowedBrands: [],
        allowedMaterials: [],
      },
    ],
    projectsLoading: false,
    onCustomerChange: vi.fn(),
    onClose,
    onSaved,
  })
}

vi.setConfig({ testTimeout: 20_000 })

describe('SalesContractEditorOverlay 布局、日期边界与快捷键', () => {
  let container: HTMLDivElement
  let root: Root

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
    vi.mocked(createSalesContract).mockResolvedValue({
      id: '1',
    } as never)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.querySelectorAll('.ant-picker-dropdown').forEach((node) => {
      node.remove()
    })
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('使用 form-dialog 尺寸、master-form 样式与吸底 footer 槽（不在滚动 body 内）', () => {
    act(() => {
      root.render(createElement(OverlayHost))
    })

    const panel = container.querySelector('.workspace-overlay-panel')
    const body = container.querySelector('.workspace-overlay-body')
    const footer = container.querySelector('.workspace-overlay-footer')
    expect(
      panel?.classList.contains('workspace-overlay-panel--form-dialog'),
    ).toBe(true)
    expect(container.querySelector('form.master-form')).toBeTruthy()
    expect(footer).toBeTruthy()
    expect(footer?.parentElement).toBe(panel)
    expect(body?.contains(footer)).toBe(false)
  })

  it('未填写开始日期时，结束日期不禁用过去日期', async () => {
    act(() => {
      root.render(createElement(OverlayHost))
    })

    const endInput = container.querySelector<HTMLInputElement>('input#endDate')
    expect(endInput).toBeTruthy()
    await act(async () => {
      endInput?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      endInput?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const disabledCells = document.querySelectorAll(
      '.ant-picker-dropdown .ant-picker-cell-in-view.ant-picker-cell-disabled',
    )
    expect(disabledCells.length).toBe(0)
  })

  it('支持 Ctrl+S 快捷键触发保存', async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined)
    act(() => {
      root.render(
        createElement(OverlayHost, {
          initialValues: {
            name: '快捷键测试合同',
            customerId: '1001',
            projectId: '2001',
            signDate: dayjs('2026-01-01'),
            totalAmount: 1000,
            totalTonnage: 50,
          },
          onSaved,
        }),
      )
    })

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 's',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(createSalesContract).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '快捷键测试合同',
        customerId: '1001',
        projectId: '2001',
      }),
    )
    expect(onSaved).toHaveBeenCalledTimes(1)
  })
})
