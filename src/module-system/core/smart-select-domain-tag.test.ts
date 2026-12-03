import { describe, expect, it } from 'vitest'
import {
  getPaymentCounterpartyOptions,
  getReceiptCounterpartyOptions,
} from '@/config/business-pages/finance/finance-page-rules'
import { projectCustomerFieldOptions } from '@/config/business-pages/master/project-page-utils'
import {
  getBrandOptions,
  getCarrierOptions,
  getCarrierVehiclePlateOptions,
  getCustomerOptions,
  getCustomerProjectOptions,
  getLengthOptions,
  getQuoteRegionOptions,
  getSettlementAccountOptions,
  getSettlementCompanyOptions,
  getSupplierOptions,
  getWarehouseOptions,
  materialCategoryOptions,
  materialGradeOptions,
} from '@/module-system/core/module-option-resolvers'
import {
  readSmartSelectDomain,
  resolveConfiguredSmartSelectDomain,
} from '@/module-system/core/smart-select-domain-tag'
import { getCarrierEntityOptions } from '@/queries/master/carrier-options'
import { getSupplierEntityOptions } from '@/queries/master/supplier-options'

describe('smart-select-domain-tag —— 全站实体解析器域标记守卫', () => {
  it('所有主数据/业务实体解析器均带打包安全实体域标记', () => {
    expect(readSmartSelectDomain(getCustomerOptions)).toBe('customer')
    expect(readSmartSelectDomain(projectCustomerFieldOptions)).toBe('customer')
    expect(readSmartSelectDomain(getCustomerProjectOptions)).toBe('project')
    expect(readSmartSelectDomain(getSupplierOptions)).toBe('supplier')
    expect(readSmartSelectDomain(getSupplierEntityOptions)).toBe('supplier')
    expect(readSmartSelectDomain(getCarrierOptions)).toBe('carrier')
    expect(readSmartSelectDomain(getCarrierEntityOptions)).toBe('carrier')
    expect(readSmartSelectDomain(getCarrierVehiclePlateOptions)).toBe(
      'vehiclePlate',
    )
    expect(readSmartSelectDomain(getWarehouseOptions)).toBe('warehouse')
    expect(readSmartSelectDomain(getSettlementCompanyOptions)).toBe(
      'settlementCompany',
    )
    expect(readSmartSelectDomain(getSettlementAccountOptions)).toBe(
      'settlementAccount',
    )
    expect(readSmartSelectDomain(getBrandOptions)).toBe('brand')
    expect(readSmartSelectDomain(getQuoteRegionOptions)).toBe('quoteRegion')
  })

  it('动态往来单位解析器按当前表单 counterpartyType 切换实体域', () => {
    expect(
      readSmartSelectDomain(getPaymentCounterpartyOptions, {
        counterpartyType: '供应商',
      }),
    ).toBe('supplier')
    expect(
      readSmartSelectDomain(getPaymentCounterpartyOptions, {
        counterpartyType: '物流商',
      }),
    ).toBe('carrier')
    expect(
      readSmartSelectDomain(getReceiptCounterpartyOptions, {
        counterpartyType: '客户',
      }),
    ).toBe('customer')
    expect(
      readSmartSelectDomain(getReceiptCounterpartyOptions, {
        counterpartyType: '供应商',
      }),
    ).toBe('supplier')
  })

  it('短枚举与自然序列（品类/材质/定尺）刻意不打标记，保持固定顺序', () => {
    expect(readSmartSelectDomain(materialCategoryOptions)).toBeUndefined()
    expect(readSmartSelectDomain(materialGradeOptions)).toBeUndefined()
    expect(readSmartSelectDomain(getLengthOptions)).toBeUndefined()
  })

  it('字段显式配置优先级：false 关闭 > 显式域覆盖 > 解析器默认标记', () => {
    expect(
      resolveConfiguredSmartSelectDomain(false, getCustomerOptions),
    ).toBeUndefined()
    expect(
      resolveConfiguredSmartSelectDomain('supplier', getCustomerOptions),
    ).toBe('supplier')
    expect(
      resolveConfiguredSmartSelectDomain(undefined, getCustomerOptions),
    ).toBe('customer')
  })
})
