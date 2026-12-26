import { useLocation } from '@tanstack/react-router'
import { Empty } from 'antd'
import { useTranslation } from 'react-i18next'
import { AppProPage } from '@/components/AppProPage'
import type { AppPageDefinition } from '@/config/page-registry'
import { getModulePageBehavior } from '@/module-system/behavior/module-page-behaviors'
import { assertModuleKey } from '@/module-system/core/module-key'
import { resolveModuleRecordCapabilities } from '@/module-system/record/module-record-capabilities'
import type { ModulePageConfig, ModuleRecord } from '@/types/module-page'
import { supportsSalesOrderPrintOption } from '@/utils/print-module-config'
import { asString } from '@/utils/type-narrowing'
import { BusinessGridContent } from '@/views/modules/components/BusinessGridContent'
import { BusinessGridOverlays } from '@/views/modules/components/BusinessGridOverlays'
import { PrintTemplateDropdown } from '@/views/modules/components/PrintTemplateDropdown'
import { renderModuleGridToolbarExtra } from '@/views/modules/module-grid-toolbar-extras'
import { useBusinessGridOverlayPreload } from '@/views/modules/use-business-grid-overlay-preload'
import { useBusinessGridPage } from '@/views/modules/use-business-grid-page'
import { useBusinessGridRouteSync } from '@/views/modules/use-business-grid-route-sync'

interface Props {
  pageDef: AppPageDefinition
  initialConfig?: ModulePageConfig
}

export function BusinessGridRouteContent({ pageDef, initialConfig }: Props) {
  const { t } = useTranslation()
  const location = useLocation()
  const moduleKey = assertModuleKey(asString(pageDef.moduleKey))
  const state = useBusinessGridPage({ moduleKey, pageDef, initialConfig })

  useBusinessGridOverlayPreload({
    config: state.config,
  })

  const { clearRouteFilters } = useBusinessGridRouteSync({
    location,
    config: state.config,
    records: state.records,
    setPage: state.setCurrentPage,
    clearSelection: state.clearSelection,
    defaultFilters: state.defaultFilters,
    setFilters: state.setFilters,
    setSubmittedFilters: state.setSubmittedFilters,
    updateFilter: state.updateFilter,
    // 用于发现「URL 上的 docNo 与界面关键字已不一致」：手动清空搜索框后要清 URL，
    // 否则刷新会把旧单号重新应用回去。
    currentKeyword: asString(state.filters?.keyword),
    openDetail: state.openDetail,
    openEditor: state.openEditor,
  })

  if (!state.config) {
    return (
      <Empty
        description={`${t('modules.page.moduleConfigNotFound')}: ${moduleKey}`}
        className="mt-96"
      />
    )
  }

  const openRecordDetail = (record: ModuleRecord) => {
    void state.openDetail(record)
  }

  const openRecordEditor = (record: ModuleRecord) => {
    // RBAC 写守卫：无更新权限或只读模块双击行一律打开只读详情 Modal，不进入编辑弹层。
    if (state.config?.readOnly || !state.canUpdateRecord) {
      openRecordDetail(record)
      return
    }
    if (resolveModuleRecordCapabilities(record, moduleKey).canEdit) {
      void state.openEditor(record)
      return
    }
    openRecordDetail(record)
  }

  const toggleRecordSelection = (record: ModuleRecord) => {
    const recordKey = String(record.id)
    const isSelected = state.selectedRowKeys.includes(recordKey)
    const nextSelectedRowKeys = isSelected
      ? state.selectedRowKeys.filter((key) => key !== recordKey)
      : [...state.selectedRowKeys, recordKey]
    const nextSelectedKeySet = new Set(nextSelectedRowKeys)
    const nextSelectedRows = state.records.filter((row) =>
      nextSelectedKeySet.has(String(row.id)),
    )
    state.rowSelection?.onChange?.(nextSelectedRowKeys, nextSelectedRows, {
      type: 'single',
    })
  }

  const canCreateRecord =
    state.canCreateRecord &&
    !state.config.readOnly &&
    state.config.allowManualCreate !== false &&
    !getModulePageBehavior(moduleKey)?.disablesManualCreate
  const canSaveEditorRecord = state.editRecord
    ? state.canUpdateRecord &&
      !state.config.readOnly &&
      resolveModuleRecordCapabilities(state.editRecord, moduleKey).canEdit
    : canCreateRecord

  return (
    <AppProPage
      className="business-grid-pro-page"
      description={state.config.description}
      title={state.config.title}
    >
      <div key={moduleKey} className="page-stack module-page-stack">
        <BusinessGridContent
          key={moduleKey}
          moduleKey={moduleKey}
          config={state.config}
          filters={state.filters}
          defaultFilters={state.defaultFilters}
          submittedFilters={state.submittedFilters}
          loading={
            state.isLoading || state.isFetching || state.editorLockLoading
          }
          isRetrying={state.isRetrying}
          loadErrorMessage={state.listErrorMessage}
          hasLoadError={state.listHasError}
          exporting={state.exporting}
          records={state.records}
          selectedRows={state.selectedRows}
          total={state.total}
          currentPage={state.currentPage}
          pageSize={state.pageSize}
          columnVisibleKeys={state.columnVisibleKeys}
          columnOrder={state.columnOrder}
          columns={state.antdColumns}
          components={state.components}
          rowContextMenus={state.rowContextMenus}
          rowSelection={state.rowSelection}
          rowClassName={state.getRowClassName}
          onUpdateFilter={state.updateFilter}
          onApplyFilters={state.applyFilters}
          onReset={state.handleReset}
          onClearRouteFilters={clearRouteFilters}
          onCreate={() => {
            if (canCreateRecord) {
              void state.openEditor(null)
            }
          }}
          onExport={() => {
            void state.handleExport()
          }}
          onRefresh={() => {
            void state.refreshModuleQueries()
          }}
          onRetry={() => {
            void state.retryList()
          }}
          onClearSelection={state.clearSelection}
          onToggleColumn={state.toggleColumn}
          onColumnOrderChange={state.onColumnOrderChange}
          onResetColumnSizes={state.handleColumnResizeReset}
          onRowClick={toggleRecordSelection}
          onRowDoubleClick={openRecordEditor}
          expandable={
            state.expandedRowRender && state.onExpandDetail
              ? {
                  expandedRowKeys: state.inlineExpandedRowKeys,
                  expandedRowRender: state.expandedRowRender,
                  onExpand: state.onExpandDetail,
                  // 明细按钮并入首位身份列（序号·勾选·加号·行菜单），不再有原生展开列。
                  showExpandColumn: false,
                }
              : undefined
          }
          renderRowDetailToggle={state.renderRowDetailToggle}
          canCreate={canCreateRecord}
          canExport={state.canExportData}
          toolbarActions={state.visibleToolbarActions}
          onAction={(action) => {
            void state.handleAction(action)
          }}
          onPageChange={(page, ps) => {
            if (ps !== state.pageSize) {
              state.setPageSize(ps)
            }
            state.setCurrentPage(page)
          }}
          selectedCount={state.selectedRowKeys.length}
          printDropdown={
            <>
              {renderModuleGridToolbarExtra(moduleKey, {
                selectedRowKeys: state.selectedRowKeys,
                selectedRows: state.selectedRows,
                canExportData: state.canExportData,
                canUpdateRecord: state.canUpdateRecord,
                refreshModuleQueries: state.refreshModuleQueries,
              })}
              {state.canUseBulkPrintActions && state.selectedRowKeys.length ? (
                <PrintTemplateDropdown
                  moduleKey={moduleKey}
                  moduleTitle={state.config.title}
                  disabled={!state.selectedRowKeys.length}
                  loading={false}
                  selectedCount={state.selectedRowKeys.length}
                  selectedRowKeys={state.selectedRowKeys}
                  selectedRows={state.selectedRows}
                  onPrint={(mode, template, printOptions) => {
                    return state.handlePrintSelectedRecords(
                      mode,
                      template,
                      printOptions,
                    )
                  }}
                  onExportPrintXlsx={
                    supportsSalesOrderPrintOption(moduleKey)
                      ? (printOptions) => {
                          return state.handleExportSalesOrderPrintXlsx(
                            printOptions,
                          )
                        }
                      : undefined
                  }
                />
              ) : null}
            </>
          }
        />

        <BusinessGridOverlays
          moduleKey={moduleKey}
          config={state.config}
          editRecord={state.editRecord}
          editorSessionKey={state.editorSessionKey}
          initialParentImportSource={state.initialParentImportSource}
          initialEditorValues={state.initialEditorValues}
          initialEditorTab={state.initialEditorTab}
          editorOpen={state.editorOpen}
          attachOpen={state.overlays.attachOpen}
          attachRecordId={state.overlays.attachRecordId}
          detailItems={state.detailItems}
          canSave={canSaveEditorRecord}
          canAudit={state.canAuditRecord}
          canCreateAnother={canCreateRecord}
          lineItemsLocked={state.editorLineItemsLocked}
          lockedLineItemsNotice={
            state.editorLineItemsLocked ? state.lockedLineItemsNotice : ''
          }
          onCloseEditor={state.closeEditor}
          onSaved={() => {
            state.clearSelection()
            state.handleEditorSaved()
          }}
          onContinueEdit={
            moduleKey === 'project' && state.canUpdateRecord
              ? (savedRecord) => {
                  state.clearSelection()
                  void state.openEditor(savedRecord, {
                    initialTab: 'price-rules',
                  })
                }
              : undefined
          }
          onCreateAnother={() => {
            if (!canCreateRecord) return
            state.clearSelection()
            void state.openEditor(null)
          }}
          onCloseDetail={state.closeDetail}
          onRetryDetail={state.retryDetail}
          onCloseAttachment={state.overlays.closeAttachment}
        />
      </div>
    </AppProPage>
  )
}
