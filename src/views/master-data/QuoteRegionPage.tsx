import { PlusOutlined } from '@ant-design/icons'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Alert, Button, Form, Space } from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createQuoteRegion,
  deleteQuoteRegion,
  listQuoteRegions,
  parseQuoteRegionStatus,
  type QuoteRegionInput,
  type QuoteRegionRecord,
  type QuoteRegionStatus,
  quoteRegionInputSchema,
  updateQuoteRegion,
} from '@/api/master/quote-regions'
import { AppProPage } from '@/components/AppProPage'
import { ModuleTableUtilities } from '@/components/ModuleTableUtilities'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STALE_REALTIME } from '@/constants/query-policies'
import { STATUS } from '@/constants/status-constants'
import { useDefaultPageSize } from '@/hooks/useDefaultPageSize'
import { usePermissions } from '@/hooks/usePermission'
import { message } from '@/utils/antd-app'
import { hasPermission } from '@/utils/permission'
import { asString } from '@/utils/type-narrowing'
import { ModuleFilterActiveSummary } from '@/views/modules/components/ModuleFilterActiveSummary'
import type { ActiveFilterSummaryItem } from '@/views/modules/components/module-filter-summary-items'
import { MasterDictFilterBar } from './MasterDictFilterBar'
import { QuoteRegionEditorDialog } from './QuoteRegionEditorDialog'
import { QuoteRegionTable } from './QuoteRegionTable'
import {
  buildQuoteRegionStatusOptions,
  type QuoteRegionFormValues,
  toQuoteRegionFormValues,
  toQuoteRegionInputDraft,
} from './quote-region-form-model'

interface QuoteRegionFilters {
  status?: QuoteRegionStatus
  keyword?: string
}

const EMPTY_DEFAULT_FILTERS = {}

/**
 * 取价地区维护页。
 *
 * <p>维护西本行情抓取的城市清单与子域名（杭州 → hangzhou）。维护成功后同时失效
 * 本页列表与 `QUERY_KEYS.runtimeConfig` 缓存，使项目资料与行情页的地区下拉立即同步。</p>
 */
export function QuoteRegionPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<QuoteRegionFormValues>()
  const defaultPageSize = useDefaultPageSize()
  const permissions = usePermissions()

  const canCreate = hasPermission(permissions, 'quote-regions:create')
  const canUpdate = hasPermission(permissions, 'quote-regions:update')
  const canDelete = hasPermission(permissions, 'quote-regions:delete')

  const [page, setPage] = useState(1)
  // 用户显式改过每页条数才记 override：运行配置晚到不会覆盖用户选择。
  const [pageSizeOverride, setPageSizeOverride] = useState<number | null>(null)
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<QuoteRegionStatus | undefined>()
  const [submittedFilters, setSubmittedFilters] = useState<QuoteRegionFilters>(
    {},
  )
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<QuoteRegionRecord | null>(
    null,
  )

  const pageSize = pageSizeOverride ?? defaultPageSize
  const statusOptions = useMemo(() => buildQuoteRegionStatusOptions(t), [t])

  const listQuery = useQuery({
    queryKey: QUERY_KEYS.quoteRegions({
      status: submittedFilters.status,
      keyword: submittedFilters.keyword,
      // 1 基 UI 页码 → 0 基后端 page 参数。
      page: page - 1,
      size: pageSize,
    }),
    queryFn: ({ signal }) =>
      listQuoteRegions(
        {
          status: submittedFilters.status,
          keyword: submittedFilters.keyword,
          page: page - 1,
          size: pageSize,
        },
        signal,
      ),
    staleTime: STALE_REALTIME,
    placeholderData: keepPreviousData,
  })

  const records = listQuery.data?.content ?? []
  const total = listQuery.data?.totalElements ?? 0
  const errorMessage =
    listQuery.error instanceof Error ? listQuery.error.message.trim() : ''

  /**
   * 维护后同时失效本页列表与 runtime-config 缓存：
   * 项目资料的「取价地区」下拉与行情同步工具栏从 runtimeConfig.business.quoteRegions 读取城市清单。
   */
  const refreshList = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['quote-regions'] }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.runtimeConfig }),
    ])

  const openEditor = (record: QuoteRegionRecord | null) => {
    if (!record && !canCreate) return
    if (record && !canUpdate) return
    setEditingRecord(record)
    form.resetFields()
    setEditorOpen(true)
  }

  const closeEditor = () => {
    setEditorOpen(false)
    setEditingRecord(null)
    form.resetFields()
  }

  const saveMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string | null
      payload: QuoteRegionInput
    }) => (id ? updateQuoteRegion(id, payload) : createQuoteRegion(payload)),
    onSuccess: async (_record, variables) => {
      closeEditor()
      message.success(
        variables.id
          ? t('quoteRegion.updateSuccess')
          : t('quoteRegion.createSuccess'),
      )
      await refreshList()
    },
  })

  const toggleStatusMutation = useMutation({
    mutationFn: ({
      record,
      nextStatus,
    }: {
      record: QuoteRegionRecord
      nextStatus: QuoteRegionStatus
    }) => {
      const formValues = {
        ...toQuoteRegionFormValues(record),
        status: nextStatus,
      }
      const payload = quoteRegionInputSchema.parse(
        toQuoteRegionInputDraft(formValues),
      )
      return updateQuoteRegion(asString(record.id), payload)
    },
    onSuccess: async (_record, variables) => {
      message.success(
        variables.nextStatus === STATUS.NORMAL
          ? t('modules.master.enableSuccess', { defaultValue: '已启用' })
          : t('modules.master.disableSuccess', { defaultValue: '已禁用' }),
      )
      await refreshList()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteQuoteRegion(id),
    onSuccess: async () => {
      message.success(t('quoteRegion.deleteSuccess'))
      // 删掉当前页最后一条时退回上一页，避免停在空白页。
      if (records.length === 1 && page > 1) {
        setPage(page - 1)
      }
      await refreshList()
    },
  })

  const applyFilters = (next: QuoteRegionFilters) => {
    setPage(1)
    setSubmittedFilters(next)
  }

  const handleSearch = () => {
    applyFilters({ status, keyword: keyword.trim() || undefined })
  }

  const handleStatusChange = (value: QuoteRegionStatus | undefined) => {
    const parsed = parseQuoteRegionStatus(value) ?? undefined
    setStatus(parsed)
    applyFilters({ status: parsed, keyword: keyword.trim() || undefined })
  }

  const handleKeywordClear = () => {
    setKeyword('')
    applyFilters({ status, keyword: undefined })
  }

  const handleResetFilters = () => {
    setKeyword('')
    setStatus(undefined)
    applyFilters({})
  }

  const handleRemoveActiveFilter = (key: string) => {
    if (key === 'keyword') {
      handleKeywordClear()
      return
    }
    if (key === 'status') {
      handleStatusChange(undefined)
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
    if (submittedFilters.status) {
      const matched = statusOptions.find(
        (opt) => opt.value === submittedFilters.status,
      )
      items.push({
        key: 'status',
        label: t('quoteRegion.status'),
        value: matched?.label ?? submittedFilters.status,
      })
    }
    return items
  }, [statusOptions, submittedFilters.keyword, submittedFilters.status, t])

  const hasActiveFilters = activeFilterItems.length > 0

  return (
    <AppProPage
      className="quote-region-page"
      title={t('pages.quote-region')}
      description={t('quoteRegion.description')}
    >
      <div className="page-stack module-page-stack">
        <section className="module-grid-workspace">
          <MasterDictFilterBar<QuoteRegionStatus>
            keyword={keyword}
            keywordAriaLabel={t('quoteRegion.keywordLabel')}
            keywordPlaceholder={t('quoteRegion.keywordPlaceholder')}
            keywordActive={Boolean(submittedFilters.keyword)}
            selectLabel={t('quoteRegion.status')}
            selectPlaceholder={t('quoteRegion.statusFilter')}
            selectValue={status}
            selectOptions={statusOptions}
            onKeywordChange={setKeyword}
            onKeywordClear={handleKeywordClear}
            onSelectChange={handleStatusChange}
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

          {/* 业务口径说明：slug 直接拼进抓取主机名，且不要"纠正"西本自有拼写（成都 chengdo）。 */}
          <Alert
            type="info"
            showIcon
            className="master-dict-notice"
            title={t('quoteRegion.ruleNotice')}
          />

          <QuoteRegionTable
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
            togglingId={
              toggleStatusMutation.isPending
                ? (toggleStatusMutation.variables?.record.id ?? null)
                : null
            }
            onPageChange={handlePageChange}
            onRetry={() => void listQuery.refetch()}
            onResetFilters={handleResetFilters}
            onCreate={() => openEditor(null)}
            onEdit={(record) => openEditor(record)}
            onToggleStatus={(record, nextStatus) => {
              if (!canUpdate) return
              toggleStatusMutation.mutate({ record, nextStatus })
            }}
            onDelete={(record) => {
              if (!canDelete) return
              deleteMutation.mutate(asString(record.id))
            }}
          />
        </section>

        <QuoteRegionEditorDialog
          open={editorOpen}
          editing={editingRecord}
          form={form}
          // 即时提示「城市名/子域名重复」用的是当前页已加载记录，跨页冲突由后端 422 兜底。
          records={records}
          saving={saveMutation.isPending}
          onSubmit={(payload) =>
            saveMutation.mutate({ id: editingRecord?.id ?? null, payload })
          }
          onClose={closeEditor}
        />
      </div>
    </AppProPage>
  )
}
