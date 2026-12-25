import type { TFunction } from 'i18next'
import type {
  CashLedgerFlowType,
  CashLedgerQuery,
} from '@/api/finance/cash-ledger'
import type { FinanceBalance } from '@/api/finance/finance-overview'

export const COUNTERPARTY_TYPE_LABELS: Record<string, string> = {
  客户: 'financeDetail.counterpartyCustomer',
  供应商: 'financeDetail.counterpartySupplier',
  物流商: 'financeDetail.counterpartyCarrier',
}

export const FLOW_TYPE_LABEL_KEYS: Record<CashLedgerFlowType, string> = {
  RECEIPT: 'financeDetail.flowReceipt',
  PAYMENT: 'financeDetail.flowPayment',
  PAYMENT_REVERSAL: 'financeDetail.flowPaymentReversal',
  RECEIPT_REVERSAL: 'financeDetail.flowReceiptReversal',
}

export function formatCounterpartyType(
  t: TFunction,
  value: unknown,
  emptyFallback = '--',
): string {
  const text = String(value ?? '').trim()
  if (!text) return emptyFallback
  const labelKey = COUNTERPARTY_TYPE_LABELS[text]
  return labelKey ? t(labelKey) : text
}

export function formatCashLedgerFlowType(
  t: TFunction,
  value: unknown,
  emptyFallback = '-',
): string {
  const text = String(value ?? '').trim()
  if (!text) return emptyFallback
  const labelKey = FLOW_TYPE_LABEL_KEYS[text as CashLedgerFlowType]
  return labelKey ? t(labelKey) : text
}

export function buildCounterpartyLedgerQuery(
  balance: FinanceBalance,
  page = 0,
  size = 100,
): CashLedgerQuery {
  return {
    settlementCompanyId: balance.settlementCompanyId,
    counterpartyType: balance.counterpartyType,
    counterpartyId: balance.counterpartyId,
    page,
    size,
  }
}
