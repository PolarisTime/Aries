import {
  DownloadOutlined,
  DownOutlined,
  ReloadOutlined,
  SearchOutlined,
  UpOutlined,
} from '@ant-design/icons'
import { Button, DatePicker, Input, Segmented, Select } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OperationLogFilters as OperationLogFilterValues } from '@/api/system/operation-logs'
import {
  operationLogModuleOptions,
  resolveOperationLogActionOptions,
} from '@/config/business-pages/system/operation-log-options'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import {
  draftFromFilters,
  filtersFromDraft,
  type OperationLogFilterDraft,
} from './operation-log-view-model'

export type QuickFilterKey = 'all' | 'failed' | 'today' | 'mine'

type Props = {
  value: OperationLogFilterValues
  quick: QuickFilterKey
  loading?: boolean
  refreshing?: boolean
  exporting?: boolean
  /** 快捷筛选会「带上当前草稿」一起提交，避免用户刚敲的关键词被切档丢掉。 */
  onQuickChange: (quick: QuickFilterKey, base: OperationLogFilterValues) => void
  onSubmit: (next: OperationLogFilterValues) => void
  onReset: () => void
  onRefresh: () => void
  onExport: () => void
}

/**
 * 筛选条：默认只占 1 行（快捷筛选 + 关键词/日期 + 查询/重置/导出/刷新），
 * 「展开筛选」后追加 4 列等宽的高级条件。
 *
 * <p>文本输入与日期走**草稿态**：只有回车或点「查询」才提交到父组件（即不提交就不发请求）。</p>
 */
export function OperationLogFilters({
  value,
  quick,
  loading,
  refreshing,
  exporting,
  onQuickChange,
  onSubmit,
  onReset,
  onRefresh,
  onExport,
}: Props) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState<OperationLogFilterDraft>(() =>
    draftFromFilters(value),
  )

  /* 外部改了已提交条件（重置 / 快捷筛选 / 点趋势柱子）时回填草稿，避免输入框显示旧值。 */
  useEffect(() => {
    setDraft(draftFromFilters(value))
  }, [value])

  const patchDraft = (patch: Partial<OperationLogFilterDraft>) => {
    setDraft((current) => ({ ...current, ...patch }))
  }

  const submit = () => {
    onSubmit(filtersFromDraft(draft))
  }

  const actionOptions = resolveOperationLogActionOptions({
    moduleName: draft.moduleName,
  })
  const dateRange: [dayjs.Dayjs, dayjs.Dayjs] | null =
    draft.startTime && draft.endTime
      ? [dayjs(draft.startTime), dayjs(draft.endTime)]
      : null

  return (
    <>
      <div className="surface-toolbar oplog-filter-bar">
        <div className="surface-toolbar__main oplog-filter-main">
          <Segmented<QuickFilterKey>
            className="oplog-quick-filter"
            options={[
              { label: t('modules.pages.operationLog.quickAll'), value: 'all' },
              {
                label: t('modules.pages.operationLog.quickFailed'),
                value: 'failed',
              },
              {
                label: t('modules.pages.operationLog.quickToday'),
                value: 'today',
              },
              {
                label: t('modules.pages.operationLog.quickMine'),
                value: 'mine',
              },
            ]}
            value={quick}
            onChange={(next) => onQuickChange(next, filtersFromDraft(draft))}
          />
          <Input
            allowClear
            aria-label={t('modules.pages.operationLog.keyword')}
            className="oplog-filter-keyword"
            placeholder={t(
              'modules.pages.operationLog.operationLogPlaceholder',
            )}
            prefix={<SearchOutlined />}
            value={draft.keyword}
            onChange={(event) => patchDraft({ keyword: event.target.value })}
            onPressEnter={submit}
          />
          <DatePicker.RangePicker
            allowClear
            aria-label={t('modules.pages.operationLog.operationTime')}
            className="oplog-filter-date"
            value={dateRange}
            onChange={(range) =>
              patchDraft({
                startTime: range?.[0]?.format('YYYY-MM-DD'),
                endTime: range?.[1]?.format('YYYY-MM-DD'),
              })
            }
          />
          <Button
            aria-expanded={expanded}
            className="oplog-filter-toggle"
            icon={expanded ? <UpOutlined /> : <DownOutlined />}
            iconPlacement="end"
            type="text"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded
              ? t('modules.pages.operationLog.collapseFilters')
              : t('modules.pages.operationLog.advancedFilters')}
          </Button>
        </div>

        <div className="surface-toolbar__actions oplog-filter-actions">
          <Button
            icon={<SearchOutlined />}
            loading={loading}
            type="primary"
            onClick={submit}
          >
            {t('common.search')}
          </Button>
          <Button onClick={onReset}>{t('common.reset')}</Button>
          <Button
            icon={<DownloadOutlined />}
            loading={exporting}
            onClick={onExport}
          >
            {t('modules.pages.operationLog.exportCsv')}
          </Button>
          <Button
            icon={<ReloadOutlined />}
            loading={refreshing}
            onClick={onRefresh}
          >
            {t('common.refresh')}
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="oplog-advanced-filters">
          <Input
            allowClear
            aria-label={t('modules.pages.operationLog.operatorFilter')}
            className="oplog-advanced-field"
            placeholder={t('modules.pages.operationLog.operatorFilter')}
            value={draft.operatorName}
            onChange={(event) =>
              patchDraft({ operatorName: event.target.value })
            }
            onPressEnter={submit}
          />
          <Input
            allowClear
            aria-label={t('modules.pages.operationLog.businessNoFilter')}
            className="oplog-advanced-field"
            placeholder={t('modules.pages.operationLog.businessNoFilter')}
            value={draft.businessNo}
            onChange={(event) => patchDraft({ businessNo: event.target.value })}
            onPressEnter={submit}
          />
          <Select
            allowClear
            aria-label={t('modules.pages.operationLog.module')}
            className="oplog-advanced-field"
            options={operationLogModuleOptions}
            placeholder={t('modules.pages.operationLog.module')}
            showSearch={{ optionFilterProp: 'label' }}
            value={draft.moduleName}
            onChange={(moduleName?: string) =>
              patchDraft({ moduleName, actionType: undefined })
            }
          />
          <Select
            allowClear
            aria-label={t('modules.pages.operationLog.action')}
            className="oplog-advanced-field"
            options={actionOptions}
            placeholder={t('modules.pages.operationLog.action')}
            value={draft.actionType}
            onChange={(actionType?: string) => patchDraft({ actionType })}
          />
          <Select
            allowClear
            aria-label={t('modules.pages.operationLog.result')}
            className="oplog-advanced-field"
            options={[
              {
                label: t('modules.pages.operationLog.success'),
                value: DOCUMENT_STATUS.SUCCESS,
              },
              {
                label: t('modules.pages.operationLog.failed'),
                value: DOCUMENT_STATUS.FAILED,
              },
            ]}
            placeholder={t('modules.pages.operationLog.result')}
            value={draft.resultStatus}
            onChange={(resultStatus?: string) => patchDraft({ resultStatus })}
          />
          <Select
            allowClear
            aria-label={t('modules.pages.operationLog.categoryFilter')}
            className="oplog-advanced-field"
            options={[
              {
                label: t('modules.pages.operationLog.categoryBusiness'),
                value: 'BUSINESS',
              },
              {
                label: t('modules.pages.operationLog.categorySession'),
                value: 'SESSION',
              },
              {
                label: t('modules.pages.operationLog.categorySystem'),
                value: 'SYSTEM',
              },
            ]}
            placeholder={t('modules.pages.operationLog.categoryFilter')}
            value={draft.category}
            onChange={(category?: string) => patchDraft({ category })}
          />
        </div>
      ) : null}
    </>
  )
}
