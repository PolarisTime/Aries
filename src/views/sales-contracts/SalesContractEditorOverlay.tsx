import type { FormInstance } from 'antd'
import {
  Button,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
} from 'antd'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CustomerOption } from '@/api/master/customer-options'
import type { ProjectOption } from '@/api/master/project-options'
import type { SalesContractResponse } from '@/api/sales/sales-contracts'
import {
  createSalesContract,
  updateSalesContract,
} from '@/api/sales/sales-contracts'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import { message } from '@/utils/antd-app'
import { DATE_PICKER_FORMATS } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'
import { WorkspaceOverlay } from '@/views/modules/components/WorkspaceOverlay'
import { useEditorSaveShortcuts } from '@/views/modules/use-editor-save-shortcuts'
import {
  buildSalesContractUpsertPayload,
  isSalesContractDateRangeValid,
  isSalesContractVersionConflict,
  type SalesContractFormValues,
  validateSalesContractForm,
} from './sales-contract-model'

interface SalesContractEditorOverlayProps {
  open: boolean
  editorBaseRecord: SalesContractResponse | null
  form: FormInstance<SalesContractFormValues>
  customerOptions: CustomerOption[]
  projectOptions: ProjectOption[]
  projectsLoading: boolean
  onCustomerChange: (customerId: string) => void
  onClose: () => void
  onSaved: () => Promise<void>
}

export function SalesContractEditorOverlay({
  open,
  editorBaseRecord,
  form,
  customerOptions,
  projectOptions,
  projectsLoading,
  onCustomerChange,
  onClose,
  onSaved,
}: SalesContractEditorOverlayProps) {
  const { t } = useTranslation()
  const [saving, setSaving] = useState(false)
  const recordId = editorBaseRecord?.id
  const [openCount, setOpenCount] = useState(0)
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setOpenCount((count) => count + 1)
    }
  }
  const sessionKey = open ? `${openCount}:${recordId ?? 'create'}` : ''
  const [dirtySessionKey, setDirtySessionKey] = useState('')
  const dirty = open && dirtySessionKey === sessionKey

  const handleClose = () => {
    setDirtySessionKey('')
    onClose()
  }

  const { sentinelId, handleRequestClose, closeImmediately } =
    useOverlayUnsavedGuard({
      open,
      dirty,
      saving,
      moduleKey: 'sales-contract',
      mode: editorBaseRecord ? 'edit' : 'create',
      recordId,
      onClose: handleClose,
    })

  const customerSelectOptions = useMemo(
    () =>
      customerOptions.map((option) => ({
        label: option.customerName || option.label,
        value: option.id,
      })),
    [customerOptions],
  )
  const projectSelectOptions = useMemo(
    () =>
      projectOptions.map((option) => ({
        label: option.projectName || option.label,
        value: option.id,
      })),
    [projectOptions],
  )
  const customerSmartSelect = useSmartSelect({
    domain: 'customer',
    options: customerSelectOptions,
  })
  const projectSmartSelect = useSmartSelect({
    domain: 'project',
    options: projectSelectOptions,
  })

  const syncEditorForm = (changed: Record<string, unknown>) => {
    if (Object.hasOwn(changed, 'customerId')) {
      const nextCustomerId = asString(changed.customerId).trim()
      form.setFieldValue('projectId', '')
      onCustomerChange(nextCustomerId)
    }
  }

  const handleSave = async () => {
    let values: SalesContractFormValues
    try {
      values = await form.validateFields()
    } catch {
      // antd 已内联展示校验错误，直接返回避免未处理的 Promise rejection。
      return
    }
    const validationMessage = validateSalesContractForm(values, t)
    if (validationMessage) {
      message.warning(validationMessage)
      return
    }

    setSaving(true)
    try {
      const payload = buildSalesContractUpsertPayload(values)
      if (editorBaseRecord) {
        await updateSalesContract(
          editorBaseRecord.id,
          payload,
          editorBaseRecord.version,
        )
      } else {
        await createSalesContract(payload)
      }
      message.success(t('modules.saveResult.success'))
      setDirtySessionKey('')
      closeImmediately()
      await onSaved()
    } catch (error) {
      if (isSalesContractVersionConflict(error)) {
        message.error(t('modules.salesContract.versionConflict'))
      } else {
        message.error(
          error instanceof Error ? error.message : t('api.saveFailed'),
        )
      }
    }
    // 不用 try/finally: React Compiler 不支持该语法(react-hooks-js/todo), 命中后组件会失去自动记忆化;
    // 此处无提前 return, 清理语句跟在 try/catch 之后即可保持等价。
    setSaving(false)
  }

  useEditorSaveShortcuts({
    enabled: open,
    canSave: true,
    canAudit: false,
    saving,
    onSave: () => {
      void handleSave()
    },
  })

  return (
    <WorkspaceOverlay
      open={open}
      className="workspace-overlay-panel--form-dialog"
      title={t('modules.editor.title', {
        mode: editorBaseRecord
          ? t('modules.editor.edit')
          : t('modules.editor.create'),
        title: t('modules.pages.salesContract.title'),
      })}
      onClose={handleRequestClose}
      footer={
        <Space>
          <Button disabled={saving} onClick={handleRequestClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="primary"
            loading={saving}
            onClick={() => void handleSave()}
          >
            {t('common.save')}
          </Button>
        </Space>
      }
    >
      {open ? <span id={sentinelId} hidden aria-hidden="true" /> : null}
      <Form
        form={form}
        layout="vertical"
        className="master-form"
        disabled={saving}
        onFinish={() => void handleSave()}
        onValuesChange={(changedValues) => {
          setDirtySessionKey(sessionKey)
          syncEditorForm(changedValues)
        }}
      >
        <Row gutter={[16, 8]}>
          <Col span={8}>
            <Form.Item
              name="contractNo"
              label={t('modules.salesContract.contractNo')}
              tooltip={t('modules.salesContract.contractNoAutoHint')}
            >
              <Input
                maxLength={64}
                placeholder={t('modules.salesContract.contractNoAutoHint')}
              />
            </Form.Item>
          </Col>
          <Col span={16}>
            <Form.Item
              name="name"
              label={t('modules.salesContract.name')}
              rules={[
                {
                  required: true,
                  message: t('modules.formField.inputRequired', {
                    label: t('modules.salesContract.name'),
                  }),
                },
              ]}
            >
              <Input maxLength={128} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="customerId"
              label={t('modules.salesContract.customer')}
              rules={[
                {
                  required: true,
                  message: t('modules.formField.selectRequired', {
                    label: t('modules.salesContract.customer'),
                  }),
                },
              ]}
            >
              <Select
                showSearch={customerSmartSelect.showSearch}
                options={customerSmartSelect.options}
                onSelect={customerSmartSelect.onSelect}
                onOpenChange={customerSmartSelect.onOpenChange}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="projectId"
              label={t('modules.salesContract.project')}
              rules={[
                {
                  required: true,
                  message: t('modules.formField.selectRequired', {
                    label: t('modules.salesContract.project'),
                  }),
                },
              ]}
            >
              <Select
                showSearch={projectSmartSelect.showSearch}
                loading={projectsLoading}
                options={projectSmartSelect.options}
                onSelect={projectSmartSelect.onSelect}
                onOpenChange={projectSmartSelect.onOpenChange}
              />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="signDate"
              label={t('modules.salesContract.signDate')}
              rules={[
                {
                  required: true,
                  message: t('modules.formField.selectRequired', {
                    label: t('modules.salesContract.signDate'),
                  }),
                },
              ]}
            >
              <DatePicker
                style={{ width: '100%' }}
                format={DATE_PICKER_FORMATS}
              />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="startDate"
              label={t('modules.salesContract.startDate')}
            >
              <DatePicker
                style={{ width: '100%' }}
                format={DATE_PICKER_FORMATS}
              />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              name="endDate"
              label={t('modules.salesContract.endDate')}
              dependencies={['startDate']}
              rules={[
                {
                  validator: (_rule, value: unknown) =>
                    isSalesContractDateRangeValid({
                      startDate: form.getFieldValue('startDate'),
                      endDate: value,
                    })
                      ? Promise.resolve()
                      : Promise.reject(
                          new Error(
                            t('modules.salesContract.dateRangeInvalid'),
                          ),
                        ),
                },
              ]}
            >
              <DatePicker
                style={{ width: '100%' }}
                format={DATE_PICKER_FORMATS}
                disabledDate={(current) => {
                  const rawStart = form.getFieldValue('startDate') as unknown
                  if (!rawStart) {
                    return false
                  }
                  const start = dayjs(rawStart as string | dayjs.Dayjs)
                  return start.isValid() && current.isBefore(start, 'day')
                }}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="totalAmount"
              label={t('modules.salesContract.totalAmount')}
              rules={[
                {
                  required: true,
                  message: t('modules.formField.inputRequired', {
                    label: t('modules.salesContract.totalAmount'),
                  }),
                },
              ]}
            >
              <InputNumber
                min={0}
                className="tabular-nums"
                style={{ width: '100%' }}
                suffix={t('modules.units.yuan')}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="totalTonnage"
              label={t('modules.salesContract.totalTonnage')}
              rules={[
                {
                  required: true,
                  message: t('modules.formField.inputRequired', {
                    label: t('modules.salesContract.totalTonnage'),
                  }),
                },
              ]}
            >
              <InputNumber
                min={0}
                className="tabular-nums"
                style={{ width: '100%' }}
                suffix={t('modules.units.ton')}
              />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="remark" label={t('modules.columns.remark')}>
              <Input.TextArea rows={3} maxLength={255} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </WorkspaceOverlay>
  )
}
