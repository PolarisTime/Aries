import {
  AuditOutlined,
  ExportOutlined,
  InboxOutlined,
  PayCircleOutlined,
  WalletOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Card, Statistic } from 'antd'
import { useTranslation } from 'react-i18next'
import {
  fetchDashboardAwaitingInboundCount,
  fetchDashboardMonthCounts,
} from '@/api/system/dashboard-recent'
import {
  DASHBOARD_METRIC_TARGETS,
  type DashboardPendingMetric,
} from '@/api/system/dashboard-workspace'
import { QUERY_KEYS } from '@/constants/query-keys'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { usePageVisibility } from '@/hooks/usePageVisibility'
import { useTabOpen } from '@/layouts/tabs/use-tab-open'
import { formatAmount } from '@/utils/formatters'
import { useDashboardWorkspaceQuery } from './useDashboardWorkspaceQuery'

const METRIC_ICONS: Record<
  DashboardPendingMetric['key'],
  typeof AuditOutlined
> = {
  'purchase-audit': AuditOutlined,
  'outbound-task': ExportOutlined,
  'statement-confirm': PayCircleOutlined,
}

const METRIC_TITLE_KEYS: Record<DashboardPendingMetric['key'], string> = {
  'purchase-audit': 'dashboard.metrics.purchaseAudit',
  'outbound-task': 'dashboard.metrics.outboundTask',
  'statement-confirm': 'dashboard.metrics.statementConfirm',
}

const MONTH_TARGET_PATHS = {
  outbound: '/sales-outbound',
  inbound: '/purchase-inbound',
  receipt: '/receipt',
} as const

const MONTH_TITLE_KEYS = {
  outbound: 'dashboard.metrics.monthOutbound',
  inbound: 'dashboard.metrics.monthInbound',
  receipt: 'dashboard.metrics.monthReceipt',
} as const

const MONTH_ICONS = {
  outbound: ExportOutlined,
  inbound: InboxOutlined,
  receipt: WalletOutlined,
} as const

const AWAITING_INBOUND_TARGET = {
  pathname: '/purchase-order',
  search: `status=${DOCUMENT_STATUS.AUDITED}`,
}

type MetricSeverity = DashboardPendingMetric['severity'] | 'month'

interface MetricCardProps {
  count: number
  hint?: string
  icon: typeof AuditOutlined
  onOpen: () => void
  severity: MetricSeverity
  title: string
}

/**
 * 单张指标卡的外壳。
 *
 * <p>7 张卡拆成「待处理 / 本月经营」两行后有两套来源（接口指标、本月单量、待入库固定卡），
 * 三处各自手写一遍 Card + icon + Statistic + hint 必然长歪；抽成一个渲染单元，
 * `.dashboard-metric-hint` 的齐高只由 CSS 的 `min-height` 负责。</p>
 */
function MetricCard({
  count,
  hint,
  icon: Icon,
  onOpen,
  severity,
  title,
}: MetricCardProps) {
  return (
    <Card
      hoverable
      size="small"
      role="button"
      tabIndex={0}
      className={`dashboard-metric-card severity-${severity}`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
    >
      <span className="dashboard-metric-icon" aria-hidden>
        <Icon />
      </span>
      <div className="dashboard-metric-copy">
        <Statistic
          title={title}
          value={count}
          classNames={{ content: 'tabular-nums' }}
        />
        <div className="dashboard-metric-hint">{hint}</div>
      </div>
    </Card>
  )
}

/**
 * 工作台顶部指标条：待处理指标（4 列满宽）+ 本月经营单量（3 列满宽）。
 *
 * <p>7 张卡塞进同一个 `auto-fit` 网格时列数由容器宽度决定，必然出现「6+1」「5+2」这类
 * 参差换行，卡内 hint 有文案与无文案也导致同行卡片高度不齐。改为两组定值列数的满宽网格：
 * 待处理固定 4 列、本月经营固定 3 列，两行都铺满、同组内每张卡等宽等高。</p>
 */
export function DashboardPendingMetrics() {
  const { t } = useTranslation()
  const openTab = useTabOpen()
  const isPageVisible = usePageVisibility()
  const { data } = useDashboardWorkspaceQuery()
  const { data: monthCounts } = useQuery({
    queryKey: QUERY_KEYS.dashboardMonthCounts,
    queryFn: fetchDashboardMonthCounts,
    staleTime: 300_000,
  })
  const { data: awaitingInboundCount } = useQuery({
    queryKey: QUERY_KEYS.dashboardAwaitingInbound,
    queryFn: fetchDashboardAwaitingInboundCount,
    refetchInterval: isPageVisible ? 120000 : false,
  })
  const metrics = data?.pendingMetrics

  if (!metrics?.length) {
    return null
  }

  return (
    <div className="dashboard-metric-rows">
      <section
        className="dashboard-metric-group"
        aria-label={t('dashboard.metrics.pendingGroupTitle')}
      >
        <div className="dashboard-metric-group-title">
          {t('dashboard.metrics.pendingGroupTitle')}
        </div>
        <div className="dashboard-metric-grid dashboard-metric-grid--pending">
          {metrics.map((metric) => {
            const target = DASHBOARD_METRIC_TARGETS[metric.key]
            return (
              <MetricCard
                key={metric.key}
                count={metric.count}
                hint={
                  metric.key === 'statement-confirm' && metric.amount != null
                    ? t('dashboard.metrics.statementAmount', {
                        amount: formatAmount(metric.amount),
                      })
                    : undefined
                }
                icon={METRIC_ICONS[metric.key]}
                severity={metric.severity}
                title={t(METRIC_TITLE_KEYS[metric.key])}
                onOpen={() =>
                  openTab({
                    pathname: target.pathname,
                    search: target.search,
                    forceSearch: true,
                  })
                }
              />
            )
          })}
          <MetricCard
            count={awaitingInboundCount ?? 0}
            hint={t('dashboard.metrics.awaitingInboundHint')}
            icon={InboxOutlined}
            severity="warning"
            title={t('dashboard.metrics.awaitingInbound')}
            onOpen={() =>
              openTab({
                pathname: AWAITING_INBOUND_TARGET.pathname,
                search: AWAITING_INBOUND_TARGET.search,
                forceSearch: true,
              })
            }
          />
        </div>
      </section>

      <section
        className="dashboard-metric-group"
        aria-label={t('dashboard.metrics.monthGroupTitle')}
      >
        <div className="dashboard-metric-group-title">
          {t('dashboard.metrics.monthGroupTitle')}
        </div>
        <div className="dashboard-metric-grid dashboard-metric-grid--month">
          {(
            Object.keys(MONTH_TITLE_KEYS) as Array<
              keyof typeof MONTH_TITLE_KEYS
            >
          ).map((key) => (
            <MetricCard
              key={key}
              count={monthCounts?.[key] ?? 0}
              hint={t('dashboard.metrics.monthUnit')}
              icon={MONTH_ICONS[key]}
              severity="month"
              title={t(MONTH_TITLE_KEYS[key])}
              onOpen={() =>
                openTab({
                  pathname: MONTH_TARGET_PATHS[key],
                  forceSearch: true,
                })
              }
            />
          ))}
        </div>
      </section>
    </div>
  )
}
