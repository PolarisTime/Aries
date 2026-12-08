import { CopyOutlined } from '@ant-design/icons'
import { Alert, Card, Space, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { message } from '@/utils/antd-app'
import {
  buildFieldExpression,
  commonFields,
  detailFields,
  layoutFields,
} from '@/views/system/print-template-editor-utils'

/** 剪贴板写文本：jsdom / 非安全上下文下 `navigator.clipboard` 可能不存在，必须容错。 */
async function writeClipboard(text: string) {
  const clipboard = globalThis.navigator?.clipboard
  if (!clipboard?.writeText) throw new Error('clipboard unavailable')
  await clipboard.writeText(text)
}

function FieldTags({ title, fields }: { title: string; fields: string[] }) {
  const { t } = useTranslation()

  const copyField = async (field: string) => {
    try {
      await writeClipboard(buildFieldExpression(field))
      message.success(t('system.printTemplateEditor.fieldCopied', { field }))
    } catch {
      message.error(t('system.printTemplateEditor.copyFieldFailed'))
    }
  }

  return (
    <div>
      <Typography.Text strong>{title}</Typography.Text>
      <div className="print-template-field-tag-list">
        {fields.map((field) => (
          <button
            aria-label={t('system.printTemplateEditor.copyFieldAria', {
              field,
            })}
            className="print-template-field-tag"
            key={field}
            title={buildFieldExpression(field)}
            type="button"
            onClick={() => void copyField(field)}
          >
            <span className="print-template-field-tag-text font-mono">
              {field}
            </span>
            <CopyOutlined className="print-template-field-tag-icon" />
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * 打印模板帮助面板：接口/语法说明 + 可用字段。
 *
 * <p>可用字段从「不可点的死 Tag」改成**点一下就复制 `{{fieldName}}`** 的按钮，
 * 并提示「已复制字段表达式 xxx」；剪贴板不可用时退化成可读的失败提示。</p>
 */
export function PrintTemplateHelpPanel() {
  const { t } = useTranslation()

  return (
    <>
      <Alert
        type="info"
        showIcon
        title={t('system.printTemplateEditor.helpTitle')}
        description={
          <div className="space-y-3">
            <Typography.Paragraph className="mb-0">
              {t('system.printTemplateEditor.unifiedPrintApi')}
            </Typography.Paragraph>
            <Typography.Paragraph className="mb-0">
              {t('system.printTemplateEditor.syntaxHint')}
            </Typography.Paragraph>
          </div>
        }
      />
      <Card
        size="small"
        className="mt-16"
        title={t('system.printTemplateEditor.availableFields')}
      >
        <Space orientation="vertical" size={16} className="w-full">
          <FieldTags
            title={t('system.printTemplateEditor.commonFields')}
            fields={commonFields}
          />
          <FieldTags
            title={t('system.printTemplateEditor.detailFields')}
            fields={detailFields}
          />
          <FieldTags
            title={t('system.printTemplateEditor.layoutFields')}
            fields={layoutFields}
          />
        </Space>
      </Card>
    </>
  )
}
