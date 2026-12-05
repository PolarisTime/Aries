/**
 * 业务模块分类守卫：将"是否某类模块"的判断集中到一处，
 * 避免在多处重复书写模块 key 比较（如采购类 = 采购订单 + 采购入库）。
 */
export function isPurchaseOrder(moduleKey: string | undefined): boolean {
  return moduleKey === 'purchase-order'
}

export function isPurchaseInbound(moduleKey: string | undefined): boolean {
  return moduleKey === 'purchase-inbound'
}

/**
 * 采购退货单：来源是采购入库，明细与入库共用「结算方式 / 件重 / 过磅吨位」口径，
 * 因此凡按「采购入库明细规则」分叉的地方（结算方式序列化、供应商必填快照）都要同时命中它。
 */
export function isPurchaseReturn(moduleKey: string | undefined): boolean {
  return moduleKey === 'purchase-return'
}

export function isPurchaseModule(moduleKey: string | undefined): boolean {
  return isPurchaseOrder(moduleKey) || isPurchaseInbound(moduleKey)
}

export function isSalesOutbound(moduleKey: string | undefined): boolean {
  return moduleKey === 'sales-outbound'
}
