// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest'
import type { SalesOrderPrintXlsxOptions } from '@/api/system/print-template'
import type { PrintTemplateRecord } from '@/shared/schemas'
import {
  isValidSplitPieceCount,
  resolvePrintItemGrouping,
  resolveSplitPieceCount,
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
    splitPieceCount?: number
    splitItemIds?: string[]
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
    brandOverrideEnabled: false,
    brandOverridesByItemId: {},
    dispatch,
    hideRemark: false,
    hideUnitPrice: false,
    itemSelectionEnabled: false,
    mergeEquivalentItems: true,
    mergeOptionEnabled: true,
    onPrint,
    orderedPrintItemIds: [],
    selectedItemIds: [],
    selectedTemplate: template,
    ...actionOverrides,
  })
  return { actions, onPrint }
}

describe('拆分打印选项组装', () => {
  it('勾选且件数有效时，渲染与 xlsx 选项都携带 splitPieceCount 与逐行拆分集合', async () => {
    const onExportPrintXlsx = vi.fn().mockResolvedValue(true)
    const { actions, onPrint } = setup({
      splitPieceCount: 25,
      splitItemIds: ['1001', '1002'],
      onExportPrintXlsx,
    })

    await actions.handlePrint('preview')
    expect(onPrint).toHaveBeenCalledWith(
      'preview',
      template,
      expect.objectContaining({
        splitPieceCount: 25,
        splitItemIds: ['1001', '1002'],
      }),
    )

    await actions.handleExportPrintXlsx()
    expect(onExportPrintXlsx).toHaveBeenCalledWith(
      expect.objectContaining({
        splitPieceCount: 25,
        splitItemIds: ['1001', '1002'],
      }),
    )
  })

  it('勾选拆分但未勾选任何行时，splitItemIds 下传空数组表示不拆', async () => {
    const { actions, onPrint } = setup({
      splitPieceCount: 25,
      splitItemIds: [],
    })

    await actions.handlePrint('preview')
    expect(onPrint).toHaveBeenCalledWith(
      'preview',
      template,
      expect.objectContaining({ splitPieceCount: 25, splitItemIds: [] }),
    )
  })

  it('未勾选或件数无效时，选项不包含拆分字段', async () => {
    const { actions, onPrint } = setup({ splitPieceCount: undefined })

    await actions.handlePrint('preview')
    const options = onPrint.mock.calls[0]?.[2] ?? {}
    expect(options).not.toHaveProperty('splitPieceCount')
    expect(options).not.toHaveProperty('splitItemIds')
  })
})

describe('resolvePrintItemGrouping', () => {
  it('同时支持合并与拆分时：默认同款合并，三态互斥', () => {
    expect(
      resolvePrintItemGrouping(undefined, { merge: true, split: true }),
    ).toEqual({
      mode: 'merge',
      defaultMode: 'merge',
      mergeEquivalentItems: true,
      splitPrintEnabled: false,
    })
    expect(
      resolvePrintItemGrouping('detail', { merge: true, split: true }),
    ).toEqual({
      mode: 'detail',
      defaultMode: 'merge',
      mergeEquivalentItems: false,
      splitPrintEnabled: false,
    })
    expect(
      resolvePrintItemGrouping('split', { merge: true, split: true }),
    ).toEqual({
      mode: 'split',
      defaultMode: 'merge',
      mergeEquivalentItems: false,
      splitPrintEnabled: true,
    })
  })

  it('模块未声明对应能力时回退到默认模式并关闭不可用开关', () => {
    expect(
      resolvePrintItemGrouping('merge', { merge: false, split: false }),
    ).toEqual({
      mode: 'detail',
      defaultMode: 'detail',
      mergeEquivalentItems: false,
      splitPrintEnabled: false,
    })
    expect(
      resolvePrintItemGrouping('split', { merge: true, split: false }),
    ).toEqual({
      mode: 'merge',
      defaultMode: 'merge',
      mergeEquivalentItems: true,
      splitPrintEnabled: false,
    })
    expect(
      resolvePrintItemGrouping('split', { merge: false, split: true }),
    ).toEqual({
      mode: 'split',
      defaultMode: 'detail',
      mergeEquivalentItems: false,
      splitPrintEnabled: true,
    })
  })
})

describe('resolveSplitPieceCount / isValidSplitPieceCount', () => {
  it('处于拆分模式且件数为正整数时返回件数', () => {
    expect(resolveSplitPieceCount(true, 1)).toBe(1)
    expect(resolveSplitPieceCount(true, 25)).toBe(25)
  })

  it('未处于拆分模式时不返回件数', () => {
    expect(resolveSplitPieceCount(false, 25)).toBeUndefined()
  })

  it('拆分模式但件数无效时不返回件数', () => {
    for (const value of [undefined, null, 0, -3, 2.5, Number.NaN, '25']) {
      expect(resolveSplitPieceCount(true, value)).toBeUndefined()
    }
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
