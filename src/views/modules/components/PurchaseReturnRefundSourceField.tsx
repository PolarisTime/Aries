import { useQuery } from '@tanstack/react-query'
import type { FormInstance } from 'antd'
import { Alert, Form, Select, Space, Typography } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listBusinessModule } from '@/api/business/business-listing'
import {
  RECEIPT_PURCHASE_RETURN_REFUND,
  resolvePurchaseReturnUnrefundedAmount,
} from '@/config/business-pages/operations/purchase-return-rules'
import { QUERY_KEYS } from '@/constants/query-keys'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { formatAmount } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'

/** 一页返回的来源采购退货单数量（服务端关键词搜索，翻页靠搜索而不是靠「更长的首屏」）。 */
const REFUND_SOURCE_PAGE_SIZE = 20

/** 关键词防抖：避免每个按键打一次接口。 */
const REFUND_SOURCE_SEARCH_DEBOUNCE_MS = 300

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
 * <p>P1-4 修复要点：</p>
 * <ul>
 *   <li><b>走服务端关键词搜索</b>（`listBusinessModule` 的 `keyword`），不再拉前 50 条本地过滤 ——
 *       业务超过 50 单后，排在后面的可退单根本选不到；</li>
 *   <li>缓存键接入 {@link QUERY_KEYS.businessGridList}，与采购退货列表同前缀
 *       （`['business-grid','purchase-return',…]`），采购退货审核/反审后由
 *       `refreshModuleQueries` 一并失效，不需要自定义键 + 手工失效；</li>
 *   <li>选中项被搜索条件过滤掉时，用表单里的 `sourcePurchaseReturnNo` 兜底成 label，
 *       避免回显一串 19 位雪花 ID。</li>
 * </ul>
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
  /** 预填/已选中记录的来源单号快照：作为下拉回显的兜底 label。 */
  const currentSourceNo = asString(
    Form.useWatch('sourcePurchaseReturnNo', form),
  ).trim()

  const [keyword, setKeyword] = useState('')
  const [debouncedKeyword, setDebouncedKeyword] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedKeyword(keyword.trim()),
      REFUND_SOURCE_SEARCH_DEBOUNCE_MS,
    )
    return () => window.clearTimeout(timer)
  }, [keyword])

  /** 查询条件（同时进缓存键与请求体，避免两处各写一份字段）。 */
  const sourceFilters = useMemo(
    () => ({
      status: DOCUMENT_STATUS.AUDITED,
      ...(debouncedKeyword ? { keyword: debouncedKeyword } : {}),
    }),
    [debouncedKeyword],
  )

  const sourceQuery = useQuery({
    queryKey: QUERY_KEYS.businessGridList(
      'purchase-return',
      sourceFilters,
      0,
      REFUND_SOURCE_PAGE_SIZE,
    ),
    queryFn: ({ signal }) =>
      listBusinessModule(
        'purchase-return',
        sourceFilters,
        { currentPage: 0, pageSize: REFUND_SOURCE_PAGE_SIZE },
        { signal },
      ),
    enabled: active,
    /*
     * 每次都重新取：`unrefundedAmount` 随退款单变化，本控件的缓存键挂在采购退货列表前缀下，
     * 采购退货侧变更会自动失效；收款单侧新审核也会让金额过期，因此不做乐观缓存。
     */
    staleTime: 0,
  })

  const rows = useMemo(
    () =>
      (sourceQuery.data?.data?.rows ?? []).filter(
        (row) => resolvePurchaseReturnUnrefundedAmount(row) > 0,
      ),
    [sourceQuery.data],
  )

  const options = useMemo(() => {
    const mapped = rows.map((row) => {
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
    })
    const selectedId = value ? asString(value) : ''
    if (selectedId && !mapped.some((option) => option.value === selectedId)) {
      // 已选项被当前搜索条件过滤掉：用来源单号兜底，避免下拉回显雪花 ID。
      mapped.unshift({
        value: selectedId,
        label: currentSourceNo || selectedId,
      })
    }
    return mapped
  }, [rows, value, currentSourceNo, t])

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
          // 服务端搜索：本地不再过滤，否则会把「本页没搜到」误当成「没有匹配」。
          filterOption: false,
          onSearch: setKeyword,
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
