import type { AppPageDefinition } from '@/config/page-registry-types'

export const operationPageDefinitions: AppPageDefinition[] = [
  {
    key: 'purchase-order',
    titleKey: 'pages.purchase-order',
    menuKey: '/purchase-order',
    view: 'business-grid',
    icon: 'ProfileOutlined',
    menuParent: 'purchase',
    moduleKey: 'purchase-order',
    searchable: true,
  },
  {
    key: 'purchase-inbound',
    titleKey: 'pages.purchase-inbound',
    menuKey: '/purchase-inbound',
    view: 'business-grid',
    icon: 'InboxOutlined',
    menuParent: 'purchase',
    moduleKey: 'purchase-inbound',
    searchable: true,
  },
  {
    key: 'purchase-return',
    titleKey: 'pages.purchase-return',
    menuKey: '/purchase-return',
    view: 'business-grid',
    icon: 'RollbackOutlined',
    menuParent: 'purchase',
    moduleKey: 'purchase-return',
    // Leo 后端尚未上线 /purchase-returns 端点（B5）：保留定义满足模块完整性断言，
    // 但从菜单、独立路由与全局搜索下线，避免点击后必现 404。
    hiddenInMenu: true,
    routeless: true,
    searchable: false,
  },
  {
    key: 'sales-order',
    titleKey: 'pages.sales-order',
    menuKey: '/sales-order',
    view: 'business-grid',
    icon: 'FileDoneOutlined',
    menuParent: 'sales',
    moduleKey: 'sales-order',
    searchable: true,
  },
  {
    key: 'sales-contract',
    titleKey: 'pages.sales-contract',
    menuKey: '/sales-contract',
    view: 'sales-contract',
    icon: 'ProfileOutlined',
    menuParent: 'sales',
  },
  {
    key: 'sales-outbound',
    titleKey: 'pages.sales-outbound',
    menuKey: '/sales-outbound',
    view: 'business-grid',
    icon: 'SwapOutlined',
    menuParent: 'sales',
    moduleKey: 'sales-outbound',
    searchable: true,
  },
  {
    key: 'sales-return',
    titleKey: 'pages.sales-return',
    menuKey: '/sales-return',
    view: 'business-grid',
    icon: 'RollbackOutlined',
    menuParent: 'sales',
    moduleKey: 'sales-return',
    searchable: true,
  },
  {
    key: 'inventory',
    titleKey: 'pages.inventory',
    menuKey: '/inventory',
    view: 'inventory',
    icon: 'DatabaseOutlined',
    menuParent: 'inventory',
  },
  {
    key: 'freight-bill',
    titleKey: 'pages.freight-bill',
    menuKey: '/freight-bill',
    view: 'business-grid',
    icon: 'CarOutlined',
    menuParent: 'freight',
    moduleKey: 'freight-bill',
    searchable: true,
  },
]

/**
 * 采购退货模块是否已上线（唯一口径：跟随 page-registry-operations 注册态）。
 * 未上线时同步隐藏收款单「采购退货退款」用途及采购入库工具栏下推入口，避免触发 404。
 */
export function isPurchaseReturnModuleEnabled(): boolean {
  const entry = operationPageDefinitions.find(
    (page) => page.key === 'purchase-return',
  )
  return Boolean(entry && !entry.routeless && !entry.hiddenInMenu)
}
