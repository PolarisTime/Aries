import { useTranslation } from 'react-i18next'
import { AppProPage } from '@/components/AppProPage'
import { ProjectOpeningBalanceEditorOverlay } from './ProjectOpeningBalanceEditorOverlay'
import { ProjectOpeningBalanceTable } from './ProjectOpeningBalanceTable'
import { ProjectOpeningBalanceToolbar } from './ProjectOpeningBalanceToolbar'
import { useProjectOpeningBalancePage } from './use-project-opening-balance-page'

export function ProjectOpeningBalanceView() {
  const { t } = useTranslation()
  const state = useProjectOpeningBalancePage()

  return (
    <AppProPage
      className="finance-overview-pro-page"
      title={t('openingBalance.title')}
      description={t('openingBalance.description')}
    >
      <div className="module-page-stack finance-overview-page">
        <div className="module-grid-workspace">
          {/*
           * 「新建 / 刷新」原本挂在 `AppProPage extra`，在贴边白底页面上形成顶部一条孤立按钮带。
           * 骨架 A 的规范是「筛选区（含动作）→ 指标条 → 表格」，所以两个按钮并入筛选区右侧
           * 的动作组，与「搜索 / 重置」同一条工具行。
           */}
          <ProjectOpeningBalanceToolbar
            canCreate={state.capabilities.canCreate}
            companiesLoading={state.companiesLoading}
            customerSelectOptions={state.customerSelectOptions}
            customersLoading={state.customerQuery.isLoading}
            cutoffRange={state.cutoffRange}
            filterBalanceType={state.filterBalanceType}
            filterCompanyId={state.filterCompanyId}
            filterCustomerId={state.filterCustomerId}
            filterProjectId={state.filterProjectId}
            filterStatus={state.filterStatus}
            keyword={state.keyword}
            projectSelectOptions={state.projectSelectOptions}
            projectsLoading={state.projectQuery.isLoading}
            refreshLoading={
              state.listQuery.isFetching || state.summaryQuery.isFetching
            }
            settlementCompanies={state.settlementCompanies}
            summary={state.summary}
            onBalanceTypeChange={state.setFilterBalanceType}
            onCompanyChange={state.setFilterCompanyId}
            onCreate={() => state.openEditor(null)}
            onCustomerChange={state.setFilterCustomerId}
            onCutoffRangeChange={state.setCutoffRange}
            onKeywordChange={state.setKeyword}
            onProjectChange={state.setFilterProjectId}
            onRefresh={() => {
              void state.listQuery.refetch()
              void state.summaryQuery.refetch()
            }}
            onReset={state.handleReset}
            onSearch={state.handleSearch}
            onStatusChange={state.setFilterStatus}
          />

          <ProjectOpeningBalanceTable
            records={state.records}
            total={state.total}
            page={state.page}
            pageSize={state.pageSize}
            loading={state.listQuery.isFetching}
            hasError={state.listQuery.isError}
            errorMessage={
              state.listQuery.error instanceof Error
                ? state.listQuery.error.message
                : t('common.loadFailed')
            }
            mutatingId={state.mutatingId}
            capabilities={state.capabilities}
            onPageChange={state.handlePageChange}
            onRetry={() => void state.listQuery.refetch()}
            onEdit={(record) => state.openEditor(record)}
            onConfirm={(record) =>
              void state.handleStatusChange(record, 'CONFIRMED')
            }
            onUnlock={(record) =>
              void state.handleStatusChange(record, 'DRAFT')
            }
            onDelete={(record) => void state.handleDelete(record)}
          />
        </div>

        <ProjectOpeningBalanceEditorOverlay
          open={state.editorOpen}
          editingRecord={state.editingRecord}
          form={state.form}
          projectOptions={state.projectOptions}
          customerNameById={state.customerNameById}
          projectsLoading={state.projectQuery.isLoading}
          canConfirm={state.capabilities.canConfirm}
          onClose={() => state.setEditorOpen(false)}
          onSaved={state.invalidateAll}
        />
      </div>
    </AppProPage>
  )
}
