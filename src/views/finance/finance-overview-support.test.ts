import i18next from 'i18next'
import { describe, expect, it } from 'vitest'
import '@/i18n'
import type { FinanceBalance } from '@/api/finance/finance-overview'
import {
  buildCounterpartyLedgerQuery,
  formatCashLedgerFlowType,
  formatCounterpartyType,
} from './finance-overview-support'

describe('buildCounterpartyLedgerQuery', () => {
  it('uses the balance counterparty and settlement company for the ledger popup', () => {
    const balance = {
      key: 'customer:100:200',
      direction: 'RECEIVABLE',
      counterpartyType: '客户',
      counterpartyId: '100',
      counterpartyCode: 'C-100',
      counterpartyName: '测试客户',
      settlementCompanyId: '200',
      settlementCompanyName: '测试公司',
      recognizedAmount: 100,
      settledAmount: 20,
      outstandingAmount: 80,
      advanceAmount: 0,
    } satisfies FinanceBalance

    expect(buildCounterpartyLedgerQuery(balance)).toEqual({
      settlementCompanyId: '200',
      counterpartyType: '客户',
      counterpartyId: '100',
      page: 0,
      size: 100,
    })

    expect(buildCounterpartyLedgerQuery(balance, 2, 20)).toEqual({
      settlementCompanyId: '200',
      counterpartyType: '客户',
      counterpartyId: '100',
      page: 2,
      size: 20,
    })
  })

  it('translates counterpartyType and cash ledger flowType by locale', async () => {
    await i18next.changeLanguage('en-US')
    try {
      expect(formatCounterpartyType(i18next.t, '客户')).toBe('Customer')
      expect(formatCounterpartyType(i18next.t, '供应商')).toBe('Supplier')
      expect(formatCounterpartyType(i18next.t, '物流商')).toBe('Carrier')
      expect(formatCounterpartyType(i18next.t, '', '-')).toBe('-')
      expect(formatCashLedgerFlowType(i18next.t, 'RECEIPT')).toBe('Receipt')
      expect(formatCashLedgerFlowType(i18next.t, 'PAYMENT')).toBe('Payment')
    } finally {
      await i18next.changeLanguage('zh-CN')
    }
  })
})
