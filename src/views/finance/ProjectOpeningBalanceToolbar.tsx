import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import {
  Button,
  Card,
  DatePicker,
  Input,
  Select,
  Statistic,
  Tooltip,
} from 'antd'
import type { Dayjs } from 'dayjs'
import { useTranslation } from 'react-i18next'
import type {
  ProjectOpeningBalanceStatus,
  ProjectOpeningBalanceSummary,
  ProjectOpeningBalanceType,
} from '@/api/finance/project-opening-balances'
import { ModuleResetButton } from '@/components/ModuleResetButton'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import { FILTER_DATE_PICKER_FORMATS } from '@/utils/formatters'

interface SelectOptionItem {
  label: string
  value: string
}

interface Props {
  canCreate: boolean
  projectSelectOptions: SelectOptionItem[]
  customerSelectOptions: SelectOptionItem[]
  settlementCompanies: Array<{ label: string; value: string | number }>
  projectsLoading: boolean
  customersLoading: boolean
  companiesLoading: boolean
  refreshLoading: boolean
  filterProjectId?: string
  filterCustomerId?: string
  filterCompanyId?: string
  filterBalanceType?: ProjectOpeningBalanceType
  filterStatus?: ProjectOpeningBalanceStatus
  cutoffRange: [Dayjs | null, Dayjs | null] | null
  keyword: string
  summary?: ProjectOpeningBalanceSummary
  onProjectChange: (value: string | undefined) => void
  onCustomerChange: (value: string | undefined) => void
  onCompanyChange: (value: string | undefined) => void
  onBalanceTypeChange: (value: ProjectOpeningBalanceType | undefined) => void
  onStatusChange: (value: ProjectOpeningBalanceStatus | undefined) => void
  onCutoffRangeChange: (value: [Dayjs | null, Dayjs | null] | null) => void
  onKeywordChange: (value: string) => void
  onCreate: () => void
  onRefresh: () => void
  onSearch: () => void
  onReset: () => void
}

/**
 * 项目期初余额的「筛选 + 指标」区。
 *
 * <p>「新建 / 刷新」原先挂在 `AppProPage extra` 上，是一段浮在页面右上角、与筛选区之间只靠
 * 一条 1px 线勉强关联的孤立按钮带。骨架 A 的规范是「筛选区（含动作）→ 指标条 → 表格」，
 * 因此四个动作（搜索 / 重置 / 刷新 / 新建）统一收进筛选行最右的动作组，
 * 主操作「新建」摆在整行最右端。</p>
 *
 * <p>筛选控件统一按全站 `.module-filter-top` / `.module-filter-row` / `.module-filter-field`
 * 4 列 104px 右对齐标签网格排版，避免各控件历史上各写一份硬宽度在窄屏上互相顶出滚动条。</p>
 */
export function ProjectOpeningBalanceToolbar({
  canCreate,
  projectSelectOptions,
  customerSelectOptions,
  settlementCompanies,
  projectsLoading,
  customersLoading,
  companiesLoading,
  refreshLoading,
  filterProjectId,
  filterCustomerId,
  filterCompanyId,
  filterBalanceType,
  filterStatus,
  cutoffRange,
  keyword,
  summary,
  onProjectChange,
  onCustomerChange,
  onCompanyChange,
  onBalanceTypeChange,
  onStatusChange,
  onCutoffRangeChange,
  onKeywordChange,
  onCreate,
  onRefresh,
  onSearch,
  onReset,
}: Props) {
  const { t } = useTranslation()
  const projectSmartSelect = useSmartSelect({
    domain: 'project',
    options: projectSelectOptions,
  })
  const customerSmartSelect = useSmartSelect({
    domain: 'customer',
    options: customerSelectOptions,
  })
  const companySmartSelect = useSmartSelect({
    domain: 'settlementCompany',
    options: settlementCompanies,
  })

  return (
    <>
      <section className="module-grid-filter-region">
        <div className="module-filter-top">
          <div className="module-filter-fields">
            <div className="module-filter-row">
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('openingBalance.project')}
                </span>
                <Select
                  allowClear
                  showSearch={projectSmartSelect.showSearch}
                  placeholder={t('openingBalance.filterProject')}
                  aria-label={t('openingBalance.filterProject')}
                  value={filterProjectId}
                  loading={projectsLoading}
                  options={projectSmartSelect.options}
                  onSelect={projectSmartSelect.onSelect}
                  onOpenChange={projectSmartSelect.onOpenChange}
                  onChange={(value) => onProjectChange(value || undefined)}
                />
              </div>
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('openingBalance.customer')}
                </span>
                <Select
                  allowClear
                  showSearch={customerSmartSelect.showSearch}
                  placeholder={t('openingBalance.filterCustomer')}
                  aria-label={t('openingBalance.filterCustomer')}
                  value={filterCustomerId}
                  loading={customersLoading}
                  options={customerSmartSelect.options}
                  onSelect={customerSmartSelect.onSelect}
                  onOpenChange={customerSmartSelect.onOpenChange}
                  onChange={(value) => onCustomerChange(value || undefined)}
                />
              </div>
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('openingBalance.settlementCompany')}
                </span>
                <Select
                  allowClear
                  showSearch={companySmartSelect.showSearch}
                  placeholder={t('openingBalance.settlementCompany')}
                  aria-label={t('openingBalance.settlementCompany')}
                  value={filterCompanyId}
                  loading={companiesLoading}
                  options={companySmartSelect.options}
                  onSelect={companySmartSelect.onSelect}
                  onOpenChange={companySmartSelect.onOpenChange}
                  onChange={(value) =>
                    onCompanyChange(value ? String(value) : undefined)
                  }
                />
              </div>
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('openingBalance.balanceType')}
                </span>
                <Select
                  allowClear
                  placeholder={t('openingBalance.balanceType')}
                  aria-label={t('openingBalance.balanceType')}
                  value={filterBalanceType}
                  options={[
                    {
                      label: t('openingBalance.typeReceivable'),
                      value: 'RECEIVABLE',
                    },
                    {
                      label: t('openingBalance.typeAdvance'),
                      value: 'ADVANCE',
                    },
                  ]}
                  onChange={(value) => onBalanceTypeChange(value)}
                />
              </div>
            </div>

            <div className="module-filter-row">
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('modules.columns.status')}
                </span>
                <Select
                  allowClear
                  placeholder={t('modules.columns.status')}
                  aria-label={t('modules.columns.status')}
                  value={filterStatus}
                  options={[
                    {
                      label: t('openingBalance.statusDraft'),
                      value: 'DRAFT',
                    },
                    {
                      label: t('openingBalance.statusConfirmed'),
                      value: 'CONFIRMED',
                    },
                  ]}
                  onChange={(value) => onStatusChange(value)}
                />
              </div>
              <div
                className="module-filter-field module-filter-field-range"
                style={{ gridColumn: 'span 2' }}
              >
                <span className="module-filter-field-label">
                  {t('openingBalance.cutoffDate')}
                </span>
                <DatePicker.RangePicker
                  aria-label={t('openingBalance.cutoffDate')}
                  format={FILTER_DATE_PICKER_FORMATS}
                  separator="–"
                  value={cutoffRange}
                  onChange={(dates) => onCutoffRangeChange(dates)}
                />
              </div>
              <div className="module-filter-field">
                <span className="module-filter-field-label">
                  {t('modules.filter.keyword')}
                </span>
                <Input
                  allowClear
                  prefix={
                    <SearchOutlined className="module-filter-input-search-icon" />
                  }
                  placeholder={t('openingBalance.keywordPlaceholder')}
                  aria-label={t('openingBalance.keywordPlaceholder')}
                  value={keyword}
                  onChange={(event) => onKeywordChange(event.target.value)}
                  onPressEnter={onSearch}
                />
              </div>
            </div>
          </div>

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
          </div>
        </div>
      </section>

      {/*
       * 5 张指标卡必须挂 `--five` 修饰类：默认的 `.finance-overview-summary` 是 4 列定值，
       * 第 5 张会被挤到第二行单独成行（孤儿换行）。
       */}
      <section className="finance-overview-summary finance-overview-summary--five">
        <Card size="small" className="finance-overview-metric">
          <Statistic
            title={t('openingBalance.summaryReceivable')}
            value={summary?.openingReceivableAmount ?? 0}
            loading={!summary && refreshLoading}
            precision={2}
            prefix="¥"
            classNames={{ content: 'tabular-nums' }}
          />
        </Card>
        <Card size="small" className="finance-overview-metric">
          <Statistic
            title={t('openingBalance.summarySettled')}
            value={summary?.openingSettledAmount ?? 0}
            loading={!summary && refreshLoading}
            precision={2}
            prefix="¥"
            classNames={{ content: 'tabular-nums' }}
          />
        </Card>
        <Card size="small" className="finance-overview-metric">
          <Statistic
            title={t('openingBalance.summaryRemaining')}
            value={summary?.openingRemainingAmount ?? 0}
            loading={!summary && refreshLoading}
            precision={2}
            prefix="¥"
            classNames={{ content: 'tabular-nums' }}
          />
        </Card>
        <Card size="small" className="finance-overview-metric">
          <Statistic
            title={t('openingBalance.summaryAdvance')}
            value={summary?.openingAdvanceAmount ?? 0}
            loading={!summary && refreshLoading}
            precision={2}
            prefix="¥"
            classNames={{ content: 'tabular-nums' }}
          />
        </Card>
        <Card size="small" className="finance-overview-metric">
          <Statistic
            title={t('openingBalance.summaryNetBalance')}
            value={summary?.openingNetBalance ?? 0}
            loading={!summary && refreshLoading}
            precision={2}
            prefix="¥"
            classNames={{ content: 'tabular-nums' }}
          />
        </Card>
      </section>

      {/* 独立命令条承载主操作「新建」与右侧刷新工具，避免把新建塞进筛选右栏挤压截止日期 RangePicker。 */}
      <div className="module-grid-command-region">
        <div className="module-table-toolbar">
          <div className="module-table-actions">
            {canCreate ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
                {t('openingBalance.createButton')}
              </Button>
            ) : null}
          </div>
          <div className="module-table-utilities">
            {/* 禁用态的 antd 按钮不派发 mouse 事件，tooltip 需要 span 承接指针事件 */}
            <Tooltip title={t('common.refresh')}>
              <span>
                <Button
                  aria-label={t('common.refresh')}
                  icon={<ReloadOutlined />}
                  loading={refreshLoading}
                  onClick={onRefresh}
                />
              </span>
            </Tooltip>
          </div>
        </div>
      </div>
    </>
  )
}
