import type { FormInstance } from 'antd'
import { Flex, Input, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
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

interface RemarkDraftState {
  value: string
  committedValue: string
  composing: boolean
  hasPendingCommit: boolean
  prevFormValue: string
}

/**
 * 明细类交易单据下沉至明细表下方的单行备注栏（原生 AntD v6 `Flex` + `Typography.Text` + `Input`）。
 *
 * <p>备注值仍由外层同一个 `Form` 实例中对应的隐藏 `Form.Item` 持有并随单提交，
 * 这里仅将其呈现位置从表头移至明细区下方，把首屏黄金空间完整留给核心录入字段与商品明细。</p>
 *
 * <p>外层 `formValues` 来自 `Form.useWatch([], form)`，在 `@rc-component/form` 中经 `MessageChannel`
 * 宏任务异步派发；若把该异步值直接绑到受控 `Input`，每次按键 React 会把 DOM `input.value`
 * 同步回滚到旧值并中断中文输入法（IME）组合态。本组件以本地同步 state 驱动输入，组合态期间仅更新本地显示，
 * 组合结束或非组合态变更再落回主 `Form`。</p>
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
  const formValue = asString(formValues[field.key])
  const placeholder =
    field.placeholder || t('modules.editorForm.remarkBottomPlaceholder')

  const [draft, setDraft] = useState<RemarkDraftState>(() => ({
    value: formValue,
    committedValue: formValue,
    composing: false,
    hasPendingCommit: false,
    prevFormValue: formValue,
  }))
  const isComposingRef = useRef(false)
  const lastCommittedRef = useRef(formValue)

  if (formValue !== draft.prevFormValue) {
    if (formValue === draft.committedValue) {
      // 自身提交经 Form.useWatch 异步回放的确认回声：仅清待确认标记，不打断继续输入的组合态。
      setDraft((prev) => ({
        ...prev,
        hasPendingCommit: false,
        prevFormValue: formValue,
      }))
    } else {
      const latestStoreValue = asString(form.getFieldValue(field.key))
      const isStaleWatchEcho =
        draft.hasPendingCommit &&
        latestStoreValue === draft.committedValue &&
        formValue !== latestStoreValue
      if (isStaleWatchEcho || draft.composing) {
        setDraft((prev) => ({
          ...prev,
          prevFormValue: formValue,
        }))
      } else {
        // 真正的外部变更（编辑回填 / 表单重置 / 上游导入备注）：同步更新本地显示态。
        setDraft({
          value: formValue,
          committedValue: formValue,
          composing: false,
          hasPendingCommit: false,
          prevFormValue: formValue,
        })
      }
    }
  }

  useEffect(() => {
    lastCommittedRef.current = draft.committedValue
  }, [draft.committedValue])

  const commitValue = (nextValue: string) => {
    setDraft((prev) => ({
      ...prev,
      value: nextValue,
      committedValue: nextValue,
      composing: false,
      hasPendingCommit: nextValue !== prev.prevFormValue,
    }))
    if (nextValue === lastCommittedRef.current) {
      return
    }
    lastCommittedRef.current = nextValue
    form.setFieldValue(field.key, nextValue)
    onValuesChange({ [field.key]: nextValue })
  }

  return (
    <Flex align="center" gap={12} className="editor-bottom-remark">
      <Typography.Text type="secondary" className="editor-bottom-remark__label">
        <label htmlFor={controlId}>{field.label}</label>
      </Typography.Text>
      <Input
        id={controlId}
        className="editor-bottom-remark__input"
        value={draft.value}
        disabled={disabled}
        maxLength={field.maxLength}
        allowClear
        placeholder={placeholder}
        onCompositionStart={() => {
          isComposingRef.current = true
          setDraft((prev) => ({ ...prev, composing: true }))
        }}
        onCompositionEnd={(event) => {
          isComposingRef.current = false
          commitValue(event.currentTarget.value)
        }}
        onChange={(event) => {
          const nextValue = event.target.value
          const nativeComposing = Boolean(
            (event.nativeEvent as InputEvent | undefined)?.isComposing,
          )
          if (isComposingRef.current || nativeComposing) {
            setDraft((prev) => ({
              ...prev,
              value: nextValue,
              composing: true,
            }))
            return
          }
          commitValue(nextValue)
        }}
        onBlur={(event) => {
          if (!isComposingRef.current) {
            return
          }
          isComposingRef.current = false
          commitValue(event.currentTarget.value)
        }}
      />
    </Flex>
  )
}
