import {
  DownloadOutlined,
  DownOutlined,
  FilterOutlined,
  ReloadOutlined,
  SearchOutlined,
  UpOutlined,
} from '@ant-design/icons'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Input,
  Select,
  Statistic,
  Table,
  type TableColumnsType,
  type TableProps,
  Tooltip,
} from 'antd'
import type { Dayjs } from 'dayjs'
import dayjs from 'dayjs'
import type { TFunction } from 'i18next'
import { type Dispatch, useMemo, useReducer, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type CashLedgerFilter,
  type CashLedgerFlowType,
  type CashLedgerLine,
  type CashLedgerQuery,
  type CashLedgerSummary,
  exportCashLedger,
  getCashLedger,
} from '@/api/finance/cash-ledger'
import { AppProPage } from '@/components/AppProPage'
import { formatDocumentReferenceText } from '@/components/document-reference/document-reference-utils'
import { EmptyState } from '@/components/EmptyState'
import { ModuleResetButton } from '@/components/ModuleResetButton'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useColumnResizing } from '@/hooks/useColumnResizing'
import { useColumnSettingsSupport } from '@/hooks/useColumnSettingsSupport'
import { useDefaultPageSize } from '@/hooks/useDefaultPageSize'
import { useMasterOptions } from '@/hooks/useMasterOptions'
import { useModuleDisplaySupport } from '@/hooks/useModuleDisplaySupport'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import type { SmartSelectDomain } from '@/module-system/core/smart-select-domain-tag'
import type { ModuleOverviewItem } from '@/types/module-page'
import { message } from '@/utils/antd-app'
import { FILTER_DATE_PICKER_FORMATS } from '@/utils/formatters'
import {
  type CashLedgerAction,
  type CashLedgerState,
  cashLedgerReducer,
  createInitialLedgerState,
} from '@/views/finance/cash-ledger-state'
import {
  COUNTERPARTY_TYPE_LABELS,
  FLOW_TYPE_LABEL_KEYS,
  formatCashLedgerFlowType,
  formatCounterpartyType,
} from '@/views/finance/finance-overview-support'
import { sumColumnWidths } from '@/views/modules/components/business-grid-table-utils'
import { ModuleTablePagination } from '@/views/modules/components/ModuleTablePagination'
import { useTableBodyScrollY } from '@/views/modules/components/use-table-body-scroll-y'

const EMPTY_OVERVIEW_ITEMS: ModuleOverviewItem[] = []

const PURPOSE_LABEL_KEYS: Record<string, string> = {
  CUSTOMER_STATEMENT_SETTLEMENT:
    'financeDetail.purposeCustomerStatementSettlement',
  SUPPLIER_PREPAYMENT_REFUND: 'financeDetail.purposeSupplierPrepaymentRefund',
  SUPPLIER_OTHER_RECEIPT: 'financeDetail.purposeSupplierOtherReceipt',
  PURCHASE_RETURN_REFUND: 'financeDetail.purposePurchaseReturnRefund',
  STATEMENT_SETTLEMENT: 'financeDetail.purposeStatementSettlement',
  PURCHASE_PREPAYMENT: 'financeDetail.purposePurchasePrepayment',
  SUPPLIER_PAYMENT: 'financeDetail.purposeSupplierPayment',
}

function requestErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message.trim()
    ? error.message
    : fallback
}

function displayText(value: unknown) {
  const text = String(value ?? '').trim()
  return text || '-'
}

type FormatCellValue = ReturnType<
  typeof useModuleDisplaySupport
>['formatCellValue']

function formatAmount(
  formatCellValue: FormatCellValue,
  value: number | undefined,
) {
  return value == null ? '-' : formatCellValue(value, 'amount')
}

interface CashLedgerSummaryCardItem {
  key: string
  label: string
  displayValue: string
}

function buildSummaryItems(
  t: TFunction,
  summary: CashLedgerSummary | undefined,
  formatCellValue: FormatCellValue,
): CashLedgerSummaryCardItem[] {
  return [
    {
      key: 'openingBalance',
      label: t('financeDetail.openingBalance'),
      displayValue: formatAmount(formatCellValue, summary?.openingBalance),
    },
    {
      key: 'periodIncome',
      label: t('financeDetail.periodIncome'),
      displayValue: formatAmount(formatCellValue, summary?.periodIncome),
    },
    {
      key: 'periodExpense',
      label: t('financeDetail.periodExpense'),
      displayValue: formatAmount(formatCellValue, summary?.periodExpense),
    },
    {
      key: 'closingBalance',
      label: t('financeDetail.closingBalance'),
      displayValue: formatAmount(formatCellValue, summary?.closingBalance),
    },
  ]
}

function buildColumns(
  t: TFunction,
  formatCellValue: FormatCellValue,
): TableColumnsType<CashLedgerLine> {
  return [
    {
      title: t('financeDetail.colBusinessDate'),
      dataIndex: 'businessDate',
      width: 120,
      fixed: 'start',
      className: 'tabular-nums',
      render: (value) => formatCellValue(value, 'date'),
    },
    {
      title: t('financeDetail.colFlowType'),
      dataIndex: 'flowType',
      width: 120,
      render: (value: CashLedgerFlowType) => formatCashLedgerFlowType(t, value),
    },
    {
      title: t('financeDetail.colDocumentNo'),
      dataIndex: 'documentNo',
      width: 180,
      className: 'tabular-nums',
      ellipsis: true,
      // 单号只展示纯文本（列 ellipsis 负责省略并把全文写进 title）
      render: (value: string) => formatDocumentReferenceText(value) || '-',
    },
    {
      title: t('financeDetail.colCounterpartyType'),
      dataIndex: 'counterpartyType',
      width: 110,
      render: (value: unknown) => formatCounterpartyType(t, value, '-'),
    },
    {
      title: t('financeDetail.colCounterpartyName'),
      dataIndex: 'counterpartyName',
      width: 180,
      ellipsis: true,
      render: displayText,
    },
    {
      title: t('financeDetail.colPurpose'),
      dataIndex: 'purpose',
      width: 180,
      ellipsis: true,
      render: (value) =>
        PURPOSE_LABEL_KEYS[String(value)]
          ? t(PURPOSE_LABEL_KEYS[String(value)])
          : displayText(value),
    },
    {
      title: t('financeDetail.colIncome'),
      dataIndex: 'incomeAmount',
      width: 130,
      align: 'right',
      className: 'tabular-nums',
      render: (value) => formatAmount(formatCellValue, value),
    },
    {
      title: t('financeDetail.colExpense'),
      dataIndex: 'expenseAmount',
      width: 130,
      align: 'right',
      className: 'tabular-nums',
      render: (value) => formatAmount(formatCellValue, value),
    },
    {
      title: t('financeDetail.colRunningBalance'),
      dataIndex: 'runningBalance',
      width: 140,
      align: 'right',
      className: 'tabular-nums',
      render: (value) => formatAmount(formatCellValue, value),
    },
    {
      title: t('financeDetail.colOperator'),
      dataIndex: 'operatorName',
      width: 120,
      render: displayText,
    },
    {
      title: t('financeDetail.colRemark'),
      dataIndex: 'remark',
      width: 220,
      ellipsis: true,
      render: displayText,
    },
  ]
}

interface CashLedgerSelectOption {
  label: string
  value: string | number
}

interface CashLedgerWorkspaceModel {
  columns: TableColumnsType<CashLedgerLine>
  components: TableProps<CashLedgerLine>['components']
  counterpartyOptions: readonly CashLedgerSelectOption[]
  dispatch: Dispatch<CashLedgerAction>
  error: unknown
  exportPending: boolean
  formatCellValue: FormatCellValue
  isError: boolean
  isFetching: boolean
  onExport: () => void
  onRefresh: () => void
  optionsLoading: boolean
  pageSize: number
  queryEnabled: boolean
  rows: CashLedgerLine[]
  scrollX: number
  settlementCompanies: readonly CashLedgerSelectOption[]
  state: CashLedgerState
  summary?: CashLedgerSummary
  total: number
}

function resolveCashLedgerCounterpartyDomain(
  counterpartyType?: string,
): SmartSelectDomain | undefined {
  if (counterpartyType === '客户') return 'customer'
  if (counterpartyType === '供应商') return 'supplier'
  if (counterpartyType === '物流商') return 'carrier'
  return undefined
}

function CashLedgerWorkspace({ model }: { model: CashLedgerWorkspaceModel }) {
  const { t } = useTranslation()
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false)
  const companySmartSelect = useSmartSelect<CashLedgerSelectOption>({
    domain: 'settlementCompany',
    options: model.settlementCompanies,
  })
  const counterpartySmartSelect = useSmartSelect<CashLedgerSelectOption>({
    domain: resolveCashLedgerCounterpartyDomain(model.state.counterpartyType),
    options: model.counterpartyOptions,
  })
  // 表体高度由容器实测(与仓库其它表格同一套 hooks), 不再用视口减魔法数。
  const { shellRef, scrollY, shellStyle } = useTableBodyScrollY()
  const counterpartyTypeOptions = Object.keys(COUNTERPARTY_TYPE_LABELS).map(
    (value) => ({
      value,
      label: t(COUNTERPARTY_TYPE_LABELS[value]),
    }),
  )
  const flowTypeOptions = (
    Object.keys(FLOW_TYPE_LABEL_KEYS) as CashLedgerFlowType[]
  ).map((value) => ({ value, label: t(FLOW_TYPE_LABEL_KEYS[value]) }))
  const dateRangeValue: [Dayjs, Dayjs] | null =
    model.state.startDate && model.state.endDate
      ? [dayjs(model.state.startDate), dayjs(model.state.endDate)]
      : null

  return (
    <AppProPage
      className="cash-ledger-pro-page"
      description={t('finance.cashLedger.description')}
      title={t('finance.cashLedger.title')}
    >
      <div className="module-page-stack cash-ledger-page">
        <div className="module-grid-workspace">
          <section className="module-grid-filter-region">
            <div className="module-filter-top">
              <div className="module-filter-fields">
                <div className="module-filter-row">
                  <div className="module-filter-field">
                    <span className="module-filter-field-label">
                      {t('financeDetail.settlementCompany')}
                    </span>
                    <Select
                      aria-label={t('financeDetail.settlementCompany')}
                      aria-required="true"
                      value={model.state.settlementCompanyId}
                      options={companySmartSelect.options}
                      loading={model.optionsLoading}
                      showSearch={companySmartSelect.showSearch}
                      onSelect={companySmartSelect.onSelect}
                      onOpenChange={companySmartSelect.onOpenChange}
                      placeholder={t('financeDetail.selectSettlementCompany')}
                      onChange={(value) => {
                        model.dispatch({
                          type: 'settlement-company-changed',
                          value: value ? String(value) : undefined,
                        })
                      }}
                    />
                  </div>
                  <div className="module-filter-field module-filter-field-range">
                    <span className="module-filter-field-label">
                      {t('financeDetail.colBusinessDate')}
                    </span>
                    <DatePicker.RangePicker
                      aria-label={t('financeDetail.colBusinessDate')}
                      value={dateRangeValue}
                      format={FILTER_DATE_PICKER_FORMATS}
                      separator="–"
                      onChange={(dates) => {
                        model.dispatch({
                          type: 'date-range-changed',
                          startDate: dates?.[0]?.format('YYYY-MM-DD'),
                          endDate: dates?.[1]?.format('YYYY-MM-DD'),
                        })
                      }}
                    />
                  </div>
                  <div className="module-filter-field">
                    <span className="module-filter-field-label">
                      {t('financeDetail.keyword')}
                    </span>
                    <Input
                      aria-label={t('financeDetail.keyword')}
                      value={model.state.keywordInput}
                      allowClear
                      prefix={
                        <SearchOutlined className="module-filter-input-search-icon" />
                      }
                      placeholder={t('financeDetail.keywordPlaceholder')}
                      onChange={(event) => {
                        model.dispatch({
                          type: 'keyword-input-changed',
                          value: event.target.value,
                        })
                      }}
                      onPressEnter={(event) =>
                        model.dispatch({
                          type: 'keyword-committed',
                          value: event.currentTarget.value,
                        })
                      }
                    />
                  </div>
                </div>

                {advancedFiltersOpen ? (
                  <div
                    className="module-filter-row"
                    id="cash-ledger-advanced-filters"
                  >
                    <div className="module-filter-field">
                      <span className="module-filter-field-label">
                        {t('financeDetail.colCounterpartyType')}
                      </span>
                      <Select
                        aria-label={t('financeDetail.colCounterpartyType')}
                        value={model.state.counterpartyType}
                        options={counterpartyTypeOptions}
                        allowClear
                        placeholder={t('financeDetail.allCounterpartyTypes')}
                        onChange={(value) => {
                          model.dispatch({
                            type: 'counterparty-type-changed',
                            value,
                          })
                        }}
                      />
                    </div>
                    <div className="module-filter-field">
                      <span className="module-filter-field-label">
                        {t('financeDetail.counterparty')}
                      </span>
                      <Select
                        aria-label={t('financeDetail.counterparty')}
                        value={model.state.counterpartyId}
                        options={counterpartySmartSelect.options}
                        loading={model.optionsLoading}
                        disabled={!model.state.counterpartyType}
                        showSearch={counterpartySmartSelect.showSearch}
                        onSelect={counterpartySmartSelect.onSelect}
                        onOpenChange={counterpartySmartSelect.onOpenChange}
                        allowClear
                        placeholder={
                          model.state.counterpartyType
                            ? t('financeDetail.allCounterparties')
                            : t('financeDetail.selectTypeFirst')
                        }
                        onChange={(value) => {
                          model.dispatch({
                            type: 'counterparty-changed',
                            value: value ? String(value) : undefined,
                          })
                        }}
                      />
                    </div>
                    <div className="module-filter-field">
                      <span className="module-filter-field-label">
                        {t('financeDetail.colFlowType')}
                      </span>
                      <Select
                        aria-label={t('financeDetail.colFlowType')}
                        value={model.state.flowType}
                        options={flowTypeOptions}
                        allowClear
                        placeholder={t('financeDetail.allFlowTypes')}
                        onChange={(value) => {
                          model.dispatch({ type: 'flow-type-changed', value })
                        }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="module-filter-top-actions module-filter-top-actions--inline finance-filter-actions">
                <ModuleResetButton
                  onClick={() => {
                    model.dispatch({ type: 'reset-filters' })
                    setAdvancedFiltersOpen(false)
                  }}
                />
                <Button
                  color="primary"
                  variant="filled"
                  icon={<SearchOutlined />}
                  onClick={() =>
                    model.dispatch({
                      type: 'keyword-committed',
                      value: model.state.keywordInput,
                    })
                  }
                >
                  {t('common.search')}
                </Button>
                <Button
                  aria-controls="cash-ledger-advanced-filters"
                  aria-expanded={advancedFiltersOpen}
                  icon={<FilterOutlined />}
                  onClick={() => setAdvancedFiltersOpen((open) => !open)}
                >
                  {t('finance.filters.advanced')}
                  {advancedFiltersOpen ? <UpOutlined /> : <DownOutlined />}
                </Button>
                {/*
                 * 「导出 / 刷新」原在 `AppProPage extra` 的右上角孤立按钮带里，现并入筛选动作组。
                 * 禁用态的 antd 按钮不派发 mouse 事件，tooltip 需要 span 承接指针事件。
                 */}
                <Tooltip title={t('finance.cashLedger.exportFiltered')}>
                  <span>
                    <Button
                      icon={<DownloadOutlined />}
                      loading={model.exportPending}
                      disabled={
                        !model.queryEnabled ||
                        model.isFetching ||
                        model.exportPending
                      }
                      onClick={model.onExport}
                    >
                      {t('common.export')}
                    </Button>
                  </span>
                </Tooltip>
                <Tooltip title={t('common.refresh')}>
                  <span>
                    <Button
                      aria-label={t('finance.cashLedger.refreshAria')}
                      icon={<ReloadOutlined />}
                      loading={model.isFetching}
                      disabled={
                        !model.queryEnabled ||
                        model.exportPending ||
                        model.isFetching
                      }
                      onClick={model.onRefresh}
                    />
                  </span>
                </Tooltip>
              </div>
            </div>
          </section>

          {model.isError ? (
            <Alert
              type="error"
              showIcon
              title={t('financeDetail.loadFailed')}
              description={requestErrorMessage(
                model.error,
                t('financeDetail.retryLater'),
              )}
              action={
                <Button onClick={model.onRefresh}>{t('common.retry')}</Button>
              }
            />
          ) : null}

          {model.queryEnabled && !model.isError ? (
            <section className="finance-overview-summary">
              {buildSummaryItems(t, model.summary, model.formatCellValue).map(
                (item) => (
                  <Card
                    key={item.key}
                    size="small"
                    className="finance-overview-metric"
                  >
                    <Statistic
                      title={item.label}
                      value={item.displayValue}
                      loading={!model.summary && model.isFetching}
                      formatter={() => item.displayValue}
                      classNames={{ content: 'tabular-nums' }}
                    />
                  </Card>
                ),
              )}
            </section>
          ) : null}

          {/*
           * 表体滚动高度 = 容器实测出来的可用高度, 不再写
           * `calc(100vh - 410px - var(--app-tabbar-height))` —— 410 没有任何出处(它不是任何
           * 表头/工具栏/筛选行的高度之和), 筛选行展开/收起、摘要条是否出现都会让真实剩余高度
           * 变成另一个值, 视口公式必然差一截。
           *
           * 这里把该 section 显式变成 flex 列(与同一页族的 `.finance-overview-table` 一致),
           * 让 `.module-table-shell` 的 `flex: 1 1 auto` 真正拿到高度; 依赖视口公式时不需要这套
           * 布局, 现在换算高度就必须让容器有确定高度, ResizeObserver 才量得准。
           */}
          <section
            className="cash-ledger-table"
            style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}
          >
            <div
              ref={shellRef}
              className="module-table-shell"
              style={shellStyle}
            >
              <Table
                rowKey="key"
                size="small"
                bordered
                columns={model.columns}
                components={model.components}
                dataSource={model.rows}
                loading={model.queryEnabled && model.isFetching}
                scroll={{
                  x: model.scrollX,
                  y: scrollY,
                }}
                locale={{
                  emptyText: (
                    <EmptyState
                      type="no-data"
                      title={
                        model.queryEnabled
                          ? t('financeDetail.empty')
                          : t('financeDetail.selectSettlementCompany')
                      }
                    />
                  ),
                }}
                pagination={false}
              />
            </div>
          </section>

          <ModuleTablePagination
            total={model.total}
            currentPage={model.state.page}
            pageSize={model.pageSize}
            currentItemCount={model.rows.length}
            overviewItems={EMPTY_OVERVIEW_ITEMS}
            onPageChange={(nextPage, nextPageSize) => {
              model.dispatch({
                type: 'pagination-changed',
                page: nextPageSize === model.pageSize ? nextPage : 1,
                pageSize: nextPageSize,
              })
            }}
          />
        </div>
      </div>
    </AppProPage>
  )
}

export function CashLedgerView() {
  const { t } = useTranslation()
  const defaultPageSize = useDefaultPageSize()
  const [state, dispatch] = useReducer(
    cashLedgerReducer,
    defaultPageSize,
    createInitialLedgerState,
  )
  if (state.observedDefaultPageSize !== defaultPageSize) {
    dispatch({ type: 'default-page-size-changed', value: defaultPageSize })
  }
  const pageSize = state.pageSizeOverride ?? defaultPageSize
  const { formatCellValue } = useModuleDisplaySupport()
  const rawColumns = useMemo(
    () => buildColumns(t, formatCellValue),
    [t, formatCellValue],
  )
  const {
    columnSizes,
    handleColumnResizePreview,
    handleColumnResizeCommit,
    handleColumnResizeReset,
  } = useColumnSettingsSupport(
    'finance:cash-ledger',
    undefined,
    rawColumns.length,
  )
  const { columns: resizableColumns, components } =
    useColumnResizing<CashLedgerLine>({
      columns: rawColumns,
      columnSizes,
      onResizePreview: handleColumnResizePreview,
      onResizeCommit: handleColumnResizeCommit,
      onResizeReset: handleColumnResizeReset,
    })
  const tableScrollX = sumColumnWidths(
    resizableColumns.map((column) => column.width),
  )
  const {
    settlementCompanies,
    customers,
    suppliers,
    carriers,
    isLoading: optionsLoading,
  } = useMasterOptions({
    settlementCompanies: true,
    customers: state.counterpartyType === '客户',
    suppliers: state.counterpartyType === '供应商',
    carriers: state.counterpartyType === '物流商',
  })
  const queryEnabled = Boolean(state.settlementCompanyId)
  const counterpartyOptions = useMemo(() => {
    if (state.counterpartyType === '客户') {
      return customers.map(({ id, label }) => ({ value: id, label }))
    }
    if (state.counterpartyType === '供应商') {
      return suppliers.map(({ id, label }) => ({ value: id, label }))
    }
    if (state.counterpartyType === '物流商') {
      return carriers.flatMap(({ id, label }) =>
        id ? [{ value: id, label }] : [],
      )
    }
    return []
  }, [carriers, customers, state.counterpartyType, suppliers])
  const ledgerFilter = useMemo<CashLedgerFilter>(
    () => ({
      settlementCompanyId: state.settlementCompanyId || '',
      startDate: state.startDate,
      endDate: state.endDate,
      counterpartyType: state.counterpartyType,
      counterpartyId: state.counterpartyId,
      flowType: state.flowType,
      keyword: state.keyword,
    }),
    [
      state.counterpartyId,
      state.counterpartyType,
      state.endDate,
      state.flowType,
      state.keyword,
      state.settlementCompanyId,
      state.startDate,
    ],
  )
  const ledgerQueryParams = useMemo<CashLedgerQuery>(
    () => ({ ...ledgerFilter, page: state.page - 1, size: pageSize }),
    [ledgerFilter, pageSize, state.page],
  )
  const ledgerQuery = useQuery({
    queryKey: QUERY_KEYS.cashLedger(ledgerQueryParams),
    queryFn: ({ signal }) => getCashLedger(ledgerQueryParams, signal),
    enabled: queryEnabled,
    placeholderData: keepPreviousData,
  })
  const exportMutation = useMutation({
    mutationFn: exportCashLedger,
    onSuccess: () => message.success(t('financeDetail.exported')),
    onError: (error) =>
      message.error(
        requestErrorMessage(error, t('financeDetail.exportFailed')),
      ),
  })
  const visibleData = queryEnabled ? ledgerQuery.data : undefined

  const handleRefresh = async () => {
    const result = await ledgerQuery.refetch()
    if (result.isError) {
      message.error(
        requestErrorMessage(result.error, t('financeDetail.refreshFailed')),
      )
    }
  }

  return (
    <CashLedgerWorkspace
      model={{
        columns: resizableColumns,
        components,
        counterpartyOptions,
        dispatch,
        error: ledgerQuery.error,
        exportPending: exportMutation.isPending,
        formatCellValue,
        isError: ledgerQuery.isError,
        isFetching: ledgerQuery.isFetching,
        onExport: () => exportMutation.mutate(ledgerFilter),
        onRefresh: () => void handleRefresh(),
        optionsLoading,
        pageSize,
        queryEnabled,
        rows: visibleData?.page.content || [],
        scrollX: tableScrollX,
        settlementCompanies,
        state,
        summary: visibleData?.summary,
        total: visibleData?.page.totalElements || 0,
      }}
    />
  )
}
