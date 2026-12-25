import type { TableColumnsType, TableProps } from 'antd'
import { Table } from 'antd'
import { useTranslation } from 'react-i18next'
import type { FinanceBalance } from '@/api/finance/finance-overview'
import { EmptyState } from '@/components/EmptyState'
import type { ModuleOverviewItem } from '@/types/module-page'
import { ModuleTablePagination } from '@/views/modules/components/ModuleTablePagination'
import { useTableBodyScrollY } from '@/views/modules/components/use-table-body-scroll-y'

const EMPTY_OVERVIEW_ITEMS: ModuleOverviewItem[] = []

/** 往来余额表格：列渲染、分页与空态展示 */
export function FinanceOverviewTableSection({
  components,
  columns,
  loading,
  onPageChange,
  page,
  pageSize,
  queryEnabled,
  rows,
  scrollX,
  total,
}: {
  columns: TableColumnsType<FinanceBalance>
  components: TableProps<FinanceBalance>['components']
  loading: boolean
  onPageChange: (page: number, pageSize: number) => void
  page: number
  pageSize: number
  queryEnabled: boolean
  rows: FinanceBalance[]
  scrollX: number
  total: number
}) {
  const { shellRef, scrollY, shellStyle } = useTableBodyScrollY()
  const { t } = useTranslation()
  return (
    <>
      <section className="finance-overview-table">
        <div ref={shellRef} className="module-table-shell" style={shellStyle}>
          <Table
            rowKey="key"
            size="small"
            bordered
            columns={columns}
            components={components}
            dataSource={rows}
            loading={loading}
            scroll={{ x: scrollX, y: scrollY }}
            locale={{
              emptyText: (
                <EmptyState
                  type="no-data"
                  title={
                    queryEnabled
                      ? t('finance.overview.emptyBalances')
                      : t('finance.overview.selectSettlementCompany')
                  }
                />
              ),
            }}
            pagination={false}
          />
        </div>
      </section>
      <ModuleTablePagination
        total={total}
        currentPage={page}
        pageSize={pageSize}
        currentItemCount={rows.length}
        overviewItems={EMPTY_OVERVIEW_ITEMS}
        onPageChange={onPageChange}
      />
    </>
  )
}
