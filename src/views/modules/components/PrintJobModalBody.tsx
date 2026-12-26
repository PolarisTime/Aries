import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { FormInstance } from 'antd'
import { Flex, Space, Tag } from 'antd'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PrintRecordItem } from '@/api/system/print-template'
import type { PrintTemplateRecord } from '@/shared/schemas'
import type { ModuleRecord } from '@/types/module-page'
import { getPrintJobLayout } from '@/utils/print-job-layout'
import { getPrintItemFields } from '@/utils/print-module-config'
import { PrintJobBatchHistoryBar } from '@/views/modules/components/PrintJobBatchHistoryBar'
import { PrintJobHeader } from '@/views/modules/components/PrintJobHeader'
import { PrintJobItemsSection } from '@/views/modules/components/PrintJobItemsSection'
import { PrintJobItemsToolbar } from '@/views/modules/components/PrintJobItemsToolbar'
import {
  PrintJobModalSummaryBar,
  type PrintJobSummaryInfoItem,
  type PrintJobSummaryTotalItem,
} from '@/views/modules/components/PrintJobModalSummaryBar'
import { PrintJobTemplateOptionsForm } from '@/views/modules/components/PrintJobTemplateOptionsForm'
import { buildPrintJobDragAccessibility } from '@/views/modules/components/print-job-item-drag-a11y'
import {
  fieldText,
  formatAmount,
  formattedTotal,
  numericAmountTotal,
  numericTotal,
  projectSummary,
  recordCounterparty,
  recordOrderNo,
  summaryDateText,
  templateTypeLabel,
} from '@/views/modules/components/print-job-modal-format'
import type {
  PrintBatchHistoryEntry,
  PrintJobFormValues,
} from '@/views/modules/components/print-job-modal-state'
import type {
  PrintJobItemsState,
  PrintJobModalDispatch,
} from '@/views/modules/components/use-print-job-modal-items'

interface Props {
  batchHistory?: PrintBatchHistoryEntry[]
  batchSplitEnabled?: boolean
  brandOverrideEnabled: boolean
  brandOverridesByItemId: Record<string, string>
  dispatch: PrintJobModalDispatch
  form: FormInstance<PrintJobFormValues>
  itemState: PrintJobItemsState
  mergeEquivalentItems?: boolean
  moduleKey: string
  moduleTitle?: string
  onRetryPrintItems: () => void
  primaryRecord: ModuleRecord | undefined
  printItems: PrintRecordItem[]
  printItemsError: boolean
  selectedTemplate?: PrintTemplateRecord
  templates: PrintTemplateRecord[]
  onDragEnd: (event: DragEndEvent) => void
  sensors: React.ComponentProps<typeof DndContext>['sensors']
}

const EMPTY_BATCH_HISTORY: PrintBatchHistoryEntry[] = []

export function PrintJobModalBody({
  batchHistory = EMPTY_BATCH_HISTORY,
  batchSplitEnabled = false,
  brandOverrideEnabled,
  brandOverridesByItemId,
  dispatch,
  form,
  itemState,
  mergeEquivalentItems = true,
  moduleKey,
  moduleTitle,
  onRetryPrintItems,
  primaryRecord,
  printItems,
  printItemsError,
  selectedTemplate,
  templates,
  onDragEnd,
  sensors,
}: Props) {
  const { t } = useTranslation()
  const layout = getPrintJobLayout(moduleKey)
  const printItemFields = useMemo(
    () => getPrintItemFields(moduleKey),
    [moduleKey],
  )
  const templateOptions = useMemo(
    () =>
      templates.map((template) => ({
        label: (
          <Space size={8}>
            <span>{template.templateName}</span>
            <Tag>{templateTypeLabel(template, t)}</Tag>
          </Space>
        ),
        value: template.id,
      })),
    [t, templates],
  )

  const summarySourceItems = itemState.scaledSelectedPrintItems

  const totalQuantity = useMemo(
    () =>
      layout.summary.quantity
        ? numericTotal(summarySourceItems.map((item) => item.quantity))
        : null,
    [layout.summary.quantity, summarySourceItems],
  )
  const totalWeight = useMemo(
    () =>
      layout.summary.weight
        ? numericTotal(summarySourceItems.map((item) => item.weightTon))
        : null,
    [layout.summary.weight, summarySourceItems],
  )
  const totalAmount = useMemo(() => {
    if (!layout.summary.amount) return null
    const fromItems = numericAmountTotal(
      summarySourceItems.map((item) => item.amount),
    )
    if (fromItems != null) return fromItems
    const headerValue = layout.summary.amount.headerFields
      .map((field) => primaryRecord?.[field])
      .find((value) => value != null && String(value).trim() !== '')
    return numericAmountTotal(headerValue == null ? [] : [headerValue])
  }, [layout.summary.amount, primaryRecord, summarySourceItems])

  const infoItems = useMemo<PrintJobSummaryInfoItem[]>(() => {
    const items: PrintJobSummaryInfoItem[] = []
    if (layout.summary.date) {
      items.push({
        label: t(layout.summary.date.labelKey),
        value: summaryDateText(primaryRecord, layout.summary.date),
        maxWidth: 260,
      })
    }
    if (layout.summary.remark) {
      items.push({
        label: t('modules.print.recordRemark'),
        value: fieldText(primaryRecord?.remark),
        maxWidth: 320,
      })
    }
    if (layout.summary.settlementCompany) {
      items.push({
        label: t('modules.print.currentSettlementCompany'),
        value: fieldText(primaryRecord?.settlementCompanyName),
        maxWidth: 280,
      })
    }
    return items
  }, [layout.summary, primaryRecord, t])

  const totals = useMemo<PrintJobSummaryTotalItem[]>(() => {
    const items: PrintJobSummaryTotalItem[] = []
    if (layout.summary.quantity) {
      const formattedBatchQty = formattedTotal(totalQuantity, 0)
      const value =
        itemState.batchEnabled &&
        itemState.hasPartialBatchSelection &&
        itemState.orderTotalQuantity > 0
          ? `${formattedBatchQty} / ${itemState.orderTotalQuantity}`
          : formattedBatchQty
      items.push({
        label: itemState.hasPartialBatchSelection
          ? t('modules.print.batchTotalQuantity')
          : t('modules.print.totalQuantity'),
        value,
      })
    }
    if (layout.summary.weight) {
      items.push({
        label: itemState.hasPartialBatchSelection
          ? t('modules.print.batchTotalWeight')
          : t('modules.print.totalWeight'),
        value: formattedTotal(totalWeight),
      })
    }
    if (layout.summary.amount) {
      items.push({
        label: t(layout.summary.amount.labelKey),
        value: totalAmount == null ? '-' : formatAmount(totalAmount),
      })
    }
    return items
  }, [
    itemState.batchEnabled,
    itemState.hasPartialBatchSelection,
    itemState.orderTotalQuantity,
    layout.summary,
    t,
    totalAmount,
    totalQuantity,
    totalWeight,
  ])

  const dragAccessibility = useMemo(
    () =>
      buildPrintJobDragAccessibility(
        itemState.orderedPrintItems,
        t,
        printItems,
      ),
    [itemState.orderedPrintItems, printItems, t],
  )

  return (
    <Flex vertical gap="middle">
      <PrintJobHeader
        counterpartyName={recordCounterparty(
          primaryRecord,
          layout.counterpartyFields,
        )}
        moduleTitle={moduleTitle}
        orderNo={recordOrderNo(primaryRecord)}
        projectSummaryText={projectSummary(primaryRecord)}
        selectedTemplate={selectedTemplate}
        t={t}
      />
      <PrintJobTemplateOptionsForm
        form={form}
        options={layout.options}
        templates={templates}
        templateOptions={templateOptions}
      />
      <PrintJobModalSummaryBar infoItems={infoItems} totals={totals} />
      <PrintJobItemsToolbar
        batchCount={batchHistory.length}
        batchSplitEnabled={batchSplitEnabled}
        batchTotalQuantity={itemState.batchTotalQuantity}
        brandOverrideEnabled={brandOverrideEnabled}
        hasPrintedProgress={itemState.hasPrintedProgress}
        mergeEquivalentItems={mergeEquivalentItems}
        onApplyQuickBatch={itemState.handleApplyQuickBatch}
        onChangeMergeEquivalentItems={(value) =>
          dispatch({ type: 'setMergeEquivalentItems', value })
        }
        onFillRemainingBatch={itemState.handleFillRemainingBatch}
        onResetBatchProgress={itemState.handleResetBatchProgress}
        onToggleBatchSplit={() => dispatch({ type: 'toggleBatchSplit' })}
        onToggleBrandOverride={() => dispatch({ type: 'toggleBrandOverride' })}
        options={layout.options}
        remainingTotalQuantity={itemState.remainingTotalQuantity}
        selectedCount={itemState.selectedPrintItems.length}
        totalCount={printItems.length}
      />
      <DndContext
        accessibility={dragAccessibility}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={itemState.orderedPrintItemIds}
          strategy={verticalListSortingStrategy}
        >
          <PrintJobItemsSection
            batchEnabled={itemState.batchEnabled}
            brandOverrideEnabled={brandOverrideEnabled}
            brandOverridesByItemId={brandOverridesByItemId}
            dispatch={dispatch}
            effectiveBatchQuantitiesByItemId={
              itemState.effectiveBatchQuantitiesByItemId
            }
            hasPrintedProgress={itemState.hasPrintedProgress}
            isStatementPrintModule={layout.statementGrouped}
            itemSelectionAvailable={layout.options.itemSelection}
            mergeMarkersByItemId={itemState.mergeMarkersByItemId}
            moduleKey={moduleKey}
            onRetryPrintItems={onRetryPrintItems}
            onSetBatchQuantity={itemState.handleSetBatchQuantity}
            orderQuantitiesByItemId={itemState.orderQuantitiesByItemId}
            orderedPrintItemIds={itemState.orderedPrintItemIds}
            orderedPrintItems={itemState.orderedPrintItems}
            outputPrintItemIdSet={itemState.outputPrintItemIdSet}
            printItemFields={printItemFields}
            printItems={printItems}
            printItemsError={printItemsError}
            printedQuantitiesByItemId={itemState.printedQuantitiesByItemId}
            remainingQuantitiesByItemId={itemState.remainingQuantitiesByItemId}
            scaledOrderedPrintItems={itemState.scaledOrderedPrintItems}
            selectedPrintItems={itemState.selectedPrintItems}
            showMergeGroup={itemState.showMergeGroup}
          />
        </SortableContext>
      </DndContext>
      <PrintJobBatchHistoryBar entries={batchHistory} />
    </Flex>
  )
}
