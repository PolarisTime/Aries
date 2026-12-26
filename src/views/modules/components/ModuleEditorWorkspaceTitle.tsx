import { Flex, Tag } from 'antd'
import { useTranslation } from 'react-i18next'
import { getStatusColor, getStatusText } from '@/constants/document-status'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import type { ModulePageConfig } from '@/types/module-page'
import { isMasterDataModuleKey } from './save-result-overlay-utils'

/**
 * 编辑器弹层的标题：模块标题 + 新增/编辑模式 + 交易单据的状态标签。
 *
 * <p>所有交易单据（销售/采购/物流/收付款/对账单）统一在弹层标题旁以 AntD v6 `Tag`
 * 展示单据状态，颜色与文案均经 {@link getStatusColor} / {@link getStatusText} 唯一出口，
 * 与列表页及详情页保持 100% 一致；基础资料不渲染伪「草稿」状态标签。</p>
 */

interface Props {
  config: ModulePageConfig
  currentStatus?: string
  financeLayout: boolean
  isEdit: boolean
  moduleKey?: string
}

export function ModuleEditorWorkspaceTitle({
  config,
  currentStatus,
  financeLayout,
  isEdit,
  moduleKey,
}: Props) {
  const { t } = useTranslation()
  // 新增态还没有后端状态，用草稿 code 顶替；取色与文案都经 document-status 同一出口
  const status = currentStatus || DOCUMENT_STATUS.DRAFT
  const effectiveModuleKey = moduleKey ?? config.key
  const showStatusTag =
    financeLayout || !isMasterDataModuleKey(effectiveModuleKey)

  return (
    <Flex align="center" gap={8}>
      <span>
        {t('modules.editor.title', {
          mode: isEdit ? t('modules.editor.edit') : t('modules.editor.create'),
          title: config.title,
        })}
      </span>
      {showStatusTag ? (
        // 状态值是 code，终端用户只看中文：文案走 getStatusText，绝不渲染 status 原值
        <Tag color={getStatusColor(status)}>{getStatusText(status, t)}</Tag>
      ) : null}
    </Flex>
  )
}
