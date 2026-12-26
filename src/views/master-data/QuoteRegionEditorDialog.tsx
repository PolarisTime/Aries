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
  type QuoteRegionInput,
  type QuoteRegionRecord,
  quoteRegionInputSchema,
} from '@/api/master/quote-regions'
import { AccessibleFormItem } from '@/components/AccessibleFormItem'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import type { EntityId } from '@/types/entity-id'
import { useEditorSaveShortcuts } from '@/views/modules/use-editor-save-shortcuts'
import {
  buildQuoteRegionFormRules,
  buildQuoteRegionStatusOptions,
  EMPTY_QUOTE_REGION_FORM_VALUES,
  type QuoteRegionFormValues,
  toQuoteRegionFieldErrors,
  toQuoteRegionFormValues,
  toQuoteRegionInputDraft,
} from './quote-region-form-model'
import './master-data.css'

interface Props {
  open: boolean
  /** 编辑中的记录；为 null 表示新增。 */
  editing: QuoteRegionRecord | null
  form: FormInstance<QuoteRegionFormValues>
  /** 当前已加载的记录：用于「城市名/子域名重复」的即时提示。 */
  records: readonly QuoteRegionRecord[]
  saving: boolean
  onSubmit: (payload: QuoteRegionInput) => void
  onClose: () => void
}

/**
 * 取价地区新增/编辑弹窗（AntD v6 居中 Modal）。
 *
 * <p>采用 2 列 24 栅格（`Col span={12}` 成对，备注 `Col span={24}` 整行）+
 * `layout="vertical"` + 必填星号；两道校验各司其职：antd 规则负责即时提示，
 * Zod schema（{@link quoteRegionInputSchema}）负责写入前收口。</p>
 */
export function QuoteRegionEditorDialog({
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
  const statusOptions = useMemo(() => buildQuoteRegionStatusOptions(t), [t])
  const rules = useMemo(
    () => buildQuoteRegionFormRules({ t, records, editingId }),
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
    moduleKey: 'quote-region',
    mode: editing ? 'edit' : 'create',
    recordId: editingId ?? undefined,
    onClose: handleClose,
  })

  const handleSubmit = async () => {
    let values: QuoteRegionFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const parsed = quoteRegionInputSchema.safeParse(
      toQuoteRegionInputDraft(values),
    )
    if (!parsed.success) {
      form.setFields(toQuoteRegionFieldErrors(parsed.error.issues))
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
        editing ? t('quoteRegion.editTitle') : t('quoteRegion.createTitle')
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
      <Form<QuoteRegionFormValues>
        key={editingId ?? 'create'}
        className="master-form"
        form={form}
        layout="vertical"
        disabled={saving}
        onFinish={() => void handleSubmit()}
        onValuesChange={() => setDirtySessionKey(sessionKey)}
        initialValues={
          editing
            ? toQuoteRegionFormValues(editing)
            : EMPTY_QUOTE_REGION_FORM_VALUES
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
              name="regionName"
              label={t('quoteRegion.regionName')}
              required
              rules={rules.regionName}
            >
              <Input
                maxLength={32}
                placeholder={t('quoteRegion.regionNamePlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
          <Col span={12}>
            <AccessibleFormItem
              name="slug"
              label={t('quoteRegion.slug')}
              required
              rules={rules.slug}
              tooltip={t('quoteRegion.slugHint')}
              extra={t('quoteRegion.slugHint')}
            >
              <Input
                maxLength={64}
                placeholder={t('quoteRegion.slugPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
          <Col span={12}>
            <AccessibleFormItem
              name="sortOrder"
              label={t('quoteRegion.sortOrder')}
              required
              rules={rules.sortOrder}
              tooltip={t('quoteRegion.sortOrderHint')}
              extra={t('quoteRegion.sortOrderHint')}
            >
              <InputNumber
                min={0}
                precision={0}
                className="w-full"
                placeholder={t('quoteRegion.sortOrderPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
          <Col span={12}>
            <AccessibleFormItem
              name="status"
              label={t('quoteRegion.status')}
              required
              rules={rules.status}
              tooltip={t('quoteRegion.statusHint')}
              extra={t('quoteRegion.statusHint')}
            >
              <Select
                placeholder={t('quoteRegion.statusRequired')}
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
          <Col span={24}>
            <AccessibleFormItem
              name="remark"
              label={t('quoteRegion.remark')}
              rules={rules.remark}
            >
              <Input.TextArea
                rows={2}
                maxLength={255}
                showCount
                placeholder={t('quoteRegion.remarkPlaceholder')}
              />
            </AccessibleFormItem>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
