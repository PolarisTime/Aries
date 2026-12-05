import type { ModulePageConfig } from '@/types/module-page'
import { purchaseInboundsPageConfig } from './purchase-inbound-page'
import { purchaseOrdersPageConfig } from './purchase-order-page'
import { purchaseReturnPageConfig } from './purchase-return-page'

export const purchaseOperationsPageConfigs: Record<string, ModulePageConfig> = {
  [purchaseOrdersPageConfig.key]: purchaseOrdersPageConfig,
  [purchaseInboundsPageConfig.key]: purchaseInboundsPageConfig,
  /*
   * 采购退货单必须并入本表：`business-page-loader.ts` 的 `'purchase-return'`
   * loader 加载的就是 `purchaseOperationsPageConfigs`，缺这一项时列表页运行期
   * 直接抛 `Module config not found: purchase-return`（视图本身由通用
   * `BusinessGridView` 渲染，不需要新增视图 key）。
   */
  [purchaseReturnPageConfig.key]: purchaseReturnPageConfig,
}
