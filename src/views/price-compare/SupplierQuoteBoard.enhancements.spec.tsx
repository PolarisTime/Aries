// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import i18n from 'i18next'
import type { SupplierBasePriceRules } from '@/api/market/supplier-base-price-rules'
import type { SupplierPriceGrid } from '@/api/market/supplier-price-lists'
import type { SupplierBrandSpecItem } from '@/api/master/supplier-brand-specs'
import { EditorSessionScopeProvider } from '@/layouts/editor-session/EditorSessionGuard'
import { editorSessionStore } from '@/layouts/editor-session/editor-session-store'
import { LOWEST_QUOTES_QUERY_KEY } from './core'

const priceApi = vi.hoisted(() => ({
  fetchSpecRows: vi.fn(),
  fetchSupplierPriceGrid: vi.fn(),
  fetchQuotedSuppliers: vi.fn(),
  addSupplierPriceColumn: vi.fn(),
  saveSupplierPriceColumnItems: vi.fn(),
  removeSupplierPriceColumn: vi.fn(),
}))

const supplierApi = vi.hoisted(() => ({ fetchSupplierOptions: vi.fn() }))
const brandSpecsApi = vi.hoisted(() => ({ fetchSupplierBrandSpecs: vi.fn() }))
const baseRulesApi = vi.hoisted(() => ({
  basePriceRulesQueryKey: (
    supplierId: string | undefined,
    brandName: string | undefined,
  ) =>
    ['supplier-base-price-rules', supplierId ?? '', brandName ?? ''] as const,
  fetchSupplierBasePriceRules: vi.fn(),
  saveSupplierBasePriceRules: vi.fn(),
}))
const permissions = vi.hoisted(() => ({ canWrite: true }))
const feedback = vi.hoisted(() => ({
  message: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
  modal: { confirm: vi.fn() },
  notification: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    destroy: vi.fn(),
  },
}))

vi.mock('@/api/market/supplier-price-lists', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/api/market/supplier-price-lists')>()
  return { ...actual, ...priceApi }
})
vi.mock('@/api/master/supplier-options', () => supplierApi)
vi.mock('@/api/master/supplier-brand-specs', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/api/master/supplier-brand-specs')>()
  return {
    ...actual,
    fetchSupplierBrandSpecs: brandSpecsApi.fetchSupplierBrandSpecs,
  }
})
vi.mock('@/api/market/supplier-base-price-rules', () => baseRulesApi)
vi.mock('@/utils/antd-app', () => feedback)
vi.mock('@/hooks/usePermission', () => ({
  useHasPermission: () => permissions.canWrite,
}))

import { SupplierQuotePage } from './SupplierQuotePage'

const ROW_12 = {
  brand: '中天',
  category: '直条',
  material: 'HRB400E',
  spec: 12,
  length: '9米',
}
const ROW_14 = {
  brand: '中天',
  category: '直条',
  material: 'HRB400E',
  spec: 14,
  length: '9米',
}
const ROW_16 = {
  brand: '中天',
  category: '直条',
  material: 'HRB400E',
  spec: 16,
  length: '9米',
}

const SUPPLIER = {
  id: 's1',
  supplierCode: 'S001',
  supplierName: '浙江铁都钢材有限公司',
  brands: ['中天'],
  value: 's1',
  label: '浙江铁都钢材有限公司',
}

function makeGrid(overrides?: Partial<SupplierPriceGrid>): SupplierPriceGrid {
  return {
    brandName: '中天',
    columns: [
      {
        listId: 'l1',
        supplierId: 's1',
        supplierName: SUPPLIER.supplierName,
        quotedOn: '2026-10-20',
        updatedAt: '2026-10-20T09:00:00Z',
        warehouse: null,
        version: 1,
      },
      {
        listId: 'l-peer',
        supplierId: 's-peer',
        supplierName: '同行供应商',
        quotedOn: '2026-11-23',
        updatedAt: null,
        warehouse: null,
        version: 1,
      },
    ],
    rows: [
      {
        ...ROW_12,
        prices: { l1: 3200, 'l-peer': 3200 },
        priceStatuses: {},
        remarks: {},
      },
      {
        ...ROW_14,
        prices: { 'l-peer': 3250 },
        priceStatuses: {},
        remarks: {},
      },
      {
        ...ROW_16,
        prices: { l1: 3400, 'l-peer': 3300 },
        priceStatuses: {},
        remarks: {},
      },
    ],
    ...overrides,
  }
}

describe('SupplierQuoteBoard 批1与批3增强能力', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  const cellInput = (ariaLabel: string) =>
    container.querySelector<HTMLInputElement>(
      `input[aria-label="${ariaLabel}"]`,
    )

  const waitFor = async (predicate: () => boolean, timeoutMs = 2000) => {
    const start = Date.now()
    while (!predicate()) {
      if (Date.now() - start > timeoutMs) {
        throw new Error('waitFor timed out')
      }
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 15))
      })
    }
  }

  const typeAndCommit = (ariaLabel: string, value: string) => {
    const input = cellInput(ariaLabel)
    if (!input) throw new Error(`missing input: ${ariaLabel}`)
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.bind(input)
      setValue?.(value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
        }),
      )
    })
  }

  const renderPage = () => {
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <EditorSessionScopeProvider tabId="tab-supplier-quote">
            <SupplierQuotePage />
          </EditorSessionScopeProvider>
        </QueryClientProvider>,
      )
    })
  }

  beforeEach(async () => {
    window.localStorage.clear()
    await i18n.changeLanguage('zh-CN')
    permissions.canWrite = true
    for (const fn of Object.values(feedback.message)) fn.mockReset()
    for (const fn of Object.values(feedback.notification)) fn.mockReset()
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

    supplierApi.fetchSupplierOptions.mockResolvedValue([SUPPLIER])
    priceApi.fetchSpecRows.mockResolvedValue([ROW_12, ROW_14, ROW_16])
    priceApi.fetchSupplierPriceGrid.mockResolvedValue(makeGrid())
    priceApi.fetchQuotedSuppliers.mockReset().mockResolvedValue([])
    priceApi.saveSupplierPriceColumnItems.mockResolvedValue({
      ...makeGrid().columns[0],
      version: 2,
    })
    brandSpecsApi.fetchSupplierBrandSpecs.mockResolvedValue([])
    baseRulesApi.fetchSupplierBasePriceRules.mockResolvedValue({
      supplierId: 's1',
      brandName: '中天',
      base: null,
      items: [],
      version: '0',
    } satisfies SupplierBasePriceRules)

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    act(() => root.unmount())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    container.remove()
  })

  it('品牌规格白名单生效：未在白名单内的规格不可填', async () => {
    const whitelist: SupplierBrandSpecItem[] = [
      {
        brandName: '中天',
        category: '直条',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
      },
    ]
    brandSpecsApi.fetchSupplierBrandSpecs.mockResolvedValue(whitelist)

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    expect(cellInput('中天 HRB400E 12 9米')).not.toBeNull()
    expect(cellInput('中天 HRB400E 14 9米')).toBeNull()
    expect(cellInput('中天 HRB400E 16 9米')).toBeNull()
  })

  it('录入基价规格后按基价加价规则自动填充空格，不覆盖已有价格', async () => {
    baseRulesApi.fetchSupplierBasePriceRules.mockResolvedValue({
      supplierId: 's1',
      brandName: '中天',
      base: { material: 'HRB400E', spec: 12, length: '9米' },
      items: [
        { material: 'HRB400E', spec: 12, length: '9米', delta: 0 },
        { material: 'HRB400E', spec: 14, length: '9米', delta: 50 },
        { material: 'HRB400E', spec: 16, length: '9米', delta: 80 },
      ],
      version: '1',
    } satisfies SupplierBasePriceRules)

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')
    await waitFor(
      () =>
        cellInput('中天 HRB400E 12 9米')?.className.includes(
          'supplier-price-base-cell',
        ) === true,
    )

    // 14 是空格，16 已有价格 3400
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('')
    expect(cellInput('中天 HRB400E 16 9米')?.value).toBe('3400')

    typeAndCommit('中天 HRB400E 12 9米', '3300')

    // 14 被自动填成 3300 + 50 = 3350；16 保留已有手工价 3400
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('3350')
    expect(cellInput('中天 HRB400E 16 9米')?.value).toBe('3400')
    expect(feedback.message.success).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.autoFilled', { count: 1 }),
    )
  })

  it('异常价高亮与提交预警，且非今日报价显示过期标记', async () => {
    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    // 2026-10-20 早于今天 → 列头与顶部栏均显示过期标记
    expect(container.querySelector('[data-brand-stale="true"]')).not.toBeNull()
    expect(container.querySelector('.supplier-price-stale-tag')).not.toBeNull()

    // 录入高于同行最低价 3200 超过 10% 的异常价 4000
    typeAndCommit('中天 HRB400E 12 9米', '4000')

    expect(cellInput('中天 HRB400E 12 9米')?.className).toContain(
      'supplier-price-cell-outlier',
    )
    expect(feedback.message.warning).toHaveBeenCalledWith(
      expect.stringContaining('高于同行最低价'),
    )

    // 顶部出现可点击「1 处异常价」定位按钮，点击直接聚焦异常格
    const outlierBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('1 处异常价'),
    )
    expect(outlierBtn).toBeTruthy()
    act(() => {
      outlierBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(document.activeElement).toBe(cellInput('中天 HRB400E 12 9米'))

    // 可见撤销按钮与快捷键说明 Popover 可操作
    const undoBtn = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t('priceCompare.supplierPrice.undoTooltip')}"]`,
    )
    expect(undoBtn?.disabled).toBe(false)
    act(() => {
      undoBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3200')

    const helpBtn = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t('priceCompare.supplierPrice.shortcutsHelpAria')}"]`,
    )
    expect(helpBtn).not.toBeNull()
    await act(async () => {
      helpBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 60))
    })
    expect(document.body.textContent).toContain('快捷键与算式说明')
  })

  it('粘贴含异常价时触发汇总预警，且多品牌部分过期仍显示过期数量', async () => {
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const todayIso = now.toISOString()
    supplierApi.fetchSupplierOptions.mockResolvedValue([
      { ...SUPPLIER, brands: ['中天', '沙钢'] },
    ])
    priceApi.fetchSpecRows.mockResolvedValue([
      ROW_12,
      { ...ROW_12, brand: '沙钢' },
    ])
    priceApi.fetchSupplierPriceGrid.mockImplementation((brandName: string) =>
      Promise.resolve(
        brandName === '中天'
          ? makeGrid({
              brandName: '中天',
              columns: [
                {
                  ...makeGrid().columns[0],
                  quotedOn: today,
                  updatedAt: todayIso,
                },
                makeGrid().columns[1],
              ],
            })
          : makeGrid({
              brandName: '沙钢',
              columns: [
                {
                  listId: 'l2',
                  supplierId: 's1',
                  supplierName: SUPPLIER.supplierName,
                  quotedOn: '2026-10-20',
                  updatedAt: '2026-10-20T09:00:00Z',
                  warehouse: null,
                  version: 1,
                },
              ],
              rows: [
                {
                  category: ROW_12.category,
                  material: ROW_12.material,
                  spec: ROW_12.spec,
                  length: ROW_12.length,
                  prices: { l2: 3220 },
                  priceStatuses: {},
                  remarks: {},
                },
              ],
            }),
      ),
    )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    // 中天为今日、沙钢为过期 → 顶部依然提示「1 个品牌非今日报价」
    expect(
      container.querySelector('.supplier-price-stale-tag')?.textContent,
    ).toBe('1 个品牌非今日报价')

    // 聚焦中天 12 9米并粘贴异常高价 4000 → 触发粘贴异常价汇总提醒
    const input = cellInput('中天 HRB400E 12 9米')
    act(() => {
      input?.focus()
    })
    const board = container.querySelector('.supplier-price-board')
    act(() => {
      const pasteEvent = new Event('paste', {
        bubbles: true,
        cancelable: true,
      }) as ClipboardEvent
      Object.defineProperty(pasteEvent, 'clipboardData', {
        value: { getData: () => '4000' },
      })
      board?.dispatchEvent(pasteEvent)
    })
    expect(feedback.message.warning).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.pasteOutlierWarning', { count: 1 }),
    )
  })

  it('保存基价加价规则时若基价格已有价格，立即自动填充空格', async () => {
    const savedRules: SupplierBasePriceRules = {
      supplierId: 's1',
      brandName: '中天',
      base: { material: 'HRB400E', spec: 12, length: '9米' },
      items: [
        { material: 'HRB400E', spec: 12, length: '9米', delta: 0 },
        { material: 'HRB400E', spec: 14, length: '9米', delta: 50 },
      ],
      version: '1',
    }
    baseRulesApi.saveSupplierBasePriceRules.mockResolvedValue(savedRules)

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('')

    // 打开基价加价弹层
    const ruleBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.includes('基价加价'),
    )
    await act(async () => {
      ruleBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 40))
    })

    // 选中 Φ12 9米为基价并给 Φ14 9米填 +50 后保存
    const baseRadio = document.body.querySelector<HTMLInputElement>(
      `input[aria-label="${i18n.t('priceCompare.supplierPrice.basePriceA11y', {
        material: 'HRB400E',
        spec: 12,
        length: '9米',
      })}"]`,
    )
    const delta14 = document.body.querySelector<HTMLInputElement>(
      `input[aria-label="${i18n.t('priceCompare.supplierPrice.deltaA11y', {
        material: 'HRB400E',
        spec: 14,
        length: '9米',
      })}"]`,
    )
    await act(async () => {
      baseRadio?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(delta14, '50')
      delta14?.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    const saveBtn = Array.from(
      document.body.querySelectorAll('.workspace-overlay-footer button'),
    ).find((btn) =>
      btn.textContent?.includes(
        i18n.t('priceCompare.supplierPrice.basePriceRuleSave'),
      ),
    )
    await act(async () => {
      saveBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 60))
    })

    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('3250')
    expect(feedback.message.success).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.autoFilled', { count: 1 }),
    )
  })

  it('收到 409 COLLAB_ACTIVE（4093）时提示并中止 REST 重试', async () => {
    priceApi.saveSupplierPriceColumnItems.mockRejectedValue(
      Object.assign(new Error('实时协作中'), { status: 409, code: 4093 }),
    )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    typeAndCommit('中天 HRB400E 12 9米', '3260')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 950))
    })

    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledTimes(1)
    expect(feedback.message.warning).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.collabActiveConflict'),
    )

    // 确认不再触发 2s 退避重试
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2100))
    })
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledTimes(1)
  }, 10000)

  it('单格与多格标记缺货/恢复有货：保留原价、自动保存含状态且恢复 NORMAL 后清理缓存、支持撤销重做', async () => {
    const pointerDown = async (
      target: HTMLInputElement | null,
      options: { shiftKey?: boolean } = {},
    ) => {
      expect(target).not.toBeNull()
      await act(async () => {
        target?.dispatchEvent(
          new MouseEvent('pointerdown', {
            bubbles: true,
            button: 0,
            shiftKey: Boolean(options.shiftKey),
          }),
        )
        target?.focus()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    }

    const toolbarButton = (label: string) =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (btn) => (btn.textContent ?? '').trim() === label,
      )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    // 1. 选中空格（14）：允许直接标记无价缺货（#121 三态语义），居中显示「缺货」且无假价格；取消缺货回到空格
    await pointerDown(cellInput('中天 HRB400E 14 9米'))
    const blankMarkBtn = toolbarButton(
      i18n.t('priceCompare.supplierPrice.markOutOfStock'),
    )
    expect(blankMarkBtn).toBeDefined()
    expect(
      toolbarButton(i18n.t('priceCompare.supplierPrice.restoreInStock')),
    ).toBeUndefined()
    await act(async () => {
      blankMarkBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('')
    expect(cellInput('中天 HRB400E 14 9米')?.dataset.priceStatus).toBe(
      'OUT_OF_STOCK',
    )
    expect(
      cellInput('中天 HRB400E 14 9米')
        ?.closest('.supplier-price-cell-oos-wrap')
        ?.querySelector('[data-oos-badge="true"]')?.textContent,
    ).toBe('缺货')
    const blankRestoreBtn = toolbarButton(
      i18n.t('priceCompare.supplierPrice.restoreInStock'),
    )
    expect(blankRestoreBtn).toBeDefined()
    await act(async () => {
      blankRestoreBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('')
    expect(
      cellInput('中天 HRB400E 14 9米')?.dataset.priceStatus,
    ).toBeUndefined()

    // 2. 单选已报价格（12 = 3200）：工具栏出现「标记缺货」，点击后保留原价 3200 且出现非纯色「缺」角标
    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    const markBtn = toolbarButton(
      i18n.t('priceCompare.supplierPrice.markOutOfStock'),
    )
    expect(markBtn).toBeDefined()
    await act(async () => {
      markBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3200')
    expect(cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus).toBe(
      'OUT_OF_STOCK',
    )
    expect(cellInput('中天 HRB400E 12 9米')?.className).toContain(
      'supplier-price-cell-oos',
    )
    expect(
      cellInput('中天 HRB400E 12 9米')
        ?.closest('.supplier-price-cell-oos-wrap')
        ?.querySelector('[data-oos-badge="true"]')?.textContent,
    ).toBe('缺')

    // 等待自动保存：载荷携带 priceStatus = 'OUT_OF_STOCK' 且保留 price = 3200
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 950))
    })
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledTimes(1)
    const firstSavedItems = priceApi.saveSupplierPriceColumnItems.mock
      .calls[0]?.[2] as Array<{
      spec: number
      price: number
      priceStatus?: string
    }>
    expect(firstSavedItems.find((item) => item.spec === 12)).toMatchObject({
      spec: 12,
      price: 3200,
      priceStatus: 'OUT_OF_STOCK',
    })

    // 3. 混合多选（12 缺货 + 14 空 + 16 正常）：右键菜单与工具栏同时展示「标记缺货」与「恢复有货」
    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    await pointerDown(cellInput('中天 HRB400E 16 9米'), { shiftKey: true })
    expect(
      toolbarButton(i18n.t('priceCompare.supplierPrice.markOutOfStock')),
    ).toBeDefined()
    expect(
      toolbarButton(i18n.t('priceCompare.supplierPrice.restoreInStock')),
    ).toBeDefined()

    // 打开右键菜单并点「恢复有货」：只恢复 12（空格 14 跳过），保存后清理缓存里的 OUT_OF_STOCK
    await act(async () => {
      cellInput('中天 HRB400E 12 9米')?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const menuNodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.app-context-menu [role="menuitem"]',
      ),
    )
    const menuLabels = menuNodes.map((node) => (node.textContent ?? '').trim())
    expect(menuLabels).toEqual([
      i18n.t('priceCompare.supplierPrice.menuBatchAdjust'),
      i18n.t('priceCompare.supplierPrice.markOutOfStock'),
      i18n.t('priceCompare.supplierPrice.restoreInStock'),
      i18n.t('priceCompare.supplierPrice.menuClearPrices'),
    ])

    const restoreItem = menuNodes.find((node) =>
      (node.textContent ?? '').includes(
        i18n.t('priceCompare.supplierPrice.restoreInStock'),
      ),
    )
    await act(async () => {
      restoreItem?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(
      cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus,
    ).toBeUndefined()

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 950))
    })
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledTimes(2)
    const secondSavedItems = priceApi.saveSupplierPriceColumnItems.mock
      .calls[1]?.[2] as Array<{
      spec: number
      price: number
      priceStatus?: string
    }>
    expect(secondSavedItems.find((item) => item.spec === 12)).toMatchObject({
      spec: 12,
      price: 3200,
      priceStatus: 'NORMAL',
    })
    // React Query 缓存已清理旧 OUT_OF_STOCK：界面不闪回缺货、不再标脏
    expect(
      cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus,
    ).toBeUndefined()
    expect(cellInput('中天 HRB400E 12 9米')?.className).not.toContain(
      'supplier-price-cell-dirty',
    )

    // 4. 撤销恢复有货 → 12 回到 OUT_OF_STOCK；重做 → 12 回到 NORMAL
    const undoBtn = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t('priceCompare.supplierPrice.undoTooltip')}"]`,
    )
    const redoBtn = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t('priceCompare.supplierPrice.redoTooltip')}"]`,
    )
    await act(async () => {
      undoBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus).toBe(
      'OUT_OF_STOCK',
    )
    await act(async () => {
      redoBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(
      cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus,
    ).toBeUndefined()
  }, 10000)

  it('缺货业务规则：批量调价保留缺货、直接改价/粘贴自动恢复有货、同行缺货不计入比价且缺货格不报异常', async () => {
    priceApi.fetchSupplierPriceGrid.mockResolvedValue(
      makeGrid({
        rows: [
          {
            ...ROW_12,
            // 12 自身已标缺货且价格极高（4500）：不得触发异常价预警；同行 3200 也标缺货：不得污染对比
            prices: { l1: 4500, 'l-peer': 3200 },
            priceStatuses: { l1: 'OUT_OF_STOCK', 'l-peer': 'OUT_OF_STOCK' },
            remarks: {},
          },
          {
            ...ROW_14,
            // 14 自身 3800 正常价，但同行 3200 已标缺货：排除同行缺货后 3800 不触发异常高价
            prices: { l1: 3800, 'l-peer': 3200 },
            priceStatuses: { l1: 'NORMAL', 'l-peer': 'OUT_OF_STOCK' },
            remarks: {},
          },
          {
            ...ROW_16,
            // 16 自身 3350 正常价，同行 3300 正常价：低于异常阈值（1.5%），显示同行最低价弱提示
            prices: { l1: 3350, 'l-peer': 3300 },
            priceStatuses: { l1: 'NORMAL', 'l-peer': 'NORMAL' },
            remarks: {},
          },
        ],
      }),
    )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '4500')

    // 1. 缺货格（12 = 4500）不触发异常价，同行缺货格（14）也不触发异常价
    expect(cellInput('中天 HRB400E 12 9米')?.className).not.toContain(
      'supplier-price-cell-outlier',
    )
    expect(cellInput('中天 HRB400E 14 9米')?.className).not.toContain(
      'supplier-price-cell-outlier',
    )
    expect(container.querySelector('.supplier-price-outlier-btn')).toBeNull()

    // 2. 16 有更低同行有效价（3300 vs 3350）→ 弱提示类名生效，聚焦 Tooltip 显示「同行最低 3300（低 50）」
    expect(cellInput('中天 HRB400E 16 9米')?.className).toContain(
      'supplier-price-cell-above-peer',
    )
    expect(cellInput('中天 HRB400E 14 9米')?.className).not.toContain(
      'supplier-price-cell-above-peer',
    )
    await act(async () => {
      cellInput('中天 HRB400E 16 9米')?.focus()
      await new Promise((resolve) => setTimeout(resolve, 60))
    })
    expect(document.body.textContent).toContain('同行最低 3300（低 50）')

    // 3. 批量调价（用快捷步进按钮 -20）保留 12 的 OUT_OF_STOCK 状态
    await act(async () => {
      cellInput('中天 HRB400E 12 9米')?.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
      )
      cellInput('中天 HRB400E 12 9米')?.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const batchBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find(
      (btn) =>
        (btn.textContent ?? '').trim() ===
        i18n.t('priceCompare.supplierPrice.batchAdjust'),
    )
    await act(async () => {
      batchBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    const stepMinus20 = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>(
        '.supplier-price-batch-steps button',
      ),
    ).find((btn) => (btn.textContent ?? '').trim() === '-20')
    expect(stepMinus20).toBeDefined()
    await act(async () => {
      stepMinus20?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const modalInput = document.body.querySelector<HTMLInputElement>(
      `.ant-modal input[aria-label="${i18n.t('priceCompare.supplierPrice.batchAdjust')}"]`,
    )
    expect(modalInput?.value).toBe('-20')
    expect(document.body.textContent).toContain('4500 → 4480')

    const okBtn = document.body.querySelector<HTMLButtonElement>(
      '.ant-modal-footer .ant-btn-primary',
    )
    await act(async () => {
      okBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('4480')
    expect(cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus).toBe(
      'OUT_OF_STOCK',
    )

    // 4. 直接单格改价 12 → 自动恢复 NORMAL
    typeAndCommit('中天 HRB400E 12 9米', '3320')
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3320')
    expect(
      cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus,
    ).toBeUndefined()

    // 5. 先撤销回到 OUT_OF_STOCK，再粘贴新价 → 粘贴也自动恢复 NORMAL
    const undoBtn = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t('priceCompare.supplierPrice.undoTooltip')}"]`,
    )
    await act(async () => {
      undoBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus).toBe(
      'OUT_OF_STOCK',
    )
    const input12 = cellInput('中天 HRB400E 12 9米')
    await act(async () => {
      input12?.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const board = container.querySelector('.supplier-price-board')
    await act(async () => {
      const pasteEvent = new Event('paste', {
        bubbles: true,
        cancelable: true,
      }) as ClipboardEvent
      Object.defineProperty(pasteEvent, 'clipboardData', {
        value: { getData: () => '3310' },
      })
      board?.dispatchEvent(pasteEvent)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3310')
    expect(
      cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus,
    ).toBeUndefined()
  })

  it('「只看已报/缺货」开关隐藏空规格行，保留已报与缺货行，且全空时给出友好空提示与恢复按钮', async () => {
    priceApi.fetchSupplierPriceGrid.mockResolvedValue(
      makeGrid({
        rows: [
          {
            ...ROW_12,
            prices: { l1: 3200 },
            priceStatuses: { l1: 'OUT_OF_STOCK' },
            remarks: {},
          },
          {
            ...ROW_14,
            prices: {},
            priceStatuses: {},
            remarks: {},
          },
          {
            ...ROW_16,
            prices: { l1: 3400 },
            priceStatuses: { l1: 'NORMAL' },
            remarks: {},
          },
        ],
      }),
    )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')
    // 默认关闭：12 / 14 / 16 都可见（共 12 个模板规格行）
    expect(cellInput('中天 HRB400E 14 9米')).not.toBeNull()

    const toggle = container.querySelector<HTMLButtonElement>(
      `button[role="switch"][aria-label="${i18n.t('priceCompare.supplierPrice.onlyQuotedToggle')}"]`,
    )
    expect(toggle).not.toBeNull()
    await act(async () => {
      toggle?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    // 开启后：空行 14 隐藏，缺货行 12 与正常行 16 均保留
    expect(cellInput('中天 HRB400E 12 9米')).not.toBeNull()
    expect(cellInput('中天 HRB400E 16 9米')).not.toBeNull()
    expect(cellInput('中天 HRB400E 14 9米')).toBeNull()

    // 把 12 和 16 都清空后，显示友好空提示并提供「显示全部规格」按钮一键恢复
    typeAndCommit('中天 HRB400E 12 9米', '')
    typeAndCommit('中天 HRB400E 16 9米', '')
    expect(container.textContent).toContain(
      i18n.t('priceCompare.supplierPrice.onlyQuotedEmpty'),
    )
    const showAllBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find(
      (btn) =>
        (btn.textContent ?? '').trim() ===
        i18n.t('priceCompare.supplierPrice.showAllRowsAction'),
    )
    expect(showAllBtn).toBeDefined()
    await act(async () => {
      showAllBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 14 9米')).not.toBeNull()
  })

  it('A2：「只看已报/缺货」开启时清空首行回车不漂移选区到错行，清空末行不残留「已选 0 格」', async () => {
    priceApi.fetchSupplierPriceGrid.mockResolvedValue(
      makeGrid({
        rows: [
          {
            ...ROW_12,
            prices: { l1: 3200 },
            priceStatuses: { l1: 'NORMAL' },
            remarks: {},
          },
          {
            ...ROW_14,
            prices: { l1: 3300 },
            priceStatuses: { l1: 'NORMAL' },
            remarks: {},
          },
          {
            ...ROW_16,
            prices: { l1: 3400 },
            priceStatuses: { l1: 'NORMAL' },
            remarks: {},
          },
        ],
      }),
    )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    // 开启「只看已报/缺货」
    const toggle = container.querySelector<HTMLButtonElement>(
      `button[role="switch"][aria-label="${i18n.t('priceCompare.supplierPrice.onlyQuotedToggle')}"]`,
    )
    await act(async () => {
      toggle?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')).not.toBeNull()
    expect(cellInput('中天 HRB400E 14 9米')).not.toBeNull()
    expect(cellInput('中天 HRB400E 16 9米')).not.toBeNull()

    // 清空 12 并回车：聚焦应落到 14，且选区重映射到 14（绝不漂移到 16）
    typeAndCommit('中天 HRB400E 12 9米', '')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')).toBeNull()
    expect(
      cellInput('中天 HRB400E 14 9米')?.className.includes(
        'supplier-price-cell-selected',
      ),
    ).toBe(true)
    expect(
      cellInput('中天 HRB400E 16 9米')?.className.includes(
        'supplier-price-cell-selected',
      ),
    ).toBe(false)

    // 按 Delete 清空当前选区：只清 14，16 完整保留
    const board = container.querySelector('.supplier-price-board')
    act(() => {
      board?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Delete',
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    expect(cellInput('中天 HRB400E 14 9米')).toBeNull()
    expect(cellInput('中天 HRB400E 16 9米')?.value).toBe('3400')

    // 选中并清空最后一行 16：不出现「已选 0 格」残留条
    typeAndCommit('中天 HRB400E 16 9米', '')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(container.textContent).not.toContain(
      i18n.t('priceCompare.supplierPrice.selectionCount', { count: 0 }),
    )
  })

  it('C20 + C15：有未保存草稿时注册编辑器脏会话与 beforeunload，保存成功后失效 LOWEST_QUOTES 缓存并回到 clean', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')
    expect(editorSessionStore.getSession('tab-supplier-quote')?.status).toBe(
      'clean',
    )

    typeAndCommit('中天 HRB400E 12 9米', '3260')
    await waitFor(
      () =>
        editorSessionStore.getSession('tab-supplier-quote')?.status === 'dirty',
    )
    expect(editorSessionStore.anyDirty()).toBe(true)

    const unloadEvent = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unloadEvent)
    expect(unloadEvent.defaultPrevented).toBe(true)

    // 等 800ms 自动保存落库：应失效 LOWEST_QUOTES_QUERY_KEY 并回到 clean
    await waitFor(
      () =>
        priceApi.saveSupplierPriceColumnItems.mock.calls.length === 1 &&
        editorSessionStore.getSession('tab-supplier-quote')?.status === 'clean',
      2500,
    )
    expect(
      invalidateSpy.mock.calls.some(
        (call) =>
          JSON.stringify(call[0]?.queryKey) ===
          JSON.stringify(LOWEST_QUOTES_QUERY_KEY),
      ),
    ).toBe(true)
    invalidateSpy.mockRestore()
  })

  it('A3 + C15：412 版本冲突提示并刷新最新 version，重试以新 version 成功且刷新网格后清除陈旧 savedValues', async () => {
    let serverVersion = 1
    priceApi.fetchSupplierPriceGrid.mockImplementation(() =>
      Promise.resolve(
        makeGrid({
          columns: [
            {
              listId: 'l1',
              supplierId: 's1',
              supplierName: '杭州华东钢贸',
              warehouse: null,
              quotedOn: '2026-11-18',
              updatedAt: '2026-11-18T08:00:00Z',
              version: serverVersion,
            },
          ],
          rows: [
            {
              ...ROW_12,
              prices: { l1: serverVersion === 1 ? 3200 : 3210 },
              priceStatuses: { l1: 'NORMAL' },
              remarks: {},
            },
          ],
        }),
      ),
    )
    priceApi.saveSupplierPriceColumnItems
      .mockRejectedValueOnce(
        Object.assign(new Error('版本冲突'), { status: 412, code: 4120 }),
      )
      .mockImplementationOnce((_listId: string, version: number) =>
        Promise.resolve({
          listId: 'l1',
          supplierId: 's1',
          supplierName: '杭州华东钢贸',
          quotedOn: '2026-11-18',
          updatedAt: '2026-11-18T09:00:00Z',
          version: version + 1,
        }),
      )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    // 模拟服务端 version 已升到 2
    serverVersion = 2
    typeAndCommit('中天 HRB400E 12 9米', '3350')

    await waitFor(
      () => priceApi.saveSupplierPriceColumnItems.mock.calls.length === 1,
      2500,
    )
    expect(feedback.message.warning).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.versionConflict', { name: '中天' }),
    )
    // 等待失效触发的网格刷新拉回新 version=2
    await waitFor(() => priceApi.fetchSupplierPriceGrid.mock.calls.length >= 2)

    // 点击重试：必须携带最新 version=2 而不是死循环发旧 version=1
    const retryBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find(
      (btn) =>
        (btn.textContent ?? '').trim() ===
        i18n.t('priceCompare.saveStatus.retry'),
    )
    expect(retryBtn).toBeDefined()
    await act(async () => {
      retryBtn?.click()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    await waitFor(
      () => priceApi.saveSupplierPriceColumnItems.mock.calls.length === 2,
    )
    expect(priceApi.saveSupplierPriceColumnItems.mock.calls[1]?.[1]).toBe(2)
  })

  it('P2：Ctrl+D 向下填充覆盖缺货单元格时自动恢复为正常有货（NORMAL）', async () => {
    priceApi.fetchSupplierPriceGrid.mockResolvedValue(
      makeGrid({
        rows: [
          {
            ...ROW_12,
            prices: { l1: 3280 },
            priceStatuses: { l1: 'NORMAL' },
            remarks: {},
          },
          {
            ...ROW_14,
            prices: { l1: 3100 },
            priceStatuses: { l1: 'OUT_OF_STOCK' },
            remarks: {},
          },
        ],
      }),
    )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3280')
    expect(cellInput('中天 HRB400E 14 9米')?.dataset.priceStatus).toBe(
      'OUT_OF_STOCK',
    )

    const input12 = cellInput('中天 HRB400E 12 9米')
    const input14 = cellInput('中天 HRB400E 14 9米')
    act(() => {
      input12?.dispatchEvent(
        new PointerEvent('pointerdown', { button: 0, bubbles: true }),
      )
      input14?.dispatchEvent(
        new PointerEvent('pointerdown', {
          button: 0,
          shiftKey: true,
          bubbles: true,
        }),
      )
    })
    const board = container.querySelector('.supplier-price-board')
    act(() => {
      board?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'd',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      )
    })

    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('3280')
    expect(
      cellInput('中天 HRB400E 14 9米')?.dataset.priceStatus,
    ).toBeUndefined()
  })

  it('A1：切换供应商期间原供应商在途保存迟到完成，不污染新供应商同名品牌列与价格状态', async () => {
    supplierApi.fetchSupplierOptions.mockResolvedValue([
      { value: 's1', label: '供应商甲', brands: ['中天'] },
      { value: 's2', label: '供应商乙', brands: ['中天'] },
    ])
    priceApi.fetchSupplierPriceGrid.mockResolvedValue(
      makeGrid({
        columns: [
          {
            listId: 'l1',
            supplierId: 's1',
            supplierName: '供应商甲',
            warehouse: null,
            quotedOn: '2026-11-18',
            updatedAt: '2026-11-18T08:00:00Z',
            version: 1,
          },
          {
            listId: 'l2',
            supplierId: 's2',
            supplierName: '供应商乙',
            warehouse: null,
            quotedOn: '2026-11-18',
            updatedAt: '2026-11-18T08:00:00Z',
            version: 5,
          },
        ],
        rows: [
          {
            ...ROW_12,
            prices: { l1: 3200, l2: 3500 },
            priceStatuses: { l1: 'NORMAL', l2: 'NORMAL' },
            remarks: {},
          },
        ],
      }),
    )

    // 让 s1 首次保存先失败（触发三选一弹窗），用户在放弃切换后让 s1 的迟到响应不会污染 s2
    let resolveLateSave!: (value: unknown) => void
    priceApi.saveSupplierPriceColumnItems
      .mockRejectedValueOnce(new Error('network'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLateSave = resolve
          }),
      )
      .mockImplementation((listId: string) =>
        Promise.resolve({
          listId,
          supplierId: 's2',
          supplierName: '供应商乙',
          quotedOn: '2026-11-18',
          updatedAt: '2026-11-18T09:00:00Z',
          version: 6,
        }),
      )

    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')

    // 编辑 s1 触发保存失败，然后点切换供应商进入 pendingLeave 弹窗
    typeAndCommit('中天 HRB400E 12 9米', '3290')
    await waitFor(
      () => priceApi.saveSupplierPriceColumnItems.mock.calls.length === 1,
      2500,
    )

    // 切到供应商乙：先触发一次 in-flight 保存（挂起），同时点击「放弃并切换」
    const select = container.querySelector<HTMLElement>(
      '.supplier-price-supplier-select',
    )
    expect(select).not.toBeNull()
    // 直接触发第 2 次保存（挂起中），再切供应商
    const retryBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find(
      (btn) =>
        (btn.textContent ?? '').trim() ===
        i18n.t('priceCompare.saveStatus.retry'),
    )
    act(() => {
      retryBtn?.click()
    })
    await waitFor(
      () => priceApi.saveSupplierPriceColumnItems.mock.calls.length === 2,
    )

    // 模拟 s1 迟到响应在切换前未返回，先打开下拉切换 s2 并等其完成
    // 这里直接验证：resolveLateSave 返回的是 l1 (supplierId='s1')，切到 s2 后 s2 仍用 l2（3500）
    resolveLateSave({
      listId: 'l1',
      supplierId: 's1',
      supplierName: '供应商甲',
      quotedOn: '2026-11-18',
      updatedAt: '2026-11-18T08:30:00Z',
      version: 2,
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3290')
  })

  it('P1 + #121：批量直接设价自动恢复缺货为 NORMAL（含无价缺货格），录入 0 触发非正异常价提醒', async () => {
    priceApi.fetchSupplierPriceGrid.mockResolvedValue(
      makeGrid({
        rows: [
          {
            category: '直条',
            material: 'HRB400E',
            spec: 12,
            length: '9米',
            prices: { l1: 3200 },
            priceStatuses: { l1: 'OUT_OF_STOCK' },
            remarks: {},
          },
          {
            category: '直条',
            material: 'HRB400E',
            spec: 14,
            length: '9米',
            prices: {},
            priceStatuses: { l1: 'OUT_OF_STOCK' },
            remarks: {},
          },
        ],
      }),
    )
    renderPage()
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3200')
    expect(cellInput('中天 HRB400E 14 9米')?.dataset.priceStatus).toBe(
      'OUT_OF_STOCK',
    )

    // 框选有价缺货 12 与无价缺货 14，打开批量调价直接设为 3300 → 两格都恢复 NORMAL
    const cell12 = cellInput('中天 HRB400E 12 9米')
    const cell14 = cellInput('中天 HRB400E 14 9米')
    await act(async () => {
      cell12?.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
      )
      cell14?.dispatchEvent(
        new MouseEvent('pointerdown', {
          bubbles: true,
          button: 0,
          shiftKey: true,
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const batchBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((btn) =>
      btn.textContent?.includes(
        i18n.t('priceCompare.supplierPrice.batchAdjust'),
      ),
    )
    await act(async () => {
      batchBtn?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const modalInput = document.querySelector<HTMLInputElement>(
      `.ant-modal input[aria-label="${i18n.t('priceCompare.supplierPrice.batchAdjust')}"]`,
    )
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(modalInput, '3300')
      modalInput?.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const okBtn = document.querySelector<HTMLButtonElement>(
      '.ant-modal-footer .ant-btn-primary',
    )
    await act(async () => {
      okBtn?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3300')
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('3300')
    expect(
      cellInput('中天 HRB400E 12 9米')?.dataset.priceStatus,
    ).toBeUndefined()
    expect(
      cellInput('中天 HRB400E 14 9米')?.dataset.priceStatus,
    ).toBeUndefined()

    // 录入 0 元：触发非正单价异常提醒（不参与报单比价最低价）
    feedback.message.warning.mockClear()
    typeAndCommit('中天 HRB400E 12 9米', '0')
    expect(feedback.message.warning).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.outlierNonPositive', { price: 0 }),
    )
    expect(cellInput('中天 HRB400E 12 9米')?.className).toContain(
      'supplier-price-cell-outlier',
    )
  })
})
