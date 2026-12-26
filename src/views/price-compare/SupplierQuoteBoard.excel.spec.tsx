// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import i18n from 'i18next'
import type { SupplierPriceGrid } from '@/api/market/supplier-price-lists'
import { EditorSessionScopeProvider } from '@/layouts/editor-session/EditorSessionGuard'

/*
 * 报价表的 Excel 式操作（区域选择 / Delete / Tab / Ctrl+D / Ctrl+R / 算式 / 异常价 /
 * 批量调价 / 列宽）。纯逻辑由 `supplier-quote-*.ts` 的单测覆盖，这里验的是**接线**：
 * 按键真的落到了草稿、焦点真的移动了、列宽真的记住了。
 */

const priceApi = vi.hoisted(() => ({
  fetchSpecRows: vi.fn(),
  fetchSupplierPriceGrid: vi.fn(),
  fetchQuotedSuppliers: vi.fn(),
  addSupplierPriceColumn: vi.fn(),
  saveSupplierPriceColumnItems: vi.fn(),
  removeSupplierPriceColumn: vi.fn(),
}))

const supplierApi = vi.hoisted(() => ({ fetchSupplierOptions: vi.fn() }))
const materialBrands = vi.hoisted(() => ({ useMaterialBrands: vi.fn() }))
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
vi.mock('@/hooks/useMaterialBrands', () => materialBrands)
vi.mock('@/utils/antd-app', () => feedback)
vi.mock('@/hooks/usePermission', () => ({
  useHasPermission: () => permissions.canWrite,
}))

import { SupplierQuotePage } from './SupplierQuotePage'

const ROW_A = {
  brand: '中天',
  category: '直条',
  material: 'HRB400E',
  spec: 12,
  length: '9米',
}
const ROW_B = {
  brand: '中天',
  category: '直条',
  material: 'HRB400E',
  spec: 14,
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

const COLUMN = {
  listId: 'l1',
  supplierId: 's1',
  supplierName: '浙江铁都钢材有限公司',
  quotedOn: '2026-10-29',
  updatedAt: null,
  warehouse: null,
  version: 3,
}

/** 永钢那一列（异常价用例里才有价格）。 */
const COLUMN_WY = { ...COLUMN, listId: 'l2', supplierName: '永钢集团' }

/** 中天一行 3280、一行 3300；这是「单价 4 位数字」的常见形态。 */
function gridOfZhongtian(): SupplierPriceGrid {
  return {
    brandName: '中天',
    columns: [COLUMN],
    rows: [
      {
        ...ROW_A,
        prices: { l1: 3280 },
        priceStatuses: { l1: 'NORMAL' },
        remarks: {},
      },
      {
        ...ROW_B,
        prices: { l1: 3300 },
        priceStatuses: {},
        remarks: {},
      },
    ],
  }
}

/** 保存载荷里不含 brand（品牌由价格表列本身确定），断言时从行夹具里剔除。 */
const withoutBrand = (row: Record<string, unknown>) => {
  const { brand: _brand, ...rest } = row
  return rest
}

/** 自动保存的防抖时长是 800ms：等过去再断言。 */
const flushAutosave = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 900))
  })
}

describe('供应商报价表：Excel 式网格操作', () => {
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
    window.localStorage.clear()

    permissions.canWrite = true
    priceApi.fetchSpecRows.mockReset().mockResolvedValue([ROW_A, ROW_B])
    priceApi.fetchSupplierPriceGrid
      .mockReset()
      .mockResolvedValue(gridOfZhongtian())
    priceApi.fetchQuotedSuppliers.mockReset().mockResolvedValue([])
    priceApi.addSupplierPriceColumn.mockReset().mockResolvedValue(COLUMN)
    priceApi.saveSupplierPriceColumnItems.mockReset().mockResolvedValue({
      ...COLUMN,
      version: 4,
    })
    priceApi.removeSupplierPriceColumn.mockReset().mockResolvedValue(undefined)
    supplierApi.fetchSupplierOptions.mockReset().mockResolvedValue([SUPPLIER])
    materialBrands.useMaterialBrands = vi.fn(() => ['中天', '永钢'])
    feedback.message.success.mockReset()
    feedback.message.error.mockReset()
    feedback.message.info.mockReset()
    feedback.message.warning.mockReset()
    feedback.modal.confirm.mockReset()

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
    document.body.innerHTML = ''
  })

  const flush = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  /** 轮询等待某个断言条件成立（网格与价格是异步回来的，固定 flush 次数不稳）。 */
  async function waitFor(predicate: () => boolean, timeout = 2000) {
    const startedAt = Date.now()
    while (Date.now() - startedAt < timeout) {
      if (predicate()) return
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    }
  }

  async function render() {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <EditorSessionScopeProvider tabId="tab-supplier-quote">
            <SupplierQuotePage />
          </EditorSessionScopeProvider>
        </QueryClientProvider>,
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()
    await waitFor(
      () =>
        container.querySelectorAll(
          '.ant-table-tbody tr:not(.ant-table-measure-row)',
        ).length > 0,
    )
    // 价格回显（服务端 3280/3300）也等一等：逐格断言都基于它
    await waitFor(() => cellInput('中天 HRB400E 12 9米')?.value === '3280')
  }

  const cellInput = (label: string) =>
    container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)

  /** 往格子里敲文本（等价用户输入）。 */
  async function typeInto(input: HTMLInputElement | null, value: string) {
    expect(input, '未找到目标格').not.toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, value)
      input?.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  /**
   * 键盘事件。
   *
   * <p>键盘操作挂在表格容器上（捕获阶段），所以事件必须从格子往上冒泡 —— 直接派发到格子本身，
   * 才能真正验证「焦点在格子里的按键」这条路，而不是绕过组件直接调内部函数。</p>
   */
  async function keyDown(
    target: Element | null,
    key: string,
    options: KeyboardEventInit = {},
  ) {
    expect(target, '未找到按键目标').not.toBeNull()
    // cancelable 必须为真：只有可取消的事件才能用 defaultPrevented 判断「表格有没有拦截这个键」
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key,
      ...options,
    })
    await act(async () => {
      target?.dispatchEvent(event)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    return event
  }

  /**
   * 指针按下（选区入口）。
   *
   * <p>jsdom 没有 PointerEvent，用 MouseEvent 派发同名事件即可 —— React 的
   * `onPointerDown` 是按事件类型注册的，`button` / `shiftKey` 也从 MouseEvent 上读。</p>
   */
  async function pointerDown(
    target: Element | null,
    options: MouseEventInit = {},
  ) {
    expect(target, '未找到指针目标').not.toBeNull()
    await act(async () => {
      target?.dispatchEvent(
        new MouseEvent('pointerdown', {
          bubbles: true,
          button: 0,
          ...options,
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('Tab / Shift+Tab 在可写格子间横向移动（行优先）', async () => {
    await render()

    const first = cellInput('中天 HRB400E 12 9米')
    const second = cellInput('中天 HRB400E 14 9米')
    await act(async () => {
      first?.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(document.activeElement).toBe(first)

    // 只有一个定尺列：Tab 走到下一行
    await keyDown(first, 'Tab')
    expect(document.activeElement).toBe(second)

    // Shift+Tab 回到上一行
    await keyDown(second, 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(first)
  })

  it('Delete 清空选区：走草稿 + 自动保存，载荷里少一条', async () => {
    await render()

    const target = cellInput('中天 HRB400E 12 9米')
    await pointerDown(target)
    await keyDown(target, 'Delete')
    await flushAutosave()

    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledTimes(1)
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledWith(
      'l1',
      3,
      [{ ...withoutBrand(ROW_B), price: 3300 }],
      { suppressGlobalErrorToast: true },
    )
    // 界面同步清空
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('')
    expect(feedback.message.success).toHaveBeenCalled()
  })

  it('Shift+单击扩成两格选区后 Ctrl+D 向下填充', async () => {
    await render()

    const source = cellInput('中天 HRB400E 12 9米')
    const target = cellInput('中天 HRB400E 14 9米')
    await pointerDown(source)
    await pointerDown(target, { shiftKey: true })
    // 工具栏如实报出选中格数
    expect(container.textContent).toContain(
      i18n.t('priceCompare.supplierPrice.selectionCount', { count: 2 }),
    )

    await keyDown(source, 'd', { ctrlKey: true })

    // 源格 3280 填到下一行（覆盖原来的 3300）
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('3280')
    expect(feedback.message.success).toHaveBeenCalled()

    // 不只改界面：草稿要真的落库（整列替换，两行都提交）
    await flushAutosave()
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledTimes(1)
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledWith(
      'l1',
      3,
      [
        // ROW_A 服务端带 priceStatus=NORMAL，整列替换必须原样带回（否则状态被重置）
        { ...withoutBrand(ROW_A), price: 3280, priceStatus: 'NORMAL' },
        { ...withoutBrand(ROW_B), price: 3280 },
      ],
      { suppressGlobalErrorToast: true },
    )
  })

  it('Esc 清掉选区：否则有选区时 Ctrl+D / Ctrl+R 会一直被表格拦截', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await pointerDown(cell)
    expect(container.textContent).toContain(
      i18n.t('priceCompare.supplierPrice.selectionCount', { count: 1 }),
    )

    // 焦点在格子里、还没开始输入（没有 data-editing）：Esc 归表格，用来收掉选区
    await keyDown(cell, 'Escape')
    expect(container.textContent).not.toContain(
      i18n.t('priceCompare.supplierPrice.selectionCount', { count: 1 }),
    )
  })

  it('Enter 求值算式：在当前价上加 50（3280 → 3330），半截算式不落草稿', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    // 半截算式不落草稿：只有回车才整体求值
    await typeInto(cell, '3280+50')
    await keyDown(cell, 'Enter')

    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3330')
    expect(feedback.message.warning).not.toHaveBeenCalled()
  })

  it('算式非法时提示并保持原价（不落草稿、不发保存）', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await typeInto(cell, '3200+')
    await keyDown(cell, 'Enter')

    // `3200+` 是半截算式：求值失败。文本留在格子里让用户就地改，但**不能**落草稿
    expect(feedback.message.warning).toHaveBeenCalledTimes(1)
    await flushAutosave()
    expect(priceApi.saveSupplierPriceColumnItems).not.toHaveBeenCalled()
    // 失焦后文本被丢弃，格子回到已提交值（服务端价 3280）
    await act(async () => {
      cell?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3280')
  })

  it('批量调价 +50：选中的格子按当前价相对调整', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await pointerDown(cell)

    const batchButton = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((node) =>
      node.textContent?.includes(
        i18n.t('priceCompare.supplierPrice.batchAdjust'),
      ),
    )
    expect(batchButton).toBeDefined()
    await act(async () => {
      batchButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    // 弹窗在 portal 里（挂在 document.body 上），不在 container 内
    const modalInput = document.querySelector<HTMLInputElement>(
      `.ant-modal input[aria-label="${i18n.t('priceCompare.supplierPrice.batchAdjust')}"]`,
    )
    expect(modalInput, '未打开批量调价弹窗').not.toBeNull()
    await typeInto(modalInput, '+50')

    const okButton = document.querySelector<HTMLButtonElement>(
      '.ant-modal-footer .ant-btn-primary',
    )
    expect(okButton).not.toBeNull()
    await act(async () => {
      okButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3330')
    expect(feedback.message.success).toHaveBeenCalled()
  })

  /*
   * 离开格子前统一收尾算式（blur / Tab / ↑↓）。
   *
   * 敲算式是"边想边敲"，用户经常敲完直接按 Tab / 点下一格；这时如果只是把文本丢掉，
   * 数据就静默丢了。所以离开前必须整体求值一次。
   */
  it('输入 3200+50 后按 Tab：草稿 3250，900ms 后保存载荷为 3250 且不残留 3200', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await typeInto(cell, '3200+50')
    await keyDown(cell, 'Tab')

    // 离开即提交：格子里显示结果而不是原文本
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3250')

    await flushAutosave()
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledTimes(1)
    const payload = priceApi.saveSupplierPriceColumnItems.mock.calls[0]?.[2] as
      | { price: number }[]
      | undefined
    expect(payload?.map((item) => item.price)).toEqual([3250, 3300])
    // 明确锁住"不残留原价"：3200 不该出现在任何条目里
    expect(payload?.map((item) => item.price)).not.toContain(3200)
  })

  it('输入算式后失焦（点别处）同样提交，不需要回车', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await typeInto(cell, '3200+50')
    await act(async () => {
      cell?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3250')
    await flushAutosave()
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledWith(
      'l1',
      3,
      [
        { ...withoutBrand(ROW_A), price: 3250, priceStatus: 'NORMAL' },
        { ...withoutBrand(ROW_B), price: 3300 },
      ],
      { suppressGlobalErrorToast: true },
    )
  })

  it('失败的算式离开格子时回退到已提交值，且只提示一次', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await typeInto(cell, '3200+')
    await keyDown(cell, 'Tab')

    // 回退到服务端价，不残留半截算式
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3280')
    // Tab 收尾 + 随后的 blur 不能重复报警（同一段文本只处理一次）
    expect(feedback.message.warning).toHaveBeenCalledTimes(1)
    await flushAutosave()
    expect(priceApi.saveSupplierPriceColumnItems).not.toHaveBeenCalled()
  })

  /*
   * 去重只作用于**一次编辑会话**。
   *
   * Tab 收尾后紧接着的 blur 不能再提交一次（否则同一个算式会算两遍），但用户回头对同一格
   * 再敲一次同样的算式时必须照常生效 —— 两者靠"新一轮输入就清标记"区分。
   */
  it('同一格连续两次 +50：第二次仍然生效（3330 → 3380）', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await typeInto(cell, '+50')
    await keyDown(cell, 'Tab')
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3330')

    // 回到同一格，再敲一次一模一样的 +50
    await typeInto(cellInput('中天 HRB400E 12 9米'), '+50')
    await keyDown(cellInput('中天 HRB400E 12 9米'), 'Tab')
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3380')

    await flushAutosave()
    const payload = priceApi.saveSupplierPriceColumnItems.mock.calls[0]?.[2] as
      | { price: number }[]
      | undefined
    expect(payload?.map((item) => item.price)).toEqual([3380, 3300])
  })

  it('Esc 放弃后重输同一算式仍生效', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await typeInto(cell, '+50')
    // Esc = 放弃本次输入：不回显、不提交
    await keyDown(cell, 'Escape')
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3280')

    // 重新输入同样的 +50，不能被「已处理」标记吞掉
    await typeInto(cellInput('中天 HRB400E 12 9米'), '+50')
    await keyDown(cellInput('中天 HRB400E 12 9米'), 'Tab')
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3330')
  })

  /*
   * Delete 与"正在输入"的关系：一旦格子里有未提交文本，Delete 属于输入框（删字符），
   * 表格不能把整块选区清空 —— 否则敲到一半想删个字会把一片价格删掉。
   */
  it('正在输入时 Delete 不拦截：不清选区，交给输入框', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await pointerDown(cell)
    await typeInto(cell, '3290')

    const del = await keyDown(cell, 'Delete')
    expect(del.defaultPrevented).toBe(false)
    // 值仍是刚敲的 3290，没有被清成空
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3290')
    expect(cellInput('中天 HRB400E 12 9米')?.getAttribute('data-editing')).toBe(
      'true',
    )
  })

  it('未输入时 Delete 才由表格清格（与上一条互为对照）', async () => {
    await render()

    const cell = cellInput('中天 HRB400E 12 9米')
    await pointerDown(cell)

    const del = await keyDown(cell, 'Delete')
    expect(del.defaultPrevented).toBe(true)
    await flushAutosave()
    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalledWith(
      'l1',
      3,
      [{ ...withoutBrand(ROW_B), price: 3300 }],
      { suppressGlobalErrorToast: true },
    )
  })

  it('批量调价：空输入时确认按钮禁用（不再静默返回）', async () => {
    await render()

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    const batchButton = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((node) =>
      node.textContent?.includes(
        i18n.t('priceCompare.supplierPrice.batchAdjust'),
      ),
    )
    await act(async () => {
      batchButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const okButton = () =>
      document.querySelector<HTMLButtonElement>(
        '.ant-modal-footer .ant-btn-primary',
      )
    expect(okButton()?.disabled).toBe(true)

    const modalInput = document.querySelector<HTMLInputElement>(
      `.ant-modal input[aria-label="${i18n.t('priceCompare.supplierPrice.batchAdjust')}"]`,
    )
    await typeInto(modalInput, '+50')
    expect(okButton()?.disabled).toBe(false)
  })

  it('「已选 N 格」只算可写格：商品资料里没有的组合不计入', async () => {
    supplierApi.fetchSupplierOptions.mockResolvedValue([
      { ...SUPPLIER, brands: ['中天', '永钢'] },
    ])
    // 永钢只有 12 这一档：14 的格子不存在（矩形选区里有个洞）
    priceApi.fetchSpecRows.mockResolvedValue([
      ROW_A,
      ROW_B,
      { ...ROW_A, brand: '永钢' },
    ])
    priceApi.fetchSupplierPriceGrid.mockImplementation((brandName: string) =>
      Promise.resolve(
        brandName === '永钢'
          ? {
              brandName: '永钢',
              columns: [COLUMN_WY],
              rows: [
                {
                  ...ROW_A,
                  prices: { l2: 3400 },
                  priceStatuses: {},
                  remarks: {},
                },
              ],
            }
          : gridOfZhongtian(),
      ),
    )
    await render()

    // 从 中天14（第 2 行第 1 列）Shift 扩展到 永钢12（第 1 行第 2 列）
    await pointerDown(cellInput('中天 HRB400E 14 9米'))
    await pointerDown(cellInput('永钢 HRB400E 12 9米'), { shiftKey: true })

    // 矩形是 2×2 = 4 格，但 永钢14 不存在 → 只有 3 格可写
    expect(container.textContent).toContain(
      i18n.t('priceCompare.supplierPrice.selectionCount', { count: 3 }),
    )
  })

  /*
   * 框选后的右键菜单。
   *
   * 契约：只有「多格框选」才接管右键（单格右键必须放行原生菜单，否则会抢走输入框的
   * 粘贴/检查）；菜单项复用既有动作（批量调价弹层 / 清空选区），不另写一套业务逻辑。
   */
  const openContextMenu = async (target: Element | null) => {
    expect(target, '未找到右键目标').not.toBeNull()
    await act(async () => {
      target?.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const menuItems = () =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        '.app-context-menu .ant-dropdown-menu-item',
      ),
    )

  const clickMenuItem = async (label: string) => {
    const item = menuItems().find((node) =>
      (node.textContent ?? '').includes(label),
    )
    expect(item, `未找到菜单项：${label}`).toBeDefined()
    await act(async () => {
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('框选多格后右键弹出单元区菜单：带可访问名，含「批量调价…」「标记缺货」「清空价格」', async () => {
    await render()

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    await pointerDown(cellInput('中天 HRB400E 14 9米'), { shiftKey: true })
    await openContextMenu(cellInput('中天 HRB400E 12 9米'))

    const menu = document.querySelector('.app-context-menu [role="menu"]')
    expect(menu, '框选后右键未弹出菜单').not.toBeNull()
    expect(menu?.getAttribute('aria-label')).toBe(
      i18n.t('priceCompare.supplierPrice.selectionMenuLabel', { count: 2 }),
    )
    const labels = menuItems().map((node) => (node.textContent ?? '').trim())
    expect(labels).toEqual([
      i18n.t('priceCompare.supplierPrice.menuBatchAdjust'),
      i18n.t('priceCompare.supplierPrice.markOutOfStock'),
      i18n.t('priceCompare.supplierPrice.menuClearPrices'),
    ])
  })

  it('框选后右键不会把多格选区缩成单格，菜单仍可打开', async () => {
    await render()

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    await pointerDown(cellInput('中天 HRB400E 14 9米'), { shiftKey: true })
    // 真实浏览器右键顺序：pointerdown → focus → contextmenu。
    // focus 若把整块选区缩成单格，菜单会被 disabled，表现为「框选后右键没反应」。
    await act(async () => {
      cellInput('中天 HRB400E 12 9米')?.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(
      container.querySelectorAll('.supplier-price-cell-selected'),
    ).toHaveLength(2)

    await openContextMenu(cellInput('中天 HRB400E 12 9米'))
    expect(
      document.querySelector('.app-context-menu [role="menu"]'),
    ).not.toBeNull()
  })

  it('Shift+方向键键盘扩选：焦点不动、选区变 2 格，Shift+F10 能打开批量菜单', async () => {
    await render()

    const first = cellInput('中天 HRB400E 12 9米')
    const selectedCount = () =>
      container.querySelectorAll('.supplier-price-cell-selected').length
    await act(async () => {
      first?.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(selectedCount()).toBe(1)

    const down = await keyDown(first, 'ArrowDown', { shiftKey: true })
    expect(down.defaultPrevented).toBe(true)
    expect(selectedCount()).toBe(2)
    // DOM 焦点留在原格：焦点一离开选区就会被收成单格
    expect(document.activeElement).toBe(first)

    // 反向收缩回单格，再扩回来（越界不回环由 supplier-quote-selection.spec 覆盖）
    await keyDown(first, 'ArrowUp', { shiftKey: true })
    expect(selectedCount()).toBe(1)
    await keyDown(first, 'ArrowDown', { shiftKey: true })
    expect(selectedCount()).toBe(2)

    // 键盘调出上下文菜单 = 在焦点元素上派发 contextmenu
    await openContextMenu(first)
    expect(
      document
        .querySelector('.app-context-menu [role="menu"]')
        ?.getAttribute('aria-label'),
    ).toBe(
      i18n.t('priceCompare.supplierPrice.selectionMenuLabel', { count: 2 }),
    )
  })

  it('Shift+方向键：正在格内输入时让给输入框，不扩选也不移格', async () => {
    await render()

    const first = cellInput('中天 HRB400E 12 9米')
    await act(async () => {
      first?.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await typeInto(first, '3290')

    const event = await keyDown(first, 'ArrowDown', { shiftKey: true })
    expect(event.defaultPrevented).toBe(false)
    expect(
      container.querySelectorAll('.supplier-price-cell-selected'),
    ).toHaveLength(1)
    expect(document.activeElement).toBe(first)
  })

  it('菜单内按 Esc / Delete 只作用于菜单：选区保留、价格不被清空', async () => {
    await render()

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    await pointerDown(cellInput('中天 HRB400E 14 9米'), { shiftKey: true })
    await openContextMenu(cellInput('中天 HRB400E 12 9米'))
    const item = menuItems()[0] ?? null
    expect(item, '框选后右键未弹出菜单').not.toBeNull()

    // 菜单是 portal，按键会沿 React 树冒泡到表格容器的捕获处理
    await keyDown(item, 'Delete')
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3280')
    expect(feedback.message.success).not.toHaveBeenCalled()

    await keyDown(item, 'Escape')
    expect(
      container.querySelectorAll('.supplier-price-cell-selected'),
    ).toHaveLength(2)
  })

  it('菜单「清空价格」清空选区：走既有清格逻辑（提示已清空格数）', async () => {
    await render()

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    await pointerDown(cellInput('中天 HRB400E 14 9米'), { shiftKey: true })
    await openContextMenu(cellInput('中天 HRB400E 12 9米'))
    await clickMenuItem(i18n.t('priceCompare.supplierPrice.menuClearPrices'))

    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('')
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('')
    expect(feedback.message.success).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.clearApplied', { count: 2 }),
    )
  })

  /*
   * 回归：清空后自动保存完成，价格不能回弹。
   *
   * <p>清空的格子在 `buildColumnSavePlan` 里被过滤掉（price=null），所以不会出现在
   * `plan.items`；如果 `savedValues` 里上一次保存留下的旧价不一起删掉，草稿被清除后
   * 单元格就会回退到 `savedValues ?? 服务端价` —— 表现为「提示清空成功，1 秒后价格又出现」，
   * 刷新（savedValues 归零）才消失。</p>
   */
  it('清空价格后自动保存完成，价格不会回弹', async () => {
    await render()

    /*
     * 先经历一次正常保存：真实用户往往是先改过价、再框选清空。
     * 这一步会把「已保存值」(savedValues) 填上，正好覆盖清空后旧值回弹的路径。
     */
    await typeInto(cellInput('中天 HRB400E 12 9米'), '3500')
    // 输入期只更新本地文本（task-14 P0-3）：补一次 Enter 提交，语义仍是「先正常保存一次」
    await keyDown(cellInput('中天 HRB400E 12 9米'), 'Enter')
    await flushAutosave()
    await flush()
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('3500')

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    await pointerDown(cellInput('中天 HRB400E 14 9米'), { shiftKey: true })
    await openContextMenu(cellInput('中天 HRB400E 12 9米'))
    await clickMenuItem(i18n.t('priceCompare.supplierPrice.menuClearPrices'))

    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('')
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('')

    // 等自动保存（800ms 防抖）落库并清理草稿：这里正是旧价回弹的时间点
    await flushAutosave()
    await flush()

    expect(priceApi.saveSupplierPriceColumnItems).toHaveBeenCalled()
    expect(cellInput('中天 HRB400E 12 9米')?.value).toBe('')
    expect(cellInput('中天 HRB400E 14 9米')?.value).toBe('')
  })

  it('菜单「批量调价…」打开既有批量调价弹层（同一份动作，不是第二套实现）', async () => {
    await render()

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    await pointerDown(cellInput('中天 HRB400E 14 9米'), { shiftKey: true })
    await openContextMenu(cellInput('中天 HRB400E 12 9米'))
    await clickMenuItem(i18n.t('priceCompare.supplierPrice.menuBatchAdjust'))

    const modalInput = document.querySelector<HTMLInputElement>(
      `.ant-modal input[aria-label="${i18n.t('priceCompare.supplierPrice.batchAdjust')}"]`,
    )
    expect(modalInput, '菜单未打开批量调价弹层').not.toBeNull()
  })

  it('单格（未框选）右键不接管：保留浏览器原生菜单', async () => {
    await render()

    await pointerDown(cellInput('中天 HRB400E 12 9米'))
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    })
    await act(async () => {
      cellInput('中天 HRB400E 12 9米')?.dispatchEvent(event)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(menuItems()).toHaveLength(0)
    // 没有 preventDefault 才会出现原生菜单
    expect(event.defaultPrevented).toBe(false)
  })

  it('P1：Enter/↑/↓ 自动跳过不可填「—」格，←/→ 在非文本移动态跨列跳转', async () => {
    // 规格 12、16 可填，中间规格 14 在 9米 不存在（渲染为不可填「—」）
    priceApi.fetchSpecRows.mockResolvedValue([
      ROW_A,
      { ...ROW_A, length: '12米' },
      { ...ROW_A, spec: 16 },
    ])
    await render()

    const cell12_9 = cellInput('中天 HRB400E 12 9米') as HTMLInputElement
    const cell12_12 = cellInput('中天 HRB400E 12 12米') as HTMLInputElement
    const cell16_9 = cellInput('中天 HRB400E 16 9米') as HTMLInputElement
    expect(cell16_9).not.toBeNull()

    await act(async () => {
      cell12_9.focus()
      cell12_9.select()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    // ArrowDown 跳过 14（—）直达 16
    await keyDown(cell12_9, 'ArrowDown')
    expect(document.activeElement).toBe(cell16_9)

    // ArrowUp 跳过 14（—）回到 12
    await keyDown(cell16_9, 'ArrowUp')
    expect(document.activeElement).toBe(cell12_9)

    // 全选状态下 ArrowRight 跳到右列 12米；ArrowLeft 回到 9米
    await keyDown(cell12_9, 'ArrowRight')
    expect(document.activeElement).toBe(cell12_12)
    await keyDown(cell12_12, 'ArrowLeft')
    expect(document.activeElement).toBe(cell12_9)

    // 光标停在文字中间（32|80）时按 Delete 不清空整格，交由输入框逐字删
    cell12_9.setSelectionRange(2, 2)
    const midDelete = await keyDown(cell12_9, 'Delete')
    expect(midDelete.defaultPrevented).toBe(false)
    expect(cell12_9.value).toBe('3280')
  })

  it('P1：多格选区 Ctrl+C 复制 TSV；Ctrl+D 先提交格内未落格输入且无实际变化不弹假提示', async () => {
    await render()

    const first = cellInput('中天 HRB400E 12 9米') as HTMLInputElement
    const second = cellInput('中天 HRB400E 14 9米') as HTMLInputElement
    await pointerDown(first)
    await pointerDown(second, { shiftKey: true })

    // 1. 多格 copy 事件输出 TSV
    let copiedText = ''
    const copyEvent = new Event('copy', { bubbles: true, cancelable: true })
    Object.defineProperty(copyEvent, 'clipboardData', {
      value: {
        setData: (_type: string, data: string) => {
          copiedText = data
        },
      },
    })
    await act(async () => {
      first.dispatchEvent(copyEvent)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(copyEvent.defaultPrevented).toBe(true)
    expect(copiedText).toBe('3280\n3300')

    // 2. 在选区首格输入未提交新价 3350，直接 Ctrl+D：先提交 3350 再向下填充，两格均变 3350
    await act(async () => {
      first.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await typeInto(first, '3350')
    feedback.message.success.mockClear()
    await keyDown(first, 'd', { ctrlKey: true })
    expect(first.value).toBe('3350')
    expect(second.value).toBe('3350')
    expect(feedback.message.success).toHaveBeenCalledTimes(1)

    // 3. 再次 Ctrl+D（上下格已同价且同状态）：实际变动 0 格，不弹假提示
    feedback.message.success.mockClear()
    await keyDown(first, 'd', { ctrlKey: true })
    expect(feedback.message.success).not.toHaveBeenCalled()
  })

  it('P1：「只看已报/缺货」筛选开启时拦截多行粘贴避免落错规格，单格粘贴仍正常放行', async () => {
    await render()

    const toggle = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t('priceCompare.supplierPrice.onlyQuotedToggle')}"]`,
    )
    expect(toggle).not.toBeNull()
    await act(async () => {
      toggle?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const first = cellInput('中天 HRB400E 12 9米') as HTMLInputElement
    await pointerDown(first)
    await act(async () => {
      first.focus()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const dispatchPaste = async (text: string) => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', {
        value: { getData: () => text },
      })
      await act(async () => {
        first.dispatchEvent(event)
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    }

    // 多行粘贴被拦截并提示
    feedback.message.warning.mockClear()
    await dispatchPaste('3400\n3410')
    expect(feedback.message.warning).toHaveBeenCalledWith(
      i18n.t('priceCompare.supplierPrice.pasteBlockedOnlyQuoted'),
    )
    expect(first.value).toBe('3280')

    // 单格粘贴正常放行
    await dispatchPaste('3390')
    expect(first.value).toBe('3390')
  })
})
