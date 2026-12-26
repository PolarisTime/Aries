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
import { message } from '@/utils/antd-app'
import { confirmDanger } from '@/utils/confirm-danger'
import { getPrintJobLayout } from '@/utils/print-job-layout'
import { PrintJobModalBody } from '@/views/modules/components/PrintJobModalBody'
import { PrintJobModalFooter } from '@/views/modules/components/PrintJobModalFooter'
import { recordProjectId } from '@/views/modules/components/print-job-modal-format'
import {
  INITIAL_PRINT_JOB_MODAL_STATE,
  type PrintJobFormValues,
  printJobModalReducer,
  resolvePrintItemGrouping,
  resolveSplitPieceCount,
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
 * 打印作业弹窗：查询待打印明细、编排打印选项与输出动作。
 *
 * <p>本轮重构的目标是同时摘掉 no-giant-component (>300 行) 与
 * no-high-complexity-react-function 两个告警，做法是把内容区拆成
 * PrintJobModalBody、页头拆成 PrintJobHeader、明细派生状态抽成
 * usePrintJobModalItems、模板偏好抽成 usePrintTemplatePreference。
 * 弹窗自身只保留「查询 + 表单选项 + 输出动作 + Modal 外壳」，
 * 关闭确认、防重入与拆分件数校验的语义完全不变。</p>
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
      // 拾起/放下/取消的键位与行上 aria-keyshortcuts 同源(row-drag-config 的单一键位模型)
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
  const splitPieceCountFromForm = Form.useWatch('splitPieceCount', form)
  const itemGroupingModeFromForm = Form.useWatch('itemGroupingMode', form)
  const printOptionSet = useMemo(
    () => new Set(printOptionsFromForm),
    [printOptionsFromForm],
  )
  const hideUnitPrice = printOptionSet.has('hideUnitPrice')
  const hideRemark = printOptionSet.has('hideRemark')
  const brandOverrideEnabled = printOptionSet.has('enableBrandOverride')
  const itemSelectionEnabled = printOptionSet.has('enableItemSelection')
  const layoutOptions = getPrintJobLayout(moduleKey).options
  const mergeOptionEnabled = layoutOptions.merge
  const {
    mode: itemGroupingMode,
    defaultMode: defaultItemGroupingMode,
    mergeEquivalentItems,
    splitPrintEnabled,
  } = resolvePrintItemGrouping(itemGroupingModeFromForm, layoutOptions)
  const splitPieceCount = resolveSplitPieceCount(
    splitPrintEnabled,
    splitPieceCountFromForm,
  )
  const splitPieceCountInvalid =
    splitPrintEnabled && splitPieceCount === undefined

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
    brandOverrideEnabled,
    brandOverridesByItemId: state.brandOverridesByItemId,
    dispatch: dispatchPrintJobModal,
    excludedPrintItemIds: state.excludedPrintItemIds,
    itemSelectionEnabled,
    mergeEquivalentItems,
    mergeOptionEnabled,
    orderedPrintItemIds: state.orderedPrintItemIds,
    outputPrintItemIds: state.outputPrintItemIds,
    printItems,
    splitItemIds: state.splitItemIds,
    splitPieceCount,
    splitPrintEnabled,
  })

  const currentConfigSnapshot = JSON.stringify({
    templateId: selectedTemplate?.id ?? '',
    printOptions: [...printOptionsFromForm].toSorted(),
    itemGroupingMode,
    mergeEquivalentItems: mergeOptionEnabled ? mergeEquivalentItems : true,
    splitPieceCount: splitPieceCountFromForm ?? null,
    orderedPrintItemIds: state.orderedPrintItemIds,
    excludedPrintItemIds: state.excludedPrintItemIds,
    splitItemIds: state.splitItemIds,
    brandOverridesByItemId: state.brandOverridesByItemId,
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
    state.splitItemIds.length > 0 ||
    hasBrandOverrides ||
    printOptionsFromForm.length > 0 ||
    itemGroupingMode !== defaultItemGroupingMode ||
    (splitPieceCountFromForm !== undefined &&
      splitPieceCountFromForm !== null) ||
    hasCustomTemplate
  const hasUnsavedPrintConfig =
    hasCustomPrintConfig && lastOutputSnapshot !== currentConfigSnapshot

  const { handleExportPrintXlsx, handlePrint } = createPrintJobOutputActions({
    brandOverrideEnabled,
    brandOverridesByItemId: state.brandOverridesByItemId,
    dispatch: dispatchPrintJobModal,
    hideRemark,
    hideUnitPrice,
    itemSelectionEnabled,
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
    orderedPrintItemIds: itemState.orderedPrintItemIds,
    selectedItemIds: itemState.selectedPrintItems.map((item) => item.id),
    selectedTemplate,
    splitItemIds: itemState.effectiveSplitItemIds,
    splitPieceCount,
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
    // 仅在用户修改了打印设置/排序/拆分且尚未输出时提示关闭确认，默认焦点留在「继续」
    confirmDanger({
      title: t('modules.print.closeConfirmTitle'),
      content: t('modules.print.closeConfirmContent'),
      okText: t('common.close'),
      cancelText: t('modules.print.continueJob'),
      onOk: closeAndReset,
    })
  }

  const ensureValidSplitPieceCount = () => {
    if (!splitPieceCountInvalid) return true
    message.warning(t('modules.print.splitPieceCountPlaceholder'))
    return false
  }

  // 套打 Excel 入口只看调用方是否提供了导出能力；它与「同款合并」开关无关。
  const canExportPrintXlsx = Boolean(onExportPrintXlsx)
  const pendingOutputAction = state.pendingOutputAction
  const hasSelectedPrintItems =
    !itemSelectionEnabled ||
    printItems.length === 0 ||
    itemState.selectedPrintItems.length > 0

  return (
    <Modal
      centered
      closable={!pendingOutputAction}
      destroyOnHidden
      footer={
        <PrintJobModalFooter
          canExportPrintXlsx={canExportPrintXlsx}
          hasSelectedPrintItems={hasSelectedPrintItems}
          pendingOutputAction={pendingOutputAction}
          selectedTemplate={selectedTemplate}
          onExportPrintXlsx={() => {
            if (!ensureValidSplitPieceCount()) return
            void handleExportPrintXlsx()
          }}
          onRequestClose={handleRequestClose}
          onPrint={(mode) => {
            if (!ensureValidSplitPieceCount()) return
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
        brandOverrideEnabled={brandOverrideEnabled}
        brandOverridesByItemId={state.brandOverridesByItemId}
        dispatch={dispatchPrintJobModal}
        form={form}
        itemSelectionEnabled={itemSelectionEnabled}
        itemState={itemState}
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
