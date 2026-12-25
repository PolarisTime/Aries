import type { QueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '@/constants/query-keys'
import { queryClient as defaultQueryClient } from '@/lib/query-client'
import { reloadCarrierOptions } from '@/queries/master/carrier-options'
import { reloadCustomerOptions } from '@/queries/master/customer-options'
import { reloadMaterialCategories } from '@/queries/master/material-categories'
import { reloadSupplierOptions } from '@/queries/master/supplier-options'
import { reloadWarehouseOptions } from '@/queries/master/warehouse-options'
import { reloadSettlementCompanyOptions } from '@/queries/system/company-settings'

const MASTER_OPTION_QUERY_BY_MODULE: Record<string, readonly unknown[]> = {
  carrier: QUERY_KEYS.masterOptions.carrier,
  customer: QUERY_KEYS.masterOptions.customer,
  material: QUERY_KEYS.masterOptions.material,
  'material-categories': QUERY_KEYS.masterOptions.materialCategories,
  project: QUERY_KEYS.masterOptions.projectBase,
  'settlement-company': QUERY_KEYS.masterOptions.settlementCompany,
  supplier: QUERY_KEYS.masterOptions.supplier,
  warehouse: QUERY_KEYS.masterOptions.warehouse,
}

export function getMasterOptionQueryKey(moduleKey: string) {
  return MASTER_OPTION_QUERY_BY_MODULE[moduleKey]
}

export async function reloadMasterOptionsForModule(
  moduleKey: string,
  client: QueryClient = defaultQueryClient,
) {
  switch (moduleKey) {
    case 'carrier':
      return reloadCarrierOptions()
    case 'customer':
      return reloadCustomerOptions()
    case 'material':
      await Promise.all([
        client.invalidateQueries({
          queryKey: QUERY_KEYS.masterOptions.material,
        }),
        client.invalidateQueries({
          queryKey: QUERY_KEYS.masterOptions.materialGrades,
        }),
        client.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.varieties,
        }),
        client.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.materialBrands,
        }),
      ])
      return
    case 'material-categories':
      await Promise.all([
        reloadMaterialCategories(),
        client.invalidateQueries({
          queryKey: QUERY_KEYS.masterOptions.materialCategories,
        }),
        client.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.varieties,
        }),
      ])
      return
    case 'settlement-company':
      await Promise.all([
        reloadSettlementCompanyOptions(),
        client.invalidateQueries({ queryKey: QUERY_KEYS.companySettings }),
      ])
      return
    case 'supplier':
      await Promise.all([
        reloadSupplierOptions(),
        client.invalidateQueries({
          queryKey: QUERY_KEYS.masterOptions.supplierBrandSpecsBase,
        }),
        client.invalidateQueries({
          queryKey: QUERY_KEYS.priceCompare.quotedSuppliers,
        }),
      ])
      return
    case 'warehouse':
      return reloadWarehouseOptions()
  }
}
