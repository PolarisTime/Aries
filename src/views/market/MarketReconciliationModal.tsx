import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Col,
  Empty,
  Modal,
  Row,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fetchMarketReconciliation,
  type MarketReconciliation,
} from '@/api/market/steel-quotes'
import { parseValueAliasDimension } from '@/api/master/value-aliases'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STALE_REALTIME } from '@/constants/query-policies'
import type { ValueAliasFormValues } from '@/views/master-data/value-alias-form-model'
import { formatValueAliasDimension } from '@/views/master-data/value-alias-form-model'

interface Props {
  open: boolean
  source?: 'MYSTEEL' | 'STEELX'
  region?: string
  onClose: () => void
  onCreateAlias?: (draft: Partial<ValueAliasFormValues>) => void
  onNavigateMasterMaterial?: () => void
}

type UnmatchedQuoteRow = MarketReconciliation['unmatchedQuoteValues'][number]
type UnmatchedMaterialRow =
  MarketReconciliation['unmatchedMaterialItems'][number]

/**
 * 网价差异对账与新品名发现弹窗（原生 AntD v6 居中 Modal）。
 *
 * <p>分两页展示：
 * 1) 网价新名称发现（网价出现但系统无同名主数据且无值映射的新钢厂 / 新品名 / 新材质）；
 * 2) 系统未命中商品（启用商品中当前无网价的记录及原因诊断）。</p>
 */
export function MarketReconciliationModal({
  open,
  source = 'MYSTEEL',
  region,
  onClose,
  onCreateAlias,
  onNavigateMasterMaterial,
}: Props) {
  const { t } = useTranslation()

  const query = useQuery({
    queryKey: QUERY_KEYS.marketReconciliation(source, region),
    queryFn: ({ signal }) =>
      fetchMarketReconciliation({ source, region }, signal),
    enabled: open,
    staleTime: STALE_REALTIME,
  })

  const data = query.data
  const quoteColumns = useMemo<ColumnsType<UnmatchedQuoteRow>>(
    () => [
      {
        title: t('valueAlias.dimension'),
        dataIndex: 'dimension',
        width: 100,
        render: (value: string) => (
          <Tag>{formatValueAliasDimension(t, value)}</Tag>
        ),
      },
      {
        title: t('marketReconciliation.quoteValue'),
        dataIndex: 'quoteValue',
        width: 160,
        render: (value: string) => (
          <Typography.Text strong>{value}</Typography.Text>
        ),
      },
      {
        title: t('marketReconciliation.quoteCount'),
        dataIndex: 'quoteCount',
        width: 90,
        align: 'right',
        render: (value: number) => (
          <Typography.Text className="aries-tabular-nums">
            {value}
          </Typography.Text>
        ),
      },
      {
        title: t('marketReconciliation.sampleQuote'),
        key: 'sample',
        render: (_value, row) =>
          [
            row.sampleFactory,
            row.sampleBreed,
            row.sampleMaterial,
            row.sampleSpec,
          ]
            .filter(Boolean)
            .join(' · ') || '—',
      },
      ...(onCreateAlias || onNavigateMasterMaterial
        ? [
            {
              title: t('common.actions'),
              key: 'actions',
              width: 180,
              render: (_value: unknown, row: UnmatchedQuoteRow) => (
                <Space size={4}>
                  {onCreateAlias ? (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => {
                        const dimension = parseValueAliasDimension(
                          row.dimension,
                        )
                        onCreateAlias({
                          dimension: dimension ?? undefined,
                          targetValue: row.quoteValue,
                        })
                      }}
                    >
                      {t('marketReconciliation.createAlias')}
                    </Button>
                  ) : null}
                  {onNavigateMasterMaterial ? (
                    <Button
                      type="link"
                      size="small"
                      onClick={onNavigateMasterMaterial}
                    >
                      {t('marketReconciliation.goToMaterial')}
                    </Button>
                  ) : null}
                </Space>
              ),
            },
          ]
        : []),
    ],
    [onCreateAlias, onNavigateMasterMaterial, t],
  )

  const materialColumns = useMemo<ColumnsType<UnmatchedMaterialRow>>(
    () => [
      {
        title: t('modules.pages.material.brand'),
        dataIndex: 'brand',
        width: 110,
      },
      {
        title: t('modules.pages.material.category'),
        dataIndex: 'category',
        width: 90,
      },
      {
        title: t('modules.pages.material.material'),
        dataIndex: 'material',
        width: 100,
      },
      {
        title: t('modules.pages.material.spec'),
        dataIndex: 'spec',
        width: 80,
        align: 'right',
        render: (value: string | null | undefined) => (
          <Typography.Text className="aries-tabular-nums">
            {value || '—'}
          </Typography.Text>
        ),
      },
      {
        title: t('modules.pages.material.length'),
        dataIndex: 'length',
        width: 80,
        render: (value: string | null | undefined) => value || '—',
      },
      {
        title: t('marketReconciliation.reason'),
        dataIndex: 'reason',
      },
      ...(onCreateAlias
        ? [
            {
              title: t('common.actions'),
              key: 'actions',
              width: 120,
              render: (_value: unknown, row: UnmatchedMaterialRow) => {
                const inferredDimension = row.reason.includes('钢厂')
                  ? 'BRAND'
                  : row.reason.includes('品名')
                    ? 'CATEGORY'
                    : row.reason.includes('材质')
                      ? 'MATERIAL'
                      : 'BRAND'
                const sourceValue =
                  inferredDimension === 'BRAND'
                    ? (row.brand ?? '')
                    : inferredDimension === 'CATEGORY'
                      ? (row.category ?? '')
                      : (row.material ?? '')
                return (
                  <Button
                    type="link"
                    size="small"
                    onClick={() =>
                      onCreateAlias({
                        dimension: inferredDimension,
                        sourceValue,
                      })
                    }
                  >
                    {t('marketReconciliation.createAlias')}
                  </Button>
                )
              },
            },
          ]
        : []),
    ],
    [onCreateAlias, t],
  )

  return (
    <Modal
      open={open}
      centered
      width={920}
      destroyOnHidden
      mask={{ blur: true }}
      title={t('marketReconciliation.title')}
      onCancel={onClose}
      footer={
        <Space>
          <Button
            loading={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {t('common.refresh')}
          </Button>
          <Button type="primary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </Space>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Alert type="info" showIcon title={t('marketReconciliation.notice')} />
        {query.error ? (
          <Alert
            type="error"
            showIcon
            title={t('emptyState.error.title')}
            description={
              query.error instanceof Error
                ? query.error.message
                : t('emptyState.error.description')
            }
          />
        ) : null}
        {data ? (
          <>
            <Row gutter={16}>
              <Col span={6}>
                <Statistic
                  title={t('marketReconciliation.totalQuotes')}
                  value={data.totalQuotes}
                />
              </Col>
              <Col span={6}>
                <Statistic
                  title={t('marketReconciliation.matchedMaterials')}
                  value={data.matchedMaterials}
                  suffix={`/ ${data.totalMaterials}`}
                />
              </Col>
              <Col span={6}>
                <Statistic
                  title={t('marketReconciliation.unmatchedQuoteCount')}
                  value={data.unmatchedQuoteValues.length}
                />
              </Col>
              <Col span={6}>
                <Statistic
                  title={t('marketReconciliation.unmatchedMaterialCount')}
                  value={data.unmatchedMaterials}
                />
              </Col>
            </Row>
            <Tabs
              items={[
                {
                  key: 'quote-values',
                  label: `${t('marketReconciliation.tabNewQuoteValues')} (${data.unmatchedQuoteValues.length})`,
                  children: (
                    <Table<UnmatchedQuoteRow>
                      size="small"
                      rowKey={(row) => `${row.dimension}:${row.quoteValue}`}
                      loading={query.isFetching}
                      dataSource={data.unmatchedQuoteValues}
                      columns={quoteColumns}
                      pagination={{ pageSize: 8, hideOnSinglePage: true }}
                      locale={{
                        emptyText: (
                          <Empty
                            description={t(
                              'marketReconciliation.emptyQuoteValues',
                            )}
                          />
                        ),
                      }}
                    />
                  ),
                },
                {
                  key: 'materials',
                  label: `${t('marketReconciliation.tabUnmatchedMaterials')} (${data.unmatchedMaterialItems.length})`,
                  children: (
                    <Table<UnmatchedMaterialRow>
                      size="small"
                      rowKey={(row) =>
                        `${row.materialCode ?? ''}:${row.brand ?? ''}:${row.category ?? ''}:${row.material ?? ''}:${row.spec ?? ''}:${row.length ?? ''}`
                      }
                      loading={query.isFetching}
                      dataSource={data.unmatchedMaterialItems}
                      columns={materialColumns}
                      pagination={{ pageSize: 8, hideOnSinglePage: true }}
                      locale={{
                        emptyText: (
                          <Empty
                            description={t(
                              'marketReconciliation.emptyMaterials',
                            )}
                          />
                        ),
                      }}
                    />
                  ),
                },
              ]}
            />
          </>
        ) : null}
      </Space>
    </Modal>
  )
}
