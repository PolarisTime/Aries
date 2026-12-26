import type { Dispatch } from 'react'
import type { SalesOrderPrintXlsxOptions } from '@/api/system/print-template'
import type { PrintRenderOptions } from '@/hooks/useBusinessGridPrintActions'
import type { PrintActionMode, PrintTemplateRecord } from '@/shared/schemas'
import type {
  PendingOutputAction,
  PrintBatchHistoryEntry,
  printJobModalReducer,
} from '@/views/modules/components/print-job-modal-state'

/**
 * 打印输出动作从 PrintJobModal.tsx 抽到这里的原因：该模块只导出组件，
 * 混入非组件导出会触发 react-doctor/only-export-components，也违背
 * Fast Refresh 对「组件文件只导出组件」的要求。动作本身与渲染无关，
 * 单独成文件后既便于被 spec 直接引用，也不再参与组件的热更新边界。
 */
export interface PrintJobOutputActionsInput {
  allItemIds?: string[]
  batchEnabled?: boolean
  batchHistoryCount?: number
  batchSummary?: {
    totalQuantity: number
    totalWeight?: string
    totalAmount?: string
  }
  brandOverrideEnabled: boolean
  brandOverridesByItemId: Record<string, string>
  dispatch: Dispatch<Parameters<typeof printJobModalReducer>[1]>
  excludedItemCount?: number
  hideRemark: boolean
  hideUnitPrice: boolean
  /** 逐行「本次打印件数」覆写（仅传小于原订单件数的正整数）。 */
  itemQuantitiesByItemId?: Record<string, number>
  /** 模块布局是否支持行勾选（开启后表格行复选框直接可用，有取消勾选时下传 selectedItemIds）。 */
  itemSelectionAvailable?: boolean
  mergeEquivalentItems: boolean
  /** 模块布局的 options.merge：决定是否把合并开关随渲染选项下传。 */
  mergeOptionEnabled: boolean
  onExportPrintXlsx?: (
    printOptions?: SalesOrderPrintXlsxOptions,
  ) => Promise<boolean>
  onPrint: (
    mode: PrintActionMode,
    template: PrintTemplateRecord,
    printOptions?: PrintRenderOptions,
  ) => Promise<boolean>
  /** 实际打印/导出成功后回调, 用于记忆项目级模板偏好(预览不记忆)。 */
  onTemplateUsed?: (templateId: string) => void
  orderQuantitiesByItemId?: Record<string, number>
  orderedPrintItemIds: string[]
  printedDeltasByItemId?: Record<string, number>
  selectedItemIds: string[]
  selectedTemplate?: PrintTemplateRecord
}

export function createPrintJobOutputActions({
  allItemIds = [],
  batchEnabled = false,
  batchHistoryCount = 0,
  batchSummary,
  brandOverrideEnabled,
  brandOverridesByItemId,
  dispatch,
  excludedItemCount = 0,
  hideRemark,
  hideUnitPrice,
  itemQuantitiesByItemId,
  itemSelectionAvailable = false,
  mergeEquivalentItems,
  mergeOptionEnabled,
  onExportPrintXlsx,
  onPrint,
  onTemplateUsed,
  orderQuantitiesByItemId = {},
  orderedPrintItemIds,
  printedDeltasByItemId = {},
  selectedItemIds,
  selectedTemplate,
}: PrintJobOutputActionsInput) {
  const currentBrandOverridesByItemId = () => {
    const normalizedBrandOverridesByItemId: Record<string, string> = {}
    for (const [itemId, value] of Object.entries(brandOverridesByItemId)) {
      const trimmed = value.trim()
      if (trimmed) {
        normalizedBrandOverridesByItemId[itemId] = trimmed
      }
    }
    return brandOverrideEnabled &&
      Object.keys(normalizedBrandOverridesByItemId).length
      ? normalizedBrandOverridesByItemId
      : undefined
  }

  const normalizedQuantityOverrides = () => {
    if (!batchEnabled || !itemQuantitiesByItemId) return undefined
    const entries = Object.entries(itemQuantitiesByItemId).filter(
      ([, qty]) => Number.isInteger(qty) && qty >= 1,
    )
    return entries.length ? Object.fromEntries(entries) : undefined
  }

  // 三通道共享的打印选项：hideRemark/选中项/行序/品牌覆盖/本次打印件数全通道一致，
  // mergeEquivalentItems 仅 LODOP/PDF 渲染通道支持（xlsx 导出无合并语义）。
  const currentOutputOptions = (): PrintRenderOptions &
    SalesOrderPrintXlsxOptions => {
    const quantityOverrides = normalizedQuantityOverrides()
    const brandOverrides = currentBrandOverridesByItemId()
    return {
      hideUnitPrice,
      hideRemark,
      ...(mergeOptionEnabled ? { mergeEquivalentItems } : {}),
      ...(itemSelectionAvailable && excludedItemCount > 0
        ? { selectedItemIds }
        : {}),
      ...(orderedPrintItemIds.length ? { itemOrder: orderedPrintItemIds } : {}),
      ...(brandOverrides ? { brandOverridesByItemId: brandOverrides } : {}),
      ...(quantityOverrides
        ? { itemQuantitiesByItemId: quantityOverrides }
        : {}),
    }
  }

  /** xlsx 导出选项：剥离渲染通道专属的合并开关。 */
  const toXlsxOptions = (
    options: PrintRenderOptions,
  ): SalesOrderPrintXlsxOptions => {
    const { mergeEquivalentItems: _mergeEquivalentItems, ...xlsxOptions } =
      options
    void _mergeEquivalentItems
    return xlsxOptions
  }

  const buildHistoryEntry = (): PrintBatchHistoryEntry | undefined => {
    if (!batchEnabled || !batchSummary || batchSummary.totalQuantity <= 0) {
      return undefined
    }
    return {
      batchIndex: batchHistoryCount + 1,
      itemCount: selectedItemIds.length,
      totalQuantity: batchSummary.totalQuantity,
      totalWeight: batchSummary.totalWeight,
      totalAmount: hideUnitPrice ? undefined : batchSummary.totalAmount,
      hideUnitPrice,
    }
  }

  /**
   * 三通道统一输出入口：preview/print/download 走渲染通道，xlsx 走导出通道。
   * 防重入、已打印进度记账与状态清理逻辑单一实现。
   */
  const handleOutput = (mode: PendingOutputAction): Promise<void> => {
    const exportHandler = onExportPrintXlsx
    if (mode !== 'xlsx' && !selectedTemplate) {
      return Promise.resolve()
    }
    if (mode === 'xlsx' && !exportHandler) {
      return Promise.resolve()
    }
    const template = selectedTemplate
    const options = currentOutputOptions()
    const historyEntry = buildHistoryEntry()
    dispatch({ type: 'setPendingOutputAction', value: mode })
    const run =
      mode === 'xlsx'
        ? (exportHandler as NonNullable<typeof exportHandler>)(
            toXlsxOptions(options),
          )
        : onPrint(mode, template as NonNullable<typeof template>, options)
    return run
      .then((succeeded) => {
        if (succeeded && mode !== 'preview') {
          if (
            (itemSelectionAvailable || batchEnabled) &&
            selectedItemIds.length
          ) {
            dispatch({
              type: 'recordBatchOutput',
              allItemIds: allItemIds.length ? allItemIds : selectedItemIds,
              batchEnabled,
              historyEntry,
              orderQuantitiesByItemId,
              printedDeltasByItemId,
              printedItemIds: selectedItemIds,
            })
          }
          if (template) onTemplateUsed?.(template.id)
        }
      })
      .finally(() => {
        dispatch({ type: 'setPendingOutputAction' })
      })
  }

  return {
    handleExportPrintXlsx: () => handleOutput('xlsx'),
    handlePrint: (mode: PrintActionMode) => handleOutput(mode),
  }
}
