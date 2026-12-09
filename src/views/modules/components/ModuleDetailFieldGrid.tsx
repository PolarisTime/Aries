import { EnvironmentOutlined, ProfileOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'
import {
  formatDocumentReferenceText,
  isDocumentReferenceField,
} from '@/components/document-reference/document-reference-utils'
import { renderModuleRecordStatus } from '@/components/ModuleRecordStatus'
import { statusLabel } from '@/constants/status-constants'
import { shouldDisplayPieceWeightAsDash } from '@/module-system/presentation/module-line-item-display'
import type {
  ModuleDetailField,
  ModulePageConfig,
  ModuleRecord,
} from '@/types/module-page'

/**
 * 值超过这个字符数就整行展示（纯展示口径，按值字面长度，不参与任何业务计算）。
 *
 * <p>**这是「这段值算不算长文本」的唯一常量**：antd Descriptions 分支用它决定要不要跨两列
 * （`resolveDetailFieldSpan`），方案 B 的流式网格用它决定要不要整行 + 底框。两处各写一份
 * 24 的话，改一处就会让「同样长度的项目名在两种布局里一个跨行一个不跨」。</p>
 */
export const DETAIL_FIELD_WIDE_TEXT_LENGTH = 24

/** 该字段在信息区是否整行展示（`fullRow` 显式声明，或值本身就是长文本）。 */
export function isWideDetailField(
  record: ModuleRecord,
  field: ModuleDetailField,
): boolean {
  if (field.fullRow) return true
  return String(record[field.key] ?? '').length > DETAIL_FIELD_WIDE_TEXT_LENGTH
}

/**
 * 该字段是否用「浅灰圆角底框 + 前置小图标」包裹值。
 *
 * <p>与 {@link isWideDetailField} **是两个不同的判定**：整行说的是"占多宽"，
 * 加框说的是"要不要从一串短字段里跳出来"。项目名称两者都要（整行 + 底框），
 * 订单备注只要整行（说明性长文本，加框反而像又一张卡片）。因此加框必须显式声明
 * `field.boxed`，不拿"是不是长文本"顶替。</p>
 */
export function isBoxedDetailField(field: ModuleDetailField): boolean {
  return field.boxed === true
}

interface FieldValueProps {
  config: ModulePageConfig
  field: ModuleDetailField
  formatCellValue: (value: unknown, columnType?: string) => string
  record: ModuleRecord
}

/**
 * 单个详情字段的取值：单重占位 / 单据引用 / 状态 / 列自定义渲染 / 通用格式化。
 *
 * <p>**两种信息区布局（Descriptions 与方案 B 流式网格）共用这一个取值出口**，
 * 不再各自实现一遍 —— 否则「单重该显示 `-`」「单据引用只出单号」「状态走 statusMap」
 * 这三条口径必然在两处漂移，详情弹层与行展开会对同一个字段给出不同答案。</p>
 */
export function ModuleRecordDetailFieldValue({
  config,
  field,
  formatCellValue,
  record,
}: FieldValueProps) {
  if (
    field.key === 'pieceWeightTon' &&
    shouldDisplayPieceWeightAsDash(record)
  ) {
    return <>-</>
  }
  const colDef = config.columns.find((c) => c.dataIndex === field.key)
  const fieldType = colDef?.type || field.type
  if (isDocumentReferenceField(field.key)) {
    // 单据引用字段只展示单号纯文本（文本口径见 formatDocumentReferenceText）
    return formatDocumentReferenceText(record[field.key]) || '-'
  }
  if (fieldType === 'status') {
    return renderModuleRecordStatus({
      record,
      statusKey: field.key,
      statusMap: config.statusMap,
      // 没有 statusMap 时也要给中文：状态值是 code，直接渲染 formatCellValue 会露出 DRAFT
      renderFallback: (status) => statusLabel(status) || '-',
    })
  }
  if (colDef?.render) {
    return colDef.render(record[field.key], record)
  }
  return formatCellValue(record[field.key], fieldType)
}

/**
 * 整行长文本字段的前置小图标（仅 `boxed` 字段渲染）。
 *
 * <p>只是装饰（`aria-hidden`），所以按字段语义挑一个即可：项目名称用定位图标
 * （与列表里的项目列标识同义），其余长文本用文档图标。</p>
 */
function resolveWideFieldIcon(fieldKey: string): ReactNode {
  return fieldKey === 'projectName' ? (
    <EnvironmentOutlined aria-hidden className="module-detail-field__icon" />
  ) : (
    <ProfileOutlined aria-hidden className="module-detail-field__icon" />
  )
}

interface GridProps {
  config: ModulePageConfig
  fields: ModuleDetailField[]
  formatCellValue: (value: unknown, columnType?: string) => string
  record: ModuleRecord
  /** 行展开的窄容器：固定 2 列，不再跟视口断点走（视口宽但容器窄）。 */
  compact?: boolean
  /** 信息卡标题栏文案（方案 B）；不传时不渲染标题栏。 */
  title?: string
  /**
   * 标题栏右侧的补充说明（如「最后更新于 …」）。
   *
   * <p>**只接受真实存在的数据**：记录上没有更新时间字段时调用方就不传，
   * 这里不会自行编造或回退成"当前时间"。</p>
   */
  meta?: ReactNode
}

/** 方案 B 信息区的一行：调用方已经把值和展示口径算好，本层只负责排版。 */
export interface ModuleDetailFieldRow {
  /** 稳定 key（React 列表键）。 */
  key: string
  /** 标签文案（不含冒号，组件补「：」）。 */
  label: string
  /** 值节点。 */
  value: ReactNode
  /** 整行铺满（长文本或显式 `fullRow`）。 */
  wide?: boolean
  /** 值放进浅灰圆角底框并前置小图标（见 {@link isBoxedDetailField}）。 */
  boxed?: boolean
  /** 值用强调色（金额 / 关键口径）。 */
  emphasis?: boolean
}

export interface ModuleDetailFieldRowsProps {
  rows: ModuleDetailFieldRow[]
  /** 行展开的窄容器：固定 2 列，不再跟视口断点走（视口宽但容器窄）。 */
  compact?: boolean
  /** 信息卡标题栏文案（方案 B）；不传时不渲染标题栏。 */
  title?: string
  /**
   * 标题栏右侧的补充说明（如「最后更新于 …」）。
   *
   * <p>**只接受真实存在的数据**：记录上没有更新时间字段时调用方就不传，
   * 这里不会自行编造或回退成"当前时间"。</p>
   */
  meta?: ReactNode
}

/**
 * 方案 B 的信息区：白卡内「标题栏 + 紧凑『标签：值』网格」——**纯展示层**。
 *
 * <p>抽出来的原因：这套网格不只服务 `ModulePageConfig` 驱动的模块详情，销售合同详情
 * 这类「独立实现、没有 config」的页面同样要用同一套视觉语言。把排版留在这里、把
 * 「字段怎么取值」留给 {@link ModuleDetailFieldGrid}（config 驱动）或调用方（手工列），
 * 就不会出现第二份 `.module-detail-field*` 的 DOM。</p>
 *
 * <p>与 antd `Descriptions` 表格的区别是**没有表头、没有单元格边框、没有固定标签列**：
 * 2 列（md 起 4 列）的纯文本网格，行间距 16px、列间距 16px，label 次要色、值主色，
 * 一屏能读完的字段密度更高，也不会出现「八九个等重方块拼成表单」的观感。</p>
 *
 * <p>标签用**固定宽度轨道**（`--module-detail-field-label-width`）左对齐：不同列的同排
 * 值因此起点一致，扫读时是四列整齐的"标签 → 值"，而不是每格各自按标签长度缩进。</p>
 *
 * <p>标签后的冒号写在中式标点里（与 `ModuleTablePagination`、`PrintJobModalSummaryBar`
 * 的既有写法一致），不新造 i18n key。</p>
 */
export function ModuleDetailFieldRows({
  rows,
  compact = false,
  title,
  meta,
}: ModuleDetailFieldRowsProps) {
  const hasMeta = meta !== undefined && meta !== null
  const hasHeader = Boolean(title) || hasMeta

  return (
    <section className="module-detail-info">
      {hasHeader ? (
        <header className="module-detail-info__header">
          {title ? (
            <h3 className="module-detail-info__title">{title}</h3>
          ) : null}
          {hasMeta ? (
            <span className="module-detail-info__meta">{meta}</span>
          ) : null}
        </header>
      ) : null}
      <div
        className={`module-detail-field-grid${compact ? ' module-detail-field-grid--compact' : ''}`}
      >
        {rows.map((row) => {
          const valueClassName = `module-detail-field__value${
            row.emphasis ? ' module-detail-field__value--emphasis' : ''
          }`
          if (!row.wide) {
            return (
              <div key={row.key} className="module-detail-field">
                <span className="module-detail-field__label">
                  {row.label}：
                </span>
                <span className={valueClassName}>{row.value}</span>
              </div>
            )
          }
          return (
            <div
              key={row.key}
              className={`module-detail-field module-detail-field--wide${row.boxed ? ' module-detail-field--boxed' : ''}`}
            >
              <span className="module-detail-field__label">{row.label}：</span>
              {row.boxed ? (
                <span className="module-detail-field__box">
                  {resolveWideFieldIcon(row.key)}
                  <span className={valueClassName}>{row.value}</span>
                </span>
              ) : (
                <span className={valueClassName}>{row.value}</span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/**
 * 方案 B 的信息区 —— **config 驱动**的适配层：把 `config.detailFields` + 记录取值
 * 映射成 {@link ModuleDetailFieldRows} 的 `rows`。
 *
 * <p>取值口径（单重占位 / 单据引用 / 状态 / 列自定义渲染 / 通用格式化）仍然只有
 * {@link ModuleRecordDetailFieldValue} 一个出口，两种信息区布局共用它。</p>
 */
export function ModuleDetailFieldGrid({
  config,
  fields,
  formatCellValue,
  record,
  compact = false,
  title,
  meta,
}: GridProps) {
  const rows: ModuleDetailFieldRow[] = fields.map((field) => ({
    key: field.key,
    label: field.label,
    value: (
      <ModuleRecordDetailFieldValue
        key={field.key}
        config={config}
        field={field}
        formatCellValue={formatCellValue}
        record={record}
      />
    ),
    wide: isWideDetailField(record, field),
    boxed: isBoxedDetailField(field),
    emphasis: field.emphasis,
  }))

  return (
    <ModuleDetailFieldRows
      compact={compact}
      meta={meta}
      rows={rows}
      title={title}
    />
  )
}
