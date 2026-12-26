// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { PrintTemplateRecord } from '@/shared/schemas'

const {
  confirmDangerMock,
  listPrintRecordItemsMock,
  fetchPrintTemplatePreferenceMock,
  savePrintTemplatePreferenceMock,
} = vi.hoisted(() => ({
  confirmDangerMock: vi.fn(),
  listPrintRecordItemsMock: vi.fn(),
  fetchPrintTemplatePreferenceMock: vi.fn(),
  savePrintTemplatePreferenceMock: vi.fn(),
}))

vi.mock('@/utils/confirm-danger', () => ({
  confirmDanger: confirmDangerMock,
}))

vi.mock('@/api/system/print-template', () => ({
  listPrintRecordItems: listPrintRecordItemsMock,
  fetchPrintTemplatePreference: fetchPrintTemplatePreferenceMock,
  savePrintTemplatePreference: savePrintTemplatePreferenceMock,
}))

import { PrintJobModal } from './PrintJobModal'

const TEMPLATES: PrintTemplateRecord[] = [
  {
    id: 'tpl-1',
    billType: 'sales-order',
    templateName: '默认送货单',
    templateHtml: '',
    templateType: 'COORD',
    isDefault: true,
    status: 'ACTIVE',
  },
  {
    id: 'tpl-2',
    billType: 'sales-order',
    templateName: '项目B专用单',
    templateHtml: '',
    templateType: 'COORD',
    isDefault: false,
    status: 'ACTIVE',
  },
]

describe('PrintJobModal 三重修复（C16）', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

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

    confirmDangerMock.mockReset()
    listPrintRecordItemsMock.mockReset().mockResolvedValue([])
    fetchPrintTemplatePreferenceMock.mockReset().mockResolvedValue(null)
    savePrintTemplatePreferenceMock.mockReset().mockResolvedValue(undefined)

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
    vi.unstubAllGlobals()
  })

  const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

  function findButton(text: string): HTMLButtonElement | undefined {
    const normalizedTarget = text.replace(/\s+/g, '')
    return Array.from(document.body.querySelectorAll('button')).find((btn) =>
      (btn.textContent ?? '').replace(/\s+/g, '').includes(normalizedTarget),
    )
  }

  function findCheckboxByLabel(text: string): HTMLInputElement | undefined {
    const label = Array.from(document.body.querySelectorAll('label')).find(
      (item) => (item.textContent ?? '').includes(text),
    )
    return (
      label?.querySelector<HTMLInputElement>('input[type="checkbox"]') ??
      undefined
    )
  }

  it('未修改打印选项时直接关闭，不弹红色危险确认框', async () => {
    const onClose = vi.fn()
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(PrintJobModal, {
            open: true,
            moduleKey: 'sales-order',
            selectedCount: 1,
            selectedRowKeys: ['order-1'],
            selectedRows: [{ id: 'order-1', projectId: 'proj-1' }],
            templates: TEMPLATES,
            onClose,
            onPrint: vi.fn().mockResolvedValue(true),
          }),
        ),
      )
      await flush()
      await flush()
    })

    const modalTitle = document.body.querySelector('.ant-modal-title')
    expect(modalTitle?.textContent).toBe(i18n.t('modules.print.jobTitle'))
    expect(modalTitle?.querySelector('.text-center')).toBeNull()

    await act(async () => {
      findButton(i18n.t('common.cancel'))?.click()
      await flush()
    })

    expect(confirmDangerMock).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('修改打印选项后未输出时关闭弹确认；完成打印后再关闭不再弹确认', async () => {
    const onClose = vi.fn()
    const onPrint = vi.fn().mockResolvedValue(true)

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(PrintJobModal, {
            open: true,
            moduleKey: 'sales-order',
            selectedCount: 1,
            selectedRowKeys: ['order-1'],
            selectedRows: [{ id: 'order-1', projectId: 'proj-1' }],
            templates: TEMPLATES,
            onClose,
            onPrint,
          }),
        ),
      )
      await flush()
      await flush()
    })

    // 勾选「隐藏单价」
    const hideUnitPrice = findCheckboxByLabel(
      i18n.t('modules.print.hideUnitPrice'),
    )
    expect(hideUnitPrice).toBeTruthy()
    await act(async () => {
      hideUnitPrice?.click()
      await flush()
    })

    // 未打印前关闭 -> 触发确认框
    await act(async () => {
      findButton(i18n.t('common.cancel'))?.click()
      await flush()
    })
    expect(confirmDangerMock).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()

    // 执行实际打印（成功后当前配置已输出）
    confirmDangerMock.mockClear()
    await act(async () => {
      findButton(i18n.t('modules.print.directPrint'))?.click()
      await flush()
      await flush()
    })
    expect(onPrint).toHaveBeenCalledTimes(1)

    // 打印完成后直接关闭 -> 不再弹危险确认框
    await act(async () => {
      findButton(i18n.t('common.cancel'))?.click()
      await flush()
    })
    expect(confirmDangerMock).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('切换订单时重置表单选项与模板，不把上一单的选项/模板串给新订单', async () => {
    fetchPrintTemplatePreferenceMock.mockImplementation((projectId: string) =>
      Promise.resolve(
        projectId === 'proj-2'
          ? { templateId: 'tpl-2' }
          : { templateId: 'tpl-1' },
      ),
    )
    const onPrint = vi.fn().mockResolvedValue(true)

    const renderOrder = (orderId: string, projectId: string, open = true) =>
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(PrintJobModal, {
          open,
          moduleKey: 'sales-order',
          selectedCount: 1,
          selectedRowKeys: [orderId],
          selectedRows: [{ id: orderId, projectId }],
          templates: TEMPLATES,
          onClose: vi.fn(),
          onPrint,
        }),
      )

    await act(async () => {
      root.render(renderOrder('order-1', 'proj-1', true))
      await flush()
      await flush()
    })

    // 在订单 1 上勾选「隐藏单价」
    await act(async () => {
      findCheckboxByLabel(i18n.t('modules.print.hideUnitPrice'))?.click()
      await flush()
    })
    expect(
      findCheckboxByLabel(i18n.t('modules.print.hideUnitPrice'))?.checked,
    ).toBe(true)

    // 关闭再打开订单 2（属于项目 proj-2，偏好 tpl-2）
    await act(async () => {
      root.render(renderOrder('order-1', 'proj-1', false))
      await flush()
    })
    await act(async () => {
      root.render(renderOrder('order-2', 'proj-2', true))
      await flush()
    })
    await act(async () => {
      await flush()
    })

    // 勾选状态已重置，且打印使用项目 2 的偏好模板 tpl-2
    expect(
      findCheckboxByLabel(i18n.t('modules.print.hideUnitPrice'))?.checked,
    ).toBe(false)
    await act(async () => {
      findButton(i18n.t('modules.print.directPrint'))?.click()
      await flush()
    })
    expect(onPrint).toHaveBeenCalledWith(
      'print',
      expect.objectContaining({ id: 'tpl-2' }),
      expect.objectContaining({ hideUnitPrice: false }),
    )
  })

  it('明细方式分段开关：默认同款合并，切换「逐行明细」后传出 mergeEquivalentItems=false', async () => {
    const onPrint = vi.fn().mockResolvedValue(true)

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(PrintJobModal, {
            open: true,
            moduleKey: 'sales-order',
            selectedCount: 1,
            selectedRowKeys: ['order-1'],
            selectedRows: [{ id: 'order-1', projectId: 'proj-1' }],
            templates: TEMPLATES,
            onClose: vi.fn(),
            onPrint,
          }),
        ),
      )
      await flush()
      await flush()
    })

    // 默认同款合并
    await act(async () => {
      findButton(i18n.t('modules.print.directPrint'))?.click()
      await flush()
    })
    expect(onPrint).toHaveBeenLastCalledWith(
      'print',
      expect.objectContaining({ id: 'tpl-1' }),
      expect.objectContaining({ mergeEquivalentItems: true }),
    )

    // 切换为逐行明细
    const detailRadio = Array.from(
      document.body.querySelectorAll<HTMLLabelElement>('.ant-segmented-item'),
    )
      .find((label) =>
        (label.textContent ?? '').includes(
          i18n.t('modules.print.detailLineItems'),
        ),
      )
      ?.querySelector<HTMLInputElement>('input[type="radio"]')
    expect(detailRadio).toBeTruthy()
    await act(async () => {
      detailRadio?.click()
      await flush()
    })

    await act(async () => {
      findButton(i18n.t('modules.print.directPrint'))?.click()
      await flush()
    })
    expect(onPrint).toHaveBeenLastCalledWith(
      'print',
      expect.objectContaining({ id: 'tpl-1' }),
      expect.objectContaining({ mergeEquivalentItems: false }),
    )
  })

  it('分批按件打印与替换品牌：10 件先打 5 件后自动回填剩余 5 件并保留替换品牌', async () => {
    listPrintRecordItemsMock.mockResolvedValue([
      {
        id: 'item-1',
        recordId: 'order-1',
        brand: '中杭',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: '12',
        length: '9',
        quantity: '10',
        pieceWeightTon: '2.05',
        weightTon: '20.5',
        unitPrice: '3600',
        amount: '73800',
      },
    ])
    const onPrint = vi.fn().mockResolvedValue(true)

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(PrintJobModal, {
            open: true,
            moduleKey: 'sales-order',
            selectedCount: 1,
            selectedRowKeys: ['order-1'],
            selectedRows: [{ id: 'order-1', projectId: 'proj-1' }],
            templates: TEMPLATES,
            onClose: vi.fn(),
            onPrint,
          }),
        ),
      )
      await flush()
      await flush()
    })

    // 默认未勾选「分批按件打印」时，不显示「本次件数」列与「½」按钮，保持整单界面整洁
    expect(document.body.textContent).not.toContain(
      i18n.t('modules.print.batchQuantityColumn'),
    )
    expect(
      document.body.querySelector('button[aria-label*="拆成一半"]'),
    ).toBeNull()

    // 勾选「分批按件打印」启用逐行本次件数与快捷分批
    const batchSplitCheckbox = findCheckboxByLabel(
      i18n.t('modules.print.enableBatchSplit'),
    )
    expect(batchSplitCheckbox).toBeTruthy()
    expect(batchSplitCheckbox?.checked).toBe(false)
    await act(async () => {
      batchSplitCheckbox?.click()
      await flush()
    })
    expect(document.body.textContent).toContain(
      i18n.t('modules.print.batchQuantityColumn'),
    )

    // 点行内「½」快捷将 10 件设为本次打 5 件
    const splitHalfButton = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label*="拆成一半"]',
    )
    expect(splitHalfButton).toBeTruthy()
    await act(async () => {
      splitHalfButton?.click()
      await flush()
    })

    // 开启「替换打印品牌」并填写新品牌
    await act(async () => {
      findButton(i18n.t('modules.print.enableBrandOverride'))?.click()
      await flush()
    })
    const brandInput = document.body.querySelector<HTMLInputElement>(
      `input[placeholder="${i18n.t('modules.print.brandOverridePlaceholder')}"]`,
    )
    expect(brandInput).toBeTruthy()
    await act(async () => {
      if (brandInput) {
        const descriptor = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )
        descriptor?.set?.call(brandInput, '今胜中杭')
        brandInput.dispatchEvent(new Event('input', { bubbles: true }))
      }
      await flush()
    })

    // 第 1 批：打 5 件
    await act(async () => {
      findButton('直接打印本批（5件）')?.click()
      await flush()
    })
    expect(onPrint).toHaveBeenLastCalledWith(
      'print',
      expect.objectContaining({ id: 'tpl-1' }),
      expect.objectContaining({
        mergeEquivalentItems: true,
        itemQuantitiesByItemId: { 'item-1': 5 },
        brandOverridesByItemId: { 'item-1': '今胜中杭' },
      }),
    )

    // 自动推进到第 2 批：剩余 5 件自动回填
    expect(document.body.textContent).toContain('待打第 2 批')
    expect(document.body.textContent).toContain('已打 5 / 剩 5')

    await act(async () => {
      findButton('直接打印（第2批·5件）')?.click()
      await flush()
    })
    expect(onPrint).toHaveBeenLastCalledWith(
      'print',
      expect.objectContaining({ id: 'tpl-1' }),
      expect.objectContaining({
        mergeEquivalentItems: true,
        itemQuantitiesByItemId: { 'item-1': 5 },
        brandOverridesByItemId: { 'item-1': '今胜中杭' },
      }),
    )
    expect(document.body.textContent).toContain('全部 2 批已打完')
  })
})
