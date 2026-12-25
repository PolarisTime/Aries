import { ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, DatePicker, Input, Select, Tooltip } from 'antd'
import type { Dayjs } from 'dayjs'
import dayjs from 'dayjs'
import { useTranslation } from 'react-i18next'
import { ModuleResetButton } from '@/components/ModuleResetButton'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import { FILTER_DATE_PICKER_FORMATS } from '@/utils/formatters'

export interface SelectOption {
  value: string
  label: string
}

interface BalancesFiltersProps {
  keywordInput: string
  onKeywordInputChange: (value: string) => void
  onKeywordCommit: (value: string) => void
  warehouseId?: string
  warehouseOptions: SelectOption[]
  warehousesLoading: boolean
  onWarehouseChange: (value?: string) => void
  onReset: () => void
  onRefresh: () => void
  refreshing: boolean
}

export function InventoryBalancesFilters({
  keywordInput,
  onKeywordInputChange,
  onKeywordCommit,
  warehouseId,
  warehouseOptions,
  warehousesLoading,
  onWarehouseChange,
  onReset,
  onRefresh,
  refreshing,
}: BalancesFiltersProps) {
  const { t } = useTranslation()
  const warehouseSelect = useSmartSelect({
    domain: 'warehouse',
    options: warehouseOptions,
  })

  return (
    <section className="module-grid-filter-region">
      <div className="module-filter-top">
        <div className="module-filter-fields">
          <div className="module-filter-row">
            <div className="module-filter-field">
              <span className="module-filter-field-label">
                {t('inventory.filters.keyword')}
              </span>
              <Input
                aria-label={t('inventory.filters.keyword')}
                value={keywordInput}
                allowClear
                prefix={
                  <SearchOutlined className="module-filter-input-search-icon" />
                }
                placeholder={t('inventory.filters.balanceKeywordPlaceholder')}
                onChange={(event) => onKeywordInputChange(event.target.value)}
                onPressEnter={(event) =>
                  onKeywordCommit(event.currentTarget.value)
                }
              />
            </div>
            <div className="module-filter-field">
              <span className="module-filter-field-label">
                {t('inventory.filters.warehouse')}
              </span>
              <Select
                aria-label={t('inventory.filters.warehouse')}
                value={warehouseId}
                options={warehouseSelect.options}
                loading={warehousesLoading}
                showSearch={warehouseSelect.showSearch}
                onSelect={warehouseSelect.onSelect}
                onOpenChange={warehouseSelect.onOpenChange}
                allowClear
                placeholder={t('inventory.filters.warehousePlaceholder')}
                onChange={(value) =>
                  onWarehouseChange(value ? String(value) : undefined)
                }
              />
            </div>
          </div>
        </div>
        <FilterActions
          onReset={onReset}
          onSearch={() => onKeywordCommit(keywordInput)}
          onRefresh={onRefresh}
          refreshing={refreshing}
        />
      </div>
    </section>
  )
}

interface TransactionsFiltersProps {
  keywordInput: string
  onKeywordInputChange: (value: string) => void
  onKeywordCommit: (value: string) => void
  warehouseId?: string
  warehouseOptions: SelectOption[]
  warehousesLoading: boolean
  onWarehouseChange: (value?: string) => void
  transactionType?: string
  transactionTypeOptions: SelectOption[]
  onTransactionTypeChange: (value?: string) => void
  startDate?: string
  endDate?: string
  onDateRangeChange: (start?: string, end?: string) => void
  onReset: () => void
  onRefresh: () => void
  refreshing: boolean
}

export function InventoryTransactionsFilters({
  keywordInput,
  onKeywordInputChange,
  onKeywordCommit,
  warehouseId,
  warehouseOptions,
  warehousesLoading,
  onWarehouseChange,
  transactionType,
  transactionTypeOptions,
  onTransactionTypeChange,
  startDate,
  endDate,
  onDateRangeChange,
  onReset,
  onRefresh,
  refreshing,
}: TransactionsFiltersProps) {
  const { t } = useTranslation()
  const warehouseSelect = useSmartSelect({
    domain: 'warehouse',
    options: warehouseOptions,
  })
  const dateRangeValue: [Dayjs, Dayjs] | null =
    startDate && endDate ? [dayjs(startDate), dayjs(endDate)] : null

  return (
    <section className="module-grid-filter-region">
      <div className="module-filter-top">
        <div className="module-filter-fields">
          <div className="module-filter-row">
            <div className="module-filter-field">
              <span className="module-filter-field-label">
                {t('inventory.filters.keyword')}
              </span>
              <Input
                aria-label={t('inventory.filters.keyword')}
                value={keywordInput}
                allowClear
                prefix={
                  <SearchOutlined className="module-filter-input-search-icon" />
                }
                placeholder={t(
                  'inventory.filters.transactionKeywordPlaceholder',
                )}
                onChange={(event) => onKeywordInputChange(event.target.value)}
                onPressEnter={(event) =>
                  onKeywordCommit(event.currentTarget.value)
                }
              />
            </div>
            <div className="module-filter-field">
              <span className="module-filter-field-label">
                {t('inventory.filters.warehouse')}
              </span>
              <Select
                aria-label={t('inventory.filters.warehouse')}
                value={warehouseId}
                options={warehouseSelect.options}
                loading={warehousesLoading}
                showSearch={warehouseSelect.showSearch}
                onSelect={warehouseSelect.onSelect}
                onOpenChange={warehouseSelect.onOpenChange}
                allowClear
                placeholder={t('inventory.filters.warehousePlaceholder')}
                onChange={(value) =>
                  onWarehouseChange(value ? String(value) : undefined)
                }
              />
            </div>
            <div className="module-filter-field">
              <span className="module-filter-field-label">
                {t('inventory.filters.transactionType')}
              </span>
              <Select
                aria-label={t('inventory.filters.transactionType')}
                value={transactionType}
                options={transactionTypeOptions}
                allowClear
                placeholder={t('inventory.filters.transactionTypePlaceholder')}
                onChange={(value) => onTransactionTypeChange(value)}
              />
            </div>
            <div className="module-filter-field module-filter-field-range">
              <span className="module-filter-field-label">
                {t('inventory.filters.occurredAt')}
              </span>
              <DatePicker.RangePicker
                aria-label={t('inventory.filters.occurredAt')}
                value={dateRangeValue}
                format={FILTER_DATE_PICKER_FORMATS}
                separator="–"
                onChange={(dates) =>
                  onDateRangeChange(
                    dates?.[0]?.format('YYYY-MM-DD'),
                    dates?.[1]?.format('YYYY-MM-DD'),
                  )
                }
              />
            </div>
          </div>
        </div>
        <FilterActions
          onReset={onReset}
          onSearch={() => onKeywordCommit(keywordInput)}
          onRefresh={onRefresh}
          refreshing={refreshing}
        />
      </div>
    </section>
  )
}

function FilterActions({
  onReset,
  onSearch,
  onRefresh,
  refreshing,
}: {
  onReset: () => void
  onSearch: () => void
  onRefresh: () => void
  refreshing: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="module-filter-top-actions module-filter-top-actions--inline finance-filter-actions">
      <ModuleResetButton onClick={onReset} />
      <Button
        color="primary"
        variant="filled"
        icon={<SearchOutlined />}
        onClick={onSearch}
      >
        {t('common.search')}
      </Button>
      <Tooltip title={t('common.refresh')}>
        <span>
          <Button
            aria-label={t('inventory.refreshAria')}
            icon={<ReloadOutlined />}
            loading={refreshing}
            disabled={refreshing}
            onClick={onRefresh}
          />
        </span>
      </Tooltip>
    </div>
  )
}
