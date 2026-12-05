const SNOWFLAKE_BUSINESS_NO_MODULES = new Set([
  'purchase-order',
  'purchase-inbound',
  // 采购退货单号同样由服务端按雪花序列签发（`primaryNoKey = 'returnNo'`）；
  // 漏登记会掉进另一套单号策略（前端本地序号），与后端签发的单号规则不一致。
  'purchase-return',
  'sales-order',
  'sales-outbound',
  'sales-return',
  'freight-bill',
  'customer-statement',
  'freight-statement',
  'receipt',
  'payment',
  'customer',
  'supplier',
  'carrier',
  'warehouse',
  'material',
  'material-categories',
  'project',
])

export function usesSnowflakeBusinessNo(
  moduleKey: string,
  primaryNoKey?: string,
) {
  return Boolean(primaryNoKey && SNOWFLAKE_BUSINESS_NO_MODULES.has(moduleKey))
}
