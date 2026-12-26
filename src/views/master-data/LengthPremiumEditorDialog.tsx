import type { FormInstance } from 'antd'
import {
  Button,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
} from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type LengthPremiumInput,
  type LengthPremiumRecord,
  lengthPremiumInputSchema,
} from '@/api/master/length-premiums'
import { AccessibleFormItem } from '@/components/AccessibleFormItem'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import type { EntityId } from '@/types/entity-id'
import { useEditorSaveShortcuts } from '@/views/modules/use-editor-save-shortcuts'
import {
  buildLengthPremiumFormRules,
  buildLengthPremiumStatusOptions,
  EMPTY_LENGTH_PREMIUM_FORM_VALUES,
  type LengthPremiumFormValues,
  toLengthPremiumFieldErrors,
  toLengthPremiumFormValues,
  toLengthPremiumInputDraft,
} from './length-premium-form-model'
import './master-data.css'

interface Props {
  open: boolean
  /** 编辑中的记录；为 null 表示新增。 */
  editing: LengthPremiumRecord | null
  form: FormInstance<LengthPremiumFormValues>
  /** 当前已加载的记录：用于「定尺名称重复」的即时提示。 */
  records: readonly LengthPremiumRecord[]
  saving: boolean
  onSubmit: (payload: LengthPremiumInput) => void
  onClose: () => void
}

/**
 * 定尺加价新增/编辑弹窗（AntD v6 居中 Modal）。
 *
 * <p>采用 2 列 24 栅格（`Col span={12}` 成对，备注 `Col span={24}` 整行）+
 * `layout="vertical"` + 必填星号；两道校验各司其职：antd 规则负责即时提示，
 * Zod schema（{@link lengthPremiumInputSchema}）负责写入前收口。加价允许为负（优惠），
 * 输入框不设 `min={0}`。</p>
 */
export function LengthPremiumEditorDialog({
  open,
  editing,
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
  const statusOptions = useMemo(() => buildLengthPremiumStatusOptions(t), [t])
  const rules = useMemo(
    () => buildLengthPremiumFormRules({ t, records, editingId }),
    [editingId, records, t],
  )

  const handleClose = () => {
    setDirtySessionKey('')
    onClose()
  }

  const { sentinelId, handleRequestClose } = useOverlayUnsavedGuard({
    open,
    dirty,
    saving,
    moduleKey: 'length-premium',
    mode: editing ? 'edit' : 'create',
    recordId: editingId ?? undefined,
    onClose: handleClose,
  })

  const handleSubmit = async () => {
    let values: LengthPremiumFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const parsed = lengthPremiumInputSchema.safeParse(
      toLengthPremiumInputDraft(values),
    )
    if (!parsed.success) {
      form.setFields(toLengthPremiumFieldErrors(parsed.error.issues))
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
      title={
        editing ? t('lengthPremium.editTitle') : t('lengthPremium.createTitle')
      }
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
      <Form<LengthPremiumFormValues>
        key={editingId ?? 'create'}
        className="master-form"
        form={form}
        layout="vertical"
        disabled={saving}
        onFinish={() => void handleSubmit()}
        onValuesChange={() => setDirtySessionKey(sessionKey)}
        initialValues={
          editing
            ? toLengthPremiumFormValues(editing)
            : EMPTY_LENGTH_PREMIUM_FORM_VALUES
        }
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
              name="lengthName"
              label={t('lengthPremium.lengthName')}
              required
              rules={rules.lengthName}
            >
              <Input
                maxLength={32}
                placeholder={t('lengthPremium.lengthNamePlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
          <Col span={12}>
            <AccessibleFormItem
              name="premium"
              label={t('lengthPremium.premium')}
              required
              rules={rules.premium}
              tooltip={t('lengthPremium.premiumHint')}
              extra={t('lengthPremium.premiumHint')}
            >
              <InputNumber
                // 不加 min={0}: 加价允许为负（优惠），只限制后端区间。
                min={-100000}
                max={100000}
                precision={0}
                className="w-full"
                placeholder={t('lengthPremium.premiumPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
          <Col span={12}>
            <AccessibleFormItem
              name="sortOrder"
              label={t('lengthPremium.sortOrder')}
              required
              rules={rules.sortOrder}
              tooltip={t('lengthPremium.sortOrderHint')}
              extra={t('lengthPremium.sortOrderHint')}
            >
              <InputNumber
                min={0}
                precision={0}
                className="w-full"
                placeholder={t('lengthPremium.sortOrderPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
          <Col span={12}>
            <AccessibleFormItem
              name="status"
              label={t('lengthPremium.status')}
              required
              rules={rules.status}
              tooltip={t('lengthPremium.statusHint')}
              extra={t('lengthPremium.statusHint')}
            >
              <Select
                placeholder={t('lengthPremium.statusRequired')}
                options={statusOptions}
              />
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
          <Col span={12}>
            {/* 短提示始终可见：加 master-form-item--visible-extra 避免被长说明收起规则隐藏。 */}
            <AccessibleFormItem
              className="master-form-item--visible-extra"
              name="specSuffix"
              label={t('lengthPremium.specSuffix')}
              rules={rules.specSuffix}
              extra={t('lengthPremium.specSuffixHint')}
            >
              <Input
                maxLength={16}
                placeholder={t('lengthPremium.specSuffixPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
          <Col span={24}>
            <AccessibleFormItem
              name="remark"
              label={t('lengthPremium.remark')}
              rules={rules.remark}
            >
              <Input.TextArea
                rows={2}
                maxLength={255}
                showCount
                placeholder={t('lengthPremium.remarkPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
