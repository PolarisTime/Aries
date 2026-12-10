import type { ProjectOption } from '@/api/master/project-options'
import { QUERY_KEYS } from '@/constants/query-keys'
import { getCustomerProjectOptions } from '@/module-system/core/module-option-resolvers'
import { getCachedQueryData } from '@/queries/query-cached-options'
import type { SearchParams } from '@/types/api-raw'
import { parseOptionalEntityId } from '@/types/entity-id'
import type {
  ModuleFilterDefinition,
  ModuleFilterOption,
  ModuleFilterOptionEntry,
} from '@/types/module-page'
import { asString } from '@/utils/type-narrowing'

function resolveFilterCustomerId(filters: SearchParams): string | undefined {
  const customerIdentity =
    filters.customerId ??
    (asString(filters.counterpartyType).trim() === '客户'
      ? filters.counterpartyId
      : undefined)
  try {
    return parseOptionalEntityId(customerIdentity, 'customerId')
  } catch {
    return undefined
  }
}

export function resolveFilterOptions(
  field: ModuleFilterDefinition,
  filters: SearchParams,
  projectOptions: readonly ProjectOption[],
): ModuleFilterOptionEntry[] {
  const resolveRawOptions = (): ModuleFilterOptionEntry[] => {
    if (typeof field.options !== 'function') {
      return field.options || []
    }
    if (field.options === getCustomerProjectOptions) {
      if (resolveFilterCustomerId(filters)) {
        return getCustomerProjectOptions(
          filters,
          projectOptions.length > 0 ? projectOptions : undefined,
        )
      }
      if (projectOptions.length > 0) {
        return [...projectOptions]
      }
      return getCachedQueryData<ProjectOption>(
        QUERY_KEYS.masterOptions.projectBase,
      )
    }
    return field.options(filters)
  }

  const rawOptions = resolveRawOptions()

  return rawOptions.map((option: ModuleFilterOptionEntry) => {
    if ('options' in option) {
      const group = option
      return {
        label: group.label,
        options: group.options.map((item: ModuleFilterOption) => ({
          label: item.label,
          value: item.value,
        })),
      }
    }

    const entry = option
    return {
      label: entry.label,
      value: entry.value,
    }
  })
}
