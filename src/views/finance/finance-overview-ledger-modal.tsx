import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Alert, Button, Modal, Space, Table, Tag } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getCashLedger } from '@/api/finance/cash-ledger'
import type { FinanceBalance } from '@/api/finance/finance-overview'
import { formatDocumentReferenceText } from '@/components/document-reference/document-reference-utils'
import { EmptyState } from '@/components/EmptyState'
import { QUERY_KEYS } from '@/constants/query-keys'
import { formatDate } from '@/utils/formatters'
import {
  buildCounterpartyLedgerQuery,
  formatCashLedgerFlowType,
} from './finance-overview-support'

const DEFAULT_LEDGER_PAGE_SIZE = 20

export function FinanceCounterpartyLedgerModal({
  balance,
  formatAmount,
  onClose,
  open,
}: {
  balance: FinanceBalance | null
  formatAmount: (value: number | undefined) => string
  onClose: () => void
  open: boolean
}) {
  const { t } = useTranslation()
  const balanceKey = String(balance?.key ?? '')
  const [paginationState, setPaginationState] = useState({
    balanceKey,
    page: 1,
    pageSize: DEFAULT_LEDGER_PAGE_SIZE,
  })
  const currentPage =
    paginationState.balanceKey === balanceKey ? paginationState.page : 1
  const pageSize =
    paginationState.balanceKey === balanceKey
      ? paginationState.pageSize
      : DEFAULT_LEDGER_PAGE_SIZE
  const queryParams = balance
    ? buildCounterpartyLedgerQuery(balance, currentPage - 1, pageSize)
    : undefined
  const query = useQuery({
    queryKey: [
      ...QUERY_KEYS.counterpartyLedger(balanceKey),
      currentPage,
      pageSize,
    ],
    queryFn: ({ signal }) => {
      if (!queryParams) {
        throw new Error(t('receiptReconcile.missingCounterparty'))
      }
      return getCashLedger(queryParams, signal)
    },
    enabled: open && Boolean(balance),
    placeholderData: keepPreviousData,
  })
  const rows = query.data?.page.content || []
  const total = query.data?.page.totalElements ?? rows.length
  return (
    <Modal
      centered
      destroyOnHidden
      footer={null}
      mask={{ blur: true }}
      open={open}
      onCancel={onClose}
      title={
        <Space size={8}>
          <span>
            {balance
              ? t('receiptReconcile.ledgerTitle', {
                  name: balance.counterpartyName,
                })
              : t('receiptReconcile.ledgerDetail')}
          </span>
          <Tag color="blue">{t('receiptReconcile.flowTitle')}</Tag>
        </Space>
      }
      width="min(960px, calc(100vw - 32px))"
    >
      {query.isError ? (
        <Alert
          type="error"
          showIcon
          title={t('receiptReconcile.loadLedgerFailed')}
          action={
            <Button onClick={() => void query.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        <Table
          size="small"
          bordered
          rowKey="key"
          loading={query.isFetching}
          dataSource={rows}
          pagination={{
            current: currentPage,
            pageSize,
            total,
            size: 'small',
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (count) => t('common.total', { count }),
            onChange: (nextPage, nextPageSize) => {
              setPaginationState({
                balanceKey,
                page: nextPageSize === pageSize ? nextPage : 1,
                pageSize: nextPageSize,
              })
            },
          }}
          scroll={{ x: 760, y: 440 }}
          locale={{
            emptyText: (
              <EmptyState type="no-data" title={t('financeDetail.empty')} />
            ),
          }}
          columns={[
            {
              title: t('receiptReconcile.date'),
              dataIndex: 'businessDate',
              width: 110,
              className: 'tabular-nums',
              render: (value: string) => formatDate(value),
            },
            {
              title: t('receiptReconcile.flowType'),
              dataIndex: 'flowType',
              width: 100,
              render: (value: unknown) => formatCashLedgerFlowType(t, value),
            },
            {
              title: t('receiptReconcile.documentNo'),
              dataIndex: 'documentNo',
              width: 160,
              className: 'tabular-nums',
              // 单号只展示纯文本（文本口径见 formatDocumentReferenceText）
              render: (value: string) =>
                formatDocumentReferenceText(value) || '-',
            },
            {
              title: t('receiptReconcile.income'),
              dataIndex: 'incomeAmount',
              align: 'right' as const,
              className: 'tabular-nums',
              width: 120,
              render: formatAmount,
            },
            {
              title: t('receiptReconcile.expense'),
              dataIndex: 'expenseAmount',
              align: 'right' as const,
              className: 'tabular-nums',
              width: 120,
              render: formatAmount,
            },
          ]}
        />
      )}
    </Modal>
  )
}
