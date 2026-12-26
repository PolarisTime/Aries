import { Divider, Flex, Tag, Typography, theme } from 'antd'
import dayjs from 'dayjs'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import {
  formatDocumentReferenceText,
  isDocumentReferenceField,
} from '@/components/document-reference/document-reference-utils'
import type {
  ModuleFormFieldDefinition,
  ModuleFormFieldOption,
  ModulePageConfig,
} from '@/types/module-page'
import { asString } from '@/utils/type-narrowing'

interface Props {
  /** 从单据表头拆离出的只读单据元信息字段（主单号、来源单号、经手人、只读结算主体/编码/期间等）。 */
  fields: readonly ModuleFormFieldDefinition[]
  primaryNoKey?: string
  sourceNoKeys?: readonly string[]
  parentImport?: ModulePageConfig['parentImport']
  formValues: Record<string, unknown>
  /**
   * 渲染形态：
   * - `header`：直接嵌入 `WorkspaceOverlay` 顶部标题栏右侧（零独立灰条、零外框）；
   * - `standalone`：独立渲染时的轻量回退形态（兼容无弹层外壳的表单单测）。
   */
  variant?: 'header' | 'standalone'
  /** 当表单未声明 `settlementCompanyId`（如销售订单）但已带出 `settlementCompanyName` 时，在顶栏一并展示。 */
  showSettlementCompanySnapshot?: boolean
}

interface ResolvedMetaItem {
  key: string
  label: string
  value: string
  isPrimary: boolean
  isDocNo: boolean
  isTabular: boolean
}

function formatMetaDateValue(rawValue: unknown): string {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return ''
  }
  if (dayjs.isDayjs(rawValue)) {
    return rawValue.isValid() ? rawValue.format('YYYY-MM-DD') : ''
  }
  const text = asString(rawValue).trim()
  if (!text) return ''
  const parsed = dayjs(text)
  return parsed.isValid() ? parsed.format('YYYY-MM-DD') : text
}

function resolveSelectOptionLabel(
  field: ModuleFormFieldDefinition,
  rawValue: unknown,
  formValues: Record<string, unknown>,
): string {
  if (field.key.endsWith('Id')) {
    const snapshotKey = field.key.replace(/Id$/, 'Name')
    const snapshot = asString(formValues[snapshotKey]).trim()
    if (snapshot) {
      return snapshot
    }
  }
  const rawText = asString(rawValue).trim()
  if (!rawText) {
    return ''
  }
  const options: readonly ModuleFormFieldOption[] =
    typeof field.options === 'function'
      ? field.options(formValues)
      : field.options || []
  const matched = options.find((opt) => String(opt.value) === rawText)
  if (matched) {
    return String(matched.label)
  }
  // 避免把未命中的 18 位雪花 ID 原样暴露给业务员
  return /^\d{10,}$/.test(rawText) ? '' : rawText
}

function resolveMetaFieldDisplayValue(
  field: ModuleFormFieldDefinition,
  formValues: Record<string, unknown>,
  isDocNo: boolean,
): string {
  const rawValue = formValues[field.key]
  if (isDocNo) {
    return formatDocumentReferenceText(rawValue).trim()
  }
  if (field.type === 'date') {
    return formatMetaDateValue(rawValue)
  }
  if (field.type === 'select') {
    return resolveSelectOptionLabel(field, rawValue, formValues)
  }
  return asString(rawValue).trim()
}

function buildResolvedMetaItems(options: {
  fields: readonly ModuleFormFieldDefinition[]
  primaryNoKey?: string
  sourceNoKeys?: readonly string[]
  parentImport?: ModulePageConfig['parentImport']
  formValues: Record<string, unknown>
  showSettlementCompanySnapshot?: boolean
  periodLabel: string
  settlementCompanyLabel: string
}): ResolvedMetaItem[] {
  const {
    fields,
    primaryNoKey,
    sourceNoKeys,
    parentImport,
    formValues,
    showSettlementCompanySnapshot,
    periodLabel,
    settlementCompanyLabel,
  } = options
  const sourceKeySet = new Set<string>([
    ...(sourceNoKeys ?? []),
    ...(parentImport?.parentFieldKey ? [parentImport.parentFieldKey] : []),
  ])
  const declaredFieldKeys = new Set(fields.map((field) => field.key))
  const hasBothPeriodDates =
    declaredFieldKeys.has('startDate') && declaredFieldKeys.has('endDate')

  const items: ResolvedMetaItem[] = []
  let emittedPeriod = false

  for (const field of fields) {
    if (
      hasBothPeriodDates &&
      (field.key === 'startDate' || field.key === 'endDate')
    ) {
      if (emittedPeriod) continue
      emittedPeriod = true
      const startText = formatMetaDateValue(formValues.startDate)
      const endText = formatMetaDateValue(formValues.endDate)
      const combined =
        startText && endText
          ? `${startText} ~ ${endText}`
          : startText || endText
      if (combined) {
        items.push({
          key: 'statementPeriod',
          label: periodLabel,
          value: combined,
          isPrimary: false,
          isDocNo: false,
          isTabular: true,
        })
      }
      continue
    }

    const isPrimary = field.key === primaryNoKey
    const isDocNo =
      isPrimary ||
      sourceKeySet.has(field.key) ||
      isDocumentReferenceField(field.key)
    const value = resolveMetaFieldDisplayValue(field, formValues, isDocNo)
    if (!isPrimary && !value) {
      continue
    }

    items.push({
      key: field.key,
      label: field.label,
      value,
      isPrimary,
      isDocNo,
      isTabular: isDocNo || field.type === 'date' || field.key.endsWith('Code'),
    })
  }

  // 上游来源单号仅在 parentImport 声明、未放入 formFields 时（如物流单 sourceOrderNos），一并在主单号后展示。
  const parentFieldKey = parentImport?.parentFieldKey
  if (parentFieldKey && !declaredFieldKeys.has(parentFieldKey)) {
    const parentNo = formatDocumentReferenceText(
      formValues[parentFieldKey],
    ).trim()
    if (parentNo) {
      const insertAt = items[0]?.isPrimary ? 1 : 0
      items.splice(insertAt, 0, {
        key: parentFieldKey,
        label: parentImport.label,
        value: parentNo,
        isPrimary: false,
        isDocNo: true,
        isTabular: true,
      })
    }
  }

  // 销售订单等结算主体由项目派生、未声明在 formFields 中时，在顶栏只读展示当前带出的主体名称。
  if (
    showSettlementCompanySnapshot &&
    !declaredFieldKeys.has('settlementCompanyId')
  ) {
    const companyName = asString(formValues.settlementCompanyName).trim()
    if (companyName) {
      items.push({
        key: 'settlementCompanyName',
        label: settlementCompanyLabel,
        value: companyName,
        isPrimary: false,
        isDocNo: false,
        isTabular: false,
      })
    }
  }

  return items
}

/**
 * 交易单据编辑器的只读单据元信息条（原生 AntD v6 `Flex` + `Typography.Text` + `Tag` + `Divider`）。
 *
 * <p>默认融入 `WorkspaceOverlay` 顶部标题栏（`variant="header"`），将主单号、来源单号、
 * 经手人、只读结算主体与编码全部收拢为单行轻量文字，零独立灰条、零置灰假输入框。</p>
 */
export function EditorDocumentMetaStrip({
  fields,
  primaryNoKey,
  sourceNoKeys,
  parentImport,
  formValues,
  variant = 'standalone',
  showSettlementCompanySnapshot = false,
}: Props) {
  const { t } = useTranslation()
  const { token } = theme.useToken()

  const items = buildResolvedMetaItems({
    fields,
    primaryNoKey,
    sourceNoKeys,
    parentImport,
    formValues,
    showSettlementCompanySnapshot,
    periodLabel: t('modules.editorMeta.statementPeriod'),
    settlementCompanyLabel: t('modules.columns.settlementCompany'),
  })

  if (!items.length) {
    return null
  }

  const isHeader = variant === 'header'

  return (
    <Flex
      align="center"
      wrap
      gap={isHeader ? 6 : 8}
      className={
        isHeader
          ? 'editor-doc-meta-strip editor-doc-meta-strip--header'
          : 'editor-doc-meta-strip'
      }
      style={
        isHeader
          ? undefined
          : {
              background: token.colorFillAlter,
              borderColor: token.colorBorderSecondary,
              borderRadius: token.borderRadius,
            }
      }
    >
      {isHeader ? (
        <Divider
          orientation="vertical"
          className="editor-doc-meta-strip__divider editor-doc-meta-strip__divider--lead"
        />
      ) : null}
      {items.map((item, index) => (
        <Fragment key={item.key}>
          {index > 0 ? (
            <Divider
              orientation="vertical"
              className="editor-doc-meta-strip__divider"
            />
          ) : null}
          <Flex align="center" gap={4} className="editor-doc-meta-strip__item">
            <Typography.Text
              type="secondary"
              className="editor-doc-meta-strip__label"
            >
              {item.label}
            </Typography.Text>
            {item.value ? (
              <Typography.Text
                strong={item.isPrimary}
                copyable={
                  item.isDocNo
                    ? {
                        text: item.value,
                        tooltips: [
                          t('hooks.recordActions.copyDocNo'),
                          t('modules.detailCards.sourceNoCopied'),
                        ],
                      }
                    : false
                }
                className={`editor-doc-meta-strip__value${
                  item.isTabular ? ' tabular-nums' : ''
                }`}
              >
                {item.value}
              </Typography.Text>
            ) : (
              <Tag variant="filled" className="editor-doc-meta-strip__auto-tag">
                {t('modules.editorWorkspace.autoGeneratedPlaceholder')}
              </Tag>
            )}
          </Flex>
        </Fragment>
      ))}
    </Flex>
  )
}
