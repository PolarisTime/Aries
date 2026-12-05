import { describe, expect, it } from 'vitest'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { getBehaviorValue } from '@/module-system/behavior/module-behavior-registry'
import { getModulePageBehavior } from '@/module-system/behavior/module-page-behaviors'

/**
 * 采购退货的注册行为守卫。
 *
 * <p>这些 flag 决定「有没有行明细 / 算不算金额 / 草稿默认状态 / 保存载荷带不带明细行 /
 * 审核后连带刷新哪些模块」。少注册一个不会报错，只会在运行时静默降级
 * （例如 `savePayloadLineItems` 缺失 → 保存请求没有 items → 后端 422），
 * 因此用测试把口径锁死。</p>
 */
describe('采购退货模块行为注册', () => {
  it('行明细 / 金额合计 / 草稿状态 / 审核状态已注册', () => {
    expect(getBehaviorValue('purchase-return', 'supportsLineItems')).toBe(true)
    expect(getBehaviorValue('purchase-return', 'computesAmounts')).toBe(true)
    expect(getBehaviorValue('purchase-return', 'defaultStatus')).toBe(
      DOCUMENT_STATUS.DRAFT,
    )
    expect(getBehaviorValue('purchase-return', 'auditStatus')).toBe(
      DOCUMENT_STATUS.AUDITED,
    )
  })

  it('保存载荷带明细行（否则后端收不到 items）', () => {
    expect(getBehaviorValue('purchase-return', 'savePayloadLineItems')).toBe(
      true,
    )
  })

  it('新建草稿默认退货日期为当天（与销售退货同口径）', () => {
    const factory = getBehaviorValue('purchase-return', 'defaultDraftValues')
    expect(typeof factory).toBe('function')
    const values = (factory as () => Record<string, unknown>)()
    expect(values.returnDate).toBeDefined()
  })

  it('审核/反审后连带刷新来源入库、来源订单与收款单列表', () => {
    expect(
      getModulePageBehavior('purchase-return')?.relatedRefreshModuleKeys,
    ).toEqual(['purchase-inbound', 'purchase-order', 'receipt'])
  })

  it('采购退货不注册采购入库专属行为（不误触发仅称重/批量单选限制/自动结算主体）', () => {
    const behavior = getModulePageBehavior('purchase-return')
    expect(behavior?.weightOnlyFeatureKey).toBeUndefined()
    expect(behavior?.limitsBulkAuditToSingleSelection).toBeUndefined()
    expect(behavior?.autoFillSettlementCompanyOnCreate).toBeUndefined()
  })
})
