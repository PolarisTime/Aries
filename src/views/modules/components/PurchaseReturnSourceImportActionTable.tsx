import type { TableProps } from 'antd'
import { InputNumber, Table, Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { isPurchaseReturnWeightOverridable } from '@/config/business-pages/operations/purchase-return-rules'
import type { PurchaseReturnCandidateItem } from '@/shared/schemas/module-record'
import { formatAmount, formatWeight } from '@/utils/formatters'
import {
  isQuantityOutOfRange,
  isUnitPriceOutOfRange,
  isWeightTonOutOfRange,
  type PurchaseReturnSelectionState,
  resolveRowAmount,
  resolveRowUnitPrice,
  resolveRowWeightTon,
} from './purchase-return-source-import-utils'

interface Props {
  /** 可退明细行（调用方已按 returnableQuantity > 0 过滤）。 */
  items: PurchaseReturnCandidateItem[]
  state: PurchaseReturnSelectionState
  onSelectedIdsChange: (ids: string[]) => void
  onQuantityChange: (itemId: string, quantity: number | null) => void
  onWeightTonChange: (itemId: string, weightTon: number | null) => void
  onUnitPriceChange: (itemId: string, unitPrice: number | null) => void
}

/** 行内错误提示：与单元格控件通过 `aria-describedby` 关联。 */
function RowError({ id, text }: { id: string; text: string }) {
  return (
    <Typography.Text
      id={id}
      role="alert"
      type="danger"
      style={{ display: 'block' }}
    >
      {text}
    </Typography.Text>
  )
}

/**
 * 采购退货来源候选明细表：逐行勾选、填件数，过磅行可改实退磅重、任意行可微调单价。
 *
 * <p>可退件数 / 已退件数 / 销售占货都直接展示后端算好的值（后端是唯一口径）；
 * 退货吨位、退货单价、退货金额三列**只从 `purchase-return-rules` 的口径函数取值**，
 * 末件收口（件数选满即可退件数）也由口径函数完成，表格不参与计算。</p>
 */
export function PurchaseReturnSourceImportActionTable({
  items,
  state,
  onSelectedIdsChange,
  onQuantityChange,
  onWeightTonChange,
  onUnitPriceChange,
}: Props) {
  const { t } = useTranslation()

  const columns: TableProps<PurchaseReturnCandidateItem>['columns'] = [
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colMaterialCode'),
      dataIndex: 'materialCode',
      width: 130,
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colBrand'),
      dataIndex: 'brand',
      width: 84,
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colMaterial'),
      dataIndex: 'material',
      width: 90,
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colSpec'),
      dataIndex: 'spec',
      width: 90,
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colInboundQuantity'),
      dataIndex: 'inboundQuantity',
      width: 96,
      align: 'right',
      className: 'tabular-nums',
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colReturnedQuantity'),
      dataIndex: 'returnedQuantity',
      width: 96,
      align: 'right',
      className: 'tabular-nums',
    },
    {
      title: t(
        'modules.pages.purchaseReturn.sourceImport.colSalesAllocatedQuantity',
      ),
      dataIndex: 'salesAllocatedQuantity',
      width: 96,
      align: 'right',
      className: 'tabular-nums',
    },
    {
      title: t(
        'modules.pages.purchaseReturn.sourceImport.colReturnableQuantity',
      ),
      dataIndex: 'returnableQuantity',
      width: 96,
      align: 'right',
      className: 'tabular-nums',
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colSettlementMode'),
      dataIndex: 'settlementMode',
      width: 96,
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colReturnQuantity'),
      dataIndex: 'sourcePurchaseInboundItemId',
      width: 140,
      align: 'right',
      className: 'tabular-nums',
      render: (_value, item, index) => {
        const inputId = `purchase-return-quantity-${item.sourcePurchaseInboundItemId}`
        const errorId = `${inputId}-error`
        const invalid = isQuantityOutOfRange(item, state)
        return (
          <div>
            <InputNumber
              id={inputId}
              className="tabular-nums"
              min={0}
              max={item.returnableQuantity}
              precision={0}
              status={invalid ? 'error' : undefined}
              aria-label={t(
                'modules.pages.purchaseReturn.sourceImport.quantityAriaLabel',
                { index: index + 1 },
              )}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              value={state.quantityById[item.sourcePurchaseInboundItemId] ?? 0}
              onChange={(value) =>
                onQuantityChange(
                  item.sourcePurchaseInboundItemId,
                  value === null ? null : Number(value),
                )
              }
              style={{ width: '100%' }}
            />
            {invalid ? (
              <RowError
                id={errorId}
                text={t(
                  'modules.pages.purchaseReturn.sourceImport.quantityOutOfRange',
                  { max: item.returnableQuantity },
                )}
              />
            ) : null}
          </div>
        )
      },
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colReturnWeight'),
      dataIndex: 'weightTon',
      width: 150,
      align: 'right',
      className: 'tabular-nums',
      render: (_value, item, index) => {
        const weightTon = resolveRowWeightTon(item, state)
        const weighed = isPurchaseReturnWeightOverridable(item)
        if (!weighed) {
          /* 理算 / 混合行的吨位由件数推出，不给编辑入口（避免与来源口径打架）。 */
          return (
            <Typography.Text className="tabular-nums">
              {weightTon === undefined ? '-' : formatWeight(weightTon)}
            </Typography.Text>
          )
        }
        const inputId = `purchase-return-weight-${item.sourcePurchaseInboundItemId}`
        const errorId = `${inputId}-error`
        const invalid = isWeightTonOutOfRange(item, state)
        return (
          <div>
            <InputNumber
              id={inputId}
              className="tabular-nums"
              min={0}
              max={item.remainingWeightTon}
              precision={3}
              status={invalid ? 'error' : undefined}
              aria-label={t(
                'modules.pages.purchaseReturn.sourceImport.weightAriaLabel',
                { index: index + 1 },
              )}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              value={weightTon}
              onChange={(value) =>
                onWeightTonChange(
                  item.sourcePurchaseInboundItemId,
                  value === null ? null : Number(value),
                )
              }
              style={{ width: '100%' }}
            />
            {invalid ? (
              <RowError
                id={errorId}
                text={t(
                  'modules.pages.purchaseReturn.sourceImport.weightOutOfRange',
                  { max: formatWeight(item.remainingWeightTon) },
                )}
              />
            ) : null}
          </div>
        )
      },
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colReturnUnitPrice'),
      dataIndex: 'unitPrice',
      width: 140,
      align: 'right',
      className: 'tabular-nums',
      render: (_value, item, index) => {
        const inputId = `purchase-return-unit-price-${item.sourcePurchaseInboundItemId}`
        const errorId = `${inputId}-error`
        const invalid = isUnitPriceOutOfRange(item, state)
        return (
          <div>
            <InputNumber
              id={inputId}
              className="tabular-nums"
              min={0}
              precision={2}
              status={invalid ? 'error' : undefined}
              aria-label={t(
                'modules.pages.purchaseReturn.sourceImport.unitPriceAriaLabel',
                { index: index + 1 },
              )}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              value={resolveRowUnitPrice(item, state)}
              onChange={(value) =>
                onUnitPriceChange(
                  item.sourcePurchaseInboundItemId,
                  value === null ? null : Number(value),
                )
              }
              style={{ width: '100%' }}
            />
            {invalid ? (
              <RowError
                id={errorId}
                text={t(
                  'modules.pages.purchaseReturn.sourceImport.unitPriceOutOfRange',
                )}
              />
            ) : null}
          </div>
        )
      },
    },
    {
      title: t('modules.pages.purchaseReturn.sourceImport.colReturnAmount'),
      dataIndex: 'amount',
      width: 120,
      align: 'right',
      className: 'tabular-nums',
      render: (_value, item): ReactNode => {
        const amount = resolveRowAmount(item, state)
        return formatAmount(amount ?? 0)
      },
    },
  ]

  return (
    <Table<PurchaseReturnCandidateItem>
      bordered
      rowKey="sourcePurchaseInboundItemId"
      size="small"
      columns={columns}
      dataSource={items}
      pagination={false}
      scroll={{ x: 1520, y: 320 }}
      rowSelection={{
        selectedRowKeys: state.selectedIds,
        onChange: (keys) => onSelectedIdsChange(keys.map(String)),
      }}
    />
  )
}
