import { describe, expect, it } from 'vitest'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { getBehaviorValue } from '@/module-system/behavior/module-behavior-registry'
import { getModulePageBehavior } from '@/module-system/behavior/module-page-behaviors'
import type { LegacyModuleRecordInput } from '@/types/module-record'

/** 按真实 changedKeys 调用收款单的 `syncEditorForm`（与编辑器 onValuesChange 同一入口）。 */
function syncReceiptEditorForm(
  editorForm: Record<string, unknown>,
  changedKeys: string[],
): LegacyModuleRecordInput {
  const syncEditorForm = getBehaviorValue('receipt', 'syncEditorForm')
  if (!syncEditorForm) {
    throw new Error('receipt 缺少 syncEditorForm 行为')
  }
  syncEditorForm(editorForm, { changedKeys: new Set(changedKeys) })
  return editorForm
}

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

/**
 * P0-3：收款单里「采购退货退款」的来源退货单必须在切用途/切往来方时清空。
 *
 * <p>后端按用途强校验并汇总退款金额，草稿里残留 `sourcePurchaseReturnId` 会让
 * 客户货款被统计成采购退货已退款；前端必须先在交互层清掉，不能让用户
 * 「看着已选来源、保存时才失败」。</p>
 */
describe('收款单切换用途/往来方时清空采购退货来源（P0-3）', () => {
  const sourceRow = {
    sourcePurchaseReturnId: '363907829455855616',
    sourcePurchaseReturnNo: 'PR-2026-001',
  }

  it('用途从采购退货退款切走时清空来源单号与 ID', () => {
    const form = syncReceiptEditorForm(
      {
        receiptPurpose: 'CUSTOMER_STATEMENT_SETTLEMENT',
        counterpartyType: '客户',
        ...sourceRow,
      },
      ['receiptPurpose'],
    )

    expect(form.sourcePurchaseReturnId).toBe('')
    expect(form.sourcePurchaseReturnNo).toBe('')
  })

  it('保持采购退货退款用途时不清空来源（正向登记退款不受影响）', () => {
    const form = syncReceiptEditorForm(
      {
        receiptPurpose: 'PURCHASE_RETURN_REFUND',
        counterpartyType: '供应商',
        ...sourceRow,
      },
      ['receiptPurpose'],
    )

    expect(form.sourcePurchaseReturnId).toBe('363907829455855616')
    expect(form.sourcePurchaseReturnNo).toBe('PR-2026-001')
  })

  it('切往来方（供应商 → 客户）时用途被重置且来源同步清空', () => {
    const form = syncReceiptEditorForm(
      {
        receiptPurpose: 'PURCHASE_RETURN_REFUND',
        counterpartyType: '客户',
        counterpartyId: '',
        ...sourceRow,
      },
      ['counterpartyType'],
    )

    expect(form.receiptPurpose).toBe('CUSTOMER_STATEMENT_SETTLEMENT')
    expect(form.sourcePurchaseReturnId).toBe('')
    expect(form.sourcePurchaseReturnNo).toBe('')
  })

  it('切往来方（客户 → 供应商）同样清空来源（不会带着旧来源变成供应商退款）', () => {
    const form = syncReceiptEditorForm(
      {
        receiptPurpose: 'CUSTOMER_STATEMENT_SETTLEMENT',
        counterpartyType: '供应商',
        ...sourceRow,
      },
      ['counterpartyType'],
    )

    expect(form.receiptPurpose).toBe('SUPPLIER_OTHER_RECEIPT')
    expect(form.sourcePurchaseReturnId).toBe('')
    expect(form.sourcePurchaseReturnNo).toBe('')
  })

  it('用途从客户结算收款手选为供应商用途时同步切 counterpartyType 并清空客户上下文', () => {
    const form = syncReceiptEditorForm(
      {
        receiptPurpose: 'SUPPLIER_PREPAYMENT_REFUND',
        counterpartyType: '客户',
        counterpartyId: '1001',
        counterpartyName: '客户甲',
        customerId: '1001',
        projectId: '3001',
        projectName: '项目甲',
        sourceCustomerStatementId: '5001',
        settlementCompanyId: '2001',
        settlementCompanyName: '主体甲',
        ...sourceRow,
      },
      ['receiptPurpose'],
    )

    expect(form.counterpartyType).toBe('供应商')
    expect(form.counterpartyId).toBe('')
    expect(form.customerId).toBe('')
    expect(form.projectId).toBe('')
    expect(form.sourceCustomerStatementId).toBe('')
    expect(form.settlementCompanyId).toBe('')
    expect(form.sourcePurchaseReturnId).toBe('')
    expect(form.sourcePurchaseReturnNo).toBe('')
  })

  it('用途从采购退货退款切到客户结算收款时同步切回客户并清空供应商与退货来源', () => {
    const form = syncReceiptEditorForm(
      {
        receiptPurpose: 'CUSTOMER_STATEMENT_SETTLEMENT',
        counterpartyType: '供应商',
        counterpartyId: '9001',
        counterpartyName: '供应商甲',
        settlementCompanyId: '2001',
        settlementCompanyName: '主体甲',
        ...sourceRow,
      },
      ['receiptPurpose'],
    )

    expect(form.counterpartyType).toBe('客户')
    expect(form.counterpartyId).toBe('')
    expect(form.settlementCompanyId).toBe('')
    expect(form.sourcePurchaseReturnId).toBe('')
    expect(form.sourcePurchaseReturnNo).toBe('')
  })

  it('供应商内部切用途（采购退货退款 → 供应商其他收款）只清退货来源、保留已选供应商', () => {
    const form = syncReceiptEditorForm(
      {
        receiptPurpose: 'SUPPLIER_OTHER_RECEIPT',
        counterpartyType: '供应商',
        counterpartyId: '9001',
        counterpartyName: '供应商甲',
        settlementCompanyId: '2001',
        ...sourceRow,
      },
      ['receiptPurpose'],
    )

    expect(form.counterpartyType).toBe('供应商')
    expect(form.counterpartyId).toBe('9001')
    expect(form.settlementCompanyId).toBe('2001')
    expect(form.sourcePurchaseReturnId).toBe('')
    expect(form.sourcePurchaseReturnNo).toBe('')
  })
})

/**
 * 反向失效：收款单 → 采购退货（P1-4）。
 *
 * <p>只登记了「退货 → 收款单」是不够的：审核一张 `PURCHASE_RETURN_REFUND` 收款单会改变
 * 退货单的 `refundedAmount / unrefundedAmount / refundStatus`，采购退货列表必须跟着失效，
 * 否则用户审完退款切回退货列表看到的还是「未退款」。</p>
 *
 * <p>本用例锁的是**声明**；「声明 → 实际 invalidate `businessGrid('purchase-return')`」
 * 由 `src/hooks/useModuleQueryRefresh.spec.tsx` 覆盖（机制层）。</p>
 */
describe('收款单审核后连带刷新采购退货列表（反向失效）', () => {
  it('receipt 的 relatedRefreshModuleKeys 恰为 purchase-return（无其它模块）', () => {
    // 精确相等而不是 toContain：机制无法按用途条件化，本意就是「任何收款单审核都刷新退货列表」
    // （粗粒度，见 module-page-behaviors.ts 内注释）；但不得顺手把 payment 等无关模块带进来。
    expect(getModulePageBehavior('receipt')?.relatedRefreshModuleKeys).toEqual([
      'purchase-return',
    ])
  })

  it('本次新增只加了刷新依赖，没有给收款单引入其它页面行为', () => {
    const behavior = getModulePageBehavior('receipt')
    expect(behavior).toBeDefined()
    expect(behavior?.statusCommands).toBeUndefined()
    expect(behavior?.deliveryVerification).toBeUndefined()
    expect(behavior?.disablesManualCreate).toBeUndefined()
    expect(behavior?.autoFillSettlementCompanyOnCreate).toBeUndefined()
  })
})
