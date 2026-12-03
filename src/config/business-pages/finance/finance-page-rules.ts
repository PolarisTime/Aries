import { getCustomerOptions } from '@/module-system/core/module-option-resolvers'
import { tagSmartSelectDomain } from '@/module-system/core/smart-select-domain-tag'
import { getCarrierEntityOptions } from '@/queries/master/carrier-options'
import { getSupplierEntityOptions } from '@/queries/master/supplier-options'
import type { ModuleRecord, ModuleRecordInput } from '@/types/module-page'
import { buildFinanceOverview } from '../shared/shared'

export function getPaymentCounterpartyOptions(form?: ModuleRecordInput) {
  return form?.counterpartyType === '物流商'
    ? getCarrierEntityOptions()
    : getSupplierEntityOptions()
}
tagSmartSelectDomain(getPaymentCounterpartyOptions, (form) =>
  form?.counterpartyType === '物流商' ? 'carrier' : 'supplier',
)

export function getReceiptCounterpartyOptions(form?: ModuleRecordInput) {
  return form?.counterpartyType === '供应商'
    ? getSupplierEntityOptions()
    : getCustomerOptions()
}
tagSmartSelectDomain(getReceiptCounterpartyOptions, (form) =>
  form?.counterpartyType === '供应商' ? 'supplier' : 'customer',
)

export function buildPaymentOverview(rows: ModuleRecord[]) {
  return buildFinanceOverview(rows, 'amount')
}

export function buildReceiptOverview(rows: ModuleRecord[]) {
  return buildFinanceOverview(rows, 'amount')
}
