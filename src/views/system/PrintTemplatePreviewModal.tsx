import { Modal, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import type { PrintTemplateRecord } from '@/shared/schemas'
import { getPrintTemplateBillTypeLabel } from '@/views/system/print-template-view-utils'

interface Props {
  open: boolean
  template: PrintTemplateRecord | null
  onClose: () => void
}

export function PrintTemplatePreviewModal({ open, template, onClose }: Props) {
  const { t } = useTranslation()
  return (
    <Modal
      title={t('system.printTemplatePreview.title')}
      open={open}
      centered
      destroyOnHidden
      mask={{ blur: true }}
      onCancel={onClose}
      footer={null}
      width="min(800px, calc(100vw - 32px))"
    >
      {template && (
        <div>
          <Typography.Title level={5}>{template.templateName}</Typography.Title>
          <Typography.Paragraph type="secondary">
            {t('system.printTemplatePreview.billType')}
            {getPrintTemplateBillTypeLabel(template.billType, t)}
          </Typography.Paragraph>
          <div
            className="rounded overflow-auto"
            style={{
              padding: 'var(--space-md)',
              background: 'var(--ant-color-fill-quaternary)',
              border: '1px solid var(--ant-color-border-secondary)',
              color: 'var(--ant-color-text)',
              maxHeight: 400,
            }}
          >
            <pre
              className="m-0 whitespace-pre-wrap break-all"
              style={{ fontSize: 'var(--app-font-size-xs)' }}
            >
              {template.templateHtml ||
                t('system.printTemplatePreview.emptyTemplate')}
            </pre>
          </div>
        </div>
      )}
    </Modal>
  )
}
