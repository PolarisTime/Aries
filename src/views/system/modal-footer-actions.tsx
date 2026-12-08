import { Button, Space } from 'antd'
import { useTranslation } from 'react-i18next'

/**
 * 弹层底部操作条：**取消在左、主按钮在右**。
 *
 * <p><b>为什么单独抽一个组件</b>：用户账号与角色管理共 5 个弹层（新建/编辑用户、
 * 分配角色、重置密码、新建/编辑/克隆角色、权限矩阵）都要在右下角放「取消 + 主按钮」。
 * 各写一份的后果是顺序会走偏 —— 改造前 `WizardFooterActions` 把主按钮放在「取消」
 * 左边，与全站其他弹窗相反，用户按肌肉记忆点右下角时经常点成取消。</p>
 *
 * <p><b>顺序为什么写死在这里</b>：顺序就是这条规范的本体，做成可配 props
 * （`isPrimaryFirst` 之类）等于没规范。差异只允许体现在主按钮文案与禁用态。</p>
 */
export interface ModalFooterActionsProps {
  /** 提交中：主按钮转圈，取消同步禁用，避免中途关窗丢掉已填内容。 */
  saving: boolean
  /** 主按钮文案，默认「保存」。 */
  submitLabel?: string
  /** 主按钮禁用（数据未就绪、无写权限、通配角色等）。 */
  submitDisabled?: boolean
  /** 点击主按钮。 */
  onSubmit: () => void
  /** 点击取消 / 关闭。 */
  onClose: () => void
}

export function ModalFooterActions({
  saving,
  submitLabel,
  submitDisabled = false,
  onSubmit,
  onClose,
}: ModalFooterActionsProps) {
  const { t } = useTranslation()
  return (
    <Space>
      <Button onClick={onClose} disabled={saving}>
        {t('common.cancel')}
      </Button>
      <Button
        type="primary"
        loading={saving}
        disabled={submitDisabled}
        onClick={onSubmit}
      >
        {submitLabel ?? t('common.save')}
      </Button>
    </Space>
  )
}
