import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons'
import type { FormInstance } from 'antd'
import { Button, Col, Form, Row, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import type { SettlementCompanyOption } from '@/api/system/company-settings'
import { AppProPage } from '@/components/AppProPage'
import { buildFormControlId } from '@/utils/form-control-id'
import { PrintTemplateBasicInfoCard } from '@/views/system/PrintTemplateBasicInfoCard'
import { PrintTemplateContentCard } from '@/views/system/PrintTemplateContentCard'
import { PrintTemplateHelpPanel } from '@/views/system/PrintTemplateHelpPanel'
import type { PrintTemplateEditorFormValues } from '@/views/system/print-template-editor-utils'

interface Props {
  open: boolean
  editing: boolean
  form: FormInstance<PrintTemplateEditorFormValues>
  settlementCompanyOptions: SettlementCompanyOption[]
  saving: boolean
  onFormValuesChange: () => void
  onSave: () => void
  onClose: () => void
}

/**
 * 打印模板编辑视图（整页替换列表）：页内顶栏统一为
 * `← 返回列表 | 新建/编辑打印模板（当前模板名）` + 右侧「保存」。
 *
 * <p>改造前这里同时有「返回」与「取消」两个语义重复的按钮，且页面没有标题；
 * 现在返回按钮本身就是唯一的退出入口（有未保存改动时会先弹确认）。</p>
 */
export function PrintTemplateEditorModal({
  open,
  editing,
  form,
  settlementCompanyOptions,
  saving,
  onFormValuesChange,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const templateHtmlId = buildFormControlId(
    'print-template-editor',
    'template-html',
  )
  const templateName = Form.useWatch('templateName', form)

  if (!open) return null

  const title = editing
    ? t('system.printTemplateEditor.editTitleWithName', {
        name: templateName?.trim() || '—',
      })
    : t('system.printTemplateEditor.createTitleFull')

  return (
    <AppProPage
      title={
        editing
          ? t('system.printTemplateEditor.editTitle')
          : t('system.printTemplateEditor.createTitle')
      }
    >
      <div className="page-stack settings-standard-page">
        <div className="surface-panel print-template-editor">
          <div className="surface-toolbar print-template-editor-bar">
            <div className="surface-toolbar__main">
              <Button
                disabled={saving}
                icon={<ArrowLeftOutlined />}
                type="text"
                onClick={onClose}
              >
                {t('system.printTemplateEditor.backToList')}
              </Button>
              <span aria-hidden className="print-template-editor-divider" />
              <Typography.Text
                className="print-template-editor-title"
                strong
                ellipsis
              >
                {title}
              </Typography.Text>
            </div>
            <div className="surface-toolbar__actions">
              <Button
                icon={<SaveOutlined />}
                loading={saving}
                type="primary"
                onClick={onSave}
              >
                {t('common.save')}
              </Button>
            </div>
          </div>

          <div className="surface-panel__body print-template-editor__body">
            <Form
              form={form}
              layout="vertical"
              scrollToFirstError={{ focus: true }}
              onValuesChange={onFormValuesChange}
            >
              <Row gutter={[16, 0]}>
                <Col span={16}>
                  <PrintTemplateBasicInfoCard
                    form={form}
                    settlementCompanyOptions={settlementCompanyOptions}
                    t={t}
                  />
                  <PrintTemplateContentCard
                    form={form}
                    templateHtmlId={templateHtmlId}
                    t={t}
                  />
                </Col>
                <Col span={8}>
                  <PrintTemplateHelpPanel />
                </Col>
              </Row>
            </Form>
          </div>
        </div>
      </div>
    </AppProPage>
  )
}
