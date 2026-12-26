import { Modal } from 'antd'
import { useTranslation } from 'react-i18next'
import { useModuleRecordHelpers } from '@/hooks/useModuleRecordHelpers'
import type { ModulePageConfig, ModuleRecord } from '@/types/module-page'
import { ModuleRecordDetailContent } from './ModuleRecordDetailContent'
import { isMasterDataModuleKey } from './save-result-overlay-utils'

interface Props {
  open: boolean
  config: ModulePageConfig
  record: ModuleRecord | null
  loading: boolean
  error: unknown
  canPrint?: boolean
  onClose: () => void
  onRetry: () => void
}

/**
 * 单据 / 基础资料详情弹窗外壳（AntD v6 居中 Modal，禁用侧拉抽屉）。
 *
 * <p>方案 B（`detailLayout: 'inline'`）在正文卡片内自带顶栏（标题 + 编码/单号 + 状态 + 关闭），
 * 因此 Modal 外壳不再重复渲染外层标题栏与关闭按钮；非方案 B 模块继续使用 Modal 标准标题栏。</p>
 */
export function ModuleRecordDetailOverlay({
  open,
  config,
  record,
  loading,
  error,
  canPrint = false,
  onClose,
  onRetry,
}: Props) {
  const { t } = useTranslation()
  const { getPrimaryNo } = useModuleRecordHelpers({
    moduleKey: config.key,
    config,
  })

  const isPlanB = config.detailLayout === 'inline'
  const isMasterData = isMasterDataModuleKey(config.key)
  const overlayTitle = record
    ? `${config.title}${t('modules.detail.titleSuffix')}${
        isPlanB ? '' : ` - ${getPrimaryNo(record)}`
      }`
    : t('modules.detail.recordDetail')

  // 方案 B 在加载完成且存在记录时由卡片顶栏承担标题与关闭按钮；加载中 / 失败 / 空态仍保留 Modal 外壳关闭入口。
  const hideChromeHeader =
    isPlanB && !loading && error == null && Boolean(record)

  return (
    <Modal
      open={open}
      centered
      destroyOnHidden
      footer={null}
      width={isMasterData ? 880 : 1120}
      title={hideChromeHeader ? null : overlayTitle}
      closable={!hideChromeHeader}
      mask={{ closable: true, blur: true }}
      className={`module-detail-modal${hideChromeHeader ? ' module-detail-modal--plan-b' : ''}`}
      styles={{
        body: {
          padding: hideChromeHeader ? 0 : undefined,
          maxHeight: 'min(82dvh, 840px)',
          overflowY: 'auto',
        },
      }}
      onCancel={onClose}
    >
      <ModuleRecordDetailContent
        config={config}
        error={error}
        loading={loading}
        onClose={onClose}
        onRetry={onRetry}
        record={record}
        canPrint={canPrint}
      />
    </Modal>
  )
}
