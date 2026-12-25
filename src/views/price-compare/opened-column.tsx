import type { ColumnType } from 'antd/es/table'
import type { TFunction } from 'i18next'
import { isSeparatorRow } from './core'
import { OpenedTonCell } from './OpenedTonCell'
import type { SheetColumnWidths } from './ton-column'
import type { GridRow, PriceRow } from './types'

export interface OpenedColumnContext {
  t: TFunction
  /** 仅在整单只读（他人签出 / 协作只读）时禁用；规格数量锁与行锁不阻止标记已开货。 */
  readOnly: boolean
  widths: SheetColumnWidths
  patchRow: (rowId: string, patch: Partial<PriceRow>) => void
}

/**
 * 「已开货」列：紧邻报单吨位右侧，位于左侧固定信息区末尾（承载 `price-compare-section-end` 分隔线）。
 *
 * <p>表内轻量进度标记（与采购订单解耦），支持一键全开、选择/输入部分已开吨位或清零。</p>
 */
export function buildOpenedColumn(
  ctx: OpenedColumnContext,
): ColumnType<GridRow> {
  const { t } = ctx
  const title = t('priceCompare.sheet.columns.opened')
  const readOnlyReason = ctx.readOnly
    ? t('priceCompare.sheet.readOnlyHint')
    : undefined
  return {
    key: 'opened',
    title,
    width: ctx.widths.opened,
    fixed: 'left',
    align: 'center',
    className:
      'price-compare-meta-col price-compare-opened-col price-compare-section-end',
    onHeaderCell: () => ({ title }),
    render: (_value, row) => {
      if (isSeparatorRow(row.row)) return null
      return (
        <OpenedTonCell
          row={row.row}
          rowId={row.rowId}
          disabled={ctx.readOnly}
          readOnlyReason={readOnlyReason}
          onOpenedTonChange={(openedTon) => {
            ctx.patchRow(row.rowId, { openedTon })
          }}
        />
      )
    },
  }
}
