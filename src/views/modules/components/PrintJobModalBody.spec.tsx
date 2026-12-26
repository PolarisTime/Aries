// @vitest-environment jsdom

import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { Form } from 'antd'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { PrintRecordItem } from '@/api/system/print-template'
import { rowDragKeyboardModelLabels } from '@/components/table/row-drag'
import type { ModuleRecord } from '@/types/module-page'
import { PrintJobModalBody } from './PrintJobModalBody'
import type { PrintJobFormValues } from './print-job-modal-state'
import type { PrintJobItemsState } from './use-print-job-modal-items'

/**
 * 打印明细区 `DndContext` 的**接线**守护。
 *
 * <p>{@link buildPrintJobDragAccessibility} 本身有单测, 但那只证明"函数算得对":
 * 弹窗忘了把 `accessibility` 传给 `DndContext` 时读屏用户拿到的仍是 dnd-kit 默认英文
 * 说明与「Picked up draggable item &lt;19 位雪花 id&gt;」。这里渲染真实内容区,
 * 断言 dnd-kit 渲染出的隐藏说明文本已经是中文 —— 去掉 `accessibility` 属性即变红。</p>
 */

const ITEM_A_ID = '1834671234567890123'
const ITEM_B_ID = '1834671234567890456'

function buildItem(id: string, material: string): PrintRecordItem {
  return {
    id,
    recordId: '1',
    brand: '莱钢',
    category: '螺纹钢',
    material,
    spec: '12',
    length: '9',
    quantity: '2',
    pieceWeightTon: '0.1',
    weightTon: '0.2',
    unitPrice: '3800',
    amount: '7600',
  }
}

const ITEMS = [buildItem(ITEM_A_ID, 'HRB400E'), buildItem(ITEM_B_ID, 'HPB300')]

function buildItemState(batchEnabled = false): PrintJobItemsState {
  return {
    batchEnabled,
    batchTotalQuantity: 4,
    effectiveBatchQuantitiesByItemId: { [ITEM_A_ID]: 2, [ITEM_B_ID]: 2 },
    handleApplyQuickBatch: vi.fn(),
    handleDragEnd: vi.fn(),
    handleFillRemainingBatch: vi.fn(),
    handleResetBatchProgress: vi.fn(),
    handleSetBatchQuantity: vi.fn(),
    hasPartialBatchSelection: false,
    hasPrintedProgress: false,
    itemQuantitiesByItemId: {},
    mergeMarkersByItemId: {},
    orderQuantitiesByItemId: { [ITEM_A_ID]: 2, [ITEM_B_ID]: 2 },
    orderTotalQuantity: 4,
    orderedPrintItemIds: ITEMS.map((item) => item.id),
    orderedPrintItems: ITEMS,
    outputPrintItemIdSet: new Set<string>(),
    printedDeltasByItemId: { [ITEM_A_ID]: 2, [ITEM_B_ID]: 2 },
    printedQuantitiesByItemId: {},
    printedTotalQuantity: 0,
    remainingQuantitiesByItemId: { [ITEM_A_ID]: 2, [ITEM_B_ID]: 2 },
    remainingTotalQuantity: 4,
    scaledOrderedPrintItems: ITEMS,
    scaledSelectedPrintItems: ITEMS,
    selectedPrintItems: ITEMS,
    showMergeGroup: false,
  }
}

/** 与 PrintJobModal 的接线一致: 传感器由外层创建后传入内容区。 */
function BodyHarness({
  batchSplitEnabled = false,
  moduleKey = 'sales-order',
  primaryRecord,
}: {
  batchSplitEnabled?: boolean
  moduleKey?: string
  primaryRecord?: ModuleRecord
} = {}) {
  const [form] = Form.useForm<PrintJobFormValues>()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )
  return (
    <PrintJobModalBody
      batchSplitEnabled={batchSplitEnabled}
      brandOverrideEnabled={false}
      brandOverridesByItemId={{}}
      dispatch={() => undefined}
      form={form}
      itemState={buildItemState(batchSplitEnabled)}
      moduleKey={moduleKey}
      onDragEnd={() => undefined}
      onRetryPrintItems={() => undefined}
      primaryRecord={primaryRecord}
      printItems={ITEMS}
      printItemsError={false}
      sensors={sensors}
      templates={[]}
    />
  )
}

describe('打印明细区 DndContext 的读屏接线', () => {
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

  it('渲染中文操作说明而不是 dnd-kit 英文默认文案', () => {
    act(() => {
      root.render(createElement(BodyHarness))
    })

    const text = container.textContent ?? ''
    // 键位写法由 row-drag-config 的单一键位模型插值, 不再在文案里手写一套
    const { pickUp, move, cancel } = rowDragKeyboardModelLabels()
    expect(text).toContain(`按 ${pickUp} 拾起当前明细行`)
    expect(text).toContain(`用 ${move} 移动`)
    expect(text).toContain(cancel)
    // 非拖动替代: 行内「上移/下移」按钮
    expect(text).toContain('上移/下移')
    expect(text).not.toContain('To pick up a draggable item')
  })

  it('明细表工具栏默认展示分批勾选框与替换打印品牌，未勾选时隐藏本次件数列与快捷分批，勾选后展示', () => {
    act(() => {
      root.render(createElement(BodyHarness))
    })

    const defaultText = container.textContent ?? ''
    expect(defaultText).not.toContain('拆分明细')
    const segmented = container.querySelector<HTMLElement>(
      '.ant-segmented[aria-label="明细方式"]',
    )
    expect(segmented).toBeTruthy()
    expect(segmented?.textContent).toContain('同款合并')
    expect(segmented?.textContent).toContain('逐行明细')
    expect(defaultText).toContain('分批按件打印')
    expect(defaultText).not.toContain('快捷按件分批')
    expect(defaultText).not.toContain('本次件数')
    expect(defaultText).toContain('替换打印品牌')
    // 表格行勾选框直接可用，不再需要前置开关解锁
    const rowCheckbox = container.querySelector<HTMLInputElement>(
      'tbody tr[data-row-key] input[type="checkbox"]',
    )
    expect(rowCheckbox).toBeTruthy()
    expect(rowCheckbox?.disabled).toBe(false)

    // 勾选启用分批按件打印后，展示「快捷按件分批」与「本次件数」列
    act(() => {
      root.render(<BodyHarness batchSplitEnabled />)
    })
    const enabledText = container.textContent ?? ''
    expect(enabledText).toContain('快捷按件分批')
    expect(enabledText).toContain('本次件数')
  })

  it('每行渲染手动拖柄排序，不再渲染上移/下移箭头按钮', () => {
    act(() => {
      root.render(createElement(BodyHarness))
    })

    const rows = Array.from(
      container.querySelectorAll<HTMLTableRowElement>('tbody tr[data-row-key]'),
    )
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      const labels = Array.from(row.querySelectorAll('button')).map(
        (button) => button.getAttribute('aria-label') ?? '',
      )
      expect(labels.some((label) => label.startsWith('拖动第'))).toBe(true)
      expect(labels.some((label) => label.startsWith('上移'))).toBe(false)
      expect(labels.some((label) => label.startsWith('下移'))).toBe(false)
    }
  })

  it('对账单打印作业显示「对账期间」，不显示「送货日期」', () => {
    act(() => {
      root.render(
        <BodyHarness
          moduleKey="customer-statement"
          primaryRecord={{
            id: '1',
            startDate: '2026-09-22',
            endDate: '2026-10-11',
            settlementCompanyName: '熠祺建材',
          }}
        />,
      )
    })

    const text = container.textContent ?? ''
    // SummaryBar 的日期行改为「对账期间：起 ~ 止」，不再显示「送货日期：-」。
    expect(text).toContain('对账期间：2026年09月22日 ~ 2026年10月11日')
    // 不再在 Modal 内部套第二层纵向滚动容器
    expect(container.querySelector('.print-job-items-scroll')).toBeNull()
  })
})
