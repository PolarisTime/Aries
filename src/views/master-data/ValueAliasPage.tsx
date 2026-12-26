import { DiffOutlined, PlusOutlined } from '@ant-design/icons'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Alert, Button, Form, Space } from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchMarketReconciliation } from '@/api/market/steel-quotes'
import {
  createValueAlias,
  deleteValueAlias,
  listValueAliases,
  parseValueAliasDimension,
  updateValueAlias,
  type ValueAliasDimension,
  type ValueAliasInput,
  type ValueAliasRecord,
} from '@/api/master/value-aliases'
import { AppProPage } from '@/components/AppProPage'
import { ModuleTableUtilities } from '@/components/ModuleTableUtilities'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STALE_REALTIME } from '@/constants/query-policies'
import { useDefaultPageSize } from '@/hooks/useDefaultPageSize'
import { usePermissions } from '@/hooks/usePermission'
import { useLayoutTabsStore } from '@/stores/layoutTabsStore'
import { message } from '@/utils/antd-app'
import { hasPermission } from '@/utils/permission'
import { asString } from '@/utils/type-narrowing'
import { MarketReconciliationModal } from '@/views/market/MarketReconciliationModal'
import { ModuleFilterActiveSummary } from '@/views/modules/components/ModuleFilterActiveSummary'
import type { ActiveFilterSummaryItem } from '@/views/modules/components/module-filter-summary-items'
import { netPriceCheckQueryKeys } from '@/views/modules/net-price-check-cache'
import { MasterDictFilterBar } from './MasterDictFilterBar'
import { ValueAliasEditorDialog } from './ValueAliasEditorDialog'
import { ValueAliasTable } from './ValueAliasTable'
import {
  buildValueAliasDimensionOptions,
  type ValueAliasFormValues,
} from './value-alias-form-model'

interface ValueAliasFilters {
  dimension?: ValueAliasDimension
  keyword?: string
}

const EMPTY_DEFAULT_FILTERS = {}

/**
 * 值映射/别名维护页。
 *
 * <p>把「同一含义的多种写法」归一（如品牌「万泰」→「浙江万泰」、类别「直条」→「螺纹钢」）。
 * 与通用主数据页共用同一套 AntD v6 筛选栏、活跃筛选徽章、表格、RBAC 权限守卫与居中 Modal 弹窗。</p>
 */
export function ValueAliasPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<ValueAliasFormValues>()
  const defaultPageSize = useDefaultPageSize()
  const permissions = usePermissions()

  const canCreate = hasPermission(permissions, 'value-aliases:create')
  const canUpdate = hasPermission(permissions, 'value-aliases:update')
  const canDelete = hasPermission(permissions, 'value-aliases:delete')

  const [page, setPage] = useState(1)
  // 用户显式改过每页条数才记 override：运行配置晚到不会覆盖用户选择。
  const [pageSizeOverride, setPageSizeOverride] = useState<number | null>(null)
  const [keyword, setKeyword] = useState('')
  const [dimension, setDimension] = useState<ValueAliasDimension | undefined>()
  const [submittedFilters, setSubmittedFilters] = useState<ValueAliasFilters>(
    {},
  )
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<ValueAliasRecord | null>(
    null,
  )
  const [initialDraft, setInitialDraft] =
    useState<Partial<ValueAliasFormValues> | null>(null)
  const [reconciliationOpen, setReconciliationOpen] = useState(false)

  const pageSize = pageSizeOverride ?? defaultPageSize
  const dimensionOptions = useMemo(
    () => buildValueAliasDimensionOptions(t),
    [t],
  )

  const listQuery = useQuery({
    queryKey: QUERY_KEYS.valueAliases({
      dimension: submittedFilters.dimension,
      keyword: submittedFilters.keyword,
      // 1 基 UI 页码 → 0 基后端 page 参数。
      page: page - 1,
      size: pageSize,
    }),
    queryFn: ({ signal }) =>
      listValueAliases(
        {
          dimension: submittedFilters.dimension,
          keyword: submittedFilters.keyword,
          page: page - 1,
          size: pageSize,
        },
        signal,
      ),
    staleTime: STALE_REALTIME,
    placeholderData: keepPreviousData,
  })

  const reconciliationQuery = useQuery({
    queryKey: QUERY_KEYS.marketReconciliation('MYSTEEL'),
    queryFn: ({ signal }) =>
      fetchMarketReconciliation({ source: 'MYSTEEL' }, signal),
    enabled: editorOpen || reconciliationOpen,
    staleTime: STALE_REALTIME,
  })

  const records = listQuery.data?.content ?? []
  const total = listQuery.data?.totalElements ?? 0
  const errorMessage =
    listQuery.error instanceof Error ? listQuery.error.message.trim() : ''

  const refreshList = () => {
    queryClient.removeQueries({
      queryKey: netPriceCheckQueryKeys.quoteRowsBase,
    })
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['value-aliases'] }),
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.priceCompare.materialPriceMatchesBase,
      }),
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.marketReconciliationBase,
      }),
    ])
  }

  const openEditor = (
    record: ValueAliasRecord | null,
    draft: Partial<ValueAliasFormValues> | null = null,
  ) => {
    if (!record && !canCreate) return
    if (record && !canUpdate) return
    setEditingRecord(record)
    setInitialDraft(record ? null : draft)
    form.resetFields()
    setEditorOpen(true)
  }

  const closeEditor = () => {
    setEditorOpen(false)
    setEditingRecord(null)
    setInitialDraft(null)
    form.resetFields()
  }

  const saveMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string | null
      payload: ValueAliasInput
    }) => (id ? updateValueAlias(id, payload) : createValueAlias(payload)),
    onSuccess: async (_record, variables) => {
      closeEditor()
      message.success(
        variables.id
          ? t('valueAlias.updateSuccess')
          : t('valueAlias.createSuccess'),
      )
      await refreshList()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteValueAlias(id),
    onSuccess: async () => {
      message.success(t('valueAlias.deleteSuccess'))
      // 删掉当前页最后一条时退回上一页，避免停在空白页。
      if (records.length === 1 && page > 1) {
        setPage(page - 1)
      }
      await refreshList()
    },
  })

  const applyFilters = (next: ValueAliasFilters) => {
    setPage(1)
    setSubmittedFilters(next)
  }

  const handleSearch = () => {
    applyFilters({ dimension, keyword: keyword.trim() || undefined })
  }

  const handleDimensionChange = (value: ValueAliasDimension | undefined) => {
    const parsed = parseValueAliasDimension(value) ?? undefined
    setDimension(parsed)
    applyFilters({ dimension: parsed, keyword: keyword.trim() || undefined })
  }

  const handleKeywordClear = () => {
    setKeyword('')
    applyFilters({ dimension, keyword: undefined })
  }

  const handleResetFilters = () => {
    setKeyword('')
    setDimension(undefined)
    applyFilters({})
  }

  const handleRemoveActiveFilter = (key: string) => {
    if (key === 'keyword') {
      handleKeywordClear()
      return
    }
    if (key === 'dimension') {
      handleDimensionChange(undefined)
    }
  }

  const handlePageChange = (nextPage: number, nextPageSize: number) => {
    if (nextPageSize !== pageSize) {
      setPageSizeOverride(nextPageSize)
    }
    setPage(nextPage)
  }

  const activeFilterItems = useMemo<ActiveFilterSummaryItem[]>(() => {
    const items: ActiveFilterSummaryItem[] = []
    if (submittedFilters.keyword) {
      items.push({
        key: 'keyword',
        label: t('modules.filter.keyword'),
        value: submittedFilters.keyword,
      })
    }
    if (submittedFilters.dimension) {
      const matched = dimensionOptions.find(
        (opt) => opt.value === submittedFilters.dimension,
      )
      items.push({
        key: 'dimension',
        label: t('valueAlias.dimension'),
        value: matched?.label ?? submittedFilters.dimension,
      })
    }
    return items
  }, [
    dimensionOptions,
    submittedFilters.dimension,
    submittedFilters.keyword,
    t,
  ])

  const hasActiveFilters = activeFilterItems.length > 0

  return (
    <AppProPage
      className="value-alias-page"
      title={t('pages.value-alias')}
      description={t('valueAlias.description')}
    >
      <div className="page-stack module-page-stack">
        <section className="module-grid-workspace">
          <MasterDictFilterBar<ValueAliasDimension>
            keyword={keyword}
            keywordAriaLabel={t('valueAlias.keywordLabel')}
            keywordPlaceholder={t('valueAlias.keywordPlaceholder')}
            keywordActive={Boolean(submittedFilters.keyword)}
            selectLabel={t('valueAlias.dimension')}
            selectPlaceholder={t('valueAlias.dimensionFilter')}
            selectValue={dimension}
            selectOptions={dimensionOptions}
            onKeywordChange={setKeyword}
            onKeywordClear={handleKeywordClear}
            onSelectChange={handleDimensionChange}
            onSearch={handleSearch}
            onReset={handleResetFilters}
          />

          <div className="module-grid-command-region">
            <div className="module-table-toolbar">
              <Space wrap className="module-table-actions">
                {canCreate ? (
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => openEditor(null)}
                  >
                    {t('common.create')}
                  </Button>
                ) : null}
                <Button
                  icon={<DiffOutlined />}
                  onClick={() => setReconciliationOpen(true)}
                >
                  {t('marketReconciliation.button')}
                </Button>
              </Space>
              <ModuleTableUtilities
                leading={
                  <ModuleFilterActiveSummary
                    submittedFilters={
                      submittedFilters as Record<string, unknown>
                    }
                    defaultFilters={EMPTY_DEFAULT_FILTERS}
                    items={activeFilterItems}
                    onRemoveItem={handleRemoveActiveFilter}
                    onClear={handleResetFilters}
                  />
                }
                selectedCount={0}
                isFetching={listQuery.isFetching}
                onRefresh={() => void listQuery.refetch()}
              />
            </div>
          </div>

          {/* 业务边界说明：只做同义归一，不做跨语义合并（直条→螺纹钢合法，螺纹钢→盘螺非法）。 */}
          <Alert
            type="info"
            showIcon
            className="master-dict-notice"
            title={t('valueAlias.ruleNotice')}
          />

          <ValueAliasTable
            records={records}
            total={total}
            page={page}
            pageSize={pageSize}
            isLoading={listQuery.isLoading}
            isFetching={listQuery.isFetching}
            hasError={listQuery.isError}
            errorMessage={errorMessage}
            hasActiveFilters={hasActiveFilters}
            canCreate={canCreate}
            canUpdate={canUpdate}
            canDelete={canDelete}
            deletingId={
              deleteMutation.isPending
                ? (deleteMutation.variables ?? null)
                : null
            }
            onPageChange={handlePageChange}
            onRetry={() => void listQuery.refetch()}
            onResetFilters={handleResetFilters}
            onCreate={() => openEditor(null)}
            onEdit={(record) => openEditor(record)}
            onDelete={(record) => {
              if (!canDelete) return
              deleteMutation.mutate(asString(record.id))
            }}
          />
        </section>

        <ValueAliasEditorDialog
          open={editorOpen}
          editing={editingRecord}
          initialDraft={initialDraft}
          reconciliation={reconciliationQuery.data}
          form={form}
          // 即时提示「同维度源写法重复」用的是当前页已加载记录，跨页冲突由后端 422 兜底。
          records={records}
          saving={saveMutation.isPending}
          onSubmit={(payload) =>
            saveMutation.mutate({ id: editingRecord?.id ?? null, payload })
          }
          onClose={closeEditor}
        />

        <MarketReconciliationModal
          open={reconciliationOpen}
          onClose={() => setReconciliationOpen(false)}
          onCreateAlias={
            canCreate
              ? (draft) => {
                  setReconciliationOpen(false)
                  openEditor(null, draft)
                }
              : undefined
          }
          onNavigateMasterMaterial={() => {
            setReconciliationOpen(false)
            useLayoutTabsStore.getState().openTab({ pathname: '/material' })
          }}
        />
      </div>
    </AppProPage>
  )
}
