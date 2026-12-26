import { describe, expect, it } from 'vitest'
import { paymentPageConfigs } from '@/config/business-pages/finance/payment-pages'
import { statementPageConfigs } from '@/config/business-pages/finance/statement-pages'
import { freightOperationsPageConfigs } from '@/config/business-pages/operations/freight-operations'
import { purchaseOperationsPageConfigs } from '@/config/business-pages/operations/purchase-operations'
import { salesOperationsPageConfigs } from '@/config/business-pages/operations/sales-operations'
import type { ModulePageConfig } from '@/types/module-page'
import {
  getModuleFormFieldSpan,
  packWizardFieldRows,
  partitionEditorDocumentHeaderFields,
} from '@/views/modules/editor-wizard'
import {
  groupFieldsByRow,
  moveDocumentNoFieldsToSectionEnd,
} from './module-field-layout'
import { isModuleFormFieldVisible } from './module-form-field-visibility'

/**
 * 编辑器表单的 24 栅格比例与满行守卫（覆盖全部 11 个交易单据）。
 *
 * <p>口径与运行时完全一致：直接复用 `editor-wizard.ts` 的
 * {@link partitionEditorDocumentHeaderFields} 与 {@link getModuleFormFieldSpan}（唯一出口），
 * 锁住两条契约：</p>
 * <ol>
 *   <li>任意一行总栅格不超过 24（含条件字段显现态，如物流单「固定运费」与收款单「采购退货退款」）；</li>
 *   <li>所有非条件空位行严格拼满 24 栅格（零 3/4 参差空洞），且系统单号正确拆离到顶部标识条。</li>
 * </ol>
 */

const DOCUMENT_FORM_CONFIG_GROUPS: Record<
  string,
  Record<string, ModulePageConfig>
> = {
  purchase: purchaseOperationsPageConfigs,
  sales: salesOperationsPageConfigs,
  freight: freightOperationsPageConfigs,
  payment: paymentPageConfigs,
  statement: statementPageConfigs,
}

const CONDITIONAL_FORM_SCENARIOS: Record<
  string,
  Array<{ label: string; values: Record<string, unknown> }>
> = {
  'freight-bill': [
    { label: '按吨位默认', values: {} },
    { label: '固定运费', values: { settlementMode: 'FIXED' } },
  ],
  receipt: [
    { label: '客户默认', values: {} },
    {
      label: '采购退货退款',
      values: {
        counterpartyType: '供应商',
        receiptPurpose: 'PURCHASE_RETURN_REFUND',
      },
    },
  ],
}

describe('编辑器表单行宽守卫', () => {
  it('任何单据表单的任一行都不超过 24 栅格（含条件字段展开态）', () => {
    const overflows: string[] = []

    for (const [domain, configs] of Object.entries(
      DOCUMENT_FORM_CONFIG_GROUPS,
    )) {
      for (const [pageKey, config] of Object.entries(configs)) {
        const formFields = config.formFields
        if (!formFields?.length) {
          continue
        }
        const layoutVariant =
          pageKey === 'receipt' || pageKey === 'payment' ? 'finance' : 'default'
        const scenarios = CONDITIONAL_FORM_SCENARIOS[pageKey] ?? [
          { label: '默认', values: {} },
        ]
        for (const scenario of scenarios) {
          const visible = formFields.filter((field) =>
            isModuleFormFieldVisible(field, scenario.values),
          )
          groupFieldsByRow(visible).forEach((row, index) => {
            const total = row.reduce(
              (sum, field) =>
                sum + getModuleFormFieldSpan(field, layoutVariant),
              0,
            )
            if (total > 24) {
              overflows.push(
                `${domain}/${pageKey}(${scenario.label}) 第 ${index + 1} 行 = ${total} 栅格: ` +
                  row
                    .map(
                      (field) =>
                        `${field.key}[${getModuleFormFieldSpan(field, layoutVariant)}]`,
                    )
                    .join(', '),
              )
            }
          })
        }
      }
    }

    expect(
      overflows,
      '以下表单行超过 24 栅格：antd 会把溢出字段挤到下一行最左，看起来像排版坏了。',
    ).toEqual([])
  })

  it('全部 11 个交易单据拆离单据标识条后，每一录入行均严格拼满 24 栅格（无参差空洞）', () => {
    const raggedRows: string[] = []

    for (const [domain, configs] of Object.entries(
      DOCUMENT_FORM_CONFIG_GROUPS,
    )) {
      for (const [pageKey, config] of Object.entries(configs)) {
        const formFields = config.formFields
        if (!formFields?.length) {
          continue
        }
        const layoutVariant =
          pageKey === 'receipt' || pageKey === 'payment' ? 'finance' : 'default'
        const isWizard = Boolean(config.formSteps?.length)
        const activeValues =
          pageKey === 'freight-bill' ? { settlementMode: 'FIXED' } : {}
        const visible = formFields.filter((field) =>
          isModuleFormFieldVisible(field, activeValues),
        )
        const { metaFields, bodyFields } = partitionEditorDocumentHeaderFields({
          config,
          moduleKey: pageKey,
          visibleFields: visible,
        })
        expect(
          metaFields.length,
          `${domain}/${pageKey} 应把主单号/只读元信息拆离到弹层顶栏`,
        ).toBeGreaterThan(0)
        expect(
          bodyFields
            .filter((field) => field.disabled === true)
            .map((field) => field.key),
          `${domain}/${pageKey} 可录入表头不得保留常驻 disabled 灰框字段`,
        ).toEqual([])

        const rows = isWizard
          ? (config.formSteps ?? []).flatMap((_step, idx) =>
              packWizardFieldRows(
                bodyFields.filter((field) => field.formStep === idx + 1),
                layoutVariant,
              ),
            )
          : groupFieldsByRow(bodyFields)

        rows.forEach((row, index) => {
          const total = row.reduce(
            (sum, field) => sum + getModuleFormFieldSpan(field, layoutVariant),
            0,
          )
          if (total !== 24) {
            raggedRows.push(
              `${domain}/${pageKey} 录入第 ${index + 1} 行 = ${total} 栅格: ` +
                row
                  .map(
                    (field) =>
                      `${field.key}[${getModuleFormFieldSpan(field, layoutVariant)}]`,
                  )
                  .join(', '),
            )
          }
        })
      }
    }

    expect(raggedRows).toEqual([])
  })
})

describe('groupFieldsByRow', () => {
  it('显式 row 优先，并按 row 升序输出', () => {
    const rows = groupFieldsByRow([
      { row: 2, key: 'c' } as never,
      { row: 1, key: 'a' } as never,
      { row: 2, key: 'd' } as never,
      { row: 1, key: 'b' } as never,
    ])
    expect(
      rows.map((row) => row.map((field) => (field as { key: string }).key)),
    ).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })

  it('未声明 row 时每 4 个自动成行，整行字段单独成行', () => {
    const rows = groupFieldsByRow([
      { key: 'a' } as never,
      { key: 'b' } as never,
      { key: 'c' } as never,
      { key: 'd' } as never,
      { key: 'e' } as never,
      { key: 'full', fullRow: true } as never,
      { key: 'f' } as never,
    ])
    expect(
      rows.map((row) => row.map((field) => (field as { key: string }).key)),
    ).toEqual([['a', 'b', 'c', 'd'], ['e'], ['full'], ['f']])
  })
})

describe('moveDocumentNoFieldsToSectionEnd', () => {
  it('平铺表单把单号移到段末，客户/供应商等业务对象自然前移', () => {
    const fields = [
      { key: 'orderNo', row: 1 },
      { key: 'supplierId', row: 1 },
      { key: 'settlementCompanyId', row: 1 },
      { key: 'orderDate', row: 1 },
    ]
    expect(
      moveDocumentNoFieldsToSectionEnd(fields, ['orderNo']).map(
        (field) => field.key,
      ),
    ).toEqual(['supplierId', 'settlementCompanyId', 'orderDate', 'orderNo'])
  })

  it('有 section 时只在段内移动，单号不会跨 section 产生重复区块标题', () => {
    const fields = [
      { key: 'orderNo', section: '基本信息' },
      { key: 'purchaseOrderNo', section: '基本信息' },
      { key: 'customerId', section: '基本信息' },
      { key: 'projectId', section: '基本信息' },
      { key: 'orderDate', section: '日期与经手' },
    ]
    expect(
      moveDocumentNoFieldsToSectionEnd(fields, [
        'orderNo',
        'purchaseOrderNo',
      ]).map((field) => field.key),
    ).toEqual([
      'customerId',
      'projectId',
      'orderNo',
      'purchaseOrderNo',
      'orderDate',
    ])
  })

  it('多个单号保持各自原有相对顺序', () => {
    const fields = [
      { key: 'salesOrderNo' },
      { key: 'outboundNo' },
      { key: 'customerId' },
    ]
    expect(
      moveDocumentNoFieldsToSectionEnd(fields, [
        'outboundNo',
        'salesOrderNo',
      ]).map((field) => field.key),
    ).toEqual(['customerId', 'salesOrderNo', 'outboundNo'])
  })

  it('没有单号 key 时原样返回同一引用（不发散渲染）', () => {
    const fields = [{ key: 'a' }, { key: 'b' }]
    expect(moveDocumentNoFieldsToSectionEnd(fields, [])).toBe(fields)
  })

  it('批号（batchNo）不在单号集合内时不被移动', () => {
    const fields = [
      { key: 'orderNo' },
      { key: 'batchNo' },
      { key: 'customerId' },
    ]
    expect(
      moveDocumentNoFieldsToSectionEnd(fields, ['orderNo']).map(
        (field) => field.key,
      ),
    ).toEqual(['batchNo', 'customerId', 'orderNo'])
  })

  it('同段包含 fullRow / textarea 备注时，单号留在常规字段末尾而不掉到备注下方', () => {
    const fields = [
      { key: 'projectCode', section: '基本信息' },
      { key: 'projectName', section: '基本信息' },
      { key: 'status', section: '基本信息' },
      { key: 'remark', section: '基本信息', type: 'textarea', fullRow: true },
    ]
    expect(
      moveDocumentNoFieldsToSectionEnd(fields, ['projectCode']).map(
        (field) => field.key,
      ),
    ).toEqual(['projectName', 'status', 'projectCode', 'remark'])
  })
})
