import { EyeOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, Input, Select, Space } from 'antd'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { CustomerOption } from '@/api/master/customer-options'
import type { ProjectOption } from '@/api/master/project-options'
import type {
  SalesContractResponse,
  SalesContractStatus,
} from '@/api/sales/sales-contracts'
import { ModuleResetButton } from '@/components/ModuleResetButton'
import { ModuleTableUtilities } from '@/components/ModuleTableUtilities'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import {
  getSalesContractStatusLabelKey,
  SALES_CONTRACT_STATUS_OPTIONS,
  type SalesContractCapabilities,
} from './sales-contract-model'

interface SalesContractFilterToolbarProps {
  keyword: string
  onKeywordChange: (value: string) => void
  filterCustomerId: string | undefined
  onFilterCustomerIdChange: (value: string | undefined) => void
  customerOptions: CustomerOption[]
  filterProjectId: string | undefined
  onFilterProjectIdChange: (value: string | undefined) => void
  filterProjectOptions: ProjectOption[]
  filterProjectsLoading: boolean
  filterStatus: SalesContractStatus | undefined
  onFilterStatusChange: (value: SalesContractStatus | undefined) => void
  onSearch: () => void
  onResetFilters: () => void
  onCreate: () => void
  selectedRowKeysCount: number
  selectedRows: SalesContractResponse[]
  selectedRecord: SalesContractResponse | undefined
  capabilities: SalesContractCapabilities
  onViewDetailSelected: () => void
  onEditSelected: () => void
  onAttachmentSelected: () => void
  onDeleteSelected: () => void
  onAuditSelected: () => void
  onIssueSelected: () => void
  onArchiveSelected: () => void
  onVoidSelected: () => void
  onClearSelection: () => void
  isFetching: boolean
  onRefresh: () => void
}

export function SalesContractFilterToolbar({
  keyword,
  onKeywordChange,
  filterCustomerId,
  onFilterCustomerIdChange,
  customerOptions,
  filterProjectId,
  onFilterProjectIdChange,
  filterProjectOptions,
  filterProjectsLoading,
  filterStatus,
  onFilterStatusChange,
  onSearch,
  onResetFilters,
  onCreate,
  selectedRowKeysCount,
  selectedRows,
  selectedRecord,
  capabilities,
  onViewDetailSelected,
  onEditSelected,
  onAttachmentSelected,
  onDeleteSelected,
  onAuditSelected,
  onIssueSelected,
  onArchiveSelected,
  onVoidSelected,
  onClearSelection,
  isFetching,
  onRefresh,
}: SalesContractFilterToolbarProps) {
  const { t } = useTranslation()
  const { canEdit, canDelete, canAudit, canIssue, canArchive, canVoid } =
    capabilities
  const customerSelectOptions = useMemo(
    () =>
      customerOptions.map((option) => ({
        label: option.customerName || option.label,
        value: option.id,
      })),
    [customerOptions],
  )
  const projectSelectOptions = useMemo(
    () =>
      filterProjectOptions.map((option) => ({
        label: option.projectName || option.label,
        value: option.id,
      })),
    [filterProjectOptions],
  )
  const customerSmartSelect = useSmartSelect({
    domain: 'customer',
    options: customerSelectOptions,
  })
  const projectSmartSelect = useSmartSelect({
    domain: 'project',
    options: projectSelectOptions,
  })

  return (
    <>
      <div className="module-grid-filter-region">
        <div className="module-filter-top">
          <div className="module-filter-fields">
            <div className="module-filter-row">
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('modules.filter.keyword')}
                </span>
                <Input
                  aria-label={t('modules.filter.keyword')}
                  allowClear
                  prefix={
                    <SearchOutlined className="module-filter-input-search-icon" />
                  }
                  placeholder={t(
                    'modules.pages.salesContract.placeholderKeyword',
                  )}
                  value={keyword}
                  onChange={(event) => onKeywordChange(event.target.value)}
                  onPressEnter={onSearch}
                />
              </div>
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('modules.salesContract.customer')}
                </span>
                <Select
                  aria-label={t('modules.salesContract.customer')}
                  allowClear
                  showSearch={customerSmartSelect.showSearch}
                  placeholder={t('modules.salesContract.customer')}
                  value={filterCustomerId}
                  onSelect={customerSmartSelect.onSelect}
                  onOpenChange={customerSmartSelect.onOpenChange}
                  onChange={onFilterCustomerIdChange}
                  options={customerSmartSelect.options}
                />
              </div>
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('modules.salesContract.project')}
                </span>
                <Select
                  aria-label={t('modules.salesContract.project')}
                  allowClear
                  showSearch={projectSmartSelect.showSearch}
                  loading={filterProjectsLoading}
                  placeholder={t('modules.salesContract.project')}
                  value={filterProjectId}
                  onSelect={projectSmartSelect.onSelect}
                  onOpenChange={projectSmartSelect.onOpenChange}
                  onChange={onFilterProjectIdChange}
                  options={projectSmartSelect.options}
                />
              </div>
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('modules.filter.status')}
                </span>
                <Select
                  aria-label={t('modules.filter.status')}
                  allowClear
                  placeholder={t('modules.filter.status')}
                  value={filterStatus}
                  onChange={onFilterStatusChange}
                  options={SALES_CONTRACT_STATUS_OPTIONS.map((option) => ({
                    label:
                      t(getSalesContractStatusLabelKey(option.value) ?? '') ||
                      option.value,
                    value: option.value,
                  }))}
                />
              </div>
            </div>
          </div>
          <div className="module-filter-top-actions module-filter-top-actions--inline">
            <ModuleResetButton onClick={onResetFilters} />
            <Button
              color="primary"
              variant="filled"
              icon={<SearchOutlined />}
              onClick={onSearch}
            >
              {t('common.search')}
            </Button>
          </div>
        </div>
      </div>

      <div className="module-grid-command-region">
        <div className="module-table-toolbar">
          <Space wrap className="module-table-actions">
            <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
              {t('common.create')}
            </Button>
            {selectedRecord ? (
              <Button icon={<EyeOutlined />} onClick={onViewDetailSelected}>
                {t('hooks.gridColumns.detail')}
              </Button>
            ) : null}
            {selectedRecord && canEdit ? (
              <Button onClick={onEditSelected}>
                {t('hooks.recordActions.edit')}
              </Button>
            ) : null}
            {selectedRecord ? (
              <Button onClick={onAttachmentSelected}>
                {t('hooks.recordActions.attachment')}
              </Button>
            ) : null}
            {selectedRecord && canAudit ? (
              <Button onClick={onAuditSelected}>
                {t('modules.statusActions.audit')}
              </Button>
            ) : null}
            {selectedRecord && canIssue ? (
              <Button onClick={onIssueSelected}>
                {t('modules.salesContract.issue')}
              </Button>
            ) : null}
            {selectedRecord && canArchive ? (
              <Button onClick={onArchiveSelected}>
                {t('modules.salesContract.archive')}
              </Button>
            ) : null}
            {selectedRecord && canVoid ? (
              <Button danger onClick={onVoidSelected}>
                {t('modules.salesContract.void')}
              </Button>
            ) : null}
            {selectedRows.length && canDelete ? (
              <Button danger onClick={onDeleteSelected}>
                {t('hooks.toolbarActions.delete')}
              </Button>
            ) : null}
          </Space>
          <ModuleTableUtilities
            selectedCount={selectedRowKeysCount}
            onClearSelection={onClearSelection}
            isFetching={isFetching}
            onRefresh={onRefresh}
          />
        </div>
      </div>
    </>
  )
}
