import {
  DownOutlined,
  FilterOutlined,
  ReloadOutlined,
  SearchOutlined,
  UpOutlined,
} from '@ant-design/icons'
import {
  Button,
  DatePicker,
  Flex,
  Input,
  Segmented,
  Select,
  Tooltip,
} from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ModuleResetButton } from '@/components/ModuleResetButton'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import { FILTER_DATE_PICKER_FORMATS } from '@/utils/formatters'
import {
  buildDirectionOptions,
  buildPayableCounterpartyOptions,
  type FinanceOverviewDispatch,
  type FinanceOverviewState,
} from './finance-overview-state'

/**
 * 主筛选行 + 高级筛选行；高级区展开状态为组件内部 UI 状态。
 *
 * <p>「刷新」由 `AppProPage extra` 的右上角浮动按钮搬进本行右侧的动作组：
 * 骨架 A 页面顶部不允许再有一条孤立按钮带，刷新属于「筛完就看结果」的同一组动作。</p>
 */
export function FinanceOverviewFilters({
  dispatch,
  onRefresh,
  optionsLoading,
  refreshDisabled,
  refreshLoading,
  settlementCompanies,
  settlementCompanyId,
  state,
}: {
  dispatch: FinanceOverviewDispatch
  onRefresh: () => void
  optionsLoading: boolean
  refreshDisabled: boolean
  refreshLoading: boolean
  settlementCompanies: { label: string; value: string | number }[]
  settlementCompanyId?: string
  state: FinanceOverviewState
}) {
  const { t } = useTranslation()
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false)
  const hasAdvancedFilters = state.direction === 'PAYABLE'
  const showAdvancedRow = hasAdvancedFilters && advancedFiltersOpen
  const directionOptions = buildDirectionOptions(t)
  const payableCounterpartyOptions = buildPayableCounterpartyOptions(t)
  const companySmartSelect = useSmartSelect({
    domain: 'settlementCompany',
    options: settlementCompanies,
  })

  const commitKeyword = (value: string): void => {
    const normalized = value.trim()
    dispatch({
      type: 'update',
      values: {
        keywordInput: value,
        keyword: normalized || undefined,
        page: 1,
      },
    })
  }

  return (
    <section className="module-grid-filter-region finance-overview-toolbar">
      <div className="module-filter-top">
        <div className="module-filter-fields">
          <Flex wrap="wrap" align="center" gap={16}>
            <div className="module-filter-field" style={{ flex: '0 0 auto' }}>
              <span className="module-filter-field-label">
                {t('financeDetail.direction')}
              </span>
              <Segmented
                aria-label={t('financeDetail.direction')}
                value={state.direction}
                options={directionOptions}
                onChange={(value) => {
                  if (value !== 'PAYABLE') {
                    setAdvancedFiltersOpen(false)
                  }
                  dispatch({
                    type: 'update',
                    values: {
                      direction: value,
                      counterpartyType: undefined,
                      page: 1,
                    },
                  })
                }}
              />
            </div>
            <div className="module-filter-field" style={{ flex: '1 1 180px' }}>
              <span className="module-filter-field-label">
                {t('financeDetail.settlementCompany')}
              </span>
              <Select
                aria-label={t('financeDetail.settlementCompany')}
                aria-required="true"
                value={settlementCompanyId}
                options={companySmartSelect.options}
                loading={optionsLoading}
                showSearch={companySmartSelect.showSearch}
                onSelect={companySmartSelect.onSelect}
                onOpenChange={companySmartSelect.onOpenChange}
                placeholder={t('financeDetail.selectSettlementCompany')}
                onChange={(value) => {
                  dispatch({
                    type: 'update',
                    values: {
                      settlementCompanyId: value ? String(value) : undefined,
                      page: 1,
                    },
                  })
                }}
              />
            </div>
            <div className="module-filter-field" style={{ flex: '1 1 180px' }}>
              <span className="module-filter-field-label">
                {t('financeDetail.counterparty')}
              </span>
              <Input
                aria-label={t('financeDetail.counterparty')}
                value={state.keywordInput}
                allowClear
                prefix={
                  <SearchOutlined className="module-filter-input-search-icon" />
                }
                placeholder={t('financeDetail.counterpartyPlaceholder')}
                onChange={(event) => {
                  const value = event.target.value
                  if (!value) {
                    commitKeyword('')
                    return
                  }
                  dispatch({ type: 'update', values: { keywordInput: value } })
                }}
                onBlur={(event) => commitKeyword(event.target.value)}
                onPressEnter={(event) =>
                  commitKeyword(event.currentTarget.value)
                }
              />
            </div>
            <div className="module-filter-field" style={{ flex: '0 1 190px' }}>
              <span className="module-filter-field-label">
                {t('financeDetail.dueDate')}
              </span>
              <DatePicker
                aria-label={t('financeDetail.dueDate')}
                value={dayjs(state.asOfDate)}
                allowClear={false}
                format={FILTER_DATE_PICKER_FORMATS}
                onChange={(value) => {
                  if (value) {
                    dispatch({
                      type: 'update',
                      values: {
                        asOfDate: value.format('YYYY-MM-DD'),
                        page: 1,
                      },
                    })
                  }
                }}
              />
            </div>
            <div className="module-filter-field" style={{ flex: '0 0 auto' }}>
              <span className="module-filter-field-label">
                {t('financeDetail.balanceRange')}
              </span>
              <Segmented
                aria-label={t('financeDetail.balanceRange')}
                value={state.onlyOpen ? 'open' : 'all'}
                options={[
                  { label: t('financeDetail.all'), value: 'all' },
                  { label: t('financeDetail.hasBalance'), value: 'open' },
                ]}
                onChange={(value) => {
                  dispatch({
                    type: 'update',
                    values: { onlyOpen: value === 'open', page: 1 },
                  })
                }}
              />
            </div>
          </Flex>

          {showAdvancedRow ? (
            <div
              className="module-filter-row"
              id="finance-overview-advanced-filters"
            >
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('financeDetail.counterpartyTypeShort')}
                </span>
                <Select
                  aria-label={t('financeDetail.counterpartyTypeShort')}
                  value={state.counterpartyType || ''}
                  options={payableCounterpartyOptions}
                  onChange={(value) => {
                    dispatch({
                      type: 'update',
                      values: {
                        counterpartyType: value || undefined,
                        page: 1,
                      },
                    })
                  }}
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="module-filter-top-actions module-filter-top-actions--inline finance-filter-actions">
          <ModuleResetButton
            onClick={() => {
              setAdvancedFiltersOpen(false)
              dispatch({ type: 'reset-filters' })
            }}
          />
          {hasAdvancedFilters ? (
            <Button
              aria-controls="finance-overview-advanced-filters"
              aria-expanded={advancedFiltersOpen}
              icon={<FilterOutlined />}
              onClick={() => setAdvancedFiltersOpen((open) => !open)}
            >
              {t('finance.filters.advanced')}
              {advancedFiltersOpen ? <UpOutlined /> : <DownOutlined />}
            </Button>
          ) : null}
          {/* 禁用态的 antd 按钮不派发 mouse 事件，tooltip 需要 span 承接指针事件 */}
          <Tooltip title={t('common.refresh')}>
            <span>
              <Button
                aria-label={t('finance.overview.refreshAria')}
                icon={<ReloadOutlined />}
                loading={refreshLoading}
                disabled={refreshDisabled}
                onClick={onRefresh}
              />
            </span>
          </Tooltip>
        </div>
      </div>
    </section>
  )
}
