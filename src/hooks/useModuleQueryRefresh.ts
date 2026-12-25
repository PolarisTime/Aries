import { useQueryClient } from '@tanstack/react-query'

import { QUERY_KEYS } from '@/constants/query-keys'
import {
  getMasterOptionQueryKey,
  reloadMasterOptionsForModule,
} from '@/hooks/master-option-cache-refresh'
import { getModulePageBehavior } from '@/module-system/behavior/module-page-behaviors'

const INVENTORY_AFFECTING_MODULES = new Set([
  'purchase-inbound',
  'purchase-return',
  'sales-outbound',
  'sales-return',
])

const FINANCE_AFFECTING_MODULES = new Set([
  'purchase-inbound',
  'purchase-return',
  'sales-order',
  'sales-outbound',
  'sales-return',
  'freight-bill',
  'customer-statement',
  'freight-statement',
  'receipt',
  'payment',
])

const DASHBOARD_AFFECTING_MODULES = new Set([
  'purchase-order',
  'purchase-inbound',
  'purchase-return',
  'sales-order',
  'sales-outbound',
  'sales-return',
  'freight-bill',
  'customer-statement',
  'freight-statement',
  'receipt',
  'payment',
])

export function useModuleQueryRefresh(moduleKey: string) {
  const queryClient = useQueryClient()
  const pageBehavior = getModulePageBehavior(moduleKey)

  const refreshModuleQueries = async () => {
    const masterOptionQueryKey = getMasterOptionQueryKey(moduleKey)
    const relatedModuleKeys = pageBehavior?.relatedRefreshModuleKeys ?? []
    const tasks: Array<Promise<unknown>> = [
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.businessGrid(moduleKey),
      }),
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.parentSelectorListBase,
      }),
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.printRecordItemsBase(moduleKey),
      }),
      ...relatedModuleKeys.flatMap((relatedModuleKey) => [
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.businessGrid(relatedModuleKey),
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.printRecordItemsBase(relatedModuleKey),
        }),
      ]),
    ]

    if (INVENTORY_AFFECTING_MODULES.has(moduleKey)) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.inventoryBase,
        }),
      )
    }

    if (FINANCE_AFFECTING_MODULES.has(moduleKey)) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.financeOverviewBase,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.cashLedgerBase,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.counterpartyLedgerBase,
        }),
      )
    }

    if (DASHBOARD_AFFECTING_MODULES.has(moduleKey)) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.dashboardWorkspace,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.dashboardMonthCounts,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.dashboardAwaitingInbound,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.dashboardRecentBase,
        }),
      )
    }

    if (moduleKey === 'purchase-order') {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.purchaseOrderTonnages,
        }),
      )
    }

    if (
      masterOptionQueryKey &&
      pageBehavior?.masterOptionRefreshMode === 'project'
    ) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: masterOptionQueryKey,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.masterOptions.projectAbbreviations,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.masterOptions.customerProjectsBase,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.projects,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.projectQuoteConfigBase,
        }),
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.projectEffectiveBrandsBase,
        }),
      )
    } else if (masterOptionQueryKey) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: masterOptionQueryKey,
        }),
        reloadMasterOptionsForModule(moduleKey, queryClient).then(
          () => undefined,
        ),
      )
    }

    await Promise.all(tasks)
  }

  return { refreshModuleQueries }
}
