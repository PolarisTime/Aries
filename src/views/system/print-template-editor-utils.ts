import type { SettlementCompanyOption } from '@/api/system/company-settings'

export interface PrintTemplateEditorFormValues {
  id?: string
  billType: string
  templateName: string
  templateCode?: string
  templateHtml?: string
  templateType: 'COORD' | 'PDF_FORM'
  engine: 'LODOP' | 'PDF_FORM'
  assetRef?: string
  settlementCompanyId?: string
  settlementCompanyName?: string
  versionNo?: number
  status: 'ACTIVE' | 'DISABLED'
}

export const commonFields = [
  'billNo',
  'orderNo',
  'outboundNo',
  'statementNo',
  'customerName',
  'supplierName',
  'carrierName',
  'projectName',
  'projectAddress',
  'vehiclePlate',
  'deliveryDate',
  'outboundDate',
  'orderDate',
  'inboundDate',
  'billTime',
  'startDate',
  'endDate',
  'totalQuantity',
  'totalWeight',
  'totalAmount',
  'totalFreight',
  'remark',
]

export const detailFields = [
  'index',
  'sourceNo',
  'billTime',
  'category',
  'brand',
  'materialName',
  'material',
  'spec',
  'length',
  'quantity',
  'pieceWeightTon',
  'weightTon',
  'unitPrice',
  'amount',
  'warehouseName',
  'batchNo',
  'remark',
]

export const layoutFields = [
  'printDate',
  'printTime',
  'dateYear',
  'dateMonth',
  'dateDay',
  'rowTop',
  'sumTop',
  'sumTop2',
  'emptyRowTop',
  'hasEmptyRows',
  'isSeparator',
  'groupName',
  'needsNewPage',
  'needsSeparator',
  'footerTop',
  'footerLineTop',
  'footerDateTop',
]

/**
 * 字段 → 模板表达式（帮助面板点一下就把 `{{fieldName}}` 复制走）。
 *
 * <p>语法与 `system.printTemplateEditor.syntaxHint` 保持一致：主表/明细字段都用双花括号。</p>
 */
export function buildFieldExpression(field: string) {
  return `{{${field}}}`
}

export function defaultEngineForTemplateType(
  templateType: string | undefined,
): PrintTemplateEditorFormValues['engine'] {
  if (templateType === 'COORD') return 'LODOP'
  if (templateType === 'PDF_FORM') return 'PDF_FORM'
  return 'LODOP'
}

export function findSettlementCompanyOption(
  options: SettlementCompanyOption[],
  value: unknown,
) {
  const normalizedValue = value == null ? '' : String(value).trim()
  if (!normalizedValue) return undefined
  return (
    options.find((option) => String(option.value).trim() === normalizedValue) ??
    (typeof value === 'number'
      ? options.find((option) => Number(option.value) === value)
      : undefined)
  )
}
