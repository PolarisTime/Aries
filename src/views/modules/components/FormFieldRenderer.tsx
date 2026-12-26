import { Form } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProjectOption } from '@/api/master/project-options'
import { AccessibleFormItem } from '@/components/AccessibleFormItem'
import {
  formatDocumentReferenceText,
  isDocumentReferenceField,
} from '@/components/document-reference/document-reference-utils'
import { resolveMaterialFieldLabel } from '@/config/business-pages/master/material-rules'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import { resolveConfiguredSmartSelectDomain } from '@/module-system/core/smart-select-domain-tag'
import type {
  ModuleFormFieldDefinition,
  ModuleFormFieldOption,
} from '@/types/module-page'
import { buildLabeledFormItemProps } from '@/utils/form-control-a11y'
import { buildFormControlId } from '@/utils/form-control-id'
import { renderModuleFormFieldControl } from './FormFieldControls'
import {
  buildAutoCompleteOptions,
  buildFormFieldRules,
  buildFormItemClassName,
  buildSelectOptions,
  resolveFieldOptions,
  resolveFormFieldHint,
  resolveFormFieldItemExtras,
  type SelectOption,
  withCurrentSnapshotOption,
} from './form-field-renderer-utils'

interface Props {
  field: ModuleFormFieldDefinition
  /** 当前模块 key（用于极少数同键双义字段的动态标签解析，如商品资料「附加费用」→ 费用名称）。 */
  moduleKey?: string
  /** 正在编辑的记录 ID（新建为空），透传给复合控件的 render 上下文。 */
  recordId?: string
  disabled?: boolean
  projectOptions?: readonly ProjectOption[]
  settlementAccountOptions?: readonly ModuleFormFieldOption[]
}

const EMPTY_PROJECT_OPTIONS: readonly ProjectOption[] = []
const EMPTY_SELECT_OPTIONS: readonly SelectOption[] = []

/**
 * 只能从选项或文件里挑、不能手输的控件：占位文案必须是「请选择」，用「请输入」会让人以为要打字。
 * （number/input/textarea 仍走「请输入」。）
 */
const SELECT_LIKE_FIELD_TYPES: ReadonlySet<ModuleFormFieldDefinition['type']> =
  new Set(['select', 'multiSelect', 'date', 'upload'])

/**
 * 动态表单字段渲染器。
 *
 * <p>职责在本次重构后收敛为三件事：把字段定义解析成选项/校验规则、套上无障碍表单项
 * 外壳、把控件渲染委派给 FormFieldControls。此前「选项解析 + 校验规则 + 类名拼装 +
 * 8 个控件分支」全在一个函数里，控制流复杂度 29，超出 react-doctor 阈值
 * (no-high-complexity-react-function)。</p>
 *
 * <p>DOM 结构、aria 契约、类名与文案保持逐字不变：AccessibleFormItem 仍是唯一外壳，
 * 取值桥接（upload 的 fileList）仍走同一个 itemProps。</p>
 */
export function FormFieldRenderer({
  field,
  moduleKey,
  recordId,
  disabled,
  projectOptions = EMPTY_PROJECT_OPTIONS,
  settlementAccountOptions = [],
}: Props) {
  const { t } = useTranslation()
  const form = Form.useFormInstance()
  const formValues = Form.useWatch([], form) || {}
  const disabledValue = disabled ?? field.disabled
  /*
   * 标签直接用原文，不再做全角空格补齐（padLabel）。
   * 横向布局下标签列的对齐由 CSS 的 `min-width: var(--app-editor-label-width)` +
   * 右对齐 + 省略号统一提供；再用全角空格补齐只会占用标签的可见宽度预算，让长标签
   * 更早被截断，在纵向布局下还会变成可见左缩进。
   */
  const displayLabel =
    moduleKey === 'material'
      ? resolveMaterialFieldLabel(field.key, field.label, formValues)
      : field.label
  const effectiveField =
    displayLabel === field.label ? field : { ...field, label: displayLabel }
  const placeholder =
    field.placeholder ||
    t(
      SELECT_LIKE_FIELD_TYPES.has(field.type)
        ? 'modules.formField.selectPlaceholder'
        : 'modules.formField.inputPlaceholder',
      { label: displayLabel },
    )
  const allowClear = field.allowClear !== false
  const fieldId = buildFormControlId('module-form', field.key)
  const resolvedOptions = resolveFieldOptions({
    field,
    formValues,
    projectOptions,
    settlementAccountOptions,
  })
  const baseSelectOptions = buildSelectOptions(resolvedOptions)
  const isSelectField = field.type === 'select' || field.type === 'multiSelect'
  const effectiveSelectOptions = !isSelectField
    ? EMPTY_SELECT_OPTIONS
    : field.type === 'select'
      ? withCurrentSnapshotOption(field.key, baseSelectOptions, formValues)
      : baseSelectOptions
  const smartDomain = isSelectField
    ? resolveConfiguredSmartSelectDomain(
        field.smartSortDomain,
        field.options,
        formValues,
      )
    : undefined
  const smartSelect = useSmartSelect<SelectOption>({
    domain: smartDomain,
    options: effectiveSelectOptions,
  })
  const rules = buildFormFieldRules(effectiveField, t, formValues)
  const extra = resolveFormFieldHint(field.extra, formValues)
  const tooltip = resolveFormFieldHint(field.tooltip, formValues)
  const { extraClassName, itemProps } = resolveFormFieldItemExtras(field.type)

  const renderFormItem = (children: ReactNode) => (
    <AccessibleFormItem
      key={field.key}
      name={field.key}
      preserve={field.preserve}
      {...buildLabeledFormItemProps({
        label: displayLabel,
        htmlFor: fieldId,
      })}
      rules={rules}
      extra={extra}
      tooltip={tooltip}
      {...itemProps}
      className={[
        buildFormItemClassName(field.type, extraClassName),
        // 同时给了 tooltip 与 extra 时说明只在 ⓘ 里展示，extra 视觉收起（保留给读屏）
        tooltip && extra ? 'module-form-item--hint-collapsed' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </AccessibleFormItem>
  )

  /*
   * 只读字段的唯一渲染出口：
   * - 单据引用字段（单号）无论因何禁用，都显示纯文本（口径见 formatDocumentReferenceText）；
   * - 配置层 `disabled: true` 的**文本类**字段（input / textarea）同样显示纯文本 —— 灰色
   *   禁用输入框看起来仍像能输入，与被禁用的语义不符；
   * - select / date / number 等仍走禁用控件：它们的显示值需要选项或格式解析，改成纯文本
   *   会露出原始 id 或未格式化的值。
   * 表单值仍由 Form.Item 的 name 承载，纯文本不会改变提交载荷。
   */
  const readOnlyText = (() => {
    if (!disabledValue) return null
    if (isDocumentReferenceField(field.key)) {
      return formatDocumentReferenceText(formValues[field.key]) || '-'
    }
    if (field.disabled === true && isTextualFieldType(field.type)) {
      return formatReadOnlyFieldValue(formValues[field.key])
    }
    return null
  })()

  /*
   * 模块专属控件优先：复合字段（品牌 × 品类矩阵、按类别分组的商品多选）由模块自己渲染，
   * `Form.Item` 仍负责取值/校验（value/onChange 由它注入）。只读态沿用同一套「文本回显」
   * 规则之外，不再强行改成纯文本 —— 复合控件自己按 disabled 呈现。
   */
  const customControl = field.render?.({
    form,
    values: formValues,
    label: displayLabel,
    disabled: Boolean(disabledValue),
    recordId,
  })

  const control =
    customControl !== undefined ? (
      customControl
    ) : readOnlyText !== null ? (
      <span id={fieldId} className="editor-form-readonly-text">
        {readOnlyText}
      </span>
    ) : (
      renderModuleFormFieldControl({
        field,
        fieldId,
        disabledValue,
        placeholder,
        allowClear,
        selectOptions: baseSelectOptions,
        smartSelect,
        rawSelectOptionCount: effectiveSelectOptions.length,
        autoCompleteOptions: buildAutoCompleteOptions(resolvedOptions),
      })
    )

  return renderFormItem(control)
}

/** 文本类字段：可以安全地用纯文本回显（值本身就是最终展示值）。 */
function isTextualFieldType(type: ModuleFormFieldDefinition['type']) {
  return type === 'input' || type === 'textarea'
}

/** 纯文本回显：空值统一显示为 '-'，与单据引用字段口径一致。 */
function formatReadOnlyFieldValue(value: unknown) {
  if (value === null || value === undefined || value === '') {
    return '-'
  }
  return String(value)
}
