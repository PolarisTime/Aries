import type { ModulePageConfig } from '@/types/module-page'
import { createCarrierPageConfig } from './carrier-page'
import { createCustomerPageConfig } from './customer-page'
import { createWarehousePageConfig } from './master-warehouse-pages'
import { createMaterialCategoriesPageConfig } from './material-categories-page'
import { createMaterialPageConfig } from './material-page'
import { createProjectPageConfig } from './project-page'
import { createSupplierPageConfig } from './supplier-page'

const MASTER_PAGE_CONFIG_FACTORIES: Partial<
  Record<string, () => ModulePageConfig>
> = {
  customer: createCustomerPageConfig,
  supplier: createSupplierPageConfig,
  carrier: createCarrierPageConfig,
  warehouse: createWarehousePageConfig,
  material: createMaterialPageConfig,
  'material-categories': createMaterialCategoriesPageConfig,
  project: createProjectPageConfig,
}

/**
 * 按当前 i18next 语种实时构造 7 个配置驱动主数据页的 `ModulePageConfig`。
 *
 * <p>消费方以 `i18n.resolvedLanguage` 为依赖做 `useMemo`，即可让 7 个基础资料页在切换
 * 中/英文时同步更新列头、筛选、状态标签与表单文案，不再锁死在应用启动时的初始语言。</p>
 */
export function buildMasterPageConfig(
  moduleKey: string,
): ModulePageConfig | undefined {
  return MASTER_PAGE_CONFIG_FACTORIES[moduleKey]?.()
}
