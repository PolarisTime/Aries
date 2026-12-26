import { Divider, Flex, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { isFixedFreightSettlement } from '@/constants/freight-settlement'
import type { ModuleLineItem } from '@/types/module-page'
import { formatAmount, formatWeight } from '@/utils/formatters'
import { roundWeight } from '@/utils/money'
import {
  type DocumentChargeItemDraft,
  sumChargeItemAmount,
} from '@/views/modules/module-editor-draft-adapter'
import { sumLineItemsBy } from '@/views/modules/module-editor-workspace-support'
import { resolveEditorDraftSummaryValues } from './ModuleEditorItemsSummary'

interface Props {
  moduleKey: string
  items: readonly ModuleLineItem[]
  expenseItems: readonly DocumentChargeItemDraft[]
  formValues: Record<string, unknown>
}

export interface EditorFooterSummaryModel {
  rowCount: number
  totalCount: number
  totalWeight: number
  expenseTotalAmount: number
  kind: 'amount' | 'freight' | 'customer-statement' | 'simple'
  primaryAmount: number
  secondaryAmount?: number
  freightModeLabelKey?: string
}

function toFiniteNumber(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * 交易单据固定底栏实时汇总的数据投影（**唯一口径复用**）：
 * - 金额计算类单据（销售/采购/出入库/退货）直接复用 `resolveEditorDraftSummaryValues` → `computeDraftTotals`；
 * - 物流单 / 运费对账单直接读取 normalizer 实时维护的 `totalFreight` 与明细吨位合计；
 * - 客户对账单直接读取 normalizer 实时维护的 `salesAmount` / `closingAmount` 与明细吨位合计。
 */
export function resolveEditorFooterSummaryModel(options: {
  moduleKey: string
  items: readonly ModuleLineItem[]
  expenseItems: readonly DocumentChargeItemDraft[]
  formValues: Record<string, unknown>
}): EditorFooterSummaryModel {
  const { moduleKey, items, expenseItems, formValues } = options
  const expenseTotalAmount = sumChargeItemAmount([...expenseItems])
  const base = resolveEditorDraftSummaryValues(
    moduleKey,
    items,
    expenseTotalAmount,
  )

  if (base.hasComputedTotals) {
    return {
      rowCount: base.rowCount,
      totalCount: base.totalCount,
      totalWeight: base.totalWeight,
      expenseTotalAmount,
      kind: 'amount',
      primaryAmount: base.totalAmount,
    }
  }

  const lineWeight =
    items.length > 0
      ? roundWeight(sumLineItemsBy([...items], 'weightTon'))
      : toFiniteNumber(formValues.totalWeight)

  if (moduleKey === 'freight-bill' || moduleKey === 'freight-statement') {
    return {
      rowCount: base.rowCount,
      totalCount: base.totalCount,
      totalWeight: lineWeight,
      expenseTotalAmount,
      kind: 'freight',
      primaryAmount: toFiniteNumber(formValues.totalFreight),
      ...(moduleKey === 'freight-bill'
        ? {
            freightModeLabelKey: isFixedFreightSettlement(formValues)
              ? 'modules.pages.freightOperations.settlementModeFixed'
              : 'modules.pages.freightOperations.settlementModeByTonnage',
          }
        : {}),
    }
  }

  if (moduleKey === 'customer-statement') {
    return {
      rowCount: base.rowCount,
      totalCount: base.totalCount,
      totalWeight: lineWeight,
      expenseTotalAmount,
      kind: 'customer-statement',
      primaryAmount: toFiniteNumber(formValues.closingAmount),
      secondaryAmount: toFiniteNumber(formValues.salesAmount),
    }
  }

  return {
    rowCount: base.rowCount,
    totalCount: base.totalCount,
    totalWeight: lineWeight,
    expenseTotalAmount,
    kind: 'simple',
    primaryAmount: 0,
  }
}

/**
 * 交易单据固定底栏左侧的实时汇总条（原生 AntD v6 `Flex` + `Typography.Text` + `tabular-nums`）。
 *
 * <p>始终固定在操作区最左侧，明细滚动超过一屏时也能一眼核对行数、件数、总重量与总金额/总运费。</p>
 */
export function EditorFooterSummary({
  moduleKey,
  items,
  expenseItems,
  formValues,
}: Props) {
  const { t } = useTranslation()
  const model = resolveEditorFooterSummaryModel({
    moduleKey,
    items,
    expenseItems,
    formValues,
  })

  return (
    <Flex
      align="center"
      wrap
      gap={12}
      className="editor-footer-summary tabular-nums"
    >
      <Typography.Text type="secondary">
        {t('modules.editorFooter.summaryRowsPrefix')}{' '}
        <Typography.Text strong>{model.rowCount}</Typography.Text>{' '}
        {t('modules.editorFooter.summaryRowsUnit')} ·{' '}
        <Typography.Text strong>{model.totalCount}</Typography.Text>{' '}
        {t('modules.editorFooter.summaryCountUnit')}
      </Typography.Text>
      <Divider
        orientation="vertical"
        className="editor-doc-meta-strip__divider"
      />
      <Typography.Text type="secondary">
        {t('modules.editorFooter.summaryTotalWeight')}{' '}
        <Typography.Text strong>
          {formatWeight(model.totalWeight)}
        </Typography.Text>{' '}
        {t('modules.editorFooter.summaryWeightUnit')}
      </Typography.Text>

      {model.kind === 'amount' ? (
        <>
          <Divider
            orientation="vertical"
            className="editor-doc-meta-strip__divider"
          />
          <Flex align="baseline" gap={4}>
            <Typography.Text type="secondary">
              {model.expenseTotalAmount > 0
                ? t('modules.itemsSummary.totalAmountWithExpense')
                : t('modules.columns.totalAmount')}
            </Typography.Text>
            <Typography.Text className="editor-footer-summary__emphasis tabular-nums">
              ¥{formatAmount(model.primaryAmount)}
            </Typography.Text>
          </Flex>
        </>
      ) : null}

      {model.kind === 'freight' ? (
        <>
          <Divider
            orientation="vertical"
            className="editor-doc-meta-strip__divider"
          />
          <Flex align="baseline" gap={4}>
            <Typography.Text type="secondary">
              {t('modules.pages.freightOperations.totalFreight')}
              {model.freightModeLabelKey
                ? `（${t(model.freightModeLabelKey)}）`
                : ''}
            </Typography.Text>
            <Typography.Text className="editor-footer-summary__emphasis tabular-nums">
              ¥{formatAmount(model.primaryAmount)}
            </Typography.Text>
          </Flex>
          {model.expenseTotalAmount > 0 ? (
            <>
              <Divider
                orientation="vertical"
                className="editor-doc-meta-strip__divider"
              />
              <Typography.Text type="secondary">
                {t('modules.itemsSummary.expenseAmount')}{' '}
                <Typography.Text strong>
                  ¥{formatAmount(model.expenseTotalAmount)}
                </Typography.Text>
              </Typography.Text>
            </>
          ) : null}
        </>
      ) : null}

      {model.kind === 'customer-statement' ? (
        <>
          <Divider
            orientation="vertical"
            className="editor-doc-meta-strip__divider"
          />
          <Typography.Text type="secondary">
            {t('modules.pages.customerStatement.salesAmount')}{' '}
            <Typography.Text strong>
              ¥{formatAmount(model.secondaryAmount ?? 0)}
            </Typography.Text>
          </Typography.Text>
          <Divider
            orientation="vertical"
            className="editor-doc-meta-strip__divider"
          />
          <Flex align="baseline" gap={4}>
            <Typography.Text type="secondary">
              {t('modules.pages.customerStatement.closingBalance')}
            </Typography.Text>
            <Typography.Text className="editor-footer-summary__emphasis tabular-nums">
              ¥{formatAmount(model.primaryAmount)}
            </Typography.Text>
          </Flex>
        </>
      ) : null}
    </Flex>
  )
}
