import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import {
  buildInventoryBalanceColumns,
  buildInventoryTransactionColumns,
  displayText,
} from './inventory-columns'

const mockT = ((key: string) => key) as unknown as TFunction

const mockFormatCellValue = (value: unknown, columnType?: string): string => {
  if (value === null || value === undefined || value === '') return '-'
  if (columnType === 'amount' || columnType === 'number') {
    return Number(value).toFixed(2)
  }
  return String(value)
}

describe('inventory-columns 一致性与脱敏契约', () => {
  it('空值占位统一使用短横线 -（不再返回 --）', () => {
    expect(displayText(null)).toBe('-')
    expect(displayText(undefined)).toBe('-')
    expect(displayText('   ')).toBe('-')
    expect(displayText('HRB400E')).toBe('HRB400E')
  })

  it('余额表的数值/成本/编码列全部启用 tabular-nums，并保留 null 成本脱敏显示 -', () => {
    const columns = buildInventoryBalanceColumns({
      t: mockT,
      formatCellValue: mockFormatCellValue,
      canViewCost: true,
    })

    for (const key of [
      'materialCode',
      'spec',
      'length',
      'batchNo',
      'quantity',
      'avgUnitCost',
      'amount',
    ]) {
      const col = columns.find(
        (item) => 'dataIndex' in item && item.dataIndex === key,
      )
      expect(col?.className, `列 ${key} 应带 tabular-nums`).toBe('tabular-nums')
    }

    const avgUnitCostCol = columns.find(
      (item) => 'dataIndex' in item && item.dataIndex === 'avgUnitCost',
    )
    const amountCol = columns.find(
      (item) => 'dataIndex' in item && item.dataIndex === 'amount',
    )
    expect(avgUnitCostCol?.render?.(null, {} as never, 0)).toBe('-')
    expect(amountCol?.render?.(null, {} as never, 0)).toBe('-')
  })

  it('无 inventory:read:cost 权限时隐藏余额与流水成本列', () => {
    const balanceCols = buildInventoryBalanceColumns({
      t: mockT,
      formatCellValue: mockFormatCellValue,
      canViewCost: false,
    })
    expect(
      balanceCols.some(
        (item) =>
          'dataIndex' in item &&
          (item.dataIndex === 'avgUnitCost' || item.dataIndex === 'amount'),
      ),
    ).toBe(false)

    const txCols = buildInventoryTransactionColumns({
      t: mockT,
      formatCellValue: mockFormatCellValue,
      transactionTypeLabel: (value) => value || '-',
      canViewCost: false,
    })
    expect(
      txCols.some(
        (item) =>
          'dataIndex' in item &&
          (item.dataIndex === 'unitCost' || item.dataIndex === 'amount'),
      ),
    ).toBe(false)
    for (const key of [
      'transactionNo',
      'materialCode',
      'spec',
      'batchNo',
      'quantity',
      'sourceDocumentNo',
      'occurredAt',
    ]) {
      const col = txCols.find(
        (item) => 'dataIndex' in item && item.dataIndex === key,
      )
      expect(col?.className, `流水列 ${key} 应带 tabular-nums`).toBe(
        'tabular-nums',
      )
    }

    const lengthCol = balanceCols.find(
      (item) => 'dataIndex' in item && item.dataIndex === 'length',
    )
    expect(lengthCol?.align).toBe('right')

    const directionCol = txCols.find(
      (item) => 'dataIndex' in item && item.dataIndex === 'direction',
    )
    expect(directionCol?.align).toBe('center')
    const inTag = directionCol?.render?.(1, {} as never, 0) as {
      props?: { color?: string; children?: string }
    }
    const outTag = directionCol?.render?.(-1, {} as never, 0) as {
      props?: { color?: string; children?: string }
    }
    expect(inTag?.props?.color).toBe('green')
    expect(inTag?.props?.children).toBe('inventory.direction.in')
    expect(outTag?.props?.color).toBe('volcano')
    expect(outTag?.props?.children).toBe('inventory.direction.out')
  })
})
