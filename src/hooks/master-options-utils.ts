import {
  fetchAllEnabledProjectOptions,
  fetchProjectOptions,
  type ProjectOption,
} from '@/api/master/project-options'
import type { EntityId } from '@/types/entity-id'
import type { ModuleMasterOptionRequirements } from '@/types/module-page'

/**
 * useMasterOptions 的纯函数部分。
 *
 * <p>抽出原因：该 hook 里 9 个 useQuery 都要写「总开关 && 该项被需要」，加上 9 个
 * isLoading 的 `||` 串联，控制流复杂度直接越过 react-doctor 的阈值
 * (no-high-complexity-react-function)。这里把「需求归一化」和「项目查询函数」
 * 变成无分支的纯函数，hook 只剩查询声明。</p>
 */

/** 单据类型可能只声明部分主数据需求: 统一补齐成全部显式布尔值。 */
export function normalizeMasterOptionRequirements(
  requirements: ModuleMasterOptionRequirements,
): Required<ModuleMasterOptionRequirements> {
  return {
    suppliers: Boolean(requirements.suppliers),
    customers: Boolean(requirements.customers),
    projects: Boolean(requirements.projects),
    carriers: Boolean(requirements.carriers),
    settlementCompanies: Boolean(requirements.settlementCompanies),
    warehouses: Boolean(requirements.warehouses),
    materialCategories: Boolean(requirements.materialCategories),
    materialGrades: Boolean(requirements.materialGrades),
    materials: Boolean(requirements.materials),
    brands: Boolean(requirements.brands),
    lengthPremiums: Boolean(requirements.lengthPremiums),
  }
}

/** 选客户后按客户拉项目下拉；仅当调用方显式允许未选客户时才加载全部启用项目。 */
export function fetchProjectOptionsFor(
  customerId?: EntityId,
  options?: {
    loadAllWithoutCustomer?: boolean
    signal?: AbortSignal
  },
): Promise<ProjectOption[]> {
  if (customerId) {
    return fetchProjectOptions(customerId)
  }
  return options?.loadAllWithoutCustomer
    ? fetchAllEnabledProjectOptions(options.signal)
    : Promise.resolve([])
}
