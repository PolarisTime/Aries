// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest'
import type { SalesOrderPrintXlsxOptions } from '@/api/system/print-template'
import type { PrintTemplateRecord } from '@/shared/schemas'
import {
  INITIAL_PRINT_JOB_MODAL_STATE,
  isValidSplitPieceCount,
  printJobModalReducer,
  resolveMergeEquivalentItems,
} from '@/views/modules/components/print-job-modal-state'
import { createPrintJobOutputActions } from '@/views/modules/components/print-job-output-actions'

const template: PrintTemplateRecord = {
  id: 'template-1',
  templateName: '销售订单套打',
  templateHtml: '<html></html>',
  templateType: 'COORD',
}

function setup(
  overrides: {
    batchEnabled?: boolean
    itemQuantitiesByItemId?: Record<string, number>
    itemSelectionAvailable?: boolean
    excludedItemCount?: number
    selectedItemIds?: string[]
    onExportPrintXlsx?: (
      options?: SalesOrderPrintXlsxOptions,
    ) => Promise<boolean>
    onTemplateUsed?: (templateId: string) => void
    onPrintImpl?: () => Promise<boolean>
  } = {},
) {
  const { onPrintImpl, ...actionOverrides } = overrides
  const onPrint = onPrintImpl
    ? vi.fn(onPrintImpl)
    : vi.fn().mockResolvedValue(true)
  const dispatch = vi.fn()
  const actions = createPrintJobOutputActions({
    batchEnabled: true,
    brandOverrideEnabled: false,
    brandOverridesByItemId: {},
    dispatch,
    hideRemark: false,
    hideUnitPrice: false,
    itemSelectionAvailable: true,
    mergeEquivalentItems: true,
    mergeOptionEnabled: true,
    onPrint,
    orderedPrintItemIds: [],
    selectedItemIds: ['1001', '1002'],
    selectedTemplate: template,
    ...actionOverrides,
  })
  return { actions, dispatch, onPrint }
}

describe('分批打印选项组装', () => {
  it('设置本次打印件数覆写时，渲染与 xlsx 导出都携带 itemQuantitiesByItemId', async () => {
    const onExportPrintXlsx = vi.fn().mockResolvedValue(true)
    const { actions, onPrint } = setup({
      itemQuantitiesByItemId: { '1001': 5 },
      onExportPrintXlsx,
    })

    await actions.handlePrint('preview')
    expect(onPrint).toHaveBeenCalledWith(
      'preview',
      template,
      expect.objectContaining({
        mergeEquivalentItems: true,
        itemQuantitiesByItemId: { '1001': 5 },
      }),
    )

    await actions.handleExportPrintXlsx()
    expect(onExportPrintXlsx).toHaveBeenCalledWith(
      expect.objectContaining({
        itemQuantitiesByItemId: { '1001': 5 },
      }),
    )
  })

  it('全选且无件数覆写时，不下传冗余的 selectedItemIds 与 itemQuantitiesByItemId', async () => {
    const { actions, onPrint } = setup({
      excludedItemCount: 0,
      itemQuantitiesByItemId: {},
    })

    await actions.handlePrint('preview')
    const options = onPrint.mock.calls[0]?.[2] ?? {}
    expect(options).not.toHaveProperty('selectedItemIds')
    expect(options).not.toHaveProperty('itemQuantitiesByItemId')
  })

  it('取消勾选部分行时，下传 selectedItemIds 仅打印勾选行', async () => {
    const { actions, onPrint } = setup({
      excludedItemCount: 1,
      selectedItemIds: ['1001'],
    })

    await actions.handlePrint('preview')
    expect(onPrint).toHaveBeenCalledWith(
      'preview',
      template,
      expect.objectContaining({ selectedItemIds: ['1001'] }),
    )
  })
})

describe('printJobModalReducer 分批进度自动推进', () => {
  it('10 件先打 5 件后自动记账并回填剩余 5 件，已完成行自动取消勾选', () => {
    const afterBatch1 = printJobModalReducer(INITIAL_PRINT_JOB_MODAL_STATE, {
      type: 'recordBatchOutput',
      allItemIds: ['1001', '1002'],
      batchEnabled: true,
      orderQuantitiesByItemId: { '1001': 10, '1002': 6 },
      printedDeltasByItemId: { '1001': 5, '1002': 6 },
      printedItemIds: ['1001', '1002'],
      historyEntry: {
        batchIndex: 1,
        itemCount: 2,
        totalQuantity: 11,
        hideUnitPrice: false,
      },
    })

    expect(afterBatch1.printedQuantitiesByItemId).toEqual({
      '1001': 5,
      '1002': 6,
    })
    expect(afterBatch1.batchQuantitiesByItemId).toEqual({ '1001': 5 })
    expect(afterBatch1.excludedPrintItemIds).toEqual(['1002'])
    expect(afterBatch1.outputPrintItemIds).toEqual(['1002'])
    expect(afterBatch1.batchHistory).toHaveLength(1)

    // 打完第 2 批剩余 5 件后：全部完成，恢复默认全选以便按需重打
    const afterBatch2 = printJobModalReducer(afterBatch1, {
      type: 'recordBatchOutput',
      allItemIds: ['1001', '1002'],
      batchEnabled: true,
      orderQuantitiesByItemId: { '1001': 10, '1002': 6 },
      printedDeltasByItemId: { '1001': 5 },
      printedItemIds: ['1001'],
      historyEntry: {
        batchIndex: 2,
        itemCount: 1,
        totalQuantity: 5,
        hideUnitPrice: false,
      },
    })

    expect(afterBatch2.printedQuantitiesByItemId).toEqual({
      '1001': 10,
      '1002': 6,
    })
    expect(afterBatch2.outputPrintItemIds).toEqual(['1002', '1001'])
    expect(afterBatch2.batchQuantitiesByItemId).toEqual({})
    expect(afterBatch2.excludedPrintItemIds).toEqual([])
    expect(afterBatch2.batchHistory).toHaveLength(2)
  })

  it('toggleBatchSplit 默认关闭，开启后再取消勾选自动清空本次件数覆写', () => {
    expect(INITIAL_PRINT_JOB_MODAL_STATE.batchSplitEnabled).toBe(false)

    const enabled = printJobModalReducer(INITIAL_PRINT_JOB_MODAL_STATE, {
      type: 'toggleBatchSplit',
    })
    expect(enabled.batchSplitEnabled).toBe(true)

    const withOverrides = printJobModalReducer(enabled, {
      type: 'setBatchItemQuantity',
      itemId: '1001',
      quantity: 3,
    })
    expect(withOverrides.batchQuantitiesByItemId).toEqual({ '1001': 3 })

    const disabled = printJobModalReducer(withOverrides, {
      type: 'toggleBatchSplit',
    })
    expect(disabled.batchSplitEnabled).toBe(false)
    expect(disabled.batchQuantitiesByItemId).toEqual({})
  })
})

describe('resolveMergeEquivalentItems / isValidSplitPieceCount', () => {
  it('模块声明 merge 时默认开启，未声明时始终关闭', () => {
    expect(resolveMergeEquivalentItems(undefined, true)).toBe(true)
    expect(resolveMergeEquivalentItems(false, true)).toBe(false)
    expect(resolveMergeEquivalentItems(true, false)).toBe(false)
  })

  it('isValidSplitPieceCount 仅接受 ≥1 的整数', () => {
    expect(isValidSplitPieceCount(1)).toBe(true)
    expect(isValidSplitPieceCount(25)).toBe(true)
    expect(isValidSplitPieceCount(0)).toBe(false)
    expect(isValidSplitPieceCount(-1)).toBe(false)
    expect(isValidSplitPieceCount(1.2)).toBe(false)
    expect(isValidSplitPieceCount('25')).toBe(false)
  })
})

describe('项目级模板偏好回调 onTemplateUsed', () => {
  it('打印/导出成功后回传所选模板 id', async () => {
    const onTemplateUsed = vi.fn()
    const onExportPrintXlsx = vi.fn().mockResolvedValue(true)
    const { actions } = setup({ onTemplateUsed, onExportPrintXlsx })

    await actions.handlePrint('print')
    expect(onTemplateUsed).toHaveBeenCalledWith('template-1')

    onTemplateUsed.mockClear()
    await actions.handleExportPrintXlsx()
    expect(onTemplateUsed).toHaveBeenCalledWith('template-1')
  })

  it('预览不记忆模板偏好', async () => {
    const onTemplateUsed = vi.fn()
    const { actions } = setup({ onTemplateUsed })

    await actions.handlePrint('preview')
    expect(onTemplateUsed).not.toHaveBeenCalled()
  })

  it('打印失败时不记忆模板偏好', async () => {
    const onTemplateUsed = vi.fn()
    const { actions } = setup({
      onTemplateUsed,
      onPrintImpl: () => Promise.resolve(false),
    })

    await actions.handlePrint('print')
    expect(onTemplateUsed).not.toHaveBeenCalled()
  })
})
