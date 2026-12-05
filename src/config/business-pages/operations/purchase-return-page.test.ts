import i18next from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import '@/i18n'
import { operationModuleEndpointContracts } from '@/api/contracts/module-contracts-operations'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { purchaseOperationsPageConfigs } from './purchase-operations'
import { purchaseReturnPageConfig } from './purchase-return-page'
import {
  PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS,
  renderPurchaseReturnRefundStatus,
} from './purchase-return-rules'

/** 契约白名单：`V2PurchaseReturnController.page` 真正消费的查询参数。 */
const PURCHASE_RETURN_NATIVE_FILTER_KEYS =
  operationModuleEndpointContracts['purchase-return'].nativeFilterKeys

describe('采购退货单页面配置', () => {
  beforeAll(async () => {
    await i18next.changeLanguage('zh-CN')
  })

  it('页面 key 与主编号字段符合模块注册约定', () => {
    expect(purchaseReturnPageConfig.key).toBe('purchase-return')
    expect(purchaseReturnPageConfig.primaryNoKey).toBe('returnNo')
  })

  it('已并入 purchaseOperationsPageConfigs（loader 靠它找到配置）', () => {
    expect(purchaseOperationsPageConfigs['purchase-return']).toBe(
      purchaseReturnPageConfig,
    )
  })

  it('标题取已翻译文案, 不是裸 i18n key', () => {
    expect(purchaseReturnPageConfig.title.length).toBeGreaterThan(0)
    expect(purchaseReturnPageConfig.title).not.toBe('pages.purchase-return')
  })

  it('来源单号声明为只读快照字段（抬头排序排到段末）', () => {
    expect(purchaseReturnPageConfig.sourceNoKeys).toEqual([
      'sourceInboundNo',
      'purchaseOrderNo',
    ])
  })

  it('筛选器只用契约白名单字段（结算主体是产品口径未放，不是契约限制）', () => {
    const filterKeys = purchaseReturnPageConfig.filters.map(
      (filter) => filter.key,
    )

    expect(filterKeys).toEqual([
      'keyword',
      'productKeyword',
      'supplierId',
      'status',
      'returnDate',
    ])
    /*
     * `settlementCompanyId` 在契约白名单里、后端 page 也消费；当前页面**故意**不放这个
     * 筛选器（产品口径）。这里锁的是「现在不放」，不是「不能放」——要加直接加即可。
     */
    expect(filterKeys).not.toContain('settlementCompanyId')
    /*
     * 除日期区间（映射为 startDate/endDate 两个 key）外，其余筛选字段必须逐个出现在
     * 契约白名单里 —— 否则 `getUnsupportedFilterKeys` 运行期直接抛错。
     */
    const nonDateFilterKeys = filterKeys.filter((key) => key !== 'returnDate')
    expect(
      nonDateFilterKeys.filter(
        (key) => !PURCHASE_RETURN_NATIVE_FILTER_KEYS.includes(key),
      ),
    ).toEqual([])
  })

  it('退货日期区间映射到 startDate / endDate', () => {
    expect(
      operationModuleEndpointContracts['purchase-return'].dateRangeMapping,
    ).toEqual({
      returnDate: { startKey: 'startDate', endKey: 'endDate' },
    })
  })

  it('列表列覆盖单号、来源单号、供应商、退款口径与原因', () => {
    const dataIndexes = purchaseReturnPageConfig.columns.map(
      (column) => column.dataIndex,
    )

    expect(dataIndexes).toEqual(
      expect.arrayContaining([
        'returnNo',
        'sourceInboundNo',
        'purchaseOrderNo',
        'supplierName',
        'warehouseName',
        'returnDate',
        'totalWeight',
        'totalAmount',
        'refundedAmount',
        'unrefundedAmount',
        'refundStatus',
        'status',
        'reason',
        'remark',
      ]),
    )
  })

  it('默认隐藏列都在列定义里', () => {
    const dataIndexes = new Set(
      purchaseReturnPageConfig.columns.map((column) => column.dataIndex),
    )
    for (const key of purchaseReturnPageConfig.defaultHiddenColumnKeys ?? []) {
      expect(dataIndexes.has(key)).toBe(true)
    }
  })

  it('退款状态列按后端枚举映射文案（未退款/部分退款/已全额退款）', () => {
    const column = purchaseReturnPageConfig.columns.find(
      (item) => item.dataIndex === 'refundStatus',
    )
    const render = column?.render as
      | ((value: unknown, record: Record<string, unknown>) => unknown)
      | undefined

    expect(render).toBeTypeOf('function')
    for (const status of Object.keys(
      PURCHASE_RETURN_REFUND_STATUS_LABEL_KEYS,
    )) {
      expect(render?.(status, {})).toBe(
        renderPurchaseReturnRefundStatus(status, (key) => i18next.t(key)),
      )
    }
    // 未知值原样回退，不显示空白
    expect(render?.('LEGACY_STATUS', {})).toBe('LEGACY_STATUS')
  })

  it('明细列包含物料、结算方式、批次、仓库与重量金额口径字段', () => {
    const itemKeys = (purchaseReturnPageConfig.itemColumns ?? []).map(
      (column) => column.dataIndex,
    )

    expect(itemKeys).toEqual(
      expect.arrayContaining([
        'materialCode',
        'brand',
        'material',
        'spec',
        'settlementMode',
        'batchNo',
        'warehouseName',
        'quantity',
        'pieceWeightTon',
        'weightTon',
        'unitPrice',
        'amount',
      ]),
    )
  })

  it('详情字段齐备且明细合计走统一口径（只读面走 inline 方案 B）', () => {
    expect(purchaseReturnPageConfig.detailLayout).toBe('inline')
    expect(purchaseReturnPageConfig.detailFields?.length).toBeGreaterThan(0)
    expect(purchaseReturnPageConfig.detailSummary).toBeTypeOf('function')
    /*
     * 明细列未声明 `projections.detail`，只读面按 `itemColumns` 展示
     * （与销售退货同一约定），因此 `detailItemColumns` 允许缺省。
     */
    expect(purchaseReturnPageConfig.itemColumns?.length).toBeGreaterThan(0)
  })

  it('列/筛选/详情/表单文案都已翻译，不留裸 i18n key', () => {
    const labels = [
      purchaseReturnPageConfig.title,
      ...purchaseReturnPageConfig.columns.map((column) => String(column.title)),
      ...purchaseReturnPageConfig.filters.map((filter) => filter.label),
      ...(purchaseReturnPageConfig.detailFields ?? []).map(
        (field) => field.label,
      ),
      ...(purchaseReturnPageConfig.formFields ?? []).map(
        (field) => field.label,
      ),
      ...(purchaseReturnPageConfig.itemColumns ?? []).map((column) =>
        String(column.title),
      ),
    ]

    expect(
      labels.filter(
        (label) =>
          label.startsWith('modules.') ||
          label.startsWith('pages.') ||
          label.startsWith('financeDetail.'),
      ),
    ).toEqual([])
  })

  it('状态筛选与行高亮使用草稿状态', () => {
    expect(purchaseReturnPageConfig.rowHighlightStatuses).toEqual([
      DOCUMENT_STATUS.DRAFT,
    ])
    const statusFilter = purchaseReturnPageConfig.filters.find(
      (filter) => filter.key === 'status',
    )
    expect(statusFilter?.type).toBe('segmented')
  })
})
