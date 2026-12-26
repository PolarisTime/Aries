// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { MaterialSearchController } from '@/module-system/editor/module-editor-material-select'
import type { DocumentChargeItemDraft } from '@/views/modules/module-editor-draft-adapter'
import { ModuleExpenseItemsTable } from './ModuleExpenseItemsTable'

const materialSearch: MaterialSearchController = {
  searching: false,
  onSearch: () => {},
  onClose: () => {},
}

const items: DocumentChargeItemDraft[] = [
  { id: '11', chargeName: '运输费', amount: 100 },
  { id: '12', chargeName: '吊装费', amount: 200 },
]

/**
 * 附加费用明细(div 网格)的行序契约。
 *
 * <p>此前这里的「#」格上摆着一个 `HolderOutlined` 抓手图标, 但**没有任何拖动实现** ——
 * 是个骗点击的假手柄。改成整行长按拖动后必须证明: 假手柄已移除、键盘 Alt+↑↓ 可调序、
 * 回调给出的是**稳定的行 key 顺序**(草稿行没有业务 id, 用下标当 key 会导致重排后身份错位)。</p>
 */
describe('附加费用明细行序', () => {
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
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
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
    vi.clearAllMocks()
  })

  const render = (options: { onReorder?: (keys: string[]) => void } = {}) => {
    const props = {
      expenseItems: items,
      rowKeys: ['11', '12'],
      materialOptions: [],
      materialSearch,
      selectedItemIds: [] as string[],
      onSelectedChange: vi.fn(),
      onSelectAll: vi.fn(),
      onChange: vi.fn(),
      onCreateExpense: vi.fn(),
      onDelete: vi.fn(),
      ...(options.onReorder ? { onReorder: options.onReorder } : {}),
    }
    act(() => {
      root.render(createElement(ModuleExpenseItemsTable, props))
    })
    return props
  }

  const rows = () =>
    Array.from(container.querySelectorAll<HTMLElement>('.row-drag-sort-row'))

  it('使用真实手动拖柄（data-row-drag-handle），不再渲染上移/下移箭头按钮', () => {
    render({ onReorder: vi.fn() })
    expect(container.querySelectorAll('[data-row-drag-handle]')).toHaveLength(2)
    expect(
      container.querySelector(
        'button[aria-label^="上移"], button[aria-label^="下移"]',
      ),
    ).toBeNull()
    expect(rows()).toHaveLength(2)
  })

  it('金额列去掉步进器, 只留可直接输入的数值框', () => {
    render()
    // 上下步进器不再渲染: 窄列里它只占宽度, 录入靠直接打字
    expect(container.querySelector('.ant-input-number-handler-wrap')).toBeNull()
    const amountInputs = container.querySelectorAll<HTMLInputElement>(
      '.ant-input-number-input',
    )
    expect(amountInputs).toHaveLength(2)
    // 数字输入语义保留(值照常回显), 不是退化成纯文本框
    expect(amountInputs[0]?.value).toMatch(/^100(\.00)?$/)
  })

  it('Alt+↓ 把首行下移一位: 回调新的行 key 顺序并播报', () => {
    const onReorder = vi.fn()
    render({ onReorder })

    const first = rows()[0]
    act(() => first.focus())
    act(() => {
      first.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      )
    })

    expect(onReorder).toHaveBeenCalledWith(['12', '11'])
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      '第 1 行已移动到第 2 位',
    )
    // 焦点保持在被移动的那一行
    expect(document.activeElement).toBe(rows()[0])
  })

  it('未提供 onReorder(如保存中)时不挂拖动行', () => {
    render()
    expect(rows()).toHaveLength(0)
  })

  it('未保存草稿行按稳定 rowKeys 隔离勾选，且每行勾选框与输入框均带可访问名', () => {
    const onSelectedChange = vi.fn()
    const draftItems: DocumentChargeItemDraft[] = [
      { chargeName: '', amount: 10 },
      { chargeName: '', amount: 20 },
    ]
    act(() => {
      root.render(
        createElement(ModuleExpenseItemsTable, {
          expenseItems: draftItems,
          rowKeys: ['expense-draft-row-1', 'expense-draft-row-2'],
          materialOptions: [],
          materialSearch,
          selectedItemIds: ['expense-draft-row-1'],
          onSelectedChange,
          onSelectAll: vi.fn(),
          onChange: vi.fn(),
          onCreateExpense: vi.fn(),
          onDelete: vi.fn(),
        }),
      )
    })

    const checkboxes = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    )
    // 索引 0 为表头全选，1 与 2 分别为两行草稿
    expect(checkboxes).toHaveLength(3)
    expect(checkboxes[0]?.checked).toBe(false)
    expect(checkboxes[1]?.checked).toBe(true)
    expect(checkboxes[2]?.checked).toBe(false)
    expect(checkboxes[1]?.getAttribute('aria-label')).toBeTruthy()
    expect(checkboxes[2]?.getAttribute('aria-label')).toBeTruthy()

    act(() => {
      checkboxes[2]?.click()
    })
    expect(onSelectedChange).toHaveBeenCalledWith('expense-draft-row-2', true)

    const amountInputs = container.querySelectorAll<HTMLInputElement>(
      '.ant-input-number-input',
    )
    expect(amountInputs[0]?.getAttribute('aria-label')).toContain('金额')
    const textInputs =
      container.querySelectorAll<HTMLInputElement>('input.ant-input')
    expect(textInputs.length).toBeGreaterThanOrEqual(4)
    for (const input of textInputs) {
      expect(input.getAttribute('aria-label')).toBeTruthy()
    }
  })

  it('批量删除多条勾选草稿行时一次性提交，即使外层按当前渲染快照执行 updater 也不会漏删', async () => {
    const [{ QueryClient, QueryClientProvider }, { useState }] =
      await Promise.all([import('@tanstack/react-query'), import('react')])
    const { useModuleEditorExpenseItems } = await import(
      '@/views/modules/use-module-editor-expense-items'
    )
    const { ModuleEditorExpensePanel } = await import(
      './ModuleEditorExpensePanel'
    )
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    function Harness() {
      const [expenseItems, setExpenseItems] = useState<
        DocumentChargeItemDraft[]
      >([
        { chargeName: '草稿A', amount: 10 },
        { chargeName: '草稿B', amount: 20 },
        { chargeName: '草稿C', amount: 30 },
      ])
      // 模拟 useModuleEditorWorkspace.updateExpenseItems：读取当前渲染闭包的 expenseItems。
      const updateExpenseItems = (
        updater: (
          current: DocumentChargeItemDraft[],
        ) => DocumentChargeItemDraft[],
      ) => {
        setExpenseItems(updater(expenseItems))
      }
      const expense = useModuleEditorExpenseItems({
        open: false,
        expenseItems,
        updateExpenseItems,
      })
      return createElement(ModuleEditorExpensePanel, {
        expenseItems,
        expenseSelectedItemIds: expense.expenseSelectedItemIds,
        expenseMaterialOptions: [],
        expenseMaterialSearch: materialSearch,
        expenseTotalAmount: expenseItems.reduce(
          (sum, row) => sum + Number(row.amount || 0),
          0,
        ),
        saving: false,
        footerActions: null,
        onExpenseSelectedChange: expense.handleExpenseSelectedChange,
        onExpenseSelectAll: expense.handleExpenseSelectAll,
        onExpenseChange: expense.handleExpenseChange,
        onCreateExpense: expense.handleCreateExpense,
        onExpenseAddItem: expense.handleExpenseAddItem,
        onExpenseDelete: expense.handleExpenseDelete,
        onExpenseDeleteSelected: expense.handleExpenseDeleteSelected,
        onExpenseReorder: expense.handleExpenseReorder,
        expenseRowKeys: expense.expenseRowKeys,
      })
    }

    act(() => {
      root.render(
        createElement(QueryClientProvider, { client }, createElement(Harness)),
      )
    })

    const checkboxes = () =>
      Array.from(
        container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
      )
    // 勾选第 1、3 条未保存草稿行
    act(() => {
      checkboxes()[1]?.click()
      checkboxes()[3]?.click()
    })
    expect(checkboxes()[1]?.checked).toBe(true)
    expect(checkboxes()[2]?.checked).toBe(false)
    expect(checkboxes()[3]?.checked).toBe(true)

    const removeBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((btn) =>
      (btn.textContent ?? '').includes(
        i18n.t('modules.expense.removeSelected'),
      ),
    )
    expect(removeBtn).toBeDefined()

    act(() => {
      removeBtn?.click()
    })

    // 只剩未勾选的「草稿B」（amount = 20）
    const remainingAmounts = Array.from(
      container.querySelectorAll<HTMLInputElement>('.ant-input-number-input'),
    ).map((el) => el.value)
    expect(remainingAmounts).toHaveLength(1)
    expect(remainingAmounts[0]).toMatch(/^20(\.00)?$/)
    client.clear()
  })
})
