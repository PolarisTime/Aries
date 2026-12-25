import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Flex, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fetchOperationLogSummary,
  fetchOperationLogs,
  type OperationLogFilters,
  type OperationLogRecord,
} from '@/api/system/operation-logs'
import { AppProPage } from '@/components/AppProPage'
import { StatusTag } from '@/components/StatusTag'
import { useAuthStore } from '@/stores/authStore'
import type { ModuleStatusMeta } from '@/types/module-page'
import { message } from '@/utils/antd-app'
import { OperationLogDetailDrawer } from './operation-log-detail-drawer'
import {
  OperationLogFilters as FilterBar,
  type QuickFilterKey,
} from './operation-log-filters'
import { OperationLogSummaryBar } from './operation-log-summary'
import {
  applyQuickFilter,
  buildCsv,
  categoryOf,
  failureSummary,
  formatDuration,
  isFailure,
  relativeTimeParts,
} from './operation-log-view-model'
import './operation-log-page.css'

const DEFAULT_PAGE_SIZE = 30

/**
 * 操作日志页（骨架 B）：单块白卡 = 顶部筛选条 → 概览带 → 日志表，详情走抽屉。
 *
 * <p>与上一版相比的关键变化：</p>
 * <ul>
 *   <li>去掉与面包屑重复的可见 h4 大标题，只保留 `AppProPage` 的无障碍 h1；</li>
 *   <li>筛选条默认 1 行、文本输入走草稿态（仅回车/点「查询」才发请求，不再每敲一键打两个请求）；</li>
 *   <li>概览带收敛成等高横向条；</li>
 *   <li>去掉右侧固定的「详情」列：整行可点，行上有轻提示，键盘 Enter/Space 同样可开。</li>
 * </ul>
 */
export function OperationLogPage() {
  const { t } = useTranslation()
  const loginName = useAuthStore((state) => state.user?.loginName)
  const [filters, setFilters] = useState<OperationLogFilters>({})
  const [quick, setQuick] = useState<QuickFilterKey>('all')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(DEFAULT_PAGE_SIZE)
  const [detail, setDetail] = useState<OperationLogRecord | null>(null)
  const [exporting, setExporting] = useState(false)
  /*
   * 草稿态下「查询」可能提交出与当前完全相同的条件（例如用户只是想刷新一次），
   * 光靠 filters 变化不会让 react-query 重新取数，因此用一个自增 token 进 queryKey，
   * 保证「点一次查询 = 恰好一次请求」，而不是旧条件先打一次、新条件再打一次。
   */
  const [reloadToken, setReloadToken] = useState(0)
  const today = dayjs().format('YYYY-MM-DD')

  const logsQuery = useQuery({
    queryKey: ['operation-logs', 'page', filters, page, size, reloadToken],
    queryFn: ({ signal }) =>
      fetchOperationLogs(
        { ...filters, page, size, sortBy: 'operationTime', direction: 'desc' },
        signal,
      ),
    staleTime: 0,
  })

  const summaryQuery = useQuery({
    queryKey: ['operation-logs', 'summary', filters, reloadToken],
    queryFn: ({ signal }) => fetchOperationLogSummary(filters, signal),
    staleTime: 0,
  })

  /** 提交一组**已确认**的筛选条件（草稿由筛选条内部持有）。 */
  const applyFilters = (next: OperationLogFilters) => {
    setFilters(next)
    setPage(0)
    setReloadToken((token) => token + 1)
  }

  const quickChange = (next: QuickFilterKey, base: OperationLogFilters) => {
    setQuick(next)
    applyFilters(applyQuickFilter(next, base, { today, loginName }))
  }

  const reset = () => {
    setQuick('all')
    applyFilters({})
  }

  /** 导出「当前筛选」的全部结果（分页拉取，最多 2000 条，避免一次拉爆）。 */
  const exportCsv = async () => {
    setExporting(true)
    try {
      const rows: OperationLogRecord[] = []
      const pageSize = 200
      for (let nextPage = 0; nextPage < 10; nextPage += 1) {
        const result = await fetchOperationLogs({
          ...filters,
          page: nextPage,
          size: pageSize,
          sortBy: 'operationTime',
          direction: 'desc',
        })
        rows.push(...result.content)
        if (!result.hasMore) break
      }
      if (!rows.length) {
        message.info(t('modules.pages.operationLog.exportEmpty'))
        return
      }
      const blob = new Blob([buildCsv(rows)], {
        type: 'text/csv;charset=utf-8',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `operation-logs-${today}.csv`
      link.click()
      URL.revokeObjectURL(url)
      message.success(
        t('modules.pages.operationLog.exportDone', { count: rows.length }),
      )
    } finally {
      setExporting(false)
    }
  }

  /*
   * 「相对时间」需要一个"现在"的时间点。以 dataUpdatedAt 作为依赖是为了在每次重新取数后重算,
   * 但 Date.now() 本身变化不会被 useState/useMemo 感知 —— 因此把依赖真正读进来(取 max 无副作用:
   * dataUpdatedAt 永远 <= 当前时间), 既保持原意, 也满足 useExhaustiveDependencies。
   */
  const now = useMemo(
    () => new Date(Math.max(Date.now(), logsQuery.dataUpdatedAt || 0)),
    [logsQuery.dataUpdatedAt],
  )

  const resultStatusMap = useMemo<Record<string, ModuleStatusMeta>>(
    () => ({
      SUCCESS: {
        text: t('modules.pages.operationLog.success'),
        color: 'success',
      },
      FAILED: {
        text: t('modules.pages.operationLog.failed'),
        color: 'error',
      },
    }),
    [t],
  )

  const columns: ColumnsType<OperationLogRecord> = [
    {
      title: t('modules.pages.operationLog.operationTime'),
      dataIndex: 'operationTime',
      width: 170,
      fixed: 'left',
      className: 'tabular-nums',
      render: (_value, record) => {
        const relative = relativeTimeParts(record.operationTime, now)
        return (
          <Tooltip title={record.operationTime?.replace('T', ' ')}>
            <Flex vertical gap={0}>
              <Typography.Text>
                {relative
                  ? Math.abs(relative.value) < 5 && relative.unit === 'second'
                    ? t('common.relativeTime.justNow')
                    : t(`common.relativeTime.${relative.unit}`, {
                        count: Math.abs(relative.value),
                      })
                  : record.operationTime?.slice(0, 19).replace('T', ' ')}
              </Typography.Text>
              <Typography.Text type="secondary" className="oplog-time-abs">
                {record.operationTime?.slice(11, 19)}
              </Typography.Text>
            </Flex>
          </Tooltip>
        )
      },
    },
    {
      title: t('modules.pages.operationLog.operator'),
      dataIndex: 'operatorName',
      width: 140,
      render: (_value, record) => (
        <Flex vertical gap={0}>
          <Typography.Text>{record.operatorName || '-'}</Typography.Text>
          {record.loginName && record.loginName !== record.operatorName ? (
            <Typography.Text type="secondary" className="oplog-time-abs">
              {record.loginName}
            </Typography.Text>
          ) : null}
        </Flex>
      ),
    },
    {
      title: t('modules.pages.operationLog.module'),
      dataIndex: 'moduleName',
      width: 150,
      ellipsis: true,
      render: (_value, record) => (
        <Flex align="center" gap={4}>
          <Tag className="oplog-category-tag">
            {t(
              `modules.pages.operationLog.category${
                categoryOf(record) === 'SESSION'
                  ? 'Session'
                  : categoryOf(record) === 'SYSTEM'
                    ? 'System'
                    : 'Business'
              }`,
            )}
          </Tag>
          <Typography.Text ellipsis>{record.moduleName}</Typography.Text>
        </Flex>
      ),
    },
    {
      title: t('modules.pages.operationLog.action'),
      dataIndex: 'actionType',
      width: 90,
    },
    {
      title: t('modules.pages.operationLog.businessNo'),
      dataIndex: 'businessNo',
      width: 160,
      className: 'tabular-nums',
      ellipsis: true,
      render: (value?: string) => value || '-',
    },
    {
      title: t('modules.pages.operationLog.result'),
      dataIndex: 'resultStatus',
      width: 150,
      render: (_value, record) => {
        const failed = isFailure(record)
        const duration = formatDuration(record.durationMs)
        return (
          <Flex align="center" gap={6}>
            <StatusTag
              status={failed ? 'FAILED' : 'SUCCESS'}
              statusMap={resultStatusMap}
            />
            {duration ? (
              <Typography.Text type="secondary" className="tabular-nums">
                {duration}
              </Typography.Text>
            ) : null}
          </Flex>
        )
      },
    },
    {
      title: t('modules.pages.operationLog.failureReason'),
      key: 'failureReason',
      width: 220,
      ellipsis: true,
      render: (_value, record) => {
        const summary = failureSummary(record)
        return summary ? (
          <Tooltip title={summary}>
            <Typography.Text type="danger" ellipsis>
              {summary}
            </Typography.Text>
          </Tooltip>
        ) : (
          '-'
        )
      },
    },
    {
      title: t('modules.pages.operationLog.clientIp'),
      dataIndex: 'clientIp',
      width: 130,
      className: 'tabular-nums',
      render: (value?: string) => value || '-',
    },
  ]

  return (
    <AppProPage
      className="oplog-view"
      description={t('modules.pages.operationLog.operationLogDesc')}
      title={t('modules.pages.operationLog.operationLog')}
    >
      <div className="page-stack settings-standard-page oplog-page">
        <div className="surface-panel oplog-panel">
          <FilterBar
            exporting={exporting}
            loading={logsQuery.isFetching}
            quick={quick}
            refreshing={logsQuery.isFetching}
            value={filters}
            onExport={() => void exportCsv()}
            onQuickChange={quickChange}
            onRefresh={() => setReloadToken((token) => token + 1)}
            onReset={reset}
            onSubmit={applyFilters}
          />

          <div className="surface-panel__body oplog-panel-body">
            <OperationLogSummaryBar
              loading={summaryQuery.isPending}
              onPickDay={(date) =>
                applyFilters({ ...filters, startTime: date, endTime: date })
              }
              summary={summaryQuery.data}
              today={today}
            />

            {logsQuery.isError ? (
              <Alert
                type="error"
                showIcon
                title={t('emptyState.error.title')}
                description={
                  logsQuery.error instanceof Error &&
                  logsQuery.error.message.trim()
                    ? logsQuery.error.message.trim()
                    : t('emptyState.error.description')
                }
                action={
                  <Button
                    size="small"
                    loading={logsQuery.isFetching}
                    onClick={() => {
                      void logsQuery.refetch()
                      if (summaryQuery.isError) {
                        void summaryQuery.refetch()
                      }
                    }}
                  >
                    {t('common.retry')}
                  </Button>
                }
              />
            ) : (
              <Table<OperationLogRecord>
                bordered
                className="oplog-table"
                columns={columns}
                dataSource={logsQuery.data?.content ?? []}
                loading={logsQuery.isPending}
                onRow={(record) => ({
                  'aria-keyshortcuts': 'Enter Space',
                  /* 整行可点：让读屏/键盘用户仍知道「这一行能打开详情」。 */
                  'aria-label': t('modules.pages.operationLog.openDetailA11y', {
                    logNo: record.logNo,
                  }),
                  title: t('modules.pages.operationLog.rowDetailHint'),
                  tabIndex: 0,
                  onClick: () => setDetail(record),
                  onKeyDown: (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    setDetail(record)
                  },
                })}
                pagination={{
                  current: page + 1,
                  pageSize: size,
                  total: logsQuery.data?.totalElements ?? 0,
                  showSizeChanger: true,
                  pageSizeOptions: [20, 30, 50, 100],
                  showTotal: (total) =>
                    t('modules.pages.operationLog.totalCount', { total }),
                  onChange: (nextPage, nextSize) => {
                    setPage(nextSize === size ? nextPage - 1 : 0)
                    setSize(nextSize)
                  },
                }}
                rowClassName={(record) =>
                  isFailure(record)
                    ? 'oplog-row oplog-row--failed'
                    : 'oplog-row'
                }
                rowKey="id"
                scroll={{ x: 1210 }}
                size="small"
              />
            )}
          </div>
        </div>

        <OperationLogDetailDrawer
          onClose={() => setDetail(null)}
          onSelectRecord={setDetail}
          open={detail !== null}
          record={detail}
        />
      </div>
    </AppProPage>
  )
}
