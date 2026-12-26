import { EnvironmentOutlined, ProfileOutlined } from '@ant-design/icons'
import type { DescriptionsProps } from 'antd'
import { Descriptions, Flex, Typography, theme } from 'antd'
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

/** 该字段是否用浅底圆角高亮框 + 前置小图标包裹值（如项目名称）。 */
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
 * 两种信息区布局共用这一个取值出口，保证口径完全一致。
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
    return formatDocumentReferenceText(record[field.key]) || '-'
  }
  if (fieldType === 'status') {
    return renderModuleRecordStatus({
      record,
      statusKey: field.key,
      statusMap: config.statusMap,
      renderFallback: (status) => statusLabel(status) || '-',
    })
  }
  if (colDef?.render) {
    return colDef.render(record[field.key], record)
  }
  return formatCellValue(record[field.key], fieldType)
}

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
  /** 行展开的窄容器：固定 2 列，不再跟视口断点走。 */
  compact?: boolean
  /** 信息卡标题栏文案；不传时不渲染标题栏。 */
  title?: string
  /** 标题栏右侧的补充说明（只接受真实存在的数据）。 */
  meta?: ReactNode
}

/** 详情信息区的一行：调用方把值和展示口径算好，本层统一用 AntD v6 `Descriptions` 渲染。 */
export interface ModuleDetailFieldRow {
  key: string
  label: string
  value: ReactNode
  wide?: boolean
  boxed?: boolean
  emphasis?: boolean
}

export interface ModuleDetailFieldRowsProps {
  rows: ModuleDetailFieldRow[]
  compact?: boolean
  title?: string
  meta?: ReactNode
}

const COMPACT_COLUMN = { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 } as const
const DEFAULT_COLUMN = { xs: 1, sm: 2, md: 2, lg: 3, xl: 4, xxl: 4 } as const

function renderDetailFieldContent(
  row: ModuleDetailFieldRow,
  token: ReturnType<typeof theme.useToken>['token'],
): ReactNode {
  const valueNode = row.emphasis ? (
    <Typography.Text
      strong
      className="module-detail-field__value module-detail-field__value--emphasis tabular-nums"
      style={{ color: token.colorErrorText }}
    >
      {row.value}
    </Typography.Text>
  ) : (
    <span className="module-detail-field__value">{row.value}</span>
  )

  if (row.wide && row.boxed) {
    return (
      <span
        className="module-detail-field__box"
        style={{
          background: token.colorFillAlter,
          borderRadius: token.borderRadiusSM,
        }}
      >
        {resolveWideFieldIcon(row.key)}
        {valueNode}
      </span>
    )
  }
  return valueNode
}

/**
 * 详情信息区：白卡内「标题栏 + 原生 AntD v6 无边框 `Descriptions`」。
 *
 * <p>同时服务 `ModulePageConfig` 驱动模块与销售合同详情、操作日志抽屉等独立消费者；
 * 宽字段按响应式断点与列数同步占满整行，避免断点不匹配警告与孤立留白。</p>
 */
export function ModuleDetailFieldRows({
  rows,
  compact = false,
  title,
  meta,
}: ModuleDetailFieldRowsProps) {
  const { token } = theme.useToken()
  const hasMeta = meta !== undefined && meta !== null
  const hasHeader = Boolean(title) || hasMeta
  const column = compact ? COMPACT_COLUMN : DEFAULT_COLUMN

  const items: DescriptionsProps['items'] = rows.map((row, index) => {
    const nextRow = rows[index + 1]
    const closesRowBeforeWide = !row.wide && Boolean(nextRow?.wide)
    return {
      key: row.key,
      label: `${row.label}：`,
      span: row.wide || closesRowBeforeWide ? 'filled' : 1,
      children: renderDetailFieldContent(row, token),
    }
  })

  return (
    <section className="module-detail-info">
      {hasHeader ? (
        <Flex
          align="center"
          justify="space-between"
          gap={12}
          className="module-detail-info__header"
        >
          {title ? (
            <Typography.Title level={5} className="module-detail-info__title">
              {title}
            </Typography.Title>
          ) : null}
          {hasMeta ? (
            <Typography.Text
              type="secondary"
              className="module-detail-info__meta"
            >
              {meta}
            </Typography.Text>
          ) : null}
        </Flex>
      ) : null}
      <Descriptions
        size="small"
        colon={false}
        column={column}
        className={`module-detail-field-grid${compact ? ' module-detail-field-grid--compact' : ''}`}
        classNames={{
          label: 'module-detail-field__label',
        }}
        styles={{
          label: {
            color: token.colorTextSecondary,
            whiteSpace: 'nowrap',
          },
          content: {
            color: token.colorText,
            minWidth: 0,
            overflowWrap: 'anywhere',
          },
        }}
        items={items}
      />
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
