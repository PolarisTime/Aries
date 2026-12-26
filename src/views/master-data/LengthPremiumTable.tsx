import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  LengthPremiumRecord,
  LengthPremiumStatus,
} from '@/api/master/length-premiums'
import { EmptyState } from '@/components/EmptyState'
import { StatusTag } from '@/components/StatusTag'
import { type ActionItem, TableActions } from '@/components/TableActions'
import { STATUS } from '@/constants/status-constants'
import { formatDateTime } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'
import { ModuleTablePagination } from '@/views/modules/components/ModuleTablePagination'
import { useTableBodyScrollY } from '@/views/modules/components/use-table-body-scroll-y'
import {
  buildLengthPremiumStatusMap,
  formatPremium,
} from './length-premium-form-model'

interface Props {
  records: LengthPremiumRecord[]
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
  onEdit: (record: LengthPremiumRecord) => void
  onToggleStatus: (
    record: LengthPremiumRecord,
    nextStatus: LengthPremiumStatus,
  ) => void
  onDelete: (record: LengthPremiumRecord) => void
}

export function LengthPremiumTable({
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

  const statusMap = useMemo(() => buildLengthPremiumStatusMap(t), [t])

  const columns = useMemo<ColumnsType<LengthPremiumRecord>>(() => {
    const baseColumns: ColumnsType<LengthPremiumRecord> = [
      {
        title: t('lengthPremium.lengthName'),
        dataIndex: 'lengthName',
        key: 'lengthName',
        width: 160,
        ellipsis: true,
      },
      {
        title: t('lengthPremium.premium'),
        dataIndex: 'premium',
        key: 'premium',
        width: 140,
        align: 'right',
        className: 'tabular-nums',
        // 正负号由 formatPremium 统一给出：列、测试共用一个口径，不在渲染处另写算式。
        render: (_value, record) => {
          const text = formatPremium(record.premium)
          const className =
            typeof record.premium === 'number' && record.premium > 0
              ? 'master-dict-premium--positive'
              : typeof record.premium === 'number' && record.premium < 0
                ? 'master-dict-premium--negative'
                : undefined
          return <span className={className}>{text}</span>
        },
      },
      {
        title: t('lengthPremium.sortOrder'),
        dataIndex: 'sortOrder',
        key: 'sortOrder',
        width: 96,
        align: 'right',
        className: 'tabular-nums',
      },
      {
        title: t('lengthPremium.status'),
        dataIndex: 'status',
        key: 'status',
        width: 100,
        align: 'center',
        render: (_value, record) => (
          <StatusTag status={record.status} statusMap={statusMap} />
        ),
      },
      {
        // 打印规格后缀（如 `*12`）：打印时追加到商品规格之后；空/缺失统一显示 '—'。
        title: t('lengthPremium.specSuffix'),
        dataIndex: 'specSuffix',
        key: 'specSuffix',
        width: 140,
        ellipsis: true,
        render: (_value, record) => asString(record.specSuffix).trim() || '—',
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
          const nextStatus: LengthPremiumStatus = isDisabled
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
                    name: record.lengthName,
                    defaultValue: `确定启用「${record.lengthName}」吗？`,
                  })
                : t('modules.master.disableConfirm', {
                    name: record.lengthName,
                    defaultValue: `确定禁用「${record.lengthName}」吗？`,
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
              confirm: t('lengthPremium.deleteConfirm', {
                name: record.lengthName,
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

  // 不重复展示与右侧分页范围（第 X-Y 条 / 共 Z 条）重复的总记录数，仅展示本页正常条数分解。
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
        title={errorMessage || t('lengthPremium.loadFailed')}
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
        <Table<LengthPremiumRecord>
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
                title={t('lengthPremium.empty')}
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
