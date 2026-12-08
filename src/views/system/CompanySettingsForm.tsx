import { PlusOutlined } from '@ant-design/icons'
import { Button, Empty, Form, Tag } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CompanySettingProfile } from '@/api/system/company-settings'
import { getStatusText } from '@/constants/document-status'
import { STATUS } from '@/constants/status-constants'
import { validateForm } from '@/lib/antd-form'
import { message, modal } from '@/utils/antd-app'
import {
  focusFirstInvalidField,
  readAntdFormValidationErrorFields,
} from '@/utils/form-control-a11y'
import {
  CompanyRemarkField,
  SettlementAccountsTable,
  SubjectProfileFields,
} from './company-settings-form-fields'
import {
  buildCompanySettingFormValues,
  type CompanySettingFormValues,
  normalizeSubmittedSettlementAccounts,
} from './company-settings-form-model'
import {
  CompanySettingsHeaderActions,
  CompanySettingsPageShell,
} from './company-settings-page-shell'
import { CompanySubjectList } from './company-subject-list'
import { useCompanySettingsMutations } from './use-company-settings-mutations'

interface CompanySettingsFormProps {
  companies: CompanySettingProfile[]
  isFetching: boolean
  selectedId: string
  onRefresh: () => void
  onSelect: (id: string) => void
  onSelectSaved: (id: string) => void
  onCreateDraft: () => void
}

/**
 * 公司设置工作台：单块白底卡内的「左 280px 主体列表 + 1px 竖线 + 右侧自适应编辑区」。
 *
 * <p>阶段二重构要点：</p>
 * <ul>
 *   <li>拆掉 `Card → Collapse → bordered Table → Input` 四层套框，编辑区改为无折叠扁平分段；</li>
 *   <li>右侧固定页头承载「当前主体名称 + 状态标签 + 未保存更改实时提示 + 刷新/保存」，
 *       脏状态由 `isDirtyRef` 改为 React state，页头才能实时刷新；</li>
 *   <li>点「新增主体」后左侧列表顶部立即出现高亮的「新建主体（草稿）」条目。</li>
 * </ul>
 */
export function CompanySettingsForm({
  companies,
  isFetching,
  selectedId,
  onRefresh,
  onSelect,
  onSelectSaved,
  onCreateDraft,
}: CompanySettingsFormProps) {
  const { t } = useTranslation()
  const [form] = Form.useForm<CompanySettingFormValues>()
  const [isDirty, setIsDirty] = useState(false)
  const markDirty = () => {
    setIsDirty(true)
  }
  const clearDirty = () => {
    setIsDirty(false)
  }
  const selectedProfile = useMemo(
    () => companies.find((item) => item.id === selectedId) ?? null,
    [companies, selectedId],
  )
  const isDraft = selectedId === 'new'
  const initialValues = useMemo(
    () => buildCompanySettingFormValues(selectedProfile),
    [selectedProfile],
  )
  const watchedCompanyName = Form.useWatch<string | undefined>(
    'companyName',
    form,
  )
  const watchedStatus = Form.useWatch<string | undefined>('status', form)

  useEffect(() => {
    if (isDirty) return
    form.resetFields()
    form.setFieldsValue(initialValues)
  }, [form, initialValues, isDirty])

  const { saveMutation, deleteMutation } = useCompanySettingsMutations({
    companies,
    isDraft,
    selectedId,
    onSelectSaved,
    clearDirty,
  })

  const handleSave = async () => {
    try {
      const values = await validateForm<CompanySettingFormValues>(form)
      const settlementAccounts = normalizeSubmittedSettlementAccounts(
        values.settlementAccounts || [],
      )
      const usedBankAccounts = new Set<string>()
      for (const account of settlementAccounts) {
        const bankAccount = account.bankAccount.trim()
        if (!bankAccount) {
          continue
        }
        if (usedBankAccounts.has(bankAccount)) {
          message.warning(
            t('system.company.duplicateBankAccount', { account: bankAccount }),
          )
          return
        }
        usedBankAccounts.add(bankAccount)
      }
      saveMutation.mutate(values)
    } catch (error) {
      const errorFields = readAntdFormValidationErrorFields(error)
      if (errorFields) {
        focusFirstInvalidField(form, errorFields)
      }
    }
  }

  const confirmDiscardChanges = (onConfirm: () => void) => {
    if (!isDirty) {
      onConfirm()
      return
    }
    modal.confirm({
      title: t('common.unsavedChangesTitle'),
      content: t('common.unsavedChangesContent'),
      okText: t('common.discardChanges'),
      cancelText: t('common.cancel'),
      okButtonProps: { danger: true },
      onOk: () => {
        clearDirty()
        onConfirm()
      },
    })
  }

  const handleSelect = (id: string) => {
    if (id === selectedId) return
    confirmDiscardChanges(() => onSelect(id))
  }

  const handleCreateDraft = () => {
    if (isDraft) return
    confirmDiscardChanges(onCreateDraft)
  }

  const handleDelete = (id: string) => {
    const deletesCurrentDirtyDraft = id === selectedId && isDirty
    modal.confirm({
      title: t('system.company.deleteSubject'),
      content: deletesCurrentDirtyDraft
        ? t('system.company.deleteSubjectDirtyConfirm')
        : t('system.company.deleteSubjectConfirm'),
      okText: t('common.confirm'),
      cancelText: t('common.cancel'),
      okButtonProps: { danger: true },
      onOk: async () => {
        await deleteMutation.mutateAsync(id)
      },
    })
  }

  const handleRefresh = () => {
    confirmDiscardChanges(() => {
      form.resetFields()
      form.setFieldsValue(initialValues)
      onRefresh()
    })
  }

  const headerName = isDraft
    ? watchedCompanyName?.trim() || t('system.company.draftSubject')
    : watchedCompanyName?.trim() ||
      selectedProfile?.companyName?.trim() ||
      t('system.companySubject.pendingCompany')
  const headerStatus = watchedStatus || selectedProfile?.status || STATUS.NORMAL

  return (
    <CompanySettingsPageShell>
      <div className="company-settings-workbench">
        <aside className="company-settings-sidebar">
          <CompanySubjectList
            companies={companies}
            selectedId={selectedId}
            isDraft={isDraft}
            deletingId={
              deleteMutation.isPending
                ? String(deleteMutation.variables ?? '')
                : null
            }
            onCreate={handleCreateDraft}
            onDelete={handleDelete}
            onSelect={handleSelect}
          />
        </aside>
        <section className="company-settings-editor">
          <header className="company-settings-editor__header">
            <div className="company-settings-editor__identity">
              <span className="company-settings-editor__name">
                {selectedId ? headerName : t('system.company.noSubjects')}
              </span>
              {selectedId ? (
                <Tag
                  color={
                    headerStatus === STATUS.NORMAL ? 'processing' : 'default'
                  }
                >
                  {getStatusText(headerStatus, t)}
                </Tag>
              ) : null}
              {isDirty ? (
                <span
                  className="company-settings-editor__dirty"
                  role="status"
                  aria-live="polite"
                >
                  {t('system.company.unsavedChanges')}
                </span>
              ) : null}
            </div>
            <CompanySettingsHeaderActions
              canSave={Boolean(selectedId)}
              loading={isFetching}
              saving={saveMutation.isPending}
              onRefresh={handleRefresh}
              onSave={() => {
                void handleSave()
              }}
            />
          </header>
          <div className="company-settings-editor__body surface-panel__body">
            {selectedId ? (
              <Form
                key={selectedId}
                form={form}
                layout="vertical"
                initialValues={initialValues}
                onValuesChange={markDirty}
              >
                <SubjectProfileFields />
                <SettlementAccountsTable onChange={markDirty} />
                <CompanyRemarkField />
              </Form>
            ) : (
              <div className="company-settings-empty">
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={t('system.company.noSubjects')}
                >
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={handleCreateDraft}
                  >
                    {t('system.company.addSubject')}
                  </Button>
                </Empty>
              </div>
            )}
          </div>
        </section>
      </div>
    </CompanySettingsPageShell>
  )
}
