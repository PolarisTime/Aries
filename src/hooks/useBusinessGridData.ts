import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { fetchAttachmentCounts } from '@/api/business/business-attachments'
import { getModuleConfig } from '@/api/contracts/module-contracts'
import type { AppPageDefinition } from '@/config/page-registry'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useDefaultPageSize } from '@/hooks/useDefaultPageSize'
import { useExcelExport } from '@/hooks/useExcelExport'
import { useInfiniteBusinessItems } from '@/hooks/useInfiniteBusinessItems'
import {
  buildDefaultModuleFilters,
  useModuleFilters,
} from '@/hooks/useModuleFilters'
import { useModulePageConfig } from '@/hooks/useModulePageConfig'
import { useModuleQueryRefresh } from '@/hooks/useModuleQueryRefresh'
import { useModuleRecordHelpers } from '@/hooks/useModuleRecordHelpers'
import { usePermissions } from '@/hooks/usePermission'
import type { ModuleKey } from '@/module-system/core/module-key'
import type {
  ModuleActionDefinition,
  ModulePageConfig,
  ModuleRecord,
} from '@/types/module-page'
import { hasPermission } from '@/utils/permission'

interface Props {
  moduleKey: ModuleKey
  pageDef: AppPageDefinition
  initialConfig?: ModulePageConfig
}

function createEmptyConfig(moduleKey: ModuleKey): ModulePageConfig {
  return {
    key: moduleKey,
    title: '',
    kicker: '',
    description: '',
    filters: [],
    columns: [],
    detailFields: [],
    data: [],
    buildOverview: () => [],
  }
}

function isListExportAction(action: ModuleActionDefinition) {
  return (
    action.key === 'export' ||
    action.key === 'export_balance' ||
    action.label.includes('导出')
  )
}

function withoutListExportActions(config: ModulePageConfig) {
  if (!config.actions?.length) return config
  const actions = config.actions.filter((action) => !isListExportAction(action))
  return actions.length === config.actions.length
    ? config
    : { ...config, actions }
}

/** 唯一映射：由模块契约路径推导 RBAC 资源前缀（如 sales-order → sales-orders）。 */
function resolveModulePermissionResource(moduleKey: ModuleKey): string {
  return getModuleConfig(moduleKey).path.replace(/^\/+/, '')
}

function canAuditModuleRecords(
  permissions: readonly string[],
  moduleKey: ModuleKey,
  resource: string,
  menuParent: AppPageDefinition['menuParent'],
): boolean {
  if (menuParent === 'master') {
    return hasPermission(permissions, `${resource}:update`)
  }
  if (moduleKey === 'customer-statement') {
    return (
      hasPermission(permissions, `${resource}:confirm`) ||
      hasPermission(permissions, `${resource}:audit`)
    )
  }
  if (moduleKey === 'sales-order') {
    return (
      hasPermission(permissions, `${resource}:audit`) ||
      hasPermission(permissions, `${resource}:unaudit`) ||
      hasPermission(permissions, `${resource}:confirm`) ||
      hasPermission(permissions, `${resource}:complete`)
    )
  }
  return (
    hasPermission(permissions, `${resource}:audit`) ||
    hasPermission(permissions, `${resource}:unaudit`)
  )
}

export function useBusinessGridData({
  moduleKey,
  pageDef,
  initialConfig,
}: Props) {
  const { config } = useModulePageConfig({ moduleKey, initialConfig })
  const emptyConfig = useMemo(() => createEmptyConfig(moduleKey), [moduleKey])
  const resolvedConfig = config || emptyConfig
  const permissions = usePermissions()
  const permissionResource = resolveModulePermissionResource(moduleKey)
  const writable = !resolvedConfig.readOnly
  const canCreateRecord =
    writable && hasPermission(permissions, `${permissionResource}:create`)
  const canUpdateRecord =
    writable && hasPermission(permissions, `${permissionResource}:update`)
  const canDeleteRecord =
    writable && hasPermission(permissions, `${permissionResource}:delete`)
  const canAuditRecord =
    writable &&
    canAuditModuleRecords(
      permissions,
      moduleKey,
      permissionResource,
      pageDef.menuParent,
    )
  const canPrintRecord = true
  const canUseListExport = pageDef.menuParent === 'master'
  const toolbarConfig = canUseListExport
    ? resolvedConfig
    : withoutListExportActions(resolvedConfig)
  const defaultFilters = useMemo(
    () => buildDefaultModuleFilters(config),
    [config],
  )

  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([])
  const [selectedRowMap, setSelectedRowMap] = useState<
    Record<string, ModuleRecord>
  >({})
  const [currentPage, setCurrentPage] = useState(1)
  const defaultPageSize = useDefaultPageSize()
  const [pageSize, setPageSize] = useState(defaultPageSize)
  const {
    filters,
    submittedFilters,
    applyFilters,
    handleSearch,
    handleReset,
    updateFilter,
    setFilters,
    setSubmittedFilters,
  } = useModuleFilters({
    defaultFilters,
    setCurrentPage: (page: number) => setCurrentPage(page),
  })
  const {
    records,
    total,
    isLoading,
    isFetching,
    isRetrying,
    errorMessage: listErrorMessage,
    hasError: listHasError,
    retry: retryList,
  } = useInfiniteBusinessItems({
    moduleKey,
    // react-doctor: intentional callback, not event handler
    filters: submittedFilters,
    // react-doctor: intentional callback, not event handler
    enabled: true,
    // react-doctor: intentional callback, not event handler
    currentPage,
    // react-doctor: intentional callback, not event handler
    pageSize,
    /*
     * 页面级默认排序的唯一消费点(`ModulePageConfig.defaultSort`)。
     * 缺省时不传, 由后端各接口的 `PageQuery.toPageable(defaultSortBy)` 决定 ——
     * 前端不重复声明默认排序, 也不猜字段名。
     */
    ...(resolvedConfig.defaultSort
      ? {
          sortBy: resolvedConfig.defaultSort.field,
          sortDirection: resolvedConfig.defaultSort.direction,
        }
      : {}),
  })
  const recordIdsKey = records.map((record) => record.id).join(',')

  const { refreshModuleQueries } = useModuleQueryRefresh(moduleKey)
  const { exporting, handleExport: exportModuleRows } =
    useExcelExport(moduleKey)
  const handleExport = async () => {
    if (!canUseListExport) return
    await exportModuleRows(submittedFilters)
  }
  const { getRowClassName } = useModuleRecordHelpers({
    moduleKey,
    config: resolvedConfig,
  })

  const attachmentRecordIds = useMemo(
    () => recordIdsKey.split(',').filter(Boolean),
    [recordIdsKey],
  )
  const attachmentCountsQuery = useQuery({
    queryKey: QUERY_KEYS.attachmentCounts(moduleKey, attachmentRecordIds),
    queryFn: () => fetchAttachmentCounts(moduleKey, attachmentRecordIds),
    enabled: !resolvedConfig.readOnly && attachmentRecordIds.length > 0,
    staleTime: 30_000,
  })
  const attachmentCounts = resolvedConfig.readOnly
    ? {}
    : (attachmentCountsQuery.data?.counts ?? {})

  const clearSelection = () => {
    setSelectedRowKeys([])
    setSelectedRowMap({})
  }
  const applyGridFilters: typeof applyFilters = (nextFilters) => {
    clearSelection()
    applyFilters(nextFilters)
  }
  const searchGrid = () => {
    clearSelection()
    handleSearch()
  }
  const resetGridFilters = () => {
    clearSelection()
    handleReset()
  }

  return {
    config,
    resolvedConfig,
    canCreateRecord,
    canUpdateRecord,
    canDeleteRecord,
    canAuditRecord,
    canPrintRecord,
    canUseListExport,
    toolbarConfig,
    defaultFilters,
    selectedRowKeys,
    selectedRowMap,
    setSelectedRowKeys,
    setSelectedRowMap,
    selectedRecords: Object.values(selectedRowMap),
    attachmentCounts,
    currentPage,
    setCurrentPage,
    pageSize,
    setPageSize,
    filters,
    submittedFilters,
    setFilters,
    setSubmittedFilters,
    updateFilter,
    clearSelection,
    applyGridFilters,
    searchGrid,
    resetGridFilters,
    records,
    total,
    isLoading,
    isFetching,
    isRetrying,
    listErrorMessage,
    listHasError,
    retryList,
    refreshModuleQueries,
    exporting,
    handleExport,
    getRowClassName,
  }
}
