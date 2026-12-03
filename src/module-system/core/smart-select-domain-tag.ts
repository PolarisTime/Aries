/**
 * 下拉智能排序的**业务实体域**与打包安全标记。
 *
 * <p>设计沿用 `master-option-requirement-tag.ts` 的全局 Symbol 机制：把实体域直接挂在
 * 共享选项解析器函数对象上，读取端不再依赖函数引用相等，拆 chunk 或混版本窗口内不会静默失效。</p>
 *
 * <p>刻意只覆盖**主数据/业务实体**域（客户、项目、供应商、承运商、仓库、结算主体、资金账户、
 * 品牌、商品、费用项、车牌、取价地区）。状态、方向、结算方式、长度等固定枚举与自然数值序列
 * 不打标记，保持固定顺序。</p>
 */
export const SMART_SELECT_DOMAIN_TAG = Symbol.for('leo.smartSelectDomain')

/** 参与个人常用（Frecency）智能排序的实体域清单。 */
export type SmartSelectDomain =
  | 'customer'
  | 'project'
  | 'supplier'
  | 'carrier'
  | 'vehiclePlate'
  | 'warehouse'
  | 'settlementCompany'
  | 'settlementAccount'
  | 'brand'
  | 'material'
  | 'expense'
  | 'quoteRegion'

/** 运行期合法域集合（用于校验外部/持久化数据，防脏键污染存储）。 */
export const SMART_SELECT_DOMAINS: ReadonlySet<SmartSelectDomain> = new Set([
  'customer',
  'project',
  'supplier',
  'carrier',
  'vehiclePlate',
  'warehouse',
  'settlementCompany',
  'settlementAccount',
  'brand',
  'material',
  'expense',
  'quoteRegion',
])

export function isSmartSelectDomain(
  value: unknown,
): value is SmartSelectDomain {
  return (
    typeof value === 'string' &&
    SMART_SELECT_DOMAINS.has(value as SmartSelectDomain)
  )
}

/** 静态域或按当前表单/筛选上下文动态解析的域（例如往来单位随 counterpartyType 在客户/供应商/物流商间切换）。 */
export type SmartSelectDomainDescriptor =
  | SmartSelectDomain
  | ((context?: Record<string, unknown>) => SmartSelectDomain | undefined)

/** 给选项解析器打上实体域标记；返回同一函数对象，便于链式包装。 */
export function tagSmartSelectDomain<
  Resolver extends (...args: never[]) => unknown,
>(resolver: Resolver, descriptor: SmartSelectDomainDescriptor): Resolver {
  Object.defineProperty(resolver, SMART_SELECT_DOMAIN_TAG, {
    value: descriptor,
    enumerable: false,
    configurable: true,
  })
  return resolver
}

/** 读取解析器上的实体域；未打标记或动态解析返回空时返回 undefined（保持固定排序）。 */
export function readSmartSelectDomain(
  resolver: unknown,
  context?: Record<string, unknown>,
): SmartSelectDomain | undefined {
  if (typeof resolver !== 'function') {
    return undefined
  }
  const tagged: unknown = Reflect.get(resolver, SMART_SELECT_DOMAIN_TAG)
  if (isSmartSelectDomain(tagged)) {
    return tagged
  }
  if (typeof tagged === 'function') {
    const resolved: unknown = (
      tagged as (ctx?: Record<string, unknown>) => unknown
    )(context)
    return isSmartSelectDomain(resolved) ? resolved : undefined
  }
  return undefined
}

/**
 * 解析字段配置的有效智能排序实体域（配置层唯一解析出口）：
 * - 显式 `false`：强制关闭；
 * - 显式静态域或动态函数：优先使用；
 * - 缺省：自动读取 `optionResolver` 上的打包安全标记。
 */
export function resolveConfiguredSmartSelectDomain(
  configured: SmartSelectDomainDescriptor | false | undefined,
  optionResolver: unknown,
  context?: Record<string, unknown>,
): SmartSelectDomain | undefined {
  if (configured === false) {
    return undefined
  }
  if (isSmartSelectDomain(configured)) {
    return configured
  }
  if (typeof configured === 'function') {
    const resolved: unknown = configured(context)
    return isSmartSelectDomain(resolved) ? resolved : undefined
  }
  return readSmartSelectDomain(optionResolver, context)
}
