import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ValueAliasRecord } from '@/api/master/value-aliases'
import { EmptyState } from '@/components/EmptyState'
import { type ActionItem, TableActions } from '@/components/TableActions'
import { formatDateTime } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'
import { ModuleTablePagination } from '@/views/modules/components/ModuleTablePagination'
import { useTableBodyScrollY } from '@/views/modules/components/use-table-body-scroll-y'
import { formatValueAliasDimension } from './value-alias-form-model'

/**
 * 维度标签色板：四色全部落在 `antd-theme.ts` 的 `TAG_TEXT_COLOR_OVERRIDES`
 * 明暗双主题 AA 达标集合内（blue / green / orange / cyan），避免深色模式下 `purple` 对比度退化。
 */
const DIMENSION_TAG_COLORS: Record<string, string> = {
  CATEGORY: 'blue',
  MATERIAL: 'green',
  LENGTH: 'orange',
  BRAND: 'cyan',
}

const EMPTY_OVERVIEW_ITEMS: never[] = []

interface Props {
  records: ValueAliasRecord[]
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
  onPageChange: (page: number, pageSize: number) => void
  onRetry: () => void
  onResetFilters: () => void
  onCreate: () => void
  onEdit: (record: ValueAliasRecord) => void
  onDelete: (record: ValueAliasRecord) => void
}

export function ValueAliasTable({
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
  onPageChange,
  onRetry,
  onResetFilters,
  onCreate,
  onEdit,
  onDelete,
}: Props) {
  const { t } = useTranslation()
  const { shellRef, scrollY, shellStyle } = useTableBodyScrollY()

  const columns = useMemo<ColumnsType<ValueAliasRecord>>(() => {
    const baseColumns: ColumnsType<ValueAliasRecord> = [
      {
        title: t('valueAlias.dimension'),
        dataIndex: 'dimension',
        key: 'dimension',
        width: 110,
        align: 'center',
        render: (_value, record) => (
          <Tag
            variant="filled"
            color={DIMENSION_TAG_COLORS[record.dimension] ?? 'default'}
          >
            {formatValueAliasDimension(t, record.dimension)}
          </Tag>
        ),
      },
      {
        title: t('valueAlias.sourceValue'),
        dataIndex: 'sourceValue',
        key: 'sourceValue',
        width: 220,
        ellipsis: true,
      },
      {
        title: t('valueAlias.targetValue'),
        dataIndex: 'targetValue',
        key: 'targetValue',
        width: 220,
        ellipsis: true,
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
        width: canUpdate && canDelete ? 140 : 88,
        fixed: 'right',
        render: (_value, record) => {
          const items: ActionItem[] = []
          const busy = deletingId === record.id
          if (canUpdate) {
            items.push({
              key: 'edit',
              label: t('common.edit'),
              disabled: busy,
              onClick: () => onEdit(record),
            })
          }
          if (canDelete) {
            items.push({
              key: 'delete',
              label: t('common.delete'),
              danger: true,
              disabled: busy,
              confirm: t('valueAlias.deleteConfirm', {
                source: record.sourceValue,
                target: record.targetValue,
              }),
              onClick: () => onDelete(record),
            })
          }
          return <TableActions items={items} />
        },
      })
    }

    return baseColumns
  }, [canDelete, canUpdate, deletingId, onDelete, onEdit, t])

  if (hasError) {
    return (
      <Alert
        type="error"
        showIcon
        title={errorMessage || t('valueAlias.loadFailed')}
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
        <Table<ValueAliasRecord>
          rowKey={(record) => String(record.id)}
          size="small"
          bordered
          columns={columns}
          dataSource={records}
          loading={isLoading || isFetching}
          pagination={false}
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
                title={t('valueAlias.empty')}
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
      {/* 右侧分页区已展示「第 X-Y 条 / 共 Z 条」，不再于左侧重复渲染记录数。 */}
      <ModuleTablePagination
        total={total}
        currentPage={page}
        pageSize={pageSize}
        currentItemCount={records.length}
        overviewItems={EMPTY_OVERVIEW_ITEMS}
        onPageChange={onPageChange}
      />
    </>
  )
}
