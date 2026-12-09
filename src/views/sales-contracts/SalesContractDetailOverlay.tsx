import { ReloadOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button } from 'antd'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { getSalesContract } from '@/api/sales/sales-contracts'
import { AppResult } from '@/components/AppResult'
import { DetailSkeleton } from '@/components/loading/DetailSkeleton'
import { StatusTag } from '@/components/StatusTag'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STALE_REALTIME } from '@/constants/query-policies'
import type { ModuleStatusMeta } from '@/types/module-page'
import { formatAmount, formatDate, formatWeight } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'
import { ModuleDetailFieldRows } from '@/views/modules/components/ModuleDetailFieldGrid'
import { ModuleDetailHeaderView } from '@/views/modules/components/ModuleDetailHeaderView'
import { ModuleDetailMetricBar } from '@/views/modules/components/ModuleDetailMetricBar'
import { WorkspaceOverlay } from '@/views/modules/components/WorkspaceOverlay'
import '@/styles/module-detail.css'
import { SALES_CONTRACT_STATUS } from './sales-contract-model'

interface SalesContractDetailOverlayProps {
  contractId: string
  onClose: () => void
}

/**
 * 销售合同详情弹层（**卡片式详情**，与 `module-detail.css` 的方案 B 同一套视觉语言）。
 *
 * <p>改造前这里是裸 `<Descriptions bordered>`：既没有浅灰底板与白卡，也没有身份顶栏，
 * 合同金额/吨位这两个核心口径和「签署日期/备注」挤在同一张表里、等重视觉权重；
 * 弹层标题还只剩「详情」两个字（丢了主体与合同编号）。现在改成：</p>
 *
 * <ol>
 *   <li>**身份卡**：模块名 + 合同编号 + 状态标签 + 关联项目上下文；</li>
 *   <li>**指标条**：合同总金额、合同总吨位（2 张卡，显式声明 2 列，不留空轨道）；</li>
 *   <li>**信息卡**：合同名称、客户、签署与起止日期、备注（无边框字段网格）。</li>
 * </ol>
 *
 * <p>为什么复用 `ModuleDetailHeaderView` / `ModuleDetailFieldRows` / `ModuleDetailMetricBar`
 * 而不是自己写一套：销售合同是独立页面（不走 `ModulePageConfig`），但详情面的视觉契约是
 * 全站共享的。复用展示层意味着 `module-detail.css` 的类名、标签轨道宽度、状态小圆点、
 * 长文本整行与底框口径全部自动对齐；自己写一套只会多出一份会漂移的 DOM。</p>
 *
 * <p>方案 B 的覆盖层会隐藏 `WorkspaceOverlay` 外层标题栏（连同外层那颗 ×），
 * 因此卡片顶栏的 × 是唯一可见的关闭入口（与无明细列的主数据详情保持一致）。</p>
 */
export function SalesContractDetailOverlay({
  contractId,
  onClose,
}: SalesContractDetailOverlayProps) {
  const { t } = useTranslation()
  const detailQuery = useQuery({
    queryKey: QUERY_KEYS.salesContractDetail(contractId),
    queryFn: ({ signal }) => getSalesContract(contractId, signal),
    staleTime: STALE_REALTIME,
    enabled: Boolean(contractId),
  })

  const record = detailQuery.data
  const statusMap = useMemo<Record<string, ModuleStatusMeta>>(
    () => ({
      [SALES_CONTRACT_STATUS.DRAFT]: {
        text: t('modules.status.draft'),
        color: 'warning',
      },
      [SALES_CONTRACT_STATUS.REVIEWED]: {
        text: t('modules.status.reviewed'),
        color: 'processing',
      },
      [SALES_CONTRACT_STATUS.ISSUED]: {
        text: t('modules.status.issued'),
        color: 'cyan',
      },
      [SALES_CONTRACT_STATUS.ARCHIVED]: {
        text: t('modules.status.archived'),
        color: 'success',
      },
      [SALES_CONTRACT_STATUS.VOIDED]: {
        text: t('modules.status.voided'),
        color: 'error',
      },
    }),
    [t],
  )

  const moduleTitle = `${t('modules.pages.salesContract.title')}${t('modules.detail.titleSuffix')}`
  const contractNo = asString(record?.contractNo).trim()
  const projectName = asString(record?.projectName).trim()

  return (
    <WorkspaceOverlay
      open={Boolean(contractId)}
      title={
        record
          ? contractNo
            ? `${moduleTitle} - ${contractNo}`
            : moduleTitle
          : moduleTitle
      }
      onClose={onClose}
    >
      {detailQuery.isLoading ? (
        <DetailSkeleton />
      ) : detailQuery.error ? (
        <AppResult
          className="app-result--workspace"
          status="error"
          title={t('api.loadFailed')}
          subTitle={
            detailQuery.error instanceof Error
              ? detailQuery.error.message
              : t('result.error.subTitle')
          }
          extra={
            <Button
              type="primary"
              icon={<ReloadOutlined />}
              loading={detailQuery.isFetching}
              onClick={() => void detailQuery.refetch()}
            >
              {t('errorBoundary.retry')}
            </Button>
          }
        />
      ) : record ? (
        <div className="module-detail-surface module-detail-surface--plan-b">
          <div className="module-detail-card module-detail-card--info">
            <ModuleDetailHeaderView
              title={moduleTitle}
              primaryNo={contractNo}
              status={
                <StatusTag
                  status={asString(record.status)}
                  statusMap={statusMap}
                />
              }
              meta={
                projectName
                  ? `${t('modules.salesContract.project')}：${projectName}`
                  : null
              }
              /*
               * 方案 B 的覆盖层会隐藏外层标题栏（`module-detail.css` 的
               * `.workspace-overlay-panel:has(.module-detail-surface--plan-b) > .workspace-overlay-header`），
               * 外层那颗 × 因此不可见。卡片顶栏的 × 是**唯一**的关闭入口，不能省。
               */
              onClose={onClose}
            />
            <ModuleDetailMetricBar
              columns={2}
              metrics={[
                {
                  key: 'totalAmount',
                  label: t('modules.salesContract.totalAmount'),
                  value: formatAmount(record.totalAmount),
                  tone: 'primary',
                },
                {
                  key: 'totalTonnage',
                  label: t('modules.salesContract.totalTonnage'),
                  value: formatWeight(record.totalTonnage),
                  tone: 'success',
                },
              ]}
            />
            <ModuleDetailFieldRows
              title={t('modules.detailCards.docInfoTitle')}
              rows={[
                {
                  key: 'name',
                  label: t('modules.salesContract.name'),
                  value: asString(record.name) || '--',
                  wide: true,
                },
                {
                  key: 'customer',
                  label: t('modules.salesContract.customer'),
                  value: asString(record.customerName) || '--',
                },
                {
                  key: 'signDate',
                  label: t('modules.salesContract.signDate'),
                  value: formatDate(record.signDate),
                },
                {
                  key: 'startDate',
                  label: t('modules.salesContract.startDate'),
                  value: formatDate(record.startDate),
                },
                {
                  key: 'endDate',
                  label: t('modules.salesContract.endDate'),
                  value: formatDate(record.endDate),
                },
                {
                  key: 'remark',
                  label: t('modules.columns.remark'),
                  value: asString(record.remark) || '--',
                  wide: true,
                },
              ]}
            />
          </div>
        </div>
      ) : null}
    </WorkspaceOverlay>
  )
}
