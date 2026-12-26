import type { FormInstance } from 'antd'
import { Flex, Input, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import type { ModuleFormFieldDefinition } from '@/types/module-page'
import { buildFormControlId } from '@/utils/form-control-id'
import { asString } from '@/utils/type-narrowing'
import type { EditorFormValues } from '@/views/modules/module-editor-workspace-support'

interface Props {
  field: ModuleFormFieldDefinition
  form: FormInstance<EditorFormValues>
  formValues: Record<string, unknown>
  disabled: boolean
  onValuesChange: (changedValues: Record<string, unknown>) => void
}

/**
 * 明细类交易单据下沉至明细表下方的单行备注栏（原生 AntD v6 `Flex` + `Typography.Text` + `Input`）。
 *
 * <p>备注值仍由外层同一个 `Form` 实例中对应的隐藏 `Form.Item` 持有并随单提交，
 * 这里仅将其呈现位置从表头移至明细区下方，把首屏黄金空间完整留给核心录入字段与商品明细。</p>
 */
export function ModuleEditorRemarkBar({
  field,
  form,
  formValues,
  disabled,
  onValuesChange,
}: Props) {
  const { t } = useTranslation()
  const controlId = buildFormControlId('module-form', field.key)
  const value = asString(formValues[field.key])
  const placeholder =
    field.placeholder || t('modules.editorForm.remarkBottomPlaceholder')

  return (
    <Flex align="center" gap={12} className="editor-bottom-remark">
      <Typography.Text type="secondary" className="editor-bottom-remark__label">
        <label htmlFor={controlId}>{field.label}</label>
      </Typography.Text>
      <Input
        id={controlId}
        className="editor-bottom-remark__input"
        value={value}
        disabled={disabled}
        allowClear
        placeholder={placeholder}
        onChange={(event) => {
          const nextValue = event.target.value
          form.setFieldValue(field.key, nextValue)
          onValuesChange({ [field.key]: nextValue })
        }}
      />
    </Flex>
  )
}
