// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { PurchaseOrderPickupList } from '@/api/purchase/purchase-order-pickup-list'

const apiMock = vi.hoisted(() => ({
  fetchPurchaseOrderPickupList: vi.fn(),
}))

const feedback = vi.hoisted(() => ({
  message: {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
  modal: {
    confirm: vi.fn(),
    info: vi.fn(),
  },
}))

const dndCapture = vi.hoisted(() => ({
  props: null as null | {
    onDragStart?: (event: unknown) => void
    onDragOver?: (event: unknown) => void
    onDragEnd?: (event: unknown) => void
    onDragCancel?: () => void
  },
}))

vi.mock('@/api/purchase/purchase-order-pickup-list', () => apiMock)
vi.mock('@/utils/antd-app', () => feedback)
vi.mock('@dnd-kit/core', async () => {
  const actual =
    await vi.importActual<typeof import('@dnd-kit/core')>('@dnd-kit/core')
  return {
    ...actual,
    DndContext: (props: Record<string, unknown>) => {
      dndCapture.props = props
      return createElement(actual.DndContext, props)
    },
    DragOverlay: ({ children }: { children?: ReactNode }) =>
      createElement('div', { 'data-testid': 'pickup-drag-overlay' }, children),
  }
})

import { PurchaseOrderPickupListOverlay } from '../PurchaseOrderPickupListOverlay'
import { groupDragId, ITEM_DRAG_TYPE } from './pickup-list-draft'

const PICKUP_DATA: PurchaseOrderPickupList = {
  orderCount: 1,
  supplierCount: 1,
  itemCount: 2,
  totalQuantity: 10,
  totalWeightTon: 2,
  warnings: [],
  groups: [
    {
      key: 's1|c1',
      supplierId: 's1',
      supplierName: '中天供应商',
      settlementCompanyId: 'c1',
      settlementCompanyName: '结算主体',
      orderCount: 1,
      itemCount: 2,
      totalQuantity: 10,
      totalWeightTon: 2,
      items: [
        {
          itemId: 'item-1',
          orderId: 'po-1',
          orderNo: 'PO-001',
          lineNo: 1,
          warehouseId: 'w1',
          warehouseName: 'A仓',
          brand: '中天',
          category: '螺纹钢',
          material: 'HRB400E',
          spec: '12',
          length: '9米',
          pickupQuantity: 4,
          pieceWeightTon: 0.2,
          pickupWeightTon: 0.8,
        },
        {
          itemId: 'item-2',
          orderId: 'po-1',
          orderNo: 'PO-001',
          lineNo: 2,
          warehouseId: 'w2',
          warehouseName: 'B仓',
          brand: '沙钢',
          category: '盘螺',
          material: 'HRB400',
          spec: '8',
          length: '-',
          pickupQuantity: 6,
          pieceWeightTon: 0.2,
          pickupWeightTon: 1.2,
        },
      ],
    },
  ],
}

describe('提货清单浮层：跨组拖拽提示、DragOverlay 与右键移至分组', () => {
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

    dndCapture.props = null
    apiMock.fetchPurchaseOrderPickupList
      .mockReset()
      .mockResolvedValue(PICKUP_DATA)
    feedback.message.success.mockReset()
    feedback.message.warning.mockReset()
    feedback.message.error.mockReset()
    feedback.message.info.mockReset()
    feedback.modal.confirm.mockReset()
    feedback.modal.info.mockReset()

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  async function waitFor(predicate: () => boolean, timeout = 2000) {
    const start = Date.now()
    while (Date.now() - start < timeout) {
      if (predicate()) return
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    }
  }

  async function renderOverlay(onClose: () => void = () => {}) {
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(PurchaseOrderPickupListOverlay, {
            open: true,
            orderIds: ['po-1'],
            onClose,
          }),
        ),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(
      () =>
        document.querySelectorAll('.purchase-pickup-list-group').length > 0 &&
        document.querySelectorAll('.ant-table-tbody tr.ant-table-row')
          .length === 2,
    )
  }

  async function splitIntoTwoGroupsByWarehouse() {
    const groupByWarehouseBtn = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.includes('按仓库一键分组'))
    expect(groupByWarehouseBtn).toBeDefined()
    act(() => {
      groupByWarehouseBtn?.click()
    })
    await waitFor(
      () =>
        document.querySelectorAll('.purchase-pickup-list-group').length === 2,
    )
  }

  it('拖拽起拖时渲染 DragOverlay 预览，跨组拖向锁定分组时给出视觉阻断与落点警告提示', async () => {
    await renderOverlay()
    await splitIntoTwoGroupsByWarehouse()

    // 锁定分组 2
    const lockGroup2Btn = document.querySelector<HTMLButtonElement>(
      'button[aria-label="锁定分组 2"]',
    )
    expect(lockGroup2Btn).not.toBeNull()
    act(() => {
      lockGroup2Btn?.click()
    })
    await waitFor(() =>
      Boolean(
        document.querySelector(
          '.purchase-pickup-list-group--locked .purchase-pickup-list-group-locked-tag',
        ),
      ),
    )

    // 模拟开始拖拽分组 1 的 item-1
    act(() => {
      dndCapture.props?.onDragStart?.({
        active: { id: 'item-1', data: { current: { type: ITEM_DRAG_TYPE } } },
      })
    })
    const overlay = document.querySelector(
      '[data-testid="pickup-drag-overlay"]',
    )
    expect(overlay?.textContent).toContain('螺纹钢 HRB400E 12')
    expect(overlay?.textContent).toContain('A仓')

    // 悬停到已锁定的分组 2 明细 item-2 上：显示阻断视觉与提示，不移动数据
    act(() => {
      dndCapture.props?.onDragOver?.({
        active: { id: 'item-1', data: { current: { type: ITEM_DRAG_TYPE } } },
        over: { id: 'item-2', data: { current: { type: ITEM_DRAG_TYPE } } },
      })
    })
    const blockedGroup = document.querySelector(
      '.purchase-pickup-list-group--drop-blocked',
    )
    expect(blockedGroup).not.toBeNull()
    expect(blockedGroup?.textContent).toContain(
      '分组 2 已锁定，无法跨组移入，请先解除锁定',
    )

    // 松开落点：给出 warning 吐司，行仍在分组 1，且浮层清空
    act(() => {
      dndCapture.props?.onDragEnd?.({
        active: { id: 'item-1', data: { current: { type: ITEM_DRAG_TYPE } } },
        over: { id: 'item-2', data: { current: { type: ITEM_DRAG_TYPE } } },
      })
    })
    expect(feedback.message.warning).toHaveBeenCalledWith(
      '分组 2 已锁定，无法跨组移入，请先解除锁定',
    )
    const groups = document.querySelectorAll('.purchase-pickup-list-group')
    expect(groups[0]?.querySelectorAll('.ant-table-row')).toHaveLength(1)
    expect(groups[1]?.querySelectorAll('.ant-table-row')).toHaveLength(1)
    expect(
      document.querySelector('[data-testid="pickup-drag-overlay"]')
        ?.textContent,
    ).toBe('')
  })

  it('通过右键「移至分组」可将明细行跨组移入未锁定目标分组并提示成功', async () => {
    await renderOverlay()
    await splitIntoTwoGroupsByWarehouse()

    const firstGroupRowCell = document
      .querySelectorAll('.purchase-pickup-list-group')[0]
      ?.querySelector('.ant-table-tbody tr.ant-table-row td')
    expect(firstGroupRowCell).not.toBeNull()

    // 打开分组 1 明细行右键菜单
    act(() => {
      firstGroupRowCell?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      )
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
    })

    // 展开「移至分组」子菜单（React 将 mouseover 委派为 onMouseEnter）
    const submenuTitle = document.querySelector<HTMLElement>(
      '.ant-dropdown-menu-submenu-title',
    )
    expect(submenuTitle?.textContent).toContain('移至分组')
    act(() => {
      submenuTitle?.dispatchEvent(
        new MouseEvent('mouseover', { bubbles: true }),
      )
    })
    await waitFor(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item'),
      ).some((item) => item.textContent === '分组 2（B仓）'),
    )

    const targetItem = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item'),
    ).find((item) => item.textContent === '分组 2（B仓）')
    expect(targetItem).toBeDefined()

    act(() => {
      targetItem?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await waitFor(
      () =>
        document
          .querySelectorAll('.purchase-pickup-list-group')[1]
          ?.querySelectorAll('.ant-table-row').length === 2,
    )

    const groups = document.querySelectorAll('.purchase-pickup-list-group')
    expect(groups[0]?.querySelectorAll('.ant-table-row')).toHaveLength(0)
    expect(groups[1]?.querySelectorAll('.ant-table-row')).toHaveLength(2)
    expect(feedback.message.success).toHaveBeenCalledWith('已移至分组 2')
    expect(groupDragId('g2')).toBe('pickup-group:g2')
  })

  it('有自定义分组草稿时关闭弹层会触发未保存确认，确认后才关闭', async () => {
    const onClose = vi.fn()
    await renderOverlay(onClose)
    await splitIntoTwoGroupsByWarehouse()

    const closeBtn = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.replace(/\s+/g, '') === '关闭')
    expect(closeBtn).toBeDefined()

    act(() => {
      closeBtn?.click()
    })

    expect(onClose).not.toHaveBeenCalled()
    expect(feedback.modal.confirm).toHaveBeenCalledTimes(1)

    act(() => {
      const confirmArg = feedback.modal.confirm.mock.calls[0]?.[0] as
        | { onOk?: () => void }
        | undefined
      confirmArg?.onOk?.()
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
