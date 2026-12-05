import { useQuery } from '@tanstack/react-query'
import type { FormInstance } from 'antd'
import { Alert, Form, Select, Space, Typography } from 'antd'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { listBusinessModule } from '@/api/business/business-listing'
import {
  RECEIPT_PURCHASE_RETURN_REFUND,
  resolvePurchaseReturnUnrefundedAmount,
} from '@/config/business-pages/operations/purchase-return-rules'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { formatAmount } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'

/** 收款用途=采购退货退款时展示的来源采购退货单数量上限。 */
const REFUND_SOURCE_PAGE_SIZE = 50

/** 已审核采购退货单下拉的缓存键：只按状态取，不随关键字变化。 */
const REFUND_SOURCE_QUERY_KEY = [
  'purchase-return-refund-sources',
  DOCUMENT_STATUS.AUDITED,
] as const

interface Props {
  /** `Form.Item` 注入：当前选中的来源采购退货单 ID。 */
  value?: string
  /** `Form.Item` 注入：选中后回写来源 ID。 */
  onChange?: (value: string | undefined) => void
  disabled?: boolean
}

/**
 * 收款单「来源采购退货单」复合控件。
 *
 * <p>只在收款用途为 `PURCHASE_RETURN_REFUND` 时出现（其余用途直接不渲染），
 * 选中退货单后把**单选结果一次性写进表单**：供应商、结算主体、来源单号与退款金额
 * 全部来自该退货单（后端 `unrefundedAmount` 是汇总结论，前端不重算）。</p>
 *
 * <p>写入走 `form.setFieldsValue`（程序化写入）而不是用户逐字段输入：它不会触发
 * `syncEditorForm` 的 `counterpartyType` 联动，因此不会把收款用途改回
 * `SUPPLIER_OTHER_RECEIPT`。</p>
 */
export function PurchaseReturnRefundSourceField({
  value,
  onChange,
  disabled,
}: Props) {
  const { t } = useTranslation()
  const form = Form.useFormInstance<Record<string, unknown>>()
  const receiptPurpose = asString(Form.useWatch('receiptPurpose', form)).trim()
  const active = receiptPurpose === RECEIPT_PURCHASE_RETURN_REFUND

  const sourceQuery = useQuery({
    queryKey: REFUND_SOURCE_QUERY_KEY,
    queryFn: ({ signal }) =>
      listBusinessModule(
        'purchase-return',
        { status: DOCUMENT_STATUS.AUDITED },
        { currentPage: 0, pageSize: REFUND_SOURCE_PAGE_SIZE },
        { signal },
      ),
    enabled: active,
    staleTime: 30_000,
  })

  const rows = useMemo(
    () =>
      (sourceQuery.data?.data?.rows ?? []).filter(
        (row) => resolvePurchaseReturnUnrefundedAmount(row) > 0,
      ),
    [sourceQuery.data],
  )

  const options = useMemo(
    () =>
      rows.map((row) => {
        const parts = [
          asString(row.returnNo).trim(),
          asString(row.supplierName).trim(),
          t('modules.pages.receipt.sourcePurchaseReturnUnrefunded', {
            amount: formatAmount(resolvePurchaseReturnUnrefundedAmount(row)),
          }),
        ].filter(Boolean)
        return {
          value: asString(row.id),
          label: parts.join(' · '),
        }
      }),
    [rows, t],
  )

  if (!active) {
    return null
  }

  const handleChange = (nextId: string | undefined) => {
    onChange?.(nextId)
    const selected = rows.find((row) => asString(row.id) === asString(nextId))
    if (!selected) {
      return
    }
    /*
     * 联动填充的唯一出口：供应商 / 结算主体 / 来源单号 / 退款金额都只在这里写一次，
     * 页面配置不再各写一份「选中后退货单数据怎么映射到收款单」。
     */
    form.setFieldsValue({
      counterpartyType: '供应商',
      counterpartyId: selected.supplierId ?? undefined,
      counterpartyName: selected.supplierName ?? undefined,
      settlementCompanyId: selected.settlementCompanyId ?? undefined,
      settlementCompanyName: selected.settlementCompanyName ?? undefined,
      sourcePurchaseReturnId: asString(selected.id),
      sourcePurchaseReturnNo: asString(selected.returnNo),
      amount: resolvePurchaseReturnUnrefundedAmount(selected),
    })
  }

  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Select
        showSearch={{
          filterOption: (input, option) =>
            String(option?.label ?? '')
              .toLowerCase()
              .includes(input.toLowerCase()),
        }}
        style={{ width: '100%' }}
        allowClear
        disabled={disabled}
        loading={sourceQuery.isPending || sourceQuery.isFetching}
        value={value ? asString(value) : undefined}
        options={options}
        aria-label={t('modules.pages.receipt.sourcePurchaseReturnPlaceholder')}
        placeholder={t('modules.pages.receipt.sourcePurchaseReturnPlaceholder')}
        notFoundContent={
          sourceQuery.isFetching
            ? null
            : t('modules.pages.receipt.sourcePurchaseReturnEmpty')
        }
        onChange={(next) => handleChange(next ? asString(next) : undefined)}
      />
      <Typography.Text type="secondary">
        {t('modules.pages.receipt.sourcePurchaseReturnHint')}
      </Typography.Text>
      {sourceQuery.isError ? (
        <Alert
          type="error"
          showIcon
          title={t('modules.pages.receipt.sourcePurchaseReturnLoadFailed')}
        />
      ) : null}
    </Space>
  )
}

/** 供页面配置的 `render` 使用的表单实例类型别名（避免配置侧直接依赖 antd 类型）。 */
export type PurchaseReturnRefundSourceForm = FormInstance<
  Record<string, unknown>
>
