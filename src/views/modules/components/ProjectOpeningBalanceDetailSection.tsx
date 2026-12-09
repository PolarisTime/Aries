import { WalletOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Button, Skeleton, Tag } from 'antd'
import { useTranslation } from 'react-i18next'
import { getProjectOpeningBalanceSummary } from '@/api/finance/project-opening-balances'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useAuthStore } from '@/stores/authStore'
import { formatAmount } from '@/utils/formatters'
import { hasPermission } from '@/utils/permission'
import { buildRouterHref } from '@/utils/router-search'
import { asString } from '@/utils/type-narrowing'
import { PROJECT_OPENING_BALANCE_PERMISSIONS } from '@/views/finance/project-opening-balance-model'
import '@/styles/module-detail.css'
import { ModuleDetailMetricBar } from './ModuleDetailMetricBar'

/**
 * 项目资料详情页附加块：展示该项目的已确认期初往来汇总并提供直达「项目期初往来」台账入口。
 */
export function ProjectOpeningBalanceDetailSection({
  projectId,
}: {
  projectId: unknown
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const permissions = useAuthStore((state) => state.user?.permissions)
  const canReadOpeningBalance = hasPermission(
    permissions,
    PROJECT_OPENING_BALANCE_PERMISSIONS.READ,
  )
  const normalizedProjectId = asString(projectId).trim()

  const summaryQuery = useQuery({
    queryKey: QUERY_KEYS.projectOpeningBalancesSummary({
      projectId: normalizedProjectId,
    }),
    queryFn: ({ signal }) =>
      getProjectOpeningBalanceSummary(
        { projectId: normalizedProjectId },
        signal,
      ),
    enabled: Boolean(normalizedProjectId) && canReadOpeningBalance,
  })

  if (!normalizedProjectId || !canReadOpeningBalance) {
    return null
  }

  const summary = summaryQuery.data

  return (
    <section className="module-detail-info">
      <div className="module-detail-info__header">
        <h3 className="module-detail-info__title">
          <WalletOutlined aria-hidden />
          <span>{t('openingBalance.projectDetailCardTitle')}</span>
          {summary && summary.draftCount > 0 ? (
            <Tag color="orange">
              {t('openingBalance.draftCountTag', { count: summary.draftCount })}
            </Tag>
          ) : null}
        </h3>
        <Button
          type="link"
          size="small"
          onClick={() => {
            void navigate({
              to: buildRouterHref('/project-opening-balance', {
                projectId: normalizedProjectId,
              }),
            } as never)
          }}
        >
          {t('openingBalance.manageForProject')}
        </Button>
      </div>
      {summaryQuery.isLoading ? (
        <Skeleton active paragraph={{ rows: 1 }} title={false} />
      ) : (
        <ModuleDetailMetricBar
          columns={4}
          metrics={[
            {
              key: 'receivable',
              label: t('openingBalance.summaryReceivable'),
              value: `¥${formatAmount(summary?.openingReceivableAmount ?? 0)}`,
              tone: 'primary',
            },
            {
              key: 'settled',
              label: t('openingBalance.summarySettled'),
              value: `¥${formatAmount(summary?.openingSettledAmount ?? 0)}`,
              tone: 'success',
            },
            {
              key: 'remaining',
              label: t('openingBalance.summaryRemaining'),
              value: `¥${formatAmount(summary?.openingRemainingAmount ?? 0)}`,
              tone: 'warning',
            },
            {
              key: 'advance',
              label: t('openingBalance.summaryAdvance'),
              value: `¥${formatAmount(summary?.openingAdvanceAmount ?? 0)}`,
              tone: 'default',
            },
          ]}
        />
      )}
    </section>
  )
}
