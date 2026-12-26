import type { FormInstance } from 'antd'
import {
  AutoComplete,
  Button,
  Col,
  Divider,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
} from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MarketReconciliation } from '@/api/market/steel-quotes'
import {
  type ValueAliasInput,
  type ValueAliasRecord,
  valueAliasInputSchema,
} from '@/api/master/value-aliases'
import { AccessibleFormItem } from '@/components/AccessibleFormItem'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import type { EntityId } from '@/types/entity-id'
import { useEditorSaveShortcuts } from '@/views/modules/use-editor-save-shortcuts'
import {
  buildValueAliasDimensionOptions,
  buildValueAliasFormRules,
  EMPTY_VALUE_ALIAS_FORM_VALUES,
  toValueAliasFieldErrors,
  toValueAliasFormValues,
  toValueAliasInputDraft,
  type ValueAliasFormValues,
} from './value-alias-form-model'
import './master-data.css'

interface Props {
  open: boolean
  /** 编辑中的记录；为 null 表示新增。 */
  editing: ValueAliasRecord | null
  /** 从「网价差异对账」一键带入的新增草稿。 */
  initialDraft?: Partial<ValueAliasFormValues> | null
  /** 对账响应里的双侧候选值（系统主数据 + 最新网价）。 */
  reconciliation?: MarketReconciliation | null
  form: FormInstance<ValueAliasFormValues>
  /** 当前已加载的记录：用于「同维度源写法重复」的即时提示。 */
  records: readonly ValueAliasRecord[]
  saving: boolean
  onSubmit: (payload: ValueAliasInput) => void
  onClose: () => void
}

function toAutoCompleteOptions(
  values: readonly string[] | undefined,
  keywordValue: unknown,
) {
  const keyword =
    typeof keywordValue === 'string' ? keywordValue.trim().toLowerCase() : ''
  return (values ?? [])
    .filter((value) => !keyword || value.toLowerCase().includes(keyword))
    .map((value) => ({ value, label: value }))
}

/**
 * 值映射新增/编辑弹窗（AntD v6 居中 Modal）。
 *
 * <p>采用 2 列 24 栅格（维度单独成行、`源写法 ↔ 目标写法` 12+12 成对、备注 `Col span={24}` 整行）+
 * `layout="vertical"` + 必填星号；源/目标写法支持从系统主数据与最新网价双侧下拉点选，也支持手工输入。</p>
 */
export function ValueAliasEditorDialog({
  open,
  editing,
  initialDraft,
  reconciliation,
  form,
  records,
  saving,
  onSubmit,
  onClose,
}: Props) {
  const { t } = useTranslation()

  const editingId: EntityId | null = editing ? editing.id : null
  const [openCount, setOpenCount] = useState(0)
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setOpenCount((count) => count + 1)
    }
  }
  const sessionKey = open ? `${openCount}:${editingId ?? 'create'}` : ''
  const [dirtySessionKey, setDirtySessionKey] = useState('')
  const dirty = open && dirtySessionKey === sessionKey
  const watchedDimension = Form.useWatch('dimension', form)
  const watchedSourceValue = Form.useWatch('sourceValue', form)
  const watchedTargetValue = Form.useWatch('targetValue', form)
  const dimensionOptions = useMemo(
    () => buildValueAliasDimensionOptions(t),
    [t],
  )
  const sourceValueOptions = useMemo(() => {
    const sys = reconciliation?.systemOptions
    if (!sys) return []
    switch (watchedDimension) {
      case 'BRAND':
        return toAutoCompleteOptions(sys.brands, watchedSourceValue)
      case 'CATEGORY':
        return toAutoCompleteOptions(sys.categories, watchedSourceValue)
      case 'MATERIAL':
        return toAutoCompleteOptions(sys.materials, watchedSourceValue)
      case 'LENGTH':
        return toAutoCompleteOptions(sys.lengths, watchedSourceValue)
      default:
        return []
    }
  }, [reconciliation, watchedDimension, watchedSourceValue])

  const targetValueOptions = useMemo(() => {
    const quote = reconciliation?.quoteOptions
    if (!quote) return []
    switch (watchedDimension) {
      case 'BRAND':
        return toAutoCompleteOptions(quote.factories, watchedTargetValue)
      case 'CATEGORY':
        return toAutoCompleteOptions(quote.breeds, watchedTargetValue)
      case 'MATERIAL':
        return toAutoCompleteOptions(quote.materials, watchedTargetValue)
      case 'LENGTH':
        return toAutoCompleteOptions(['9米', '12米'], watchedTargetValue)
      default:
        return []
    }
  }, [reconciliation, watchedDimension, watchedTargetValue])

  const initialFormValues = useMemo<ValueAliasFormValues>(() => {
    if (editing) return toValueAliasFormValues(editing)
    if (initialDraft) {
      return {
        ...EMPTY_VALUE_ALIAS_FORM_VALUES,
        ...initialDraft,
      }
    }
    return EMPTY_VALUE_ALIAS_FORM_VALUES
  }, [editing, initialDraft])

  const rules = useMemo(
    () =>
      buildValueAliasFormRules({
        t,
        records,
        editingId,
        getFieldValue: (field) => form.getFieldValue(field),
      }),
    [editingId, form, records, t],
  )

  const handleClose = () => {
    setDirtySessionKey('')
    onClose()
  }

  const { sentinelId, handleRequestClose } = useOverlayUnsavedGuard({
    open,
    dirty,
    saving,
    moduleKey: 'value-alias',
    mode: editing ? 'edit' : 'create',
    recordId: editingId ?? undefined,
    onClose: handleClose,
  })

  const handleSubmit = async () => {
    let values: ValueAliasFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const parsed = valueAliasInputSchema.safeParse(
      toValueAliasInputDraft(values),
    )
    if (!parsed.success) {
      form.setFields(toValueAliasFieldErrors(parsed.error.issues))
      return
    }
    onSubmit(parsed.data)
  }

  useEditorSaveShortcuts({
    enabled: open,
    canSave: true,
    canAudit: false,
    saving,
    onSave: () => {
      void handleSubmit()
    },
  })

  return (
    <Modal
      open={open}
      centered
      width={680}
      destroyOnHidden
      mask={{ closable: false, blur: true }}
      className="master-dict-modal"
      title={editing ? t('valueAlias.editTitle') : t('valueAlias.createTitle')}
      onCancel={handleRequestClose}
      footer={
        <Space>
          <Button disabled={saving} onClick={handleRequestClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="primary"
            loading={saving}
            onClick={() => {
              void handleSubmit()
            }}
          >
            {t('common.save')}
          </Button>
        </Space>
      }
    >
      {open ? <span id={sentinelId} hidden aria-hidden="true" /> : null}
      <Form<ValueAliasFormValues>
        key={`${editingId ?? 'create'}:${initialDraft?.dimension ?? ''}:${initialDraft?.sourceValue ?? ''}:${initialDraft?.targetValue ?? ''}`}
        className="master-form"
        form={form}
        layout="vertical"
        disabled={saving}
        onFinish={() => void handleSubmit()}
        onValuesChange={() => setDirtySessionKey(sessionKey)}
        initialValues={initialFormValues}
      >
        <Divider
          className="master-dict-modal__section-title"
          plain
          titlePlacement="start"
        >
          {t('modules.formSections.basic')}
        </Divider>
        <Row gutter={[16, 12]}>
          <Col span={12}>
            <AccessibleFormItem
              name="dimension"
              label={t('valueAlias.dimension')}
              required
              rules={rules.dimension}
            >
              <Select
                placeholder={t('valueAlias.dimensionPlaceholder')}
                options={dimensionOptions}
              />
            </AccessibleFormItem>
          </Col>
        </Row>
        <Row gutter={[16, 12]}>
          <Col span={12}>
            <AccessibleFormItem
              name="sourceValue"
              label={t('valueAlias.sourceValue')}
              required
              rules={rules.sourceValue}
              // 维度变了要重算「同维度源写法重复」。
              dependencies={['dimension']}
            >
              <AutoComplete options={sourceValueOptions} allowClear>
                <Input
                  maxLength={64}
                  placeholder={t('valueAlias.sourceValuePlaceholder')}
                />
              </AutoComplete>
            </AccessibleFormItem>
          </Col>
          <Col span={12}>
            <AccessibleFormItem
              name="targetValue"
              label={t('valueAlias.targetValue')}
              required
              rules={rules.targetValue}
              // 源写法变了要重算「自映射」。
              dependencies={['sourceValue']}
            >
              <AutoComplete options={targetValueOptions} allowClear>
                <Input
                  maxLength={64}
                  placeholder={t('valueAlias.targetValuePlaceholder')}
                />
              </AutoComplete>
            </AccessibleFormItem>
          </Col>
        </Row>

        <Divider
          className="master-dict-modal__section-title"
          plain
          titlePlacement="start"
        >
          {t('modules.formSections.other')}
        </Divider>
        <Row gutter={[16, 12]}>
          <Col span={24}>
            <AccessibleFormItem
              name="remark"
              label={t('valueAlias.remark')}
              rules={rules.remark}
            >
              <Input.TextArea
                rows={2}
                maxLength={255}
                showCount
                placeholder={t('valueAlias.remarkPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
