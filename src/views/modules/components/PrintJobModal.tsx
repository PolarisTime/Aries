import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useQuery } from '@tanstack/react-query'
import { Form, Modal } from 'antd'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  listPrintRecordItems,
  type PrintRecordItem,
  type SalesOrderPrintXlsxOptions,
} from '@/api/system/print-template'
import { rowDragKeyboardCodes } from '@/components/table/row-drag'
import { QUERY_KEYS } from '@/constants/query-keys'
import type { PrintRenderOptions } from '@/hooks/useBusinessGridPrintActions'
import type { PrintActionMode, PrintTemplateRecord } from '@/shared/schemas'
import type { ModuleRecord } from '@/types/module-page'
import { confirmDanger } from '@/utils/confirm-danger'
import { getPrintJobLayout } from '@/utils/print-job-layout'
import { PrintJobModalBody } from '@/views/modules/components/PrintJobModalBody'
import { PrintJobModalFooter } from '@/views/modules/components/PrintJobModalFooter'
import {
  formatAmount,
  formattedTotal,
  numericAmountTotal,
  numericTotal,
  recordProjectId,
} from '@/views/modules/components/print-job-modal-format'
import {
  INITIAL_PRINT_JOB_MODAL_STATE,
  type PrintJobFormValues,
  printJobModalReducer,
  resolveMergeEquivalentItems,
} from '@/views/modules/components/print-job-modal-state'
import { createPrintJobOutputActions } from '@/views/modules/components/print-job-output-actions'
import { usePrintJobModalItems } from '@/views/modules/components/use-print-job-modal-items'
import { usePrintTemplatePreference } from '@/views/modules/components/use-print-template-preference'

const EMPTY_PRINT_ITEMS: PrintRecordItem[] = []
const EMPTY_PRINT_OPTIONS: PrintJobFormValues['printOptions'] = []

interface Props {
  open: boolean
  moduleKey: string
  moduleTitle?: string
  selectedCount: number
  selectedRowKeys: string[]
  selectedRows: ModuleRecord[]
  templates: PrintTemplateRecord[]
  onClose: () => void
  onPrint: (
    mode: PrintActionMode,
    template: PrintTemplateRecord,
    printOptions?: PrintRenderOptions,
  ) => Promise<boolean>
  onExportPrintXlsx?: (
    printOptions?: SalesOrderPrintXlsxOptions,
  ) => Promise<boolean>
}

/**
 * 打印作业弹窗：查询待打印明细、编排打印选项、分批件数进度与输出动作。
 */
export function PrintJobModal({
  open,
  moduleKey,
  moduleTitle,
  selectedRowKeys,
  selectedRows,
  templates,
  onClose,
  onPrint,
  onExportPrintXlsx,
}: Props) {
  const { t } = useTranslation()
  const [form] = Form.useForm<PrintJobFormValues>()
  const [state, dispatchPrintJobModal] = useReducer(
    printJobModalReducer,
    INITIAL_PRINT_JOB_MODAL_STATE,
  )
  const [lastOutputSnapshot, setLastOutputSnapshot] = useState<string | null>(
    null,
  )
  const selectionKey = `${moduleKey}:${selectedRowKeys.join(',')}`
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      keyboardCodes: rowDragKeyboardCodes(),
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )
  const {
    data: fetchedPrintItems,
    isError: printItemsError,
    refetch: refetchPrintItems,
  } = useQuery<PrintRecordItem[]>({
    queryKey: QUERY_KEYS.printRecordItems(moduleKey, selectedRowKeys),
    queryFn: async ({ signal }) => {
      return listPrintRecordItems(moduleKey, selectedRowKeys, signal)
    },
    enabled: open && selectedRowKeys.length > 0,
    staleTime: 30 * 1000,
  })
  const printItems = fetchedPrintItems ?? EMPTY_PRINT_ITEMS
  const templateIdFromForm = Form.useWatch('templateId', form)
  const printOptionsFromForm =
    Form.useWatch('printOptions', form) ?? EMPTY_PRINT_OPTIONS
  const printOptionSet = useMemo(
    () => new Set(printOptionsFromForm),
    [printOptionsFromForm],
  )
  const hideUnitPrice = printOptionSet.has('hideUnitPrice')
  const hideRemark = printOptionSet.has('hideRemark')
  const layout = getPrintJobLayout(moduleKey)
  const layoutOptions = layout.options
  const mergeOptionEnabled = layoutOptions.merge
  const mergeEquivalentItems = resolveMergeEquivalentItems(
    state.mergeEquivalentItems,
    mergeOptionEnabled,
  )
  const brandOverrideEnabled =
    layoutOptions.brandOverride && state.brandOverrideEnabled
  const batchSplitEnabled = layoutOptions.split && state.batchSplitEnabled

  const primaryRecord = selectedRows[0]
  const projectId = recordProjectId(primaryRecord)
  const { defaultTemplateId, selectedTemplate, rememberTemplateUsed } =
    usePrintTemplatePreference({
      form,
      moduleKey,
      open,
      projectId,
      templates,
    })

  // 关闭弹窗或切换选中单据时彻底清空表单与排单态，防止 templateId 与选项跨单泄漏。
  useEffect(() => {
    if (!open || !selectionKey) {
      form.resetFields()
      dispatchPrintJobModal({ type: 'reset' })
      setLastOutputSnapshot(null)
      return
    }
    form.resetFields()
    dispatchPrintJobModal({ type: 'reset' })
    setLastOutputSnapshot(null)
  }, [form, open, selectionKey])

  const itemState = usePrintJobModalItems({
    batchEnabled: batchSplitEnabled,
    batchQuantitiesByItemId: state.batchQuantitiesByItemId,
    brandOverrideEnabled,
    brandOverridesByItemId: state.brandOverridesByItemId,
    dispatch: dispatchPrintJobModal,
    excludedPrintItemIds: state.excludedPrintItemIds,
    itemSelectionAvailable: layoutOptions.itemSelection,
    mergeEquivalentItems,
    mergeOptionEnabled,
    orderedPrintItemIds: state.orderedPrintItemIds,
    outputPrintItemIds: state.outputPrintItemIds,
    printItems,
    printedQuantitiesByItemId: state.printedQuantitiesByItemId,
  })

  const batchSummary = batchSplitEnabled
    ? (() => {
        const weight = numericTotal(
          itemState.scaledSelectedPrintItems.map((item) => item.weightTon),
        )
        const amount = numericAmountTotal(
          itemState.scaledSelectedPrintItems.map((item) => item.amount),
        )
        return {
          totalQuantity: itemState.batchTotalQuantity,
          totalWeight: weight == null ? undefined : formattedTotal(weight),
          totalAmount: amount == null ? undefined : formatAmount(amount),
        }
      })()
    : undefined

  const currentConfigSnapshot = JSON.stringify({
    templateId: selectedTemplate?.id ?? '',
    printOptions: [...printOptionsFromForm].toSorted(),
    mergeEquivalentItems: mergeOptionEnabled ? mergeEquivalentItems : true,
    batchSplitEnabled,
    brandOverrideEnabled,
    brandOverridesByItemId: state.brandOverridesByItemId,
    orderedPrintItemIds: state.orderedPrintItemIds,
    excludedPrintItemIds: state.excludedPrintItemIds,
    batchQuantitiesByItemId: batchSplitEnabled
      ? state.batchQuantitiesByItemId
      : {},
  })

  const hasBrandOverrides = Object.values(state.brandOverridesByItemId).some(
    (value) => value.trim().length > 0,
  )
  const hasCustomTemplate = Boolean(
    defaultTemplateId &&
      templateIdFromForm &&
      templateIdFromForm !== defaultTemplateId,
  )
  const hasCustomPrintConfig =
    state.orderedPrintItemIds.length > 0 ||
    state.excludedPrintItemIds.length > 0 ||
    (batchSplitEnabled &&
      Object.keys(state.batchQuantitiesByItemId).length > 0) ||
    hasBrandOverrides ||
    printOptionsFromForm.length > 0 ||
    (mergeOptionEnabled && !mergeEquivalentItems) ||
    hasCustomTemplate
  const hasUnsavedPrintConfig =
    hasCustomPrintConfig && lastOutputSnapshot !== currentConfigSnapshot

  const { handleExportPrintXlsx, handlePrint } = createPrintJobOutputActions({
    allItemIds: itemState.orderedPrintItemIds,
    batchEnabled: batchSplitEnabled,
    batchHistoryCount: state.batchHistory.length,
    batchSummary,
    brandOverrideEnabled,
    brandOverridesByItemId: state.brandOverridesByItemId,
    dispatch: dispatchPrintJobModal,
    excludedItemCount: state.excludedPrintItemIds.length,
    hideRemark,
    hideUnitPrice,
    itemQuantitiesByItemId: itemState.itemQuantitiesByItemId,
    itemSelectionAvailable: layoutOptions.itemSelection,
    mergeEquivalentItems,
    mergeOptionEnabled,
    onExportPrintXlsx: onExportPrintXlsx
      ? async (printOptions) => {
          const ok = await onExportPrintXlsx(printOptions)
          if (ok) {
            setLastOutputSnapshot(currentConfigSnapshot)
          }
          return ok
        }
      : undefined,
    onPrint: async (mode, template, printOptions) => {
      const ok = await onPrint(mode, template, printOptions)
      if (ok && mode !== 'preview') {
        setLastOutputSnapshot(currentConfigSnapshot)
      }
      return ok
    },
    onTemplateUsed: rememberTemplateUsed,
    orderQuantitiesByItemId: itemState.orderQuantitiesByItemId,
    orderedPrintItemIds: itemState.orderedPrintItemIds,
    printedDeltasByItemId: itemState.printedDeltasByItemId,
    selectedItemIds: itemState.selectedPrintItems.map((item) => item.id),
    selectedTemplate,
  })

  const closeAndReset = () => {
    form.resetFields()
    dispatchPrintJobModal({ type: 'reset' })
    setLastOutputSnapshot(null)
    onClose()
  }

  const handleRequestClose = () => {
    if (!hasUnsavedPrintConfig) {
      closeAndReset()
      return
    }
    confirmDanger({
      title: t('modules.print.closeConfirmTitle'),
      content: t('modules.print.closeConfirmContent'),
      okText: t('common.close'),
      cancelText: t('modules.print.continueJob'),
      onOk: closeAndReset,
    })
  }

  const canExportPrintXlsx = Boolean(onExportPrintXlsx)
  const pendingOutputAction = state.pendingOutputAction
  const hasSelectedPrintItems =
    !layoutOptions.itemSelection ||
    printItems.length === 0 ||
    itemState.selectedPrintItems.length > 0

  return (
    <Modal
      centered
      closable={!pendingOutputAction}
      destroyOnHidden
      footer={
        <PrintJobModalFooter
          batchCount={state.batchHistory.length}
          batchTotalQuantity={itemState.batchTotalQuantity}
          canExportPrintXlsx={canExportPrintXlsx}
          hasPartialBatch={itemState.hasPartialBatchSelection}
          hasPrintedProgress={itemState.hasPrintedProgress}
          hasRemainingAfterBatch={itemState.remainingTotalQuantity > 0}
          hasSelectedPrintItems={hasSelectedPrintItems}
          pendingOutputAction={pendingOutputAction}
          selectedTemplate={selectedTemplate}
          onExportPrintXlsx={() => {
            void handleExportPrintXlsx()
          }}
          onRequestClose={handleRequestClose}
          onPrint={(mode) => {
            void handlePrint(mode)
          }}
        />
      }
      keyboard={!pendingOutputAction}
      mask={{ closable: !pendingOutputAction }}
      onCancel={handleRequestClose}
      open={open}
      styles={{ body: { maxHeight: 'min(72dvh, 640px)', overflowY: 'auto' } }}
      title={t('modules.print.jobTitle')}
      width="min(1440px, calc(100vw - 32px))"
    >
      <PrintJobModalBody
        key={selectionKey}
        batchHistory={state.batchHistory}
        batchSplitEnabled={batchSplitEnabled}
        brandOverrideEnabled={brandOverrideEnabled}
        brandOverridesByItemId={state.brandOverridesByItemId}
        dispatch={dispatchPrintJobModal}
        form={form}
        itemState={itemState}
        mergeEquivalentItems={mergeEquivalentItems}
        moduleKey={moduleKey}
        moduleTitle={moduleTitle}
        onDragEnd={itemState.handleDragEnd}
        onRetryPrintItems={() => {
          void refetchPrintItems()
        }}
        primaryRecord={primaryRecord}
        printItems={printItems}
        printItemsError={printItemsError}
        sensors={sensors}
        selectedTemplate={selectedTemplate}
        templates={templates}
      />
    </Modal>
  )
}
