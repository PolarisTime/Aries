import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  getBusinessModuleDetail,
  saveBusinessModule,
  updateBusinessModuleStatus,
} from '@/api/business/business-crud'
import { createIdempotencyKey } from '@/api/core/idempotency'
import type { ActionItem } from '@/components/TableActions'
import { buildMasterPageConfig } from '@/config/business-pages/master/master-page-config-factory'
import type { AppPageDefinition } from '@/config/page-registry'
import { STATUS } from '@/constants/status-constants'
import { useBusinessGridActions } from '@/hooks/useBusinessGridActions'
import { useBusinessGridData } from '@/hooks/useBusinessGridData'
import { isSelectionScopedToolbarAction } from '@/hooks/useModuleToolbarActions'
import { normalizeDraftRecordForModule } from '@/module-system/adapter/module-adapter-editor'
import type { ModuleKey } from '@/module-system/core/module-key'
import { resolveModuleActionIcon } from '@/module-system/presentation/module-action-icons'
import type {
  ModuleActionDefinition,
  ModulePageConfig,
  ModuleRecord,
} from '@/types/module-page'
import type { ModuleEditorDraftFor } from '@/types/module-record'
import { message } from '@/utils/antd-app'
import { confirmDanger } from '@/utils/confirm-danger'
import { asString } from '@/utils/type-narrowing'
import { isMasterDataModuleKey } from '@/views/modules/components/save-result-overlay-utils'
import { useBusinessGridEditor } from '@/views/modules/use-business-grid-editor'
import { useBusinessGridTable } from '@/views/modules/use-business-grid-table'

interface Props {
  moduleKey: ModuleKey
  pageDef: AppPageDefinition
  initialConfig?: ModulePageConfig
}

const TOGGLEABLE_MASTER_STATUSES = new Set<string>([
  STATUS.NORMAL,
  STATUS.DISABLED,
])

function resolveRecordDisplayLabel(
  record: ModuleRecord,
  config: ModulePageConfig | undefined,
): string {
  const metaKey = config?.detailHeaderMeta?.key
  if (metaKey) {
    const metaValue = asString(record[metaKey]).trim()
    if (metaValue) return metaValue
  }
  const primaryKey = config?.primaryNoKey
  if (primaryKey) {
    const primaryValue = asString(record[primaryKey]).trim()
    if (primaryValue) return primaryValue
  }
  return String(record.id ?? '')
}

export function useBusinessGridPage({
  moduleKey,
  pageDef,
  initialConfig,
}: Props) {
  const { t, i18n } = useTranslation()
  const isMasterData = isMasterDataModuleKey(moduleKey)

  // 7 个主数据页按当前语言实时重建配置，切换中/英文时列头、筛选、状态标签与表单文案立即同步。
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language
  const localizedMasterConfig = useMemo(() => {
    void currentLanguage
    return isMasterData ? buildMasterPageConfig(moduleKey) : undefined
  }, [currentLanguage, isMasterData, moduleKey])

  const data = useBusinessGridData({
    moduleKey,
    pageDef,
    initialConfig: localizedMasterConfig ?? initialConfig,
  })

  const effectiveConfig = localizedMasterConfig ?? data.config
  const effectiveResolvedConfig = localizedMasterConfig ?? data.resolvedConfig
  const effectiveToolbarConfig = localizedMasterConfig ?? data.toolbarConfig

  const editor = useBusinessGridEditor({
    moduleKey,
    config: effectiveConfig,
    resolvedConfig: effectiveResolvedConfig,
  })
  const actions = useBusinessGridActions({
    moduleKey,
    config: effectiveConfig,
    toolbarConfig: effectiveToolbarConfig,
    selectedRowKeys: data.selectedRowKeys,
    selectedRecords: data.selectedRecords,
    submittedFilters: data.submittedFilters,
    attachmentCounts: data.attachmentCounts,
    canCreateRecord: data.canCreateRecord,
    canUpdateRecord: data.canUpdateRecord,
    canDeleteRecord: data.canDeleteRecord,
    canAuditRecord: data.canAuditRecord,
    canPrintRecord: data.canPrintRecord,
    refreshModuleQueries: data.refreshModuleQueries,
    clearSelection: data.clearSelection,
    handleExport: data.handleExport,
    editRecord: editor.editRecord,
    editorLockRelatedRows: editor.editorLockRelatedRows,
    openEditor: editor.openEditor,
    openAttachment: editor.overlays.openAttachment,
    recordDetailAction: editor.recordDetailAction,
  })

  const handleToggleMasterStatus = useCallback(
    (record: ModuleRecord) => {
      if (!data.canUpdateRecord || effectiveConfig?.readOnly) {
        return
      }
      const currentStatus = asString(record.status).trim()
      if (!TOGGLEABLE_MASTER_STATUSES.has(currentStatus)) {
        return
      }
      const isDisabled = currentStatus === STATUS.DISABLED
      const nextStatus = isDisabled ? STATUS.NORMAL : STATUS.DISABLED
      const displayLabel = resolveRecordDisplayLabel(record, effectiveConfig)
      const actionLabel = isDisabled
        ? t('modules.master.enable')
        : t('modules.master.disable')

      confirmDanger({
        title: isDisabled
          ? t('modules.master.enableTitle')
          : t('modules.master.disableTitle'),
        content: isDisabled
          ? t('modules.master.enableConfirm', { name: displayLabel })
          : t('modules.master.disableConfirm', { name: displayLabel }),
        okText: actionLabel,
        cancelText: t('common.cancel'),
        onOk: async () => {
          try {
            const recordId = String(record.id)
            if (moduleKey === 'material') {
              await updateBusinessModuleStatus(moduleKey, recordId, nextStatus)
            } else {
              const detail = await getBusinessModuleDetail(moduleKey, recordId)
              const draftPayload: Record<string, unknown> = {
                ...detail,
                id: recordId,
                status: nextStatus,
              }
              normalizeDraftRecordForModule({
                moduleKey,
                record: draftPayload,
                items: [],
                primaryNoKey: effectiveConfig?.primaryNoKey,
                currentOperatorName: '',
                sumLineItemsBy: () => 0,
                formFields: effectiveConfig?.formFields,
              })
              await saveBusinessModule(
                moduleKey,
                draftPayload as ModuleEditorDraftFor<typeof moduleKey>,
                createIdempotencyKey(),
              )
            }
            message.success(
              isDisabled
                ? t('modules.master.enableSuccess')
                : t('modules.master.disableSuccess'),
            )
            await data.refreshModuleQueries()
          } catch (error) {
            message.error(
              error instanceof Error ? error.message : t('common.saveFailed'),
            )
          }
        },
      })
    },
    [data, effectiveConfig, moduleKey, t],
  )

  const buildMasterAwareActions = useCallback(
    (record: ModuleRecord): ActionItem[] => {
      const base = actions.buildActions(record)
      const filtered: ActionItem[] = []
      for (const item of base) {
        // RBAC 写守卫：无更新权限时行右键菜单不展示「编辑」。
        if (item.key === 'edit' && !data.canUpdateRecord) {
          continue
        }
        if (isMasterData && item.key === 'copy-doc-no') {
          filtered.push({
            ...item,
            label: t('modules.master.copyCode'),
          })
          continue
        }
        filtered.push(item)
      }

      if (
        isMasterData &&
        data.canUpdateRecord &&
        !effectiveConfig?.readOnly &&
        TOGGLEABLE_MASTER_STATUSES.has(asString(record.status).trim())
      ) {
        const isDisabled = asString(record.status).trim() === STATUS.DISABLED
        const toggleLabel = isDisabled
          ? t('modules.master.enable')
          : t('modules.master.disable')
        filtered.push({
          key: 'toggle-status',
          label: toggleLabel,
          icon: resolveModuleActionIcon(toggleLabel),
          danger: !isDisabled,
          onClick: () => handleToggleMasterStatus(record),
        })
      }
      return filtered
    },
    [
      actions,
      data.canUpdateRecord,
      effectiveConfig?.readOnly,
      handleToggleMasterStatus,
      isMasterData,
      t,
    ],
  )

  const visibleToolbarActions = useMemo<ModuleActionDefinition[]>(() => {
    const hasExportSelected = actions.visibleToolbarActions.some(
      (action) => action.key === 'export_selected',
    )
    const normalized: ModuleActionDefinition[] = []
    for (const action of actions.visibleToolbarActions) {
      if (action.key === 'edit' && !data.canUpdateRecord) {
        continue
      }
      // 主数据有勾选行时工具栏已有「导出选中 N 条」，隐藏全量「导出」避免并列重复与拥挤。
      if (isMasterData && hasExportSelected && action.key === 'export') {
        continue
      }
      if (isMasterData && action.key === 'copy-doc-no') {
        normalized.push({
          ...action,
          label: t('modules.master.copyCode'),
        })
        continue
      }
      if (action.key === 'manage_customer_projects' && action.disabled) {
        normalized.push({
          ...action,
          tooltip: t('modules.pages.customer.manageProjectsSelectSingle'),
        })
        continue
      }
      normalized.push(action)
    }

    if (
      isMasterData &&
      data.selectedRecords.length === 1 &&
      data.canUpdateRecord &&
      !effectiveConfig?.readOnly &&
      TOGGLEABLE_MASTER_STATUSES.has(
        asString(data.selectedRecords[0].status).trim(),
      )
    ) {
      const isDisabled =
        asString(data.selectedRecords[0].status).trim() === STATUS.DISABLED
      normalized.push({
        key: 'toggle-status',
        label: isDisabled
          ? t('modules.master.enable')
          : t('modules.master.disable'),
        type: 'default',
        danger: !isDisabled,
      })
    }
    return normalized
  }, [
    actions.visibleToolbarActions,
    data.canUpdateRecord,
    data.selectedRecords,
    effectiveConfig?.readOnly,
    isMasterData,
    t,
  ])

  const handleAction = useCallback(
    async (action: ModuleActionDefinition) => {
      if (action.key === 'toggle-status' && data.selectedRecords.length === 1) {
        handleToggleMasterStatus(data.selectedRecords[0])
        return
      }
      await actions.handleAction(action)
    },
    [actions, data.selectedRecords, handleToggleMasterStatus],
  )

  /*
   * 勾选后才可用的批量动作：横幅与行右键菜单共用这一份（判据同样只有一处）。
   */
  const selectionScopedActions = useMemo(
    () => visibleToolbarActions.filter(isSelectionScopedToolbarAction),
    [visibleToolbarActions],
  )
  const {
    columnOrder,
    columnVisibleKeys,
    antdColumns,
    components,
    rowContextMenus,
    toggleColumn,
    rowSelection,
    renderRowDetailToggle,
    onColumnOrderChange,
    handleColumnResizeReset,
  } = useBusinessGridTable({
    moduleKey,
    config: effectiveConfig,
    records: data.records,
    selectedRowKeys: data.selectedRowKeys,
    setSelectedRowKeys: data.setSelectedRowKeys,
    setSelectedRowMap: data.setSelectedRowMap,
    buildActions: buildMasterAwareActions,
    /*
     * 行右键菜单里的批量动作与「已选择 N 项」横幅共用同一份动作定义与同一个处理函数：
     * 筛选口径（isSelectionScopedToolbarAction）也只有一处，避免"横幅里有、右键里没有"。
     */
    batchActions: selectionScopedActions,
    // handleAction 是 async；菜单点击不需要等待结果，显式丢弃 Promise 满足 void 契约
    onBatchAction: (action) => {
      void handleAction(action)
    },
    onOpenDetail: editor.openGridDetail,
    expandedRowKeys: editor.shouldUseInlineDetail
      ? editor.inlineExpandedRowKeys
      : undefined,
    detailVariant: editor.shouldUseInlineDetail ? 'expand' : 'preview',
  })

  return {
    canAuditRecord: data.canAuditRecord,
    canCreateRecord: data.canCreateRecord,
    canExportData: data.canUseListExport,
    canUpdateRecord: data.canUpdateRecord,
    clearSelection: data.clearSelection,
    closeDetail: editor.closeDetail,
    inlineExpandedRowKeys: editor.inlineExpandedRowKeys,
    retryInlineDetail: editor.retryInlineDetail,
    onExpandDetail: editor.handleInlineExpand,
    renderRowDetailToggle,
    expandedRowRender: editor.shouldUseInlineDetail
      ? editor.renderInlineDetail
      : undefined,
    columnVisibleKeys,
    columnOrder,
    onColumnOrderChange,
    handleColumnResizeReset,
    config: effectiveConfig,
    currentPage: data.currentPage,
    defaultFilters: data.defaultFilters,
    detailItems: editor.detailItems,
    editRecord: editor.editRecord,
    editorSessionKey: editor.editorSessionKey,
    initialParentImportSource: editor.initialParentImportSource,
    initialEditorValues: editor.initialEditorValues,
    initialEditorTab: editor.initialEditorTab,
    editorLineItemsLocked: actions.editorLineItemsLocked,
    editorLockLoading: editor.editorLockLoading,
    editorOpen: editor.editorOpen,
    exporting: data.exporting,
    applyFilters: data.applyGridFilters,
    filters: data.filters,
    handleAction,
    handleEditorSaved: editor.handleEditorSaved,
    handleExport: data.handleExport,
    handleReset: data.resetGridFilters,
    handleSearch: data.searchGrid,
    isFetching: data.isFetching,
    isLoading: data.isLoading,
    isRetrying: data.isRetrying,
    listErrorMessage: data.listErrorMessage,
    listHasError: data.listHasError,
    lockedLineItemsNotice: actions.lockedLineItemsNotice,
    openDetail: editor.openDetail,
    openEditor: editor.openEditor,
    overlays: editor.overlays,
    records: data.records,
    total: data.total,
    pageSize: data.pageSize,
    setCurrentPage: data.setCurrentPage,
    setPageSize: data.setPageSize,
    refreshModuleQueries: data.refreshModuleQueries,
    retryDetail: editor.retryDetail,
    retryList: data.retryList,
    rowSelection,
    selectedRowKeys: data.selectedRowKeys,
    selectedRows: data.selectedRecords,
    setSelectedRowKeys: data.setSelectedRowKeys,
    setSelectedRowMap: data.setSelectedRowMap,
    setFilters: data.setFilters,
    setSubmittedFilters: data.setSubmittedFilters,
    submittedFilters: data.submittedFilters,
    antdColumns,
    components,
    rowContextMenus,
    toggleColumn,
    updateFilter: data.updateFilter,
    visibleToolbarActions,
    getRowClassName: data.getRowClassName,
    closeEditor: editor.closeEditor,
    canUseBulkPrintActions: actions.canUseBulkPrintActions,
    handlePrintSelectedRecords: actions.handlePrintSelectedRecords,
    handleExportSalesOrderPrintXlsx: actions.handleExportSalesOrderPrintXlsx,
  }
}
