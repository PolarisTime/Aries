import { Flex, Skeleton, Tooltip, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import type { OperationLogSummary } from '@/api/system/operation-logs'
import { fillTrend, formatDuration } from './operation-log-view-model'

/** 迷你柱状图的最大柱高（px 只用于行内 style，字号仍走 CSS 变量）。 */
const TREND_BAR_MAX_HEIGHT = 34
/** Top 失败模块在等高条里最多列 3 行，再多会撑破 96px。 */
const TOP_FAILED_LIMIT = 3

type Props = {
  summary: OperationLogSummary | undefined
  loading: boolean
  today: string
  onPickDay?: (date: string) => void
}

/**
 * 概览带：**单块等高横向条**（约 96px），左 4 项 KPI 竖线分隔、中近 7 天迷你柱状图、
 * 右 Top 失败模块。
 *
 * <p>改造前是 6 张各自 `flex-start` 的卡片，内容长度不同就互相参差成锯齿；现在整条
 * 定高 + 三段等高，视觉上是一条连续的带子。</p>
 */
export function OperationLogSummaryBar({
  summary,
  loading,
  today,
  onPickDay,
}: Props) {
  const { t } = useTranslation()
  const trend = fillTrend(summary, 7, today)
  const maxTotal = Math.max(1, ...trend.map((day) => day.total))

  const metrics = [
    {
      label: t('modules.pages.operationLog.summaryTotal'),
      value: summary?.total ?? 0,
      tone: 'default',
    },
    {
      label: t('modules.pages.operationLog.summarySuccess'),
      value: summary?.successCount ?? 0,
      tone: 'success',
    },
    {
      label: t('modules.pages.operationLog.summaryFailed'),
      value: summary?.failedCount ?? 0,
      tone: 'danger',
    },
    {
      label: t('modules.pages.operationLog.summaryAvgDuration'),
      value: formatDuration(summary?.avgDurationMs ?? 0) ?? '—',
      tone: 'default',
    },
  ] as const

  const topFailed = (summary?.topFailedModules ?? []).slice(0, TOP_FAILED_LIMIT)

  return (
    <div className="oplog-summary">
      <div className="oplog-summary-kpis">
        {metrics.map((metric) => (
          <div className="oplog-kpi" key={metric.label}>
            <Typography.Text className="oplog-kpi-label" type="secondary">
              {metric.label}
            </Typography.Text>
            <Typography.Text
              className={`oplog-kpi-value oplog-kpi-value--${metric.tone}`}
            >
              {loading ? (
                <Skeleton.Input active size="small" />
              ) : (
                String(metric.value)
              )}
            </Typography.Text>
          </div>
        ))}
      </div>

      <div className="oplog-summary-trend">
        <Typography.Text className="oplog-summary-title" type="secondary">
          {t('modules.pages.operationLog.trendTitle')}
        </Typography.Text>
        <Flex align="flex-end" className="oplog-trend-bars" gap={6}>
          {trend.map((day) => {
            const height = Math.max(
              3,
              Math.round((day.total / maxTotal) * TREND_BAR_MAX_HEIGHT),
            )
            const failedHeight =
              day.total > 0 ? Math.round((day.failed / day.total) * height) : 0
            const tooltip = t('modules.pages.operationLog.trendTooltip', {
              date: day.date,
              total: day.total,
              failed: day.failed,
            })
            return (
              <Tooltip key={day.date} title={tooltip}>
                <button
                  aria-label={tooltip}
                  className="oplog-trend-bar"
                  onClick={() => onPickDay?.(day.date)}
                  type="button"
                >
                  <span
                    className="oplog-trend-bar-total"
                    style={{ height: `${height}px` }}
                  >
                    <span
                      className="oplog-trend-bar-failed"
                      style={{ height: `${failedHeight}px` }}
                    />
                  </span>
                  <span className="oplog-trend-bar-label">
                    {day.date.slice(5)}
                  </span>
                </button>
              </Tooltip>
            )
          })}
        </Flex>
      </div>

      <div className="oplog-summary-failed">
        <Typography.Text className="oplog-summary-title" type="secondary">
          {t('modules.pages.operationLog.topFailedTitle')}
        </Typography.Text>
        {topFailed.length ? (
          <Flex className="oplog-top-failed-list" vertical gap={2}>
            {topFailed.map((item) => (
              <Flex align="center" gap={8} key={item.moduleName}>
                <Typography.Text className="oplog-top-failed-name" ellipsis>
                  {item.moduleName}
                </Typography.Text>
                <Typography.Text
                  className="oplog-top-failed-count"
                  type="danger"
                >
                  {item.count}
                </Typography.Text>
              </Flex>
            ))}
          </Flex>
        ) : (
          <Typography.Text className="oplog-top-failed-empty" type="secondary">
            {t('modules.pages.operationLog.noFailedModules')}
          </Typography.Text>
        )}
      </div>
    </div>
  )
}
