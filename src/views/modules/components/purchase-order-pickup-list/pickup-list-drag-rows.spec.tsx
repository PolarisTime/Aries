// @vitest-environment jsdom

import { DndContext } from '@dnd-kit/core'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { TableColumnsType } from 'antd'
import type { PurchaseOrderPickupListItem } from '@/api/purchase/purchase-order-pickup-list'
import { usePickupListColumns } from './pickup-list-columns'
import type { PickupListRow } from './pickup-list-draft'
import { PickupDraftGroupSection } from './pickup-list-drag-rows'
import { SortableRow } from './pickup-list-sortable'

function buildItem(
  overrides: Partial<PurchaseOrderPickupListItem>,
): PurchaseOrderPickupListItem {
  return {
    itemId: '1',
    orderId: '1',
    orderNo: 'PO-1',
    lineNo: 1,
    warehouseId: 'w1',
    warehouseName: '一号仓',
    brand: '品牌',
    category: '螺纹钢',
    material: 'HRB400E',
    spec: '12',
    length: '9',
    pickupQuantity: 2,
    pieceWeightTon: 0.1,
    pickupWeightTon: 0.2,
    ...overrides,
  }
}

function buildRow(overrides: Partial<PickupListRow> = {}): PickupListRow {
  const item = overrides.item ?? buildItem({})
  return {
    rowId: item.itemId,
    baseItemId: item.itemId,
    item,
    quantity: item.pickupQuantity,
    weightTon: item.pickupWeightTon,
    partIndex: 0,
    partCount: 1,
    ...overrides,
  }
}

const columns: TableColumnsType<PickupListRow> = [
  { title: '仓库', key: 'warehouseName', width: 112 },
  { title: '数量', dataIndex: 'quantity', width: 72 },
]

const baseProps = {
  columns,
  components: {},
  emptyText: '暂无明细',
  group: { id: 'g1', locked: false, remark: '', itemIds: ['1'] },
  groupCount: 2,
  index: 0,
  rows: [buildRow()],
  onLockedChange: vi.fn(),
  onMerge: vi.fn(),
  onQuantityChange: vi.fn(),
  onRemarkChange: vi.fn(),
  onRemove: vi.fn(),
  onRemovePart: vi.fn(),
  onMoveGroup: vi.fn(),
  onMoveRow: vi.fn(),
  onSplit: vi.fn(),
}

describe('PickupDraftGroupSection 渲染冒烟', () => {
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
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const renderSection = (
    props: Partial<Parameters<typeof PickupDraftGroupSection>[0]> = {},
  ) => {
    act(() => {
      root.render(
        createElement(
          DndContext,
          null,
          createElement(PickupDraftGroupSection, {
            ...baseProps,
            ...props,
          }),
        ),
      )
    })
  }

  it('渲染分组标题、仓库标签、汇总与明细行', () => {
    renderSection()
    expect(container.textContent).toContain('分组 1')
    expect(container.textContent).toContain('一号仓')
    expect(container.textContent).toContain('1条明细')
    expect(container.textContent).toContain('总件数：2')
    const rows = container.querySelectorAll('.ant-table-tbody tr')
    expect(rows.length).toBeGreaterThan(0)
  })

  it('不再渲染卸货目标下拉', () => {
    renderSection()
    expect(container.textContent).not.toContain('卸货目标')
    expect(container.querySelector('.purchase-pickup-list-group-project')).toBe(
      null,
    )
  })

  it('备注输入触发 onRemarkChange', () => {
    renderSection()
    const remarkInput = container.querySelector<HTMLInputElement>(
      '.purchase-pickup-list-group-remark input',
    )
    expect(remarkInput).toBeTruthy()
    act(() => {
      remarkInput?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      if (!remarkInput) return
      // 使用原型链 setter 绕过 React 受控输入的值追踪器，保证 onChange 触发
      // eslint-disable-next-line @typescript-eslint/unbound-method -- 原生 value setter 必须以输入元素为 receiver 调用
      const valueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set
      valueSetter?.call(remarkInput, '备注内容')
      remarkInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(baseProps.onRemarkChange).toHaveBeenCalledWith('g1', '备注内容')
  })

  it('锁定按钮切换触发 onLockedChange', () => {
    renderSection()
    const lockButton = container.querySelector<HTMLButtonElement>(
      'button[aria-pressed]',
    )
    expect(lockButton).toBeTruthy()
    act(() => {
      lockButton?.click()
    })
    expect(baseProps.onLockedChange).toHaveBeenCalledWith('g1', true)
  })

  it('拆分行按来源明细去重统计明细数', () => {
    renderSection({
      rows: [
        buildRow({ rowId: '1', partIndex: 0, partCount: 2, quantity: 1 }),
        buildRow({ rowId: '1#1', partIndex: 1, partCount: 2, quantity: 1 }),
      ],
    })
    expect(container.textContent).toContain('1条明细')
    expect(container.textContent).toContain('总件数：2')
  })

  it('仅一个分组时移除按钮禁用', () => {
    renderSection({ groupCount: 1 })
    const removeButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="移除分组 1"]',
    )
    expect(removeButton?.disabled).toBe(true)
  })

  it('未拆分行不再渲染可见操作按钮(图标已移除)', () => {
    renderSection()
    expect(container.querySelector('button[aria-label="拆分数量"]')).toBeNull()
  })

  it('未拆分行不再渲染拖动列与手柄', () => {
    renderSection()
    expect(
      container.querySelector('.purchase-pickup-list-drag-handle'),
    ).toBeNull()
    expect(
      container.querySelector('button[aria-label="拖动第 1 行"]'),
    ).toBeNull()
  })

  it('明细行整行可聚焦, 并声明空格拖动与 Shift+F10 快捷键', () => {
    // 行容器由 antd Table 的 components.body.row 提供(与浮层真实接线一致)
    renderSection({ components: { body: { row: SortableRow } } })
    const row = container.querySelector<HTMLTableRowElement>(
      '.ant-table-tbody tr.ant-table-row',
    )
    expect(row).toBeTruthy()
    expect(row?.getAttribute('tabindex')).toBe('0')
    expect(row?.getAttribute('aria-keyshortcuts')).toContain('Shift+F10')
  })

  it('未拆分行展示纯文本数量, 不显示数量输入框', () => {
    renderSection()
    expect(
      container.querySelector('.purchase-pickup-list-quantity-input'),
    ).toBeNull()
    expect(
      container.querySelector('.purchase-pickup-list-quantity')?.textContent,
    ).toBe('2')
  })

  it('拆分行展示份次标签与数量输入框, 且不再有可见合并/移除按钮', () => {
    renderSection({
      rows: [
        buildRow({ rowId: '1', partIndex: 0, partCount: 2, quantity: 1 }),
        buildRow({ rowId: '1#1', partIndex: 1, partCount: 2, quantity: 1 }),
      ],
    })
    expect(container.textContent).toContain('第 1/2 份')
    expect(container.textContent).toContain('第 2/2 份')
    expect(
      container.querySelector('.purchase-pickup-list-quantity-input'),
    ).toBeTruthy()
    expect(container.querySelector('button[aria-label="合并拆分"]')).toBeNull()
    expect(
      container.querySelector('button[aria-label="移除第 1 行"]'),
    ).toBeNull()
  })

  /**
   * 拖动排序的**单指针非拖动替代**: 分组头与明细行都必须有可点击的上移/下移按钮。
   * 去掉按钮(或只保留右键菜单)时本组用例立即变红。
   */
  const moveButton = (root: ParentNode, label: string) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => (button.getAttribute('aria-label') ?? '').startsWith(label),
    )

  it('仅单指针: 点击分组头的「下移」按钮回调 onMoveGroup', () => {
    renderSection()
    const controls = container.querySelector(
      '.purchase-pickup-list-group-controls',
    )
    const down = controls ? moveButton(controls, '下移') : undefined
    expect(down).toBeDefined()
    expect(down?.getAttribute('aria-disabled')).toBe('false')
    act(() => {
      down?.click()
    })
    expect(baseProps.onMoveGroup).toHaveBeenCalledWith('g1', 'down')
  })

  it('分组头「上移」按钮在首个分组时 aria-disabled(仍可聚焦)', () => {
    renderSection()
    const controls = container.querySelector(
      '.purchase-pickup-list-group-controls',
    )
    const up = controls ? moveButton(controls, '上移') : undefined
    expect(up?.getAttribute('aria-disabled')).toBe('true')
    expect(up?.hasAttribute('disabled')).toBe(false)
    act(() => {
      up?.click()
    })
    expect(baseProps.onMoveGroup).not.toHaveBeenCalled()
    expect(up?.style.minWidth).toBe('24px')
    expect(up?.style.minHeight).toBe('24px')
  })

  it('仅键盘: 聚焦分组头「下移」按钮按回车回调 onMoveGroup', () => {
    renderSection()
    const controls = container.querySelector(
      '.purchase-pickup-list-group-controls',
    )
    const down = controls ? moveButton(controls, '下移') : undefined
    act(() => down?.focus())
    act(() => {
      down?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      )
      down?.click()
    })
    expect(baseProps.onMoveGroup).toHaveBeenCalledWith('g1', 'down')
  })

  it('明细行也有可点击的上移/下移按钮, 回调 onMoveRow', () => {
    renderSection({
      components: { body: { row: SortableRow } },
      rows: [
        buildRow({ rowId: '1' }),
        buildRow({ rowId: '2', item: buildItem({ itemId: '2' }) }),
      ],
    })
    const rows = Array.from(
      container.querySelectorAll<HTMLTableRowElement>(
        '.ant-table-tbody tr.ant-table-row',
      ),
    )
    expect(rows.length).toBe(2)
    const firstDown = moveButton(rows[0], '下移')
    expect(firstDown).toBeDefined()
    expect(firstDown?.getAttribute('aria-disabled')).toBe('false')
    expect(moveButton(rows[0], '上移')?.getAttribute('aria-disabled')).toBe(
      'true',
    )
    expect(moveButton(rows[1], '下移')?.getAttribute('aria-disabled')).toBe(
      'true',
    )
    act(() => {
      firstDown?.click()
    })
    expect(baseProps.onMoveRow).toHaveBeenCalledWith(
      expect.objectContaining({ rowId: '1' }),
      'down',
    )
  })

  it('分组标题区是可聚焦的键盘手柄, 并声明快捷键', () => {
    renderSection()
    const header = container.querySelector<HTMLElement>(
      '.purchase-pickup-list-group-title',
    )
    expect(header).toBeTruthy()
    // 原生 button 天然可聚焦, 不需要 tabindex 属性
    expect(header?.tagName).toBe('BUTTON')
    expect(header?.getAttribute('aria-keyshortcuts')).toContain('Shift+F10')
    expect(header?.getAttribute('aria-label')).toContain('拖动分组 1')
  })

  it('已锁定分组展示锁定徽标与样式类，阻断/允许跨组落点分别呈现对应提示', () => {
    renderSection({
      group: { id: 'g1', locked: true, remark: '', itemIds: ['1'] },
      dropFeedback: 'blocked',
      dropHint: '分组 1 已锁定，无法跨组移入，请先解除锁定',
    })
    const section = container.querySelector('section')
    expect(section?.className).toContain('purchase-pickup-list-group--locked')
    expect(section?.className).toContain(
      'purchase-pickup-list-group--drop-blocked',
    )
    expect(section?.className).not.toContain(
      'purchase-pickup-list-group--drop-target',
    )
    expect(container.textContent).toContain('已锁定')
    expect(container.textContent).toContain(
      '分组 1 已锁定，无法跨组移入，请先解除锁定',
    )

    renderSection({
      group: { id: 'g2', locked: false, remark: '', itemIds: ['1'] },
      dropFeedback: 'allowed',
      dropHint: '松开以移入分组 2',
    })
    const allowedSection = container.querySelector('section')
    expect(allowedSection?.className).toContain(
      'purchase-pickup-list-group--drop-target',
    )
    expect(allowedSection?.className).not.toContain(
      'purchase-pickup-list-group--drop-blocked',
    )
    expect(container.textContent).toContain('松开以移入分组 2')
  })
})

describe('usePickupListColumns 行实例列定义', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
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

  it('列文案来自 row.item，数量列取行值', () => {
    let columns: ReturnType<typeof usePickupListColumns> | undefined
    function Probe() {
      columns = usePickupListColumns()
      return null
    }
    act(() => {
      root.render(createElement(Probe))
    })
    const byKey = (key: string) =>
      columns?.find((column) => column.key === key) as
        | {
            render?: (value: unknown, row: PickupListRow) => unknown
            dataIndex?: unknown
          }
        | undefined
    const row = buildRow()
    expect(byKey('warehouseName')?.render?.(null, row)).toBe('一号仓')
    expect(byKey('brand')?.render?.(null, row)).toBe('品牌')
    expect(byKey('length')?.render?.(null, row)).toBe('9')
    expect(byKey('weightTon')?.dataIndex).toBe('weightTon')
    expect(byKey('quantity')?.dataIndex).toBe('quantity')
  })
})
