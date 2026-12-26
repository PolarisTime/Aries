import { Alert, Form, Input, Modal } from 'antd'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { StatusTag } from '@/components/StatusTag'
import { STATUS } from '@/constants/status-constants'
import type { UserAccountResponse } from '@/shared/schemas'
import {
  focusFirstInvalidField,
  readAntdFormValidationErrorFields,
} from '@/utils/form-control-a11y'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
import { UserIdentityBanner } from '@/views/system/UserIdentityBanner'

interface PasswordResetFormValues {
  newPassword: string
  confirmPassword: string
}

interface Props {
  user: UserAccountResponse | null
  saving: boolean
  onSubmit: (id: string, newPassword: string) => void
  onClose: () => void
}

/**
 * 重置密码弹窗。
 *
 * <p><b>为什么顶部要身份条</b>：改密是不可撤销的敏感操作，而改造前这里只有一句
 * 「重置密码 - 张三」的标题文案 —— 列表里连续点几个人改密时，标题不足以让人确认
 * 自己正在改谁。身份条把头像、姓名、登录账号与状态钉在内容最上方。</p>
 *
 * <p><b>为什么提示从 `Typography.Paragraph` 换成 `Alert`</b>：这是一条会影响后续登录
 * 的注意事项，不是普通正文。信息型 Alert 自带图标与语义底色（`.user-password-reset-alert`
 * 补间距），扫视时不会被当成表单说明文字漏读。</p>
 */
export function UserPasswordResetModal({
  user,
  saving,
  onSubmit,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const [form] = Form.useForm<PasswordResetFormValues>()
  const open = Boolean(user)

  const statusMap = {
    [STATUS.NORMAL]: {
      color: 'green',
      label: t('system.userAccount.statusNormal'),
    },
    [STATUS.DISABLED]: {
      color: 'default',
      label: t('system.userAccount.statusDisabled'),
    },
  }

  useEffect(() => {
    if (open) form.resetFields()
  }, [form, open])

  const handleOk = async () => {
    if (!user) return
    try {
      const values = await form.validateFields()
      if (values.newPassword !== values.confirmPassword) {
        form.setFields([
          {
            name: 'confirmPassword',
            errors: [t('system.userAccount.passwordMismatch')],
          },
        ])
        form.focusField?.('confirmPassword')
        return
      }
      onSubmit(user.id, values.newPassword)
    } catch (error) {
      const errorFields = readAntdFormValidationErrorFields(error)
      if (errorFields) {
        focusFirstInvalidField(form, errorFields)
      }
    }
  }

  return (
    <Modal
      open={open}
      centered
      title={t('system.userAccount.resetPasswordTitle', {
        name: user?.userName || user?.loginName || '',
      })}
      width="min(480px, calc(100vw - 32px))"
      rootClassName="user-role-modal"
      footer={
        <ModalFooterActions
          saving={saving}
          submitLabel={t('common.confirm')}
          onSubmit={() => {
            void handleOk()
          }}
          onClose={onClose}
        />
      }
      onCancel={onClose}
      destroyOnHidden
      mask={{ blur: true }}
    >
      {user ? (
        <UserIdentityBanner
          loginName={user.loginName}
          userName={user.userName}
          status={<StatusTag status={user.status} statusMap={statusMap} />}
        />
      ) : null}
      <Alert
        type="info"
        showIcon
        className="user-password-reset-alert"
        title={t('system.userAccount.resetPasswordHint')}
      />
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="newPassword"
          label={t('system.userAccount.newPassword')}
          rules={[
            { required: true },
            { min: 8 },
            { max: 128 },
            {
              pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/,
              message: t('system.userAccount.passwordStrength'),
            },
          ]}
        >
          <Input.Password
            maxLength={128}
            autoComplete="new-password"
            placeholder={t('system.userAccount.newPasswordPlaceholder')}
          />
        </Form.Item>
        <Form.Item
          name="confirmPassword"
          label={t('system.userAccount.confirmPassword')}
          rules={[{ required: true }, { min: 8 }, { max: 128 }]}
        >
          <Input.Password
            maxLength={128}
            autoComplete="new-password"
            placeholder={t('system.userAccount.confirmPasswordPlaceholder')}
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
