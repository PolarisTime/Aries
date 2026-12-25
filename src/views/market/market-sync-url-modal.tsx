import { Input, Modal, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

const { Paragraph, Text } = Typography

const MYSTEEL_ARTICLE_URL_RE =
  /^https?:\/\/[a-z0-9-]+\.mysteel\.com\/.+\.html(?:[?#].*)?$/i

/**
 * 极端情况兜底：粘贴单篇我的钢铁网行情文章链接直接导入。
 * 后端仍会做严格的 SSRF 域名/路径校验，这里仅做前置格式提示避免误粘贴无关文本。
 */
export function MarketSyncUrlImportModal({
  importing,
  onClose,
  onSubmit,
  open,
}: {
  importing: boolean
  onClose: () => void
  onSubmit: (articleUrl: string) => Promise<boolean>
  open: boolean
}) {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const trimmed = url.trim()

  const handleClose = () => {
    if (importing) return
    setUrl('')
    setValidationError(null)
    onClose()
  }

  const handleOk = async () => {
    if (!MYSTEEL_ARTICLE_URL_RE.test(trimmed)) {
      setValidationError(t('marketSync.importUrlInvalid'))
      return
    }
    setValidationError(null)
    const ok = await onSubmit(trimmed)
    if (ok) {
      setUrl('')
      setValidationError(null)
      onClose()
    }
  }

  return (
    <Modal
      open={open}
      centered
      width="min(560px, calc(100vw - 32px))"
      title={t('marketSync.importUrlModalTitle')}
      okText={t('marketSync.importUrlSubmit')}
      cancelText={t('common.cancel')}
      confirmLoading={importing}
      okButtonProps={{ disabled: !trimmed }}
      onOk={() => void handleOk()}
      onCancel={handleClose}
      destroyOnHidden
      mask={{ closable: !importing }}
    >
      <div className="market-sync-url-modal-body">
        <Paragraph type="secondary" className="market-sync-url-modal-desc">
          {t('marketSync.importUrlModalDesc')}
        </Paragraph>
        <Input
          value={url}
          allowClear
          status={validationError ? 'error' : undefined}
          placeholder={t('marketSync.importUrlPlaceholder')}
          aria-label={t('marketSync.importUrlLabel')}
          onChange={(event) => {
            setUrl(event.target.value)
            if (validationError) setValidationError(null)
          }}
          onPressEnter={() => {
            if (trimmed && !importing) void handleOk()
          }}
        />
        {validationError ? (
          <Text type="danger" className="market-sync-url-modal-error">
            {validationError}
          </Text>
        ) : null}
      </div>
    </Modal>
  )
}
