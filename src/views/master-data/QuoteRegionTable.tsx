import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  QuoteRegionRecord,
  QuoteRegionStatus,
} from '@/api/master/quote-regions'
import { EmptyState } from '@/components/EmptyState'
import { StatusTag } from '@/components/StatusTag'
import { type ActionItem, TableActions } from '@/components/TableActions'
import { STATUS } from '@/constants/status-constants'
import { formatDateTime } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'
import { ModuleTablePagination } from '@/views/modules/components/ModuleTablePagination'
import { useTableBodyScrollY } from '@/views/modules/components/use-table-body-scroll-y'
import { buildQuoteRegionStatusMap } from './quote-region-form-model'

interface Props {
  records: QuoteRegionRecord[]
  total: number
  page: number
  pageSize: number
  isLoading: boolean
  isFetching: boolean
  hasError: boolean
  errorMessage: string
  hasActiveFilters: boolean
  canCreate: boolean
  canUpdate: boolean
  canDelete: boolean
  /** 正在删除的记录 ID：行内按钮禁用，避免重复点击。 */
  deletingId: string | null
  /** 正在启停切换的记录 ID：行内按钮禁用，避免重复点击。 */
  togglingId: string | null
  onPageChange: (page: number, pageSize: number) => void
  onRetry: () => void
  onResetFilters: () => void
  onCreate: () => void
  onEdit: (record: QuoteRegionRecord) => void
  onToggleStatus: (
    record: QuoteRegionRecord,
    nextStatus: QuoteRegionStatus,
  ) => void
  onDelete: (record: QuoteRegionRecord) => void
}

export function QuoteRegionTable({
  records,
  total,
  page,
  pageSize,
  isLoading,
  isFetching,
  hasError,
  errorMessage,
  hasActiveFilters,
  canCreate,
  canUpdate,
  canDelete,
  deletingId,
  togglingId,
  onPageChange,
  onRetry,
  onResetFilters,
  onCreate,
  onEdit,
  onToggleStatus,
  onDelete,
}: Props) {
  const { t } = useTranslation()
  const { shellRef, scrollY, shellStyle } = useTableBodyScrollY()

  const statusMap = useMemo(() => buildQuoteRegionStatusMap(t), [t])

  const columns = useMemo<ColumnsType<QuoteRegionRecord>>(() => {
    const baseColumns: ColumnsType<QuoteRegionRecord> = [
      {
        title: t('quoteRegion.regionName'),
        dataIndex: 'regionName',
        key: 'regionName',
        width: 180,
        ellipsis: true,
      },
      {
        title: t('quoteRegion.slug'),
        dataIndex: 'slug',
        key: 'slug',
        width: 200,
        ellipsis: true,
        render: (_value, record) => (
          <span className="master-dict-slug-code">{record.slug}</span>
        ),
      },
      {
        title: t('quoteRegion.sortOrder'),
        dataIndex: 'sortOrder',
        key: 'sortOrder',
        width: 96,
        align: 'right',
        className: 'tabular-nums',
      },
      {
        title: t('quoteRegion.status'),
        dataIndex: 'status',
        key: 'status',
        width: 100,
        align: 'center',
        render: (_value, record) => (
          <StatusTag status={record.status} statusMap={statusMap} />
        ),
      },
      {
        title: t('common.remark'),
        dataIndex: 'remark',
        key: 'remark',
        ellipsis: true,
        render: (_value, record) => asString(record.remark).trim() || '—',
      },
      {
        title: t('common.updatedAt'),
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 176,
        className: 'tabular-nums',
        render: (_value, record) =>
          formatDateTime(record.updatedAt ?? record.createdAt),
      },
    ]

    if (canUpdate || canDelete) {
      baseColumns.push({
        title: t('common.operation'),
        key: 'actions',
        width: canUpdate && canDelete ? 196 : 120,
        fixed: 'right',
        render: (_value, record) => {
          const items: ActionItem[] = []
          const isDisabled = record.status === STATUS.DISABLED
          const nextStatus: QuoteRegionStatus = isDisabled
            ? STATUS.NORMAL
            : STATUS.DISABLED
          const busy = deletingId === record.id || togglingId === record.id

          if (canUpdate) {
            items.push({
              key: 'edit',
              label: t('common.edit'),
              disabled: busy,
              onClick: () => onEdit(record),
            })
            items.push({
              key: 'toggle-status',
              label: isDisabled
                ? t('modules.master.enable', { defaultValue: '启用' })
                : t('modules.master.disable', { defaultValue: '禁用' }),
              danger: !isDisabled,
              disabled: busy,
              confirm: isDisabled
                ? t('modules.master.enableConfirm', {
                    name: record.regionName,
                    defaultValue: `确定启用「${record.regionName}」吗？`,
                  })
                : t('modules.master.disableConfirm', {
                    name: record.regionName,
                    defaultValue: `确定禁用「${record.regionName}」吗？`,
                  }),
              onClick: () => onToggleStatus(record, nextStatus),
            })
          }
          if (canDelete) {
            items.push({
              key: 'delete',
              label: t('common.delete'),
              danger: true,
              disabled: busy,
              confirm: t('quoteRegion.deleteConfirm', {
                name: record.regionName,
              }),
              onClick: () => onDelete(record),
            })
          }
          return <TableActions items={items} />
        },
      })
    }

    return baseColumns
  }, [
    canDelete,
    canUpdate,
    deletingId,
    onDelete,
    onEdit,
    onToggleStatus,
    statusMap,
    t,
    togglingId,
  ])

  const overviewItems = useMemo(() => {
    if (!records.length) {
      return []
    }
    const normalCount = records.filter(
      (item) => item.status === STATUS.NORMAL,
    ).length
    return [
      {
        label: t('modules.overview.normalCount'),
        value: String(normalCount),
      },
    ]
  }, [records, t])

  if (hasError) {
    return (
      <Alert
        type="error"
        showIcon
        title={errorMessage || t('quoteRegion.loadFailed')}
        className="module-grid-warning"
        action={
          <Button
            size="small"
            type="primary"
            icon={<ReloadOutlined />}
            loading={isFetching}
            onClick={onRetry}
          >
            {t('errorBoundary.retry')}
          </Button>
        }
      />
    )
  }

  return (
    <>
      <div ref={shellRef} className="module-table-shell" style={shellStyle}>
        <Table<QuoteRegionRecord>
          rowKey={(record) => String(record.id)}
          size="small"
          bordered
          columns={columns}
          dataSource={records}
          loading={isLoading || isFetching}
          pagination={false}
          rowClassName={(record) =>
            record.status === STATUS.DISABLED ? 'table-row-emphasis' : ''
          }
          locale={{
            emptyText: hasActiveFilters ? (
              <EmptyState
                type="no-result"
                title={t('emptyState.noResult.title')}
                description={t('emptyState.noResult.description')}
                primaryAction={{
                  label: t('emptyState.noResult.resetFilters'),
                  onClick: onResetFilters,
                }}
              />
            ) : (
              <EmptyState
                type="no-data"
                title={t('quoteRegion.empty')}
                primaryAction={
                  canCreate
                    ? {
                        label: t('common.create'),
                        onClick: onCreate,
                      }
                    : undefined
                }
              />
            ),
          }}
          scroll={{ x: 'max-content', y: scrollY }}
        />
      </div>
      <ModuleTablePagination
        total={total}
        currentPage={page}
        pageSize={pageSize}
        currentItemCount={records.length}
        overviewItems={overviewItems}
        onPageChange={onPageChange}
      />
    </>
  )
}
