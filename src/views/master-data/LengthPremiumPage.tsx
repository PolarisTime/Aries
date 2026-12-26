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
  createLengthPremium,
  deleteLengthPremium,
  type LengthPremiumInput,
  type LengthPremiumRecord,
  type LengthPremiumStatus,
  lengthPremiumInputSchema,
  listLengthPremiums,
  parseLengthPremiumStatus,
  updateLengthPremium,
} from '@/api/master/length-premiums'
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
import { LengthPremiumEditorDialog } from './LengthPremiumEditorDialog'
import { LengthPremiumTable } from './LengthPremiumTable'
import {
  buildLengthPremiumStatusOptions,
  type LengthPremiumFormValues,
  toLengthPremiumFormValues,
  toLengthPremiumInputDraft,
} from './length-premium-form-model'
import { MasterDictFilterBar } from './MasterDictFilterBar'

interface LengthPremiumFilters {
  status?: LengthPremiumStatus
  keyword?: string
}

const EMPTY_DEFAULT_FILTERS = {}

/**
 * 定尺加价维护页。
 *
 * <p>行情匹配时按定尺对基准价加价（「12 米 +30 元/吨」）。列表默认按排序号升序
 * （后端已处理），与通用主数据页共用同一套 AntD v6 筛选、活跃条件徽章、表格、
 * 启停切换、RBAC 权限守卫与居中 Modal 表单交互。</p>
 */
export function LengthPremiumPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<LengthPremiumFormValues>()
  const defaultPageSize = useDefaultPageSize()
  const permissions = usePermissions()

  const canCreate = hasPermission(permissions, 'length-premiums:create')
  const canUpdate = hasPermission(permissions, 'length-premiums:update')
  const canDelete = hasPermission(permissions, 'length-premiums:delete')

  const [page, setPage] = useState(1)
  // 用户显式改过每页条数才记 override：运行配置晚到不会覆盖用户选择。
  const [pageSizeOverride, setPageSizeOverride] = useState<number | null>(null)
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<LengthPremiumStatus | undefined>()
  const [submittedFilters, setSubmittedFilters] =
    useState<LengthPremiumFilters>({})
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingRecord, setEditingRecord] =
    useState<LengthPremiumRecord | null>(null)

  const pageSize = pageSizeOverride ?? defaultPageSize
  const statusOptions = useMemo(() => buildLengthPremiumStatusOptions(t), [t])

  const listQuery = useQuery({
    queryKey: QUERY_KEYS.lengthPremiums({
      status: submittedFilters.status,
      keyword: submittedFilters.keyword,
      // 1 基 UI 页码 → 0 基后端 page 参数。
      page: page - 1,
      size: pageSize,
    }),
    queryFn: ({ signal }) =>
      listLengthPremiums(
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
   * 维护后刷新两处缓存：本页列表 + **选项缓存**。
   *
   * <p>选项缓存（`masterOptions.lengthPremiums`）被材料录入的长度下拉与比价页的加价/排序共用。
   * 写成功后两处一起失效，确保新建/修改定尺立刻反映到材料下拉与比价页。</p>
   */
  const refreshList = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['length-premiums'] }),
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.masterOptions.lengthPremiums,
      }),
    ])

  const openEditor = (record: LengthPremiumRecord | null) => {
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
      payload: LengthPremiumInput
    }) =>
      id ? updateLengthPremium(id, payload) : createLengthPremium(payload),
    onSuccess: async (_record, variables) => {
      closeEditor()
      message.success(
        variables.id
          ? t('lengthPremium.updateSuccess')
          : t('lengthPremium.createSuccess'),
      )
      await refreshList()
    },
  })

  const toggleStatusMutation = useMutation({
    mutationFn: ({
      record,
      nextStatus,
    }: {
      record: LengthPremiumRecord
      nextStatus: LengthPremiumStatus
    }) => {
      const formValues = {
        ...toLengthPremiumFormValues(record),
        status: nextStatus,
      }
      const payload = lengthPremiumInputSchema.parse(
        toLengthPremiumInputDraft(formValues),
      )
      return updateLengthPremium(asString(record.id), payload)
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
    mutationFn: (id: string) => deleteLengthPremium(id),
    onSuccess: async () => {
      message.success(t('lengthPremium.deleteSuccess'))
      // 删掉当前页最后一条时退回上一页，避免停在空白页。
      if (records.length === 1 && page > 1) {
        setPage(page - 1)
      }
      await refreshList()
    },
  })

  const applyFilters = (next: LengthPremiumFilters) => {
    setPage(1)
    setSubmittedFilters(next)
  }

  const handleSearch = () => {
    applyFilters({ status, keyword: keyword.trim() || undefined })
  }

  const handleStatusChange = (value: LengthPremiumStatus | undefined) => {
    const parsed = parseLengthPremiumStatus(value) ?? undefined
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
        label: t('lengthPremium.status'),
        value: matched?.label ?? submittedFilters.status,
      })
    }
    return items
  }, [statusOptions, submittedFilters.keyword, submittedFilters.status, t])

  const hasActiveFilters = activeFilterItems.length > 0

  return (
    <AppProPage
      className="length-premium-page"
      title={t('pages.length-premium')}
      description={t('lengthPremium.description')}
    >
      <div className="page-stack module-page-stack">
        <section className="module-grid-workspace">
          <MasterDictFilterBar<LengthPremiumStatus>
            keyword={keyword}
            keywordAriaLabel={t('lengthPremium.keywordLabel')}
            keywordPlaceholder={t('lengthPremium.keywordPlaceholder')}
            keywordActive={Boolean(submittedFilters.keyword)}
            selectLabel={t('lengthPremium.status')}
            selectPlaceholder={t('lengthPremium.statusFilter')}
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

          {/* 业务口径说明：加价按元/吨计入匹配价，负数表示优惠而非异常输入。 */}
          <Alert
            type="info"
            showIcon
            className="master-dict-notice"
            title={t('lengthPremium.ruleNotice')}
          />

          <LengthPremiumTable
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

        <LengthPremiumEditorDialog
          open={editorOpen}
          editing={editingRecord}
          form={form}
          // 即时提示「定尺名称重复」用的是当前页已加载记录，跨页冲突由后端 422 兜底。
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
