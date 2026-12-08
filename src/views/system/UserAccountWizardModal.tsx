import { Col, Form, Input, Modal, Row, Select } from 'antd'
import { useTranslation } from 'react-i18next'
import type {
  UserAccountResponse,
  UserFormValues,
  UserUpdatePayload,
} from '@/shared/schemas'
import {
  focusFirstInvalidField,
  readAntdFormValidationErrorFields,
} from '@/utils/form-control-a11y'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
import {
  buildUserCreatePayload,
  buildUserUpdatePayload,
  emptyUserFormValues,
  userToFormValues,
} from '@/views/system/user-account-form-utils'
import {
  UserRoleSelectionSection,
  useUserRoleSelection,
} from '@/views/system/user-role-selection'

interface Props {
  open: boolean
  user: UserAccountResponse | null
  saving: boolean
  onSave: (submit: UserWizardSubmit) => void
  onClose: () => void
}

export interface UserWizardSubmit {
  id?: string
  payload: UserUpdatePayload
  roleIds?: string[]
}

/** 提交载荷：新建走创建 DTO，编辑走更新 DTO。 */
function buildUserPayload(
  values: UserFormValues,
  editing: boolean,
): UserUpdatePayload {
  return editing
    ? buildUserUpdatePayload(values)
    : buildUserCreatePayload(values)
}

/**
 * 用户账号的新建 / 编辑弹层。
 *
 * <p><b>为什么不再是两步向导</b>：整个表单只有 5 个字段 + 1 个角色选择器，
 * 改造前却要求先点「下一步」才能看到角色，改个手机号也得先翻页；`WizardFooterActions`
 * 还把主按钮放在了「取消」左边。现在是一屏分段弹层：上半「基本信息」2 列紧凑表单，
 * 下半「角色分配 + 折叠式有效权限预览」，任何时刻右下角都能直接点「保存」。</p>
 *
 * <p><b>文件名为什么还叫 WizardModal</b>：组件名与路径被路由/视图引用，改名会在并行
 * 开发期间制造无谓的冲突面；交互已完全不是向导，历史命名保留，注释即真相。</p>
 *
 * <p>调用方通过 `key` 在每次打开时重挂载本组件，保证表单初值重置。</p>
 */
export function UserAccountWizardModal({
  open,
  user,
  saving,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const [form] = Form.useForm<UserFormValues>()
  const editing = Boolean(user)
  const roles = useUserRoleSelection(open, user?.id ?? '')

  const statusOptions = [
    { value: 'NORMAL', label: t('system.userAccount.statusNormal') },
    { value: 'DISABLED', label: t('system.userAccount.statusDisabled') },
  ]

  const submit = async () => {
    try {
      const values = await form.validateFields()
      onSave({
        id: user?.id,
        payload: buildUserPayload(values, editing),
        // 角色列表取不到时不下发角色：否则会把该账号已有角色覆盖成空。
        roleIds: roles.rolesUnavailable ? undefined : roles.roleIds,
      })
    } catch (error) {
      /*
       * 校验失败是正常路径（用户还没填完），不能让它冒泡成未处理的 Promise rejection；
       * 顺带把焦点移到第一个非法字段，键盘/读屏用户不必自己去找哪一项没填。
       */
      const errorFields = readAntdFormValidationErrorFields(error)
      if (errorFields) focusFirstInvalidField(form, errorFields)
    }
  }

  return (
    <Modal
      key={String(open)}
      open={open}
      title={
        editing
          ? t('system.userAccount.editUser')
          : t('system.userAccount.newUser')
      }
      width="min(760px, calc(100vw - 32px))"
      footer={
        <ModalFooterActions
          saving={saving}
          submitDisabled={!roles.ready}
          onSubmit={() => {
            void submit()
          }}
          onClose={onClose}
        />
      }
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
    >
      <section className="user-role-modal-section">
        <h2 className="user-role-modal-section__title">
          {t('system.userAccount.wizardStepBasic')}
        </h2>
        <Form
          form={form}
          layout="vertical"
          initialValues={user ? userToFormValues(user) : emptyUserFormValues()}
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="loginName"
                label={t('system.userAccount.loginName')}
                rules={[
                  { required: true, whitespace: true },
                  { max: 64 },
                  { pattern: /^[A-Za-z0-9][A-Za-z0-9_.@-]*$/ },
                ]}
              >
                <Input
                  maxLength={64}
                  disabled={editing}
                  autoComplete="off"
                  placeholder={t('system.userAccount.loginNamePlaceholder')}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="userName"
                label={t('system.userAccount.userName')}
                rules={[{ required: true, whitespace: true }, { max: 64 }]}
              >
                <Input
                  maxLength={64}
                  placeholder={t('system.userAccount.userNamePlaceholder')}
                />
              </Form.Item>
            </Col>
            {editing ? null : (
              <Col span={12}>
                <Form.Item
                  name="password"
                  label={t('system.userAccount.password')}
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
                    placeholder={t('system.userAccount.passwordPlaceholder')}
                  />
                </Form.Item>
              </Col>
            )}
            <Col span={12}>
              <Form.Item
                name="mobile"
                label={t('system.userAccount.mobile')}
                rules={[{ max: 20 }, { pattern: /^$|^1\d{10}$/ }]}
              >
                <Input
                  maxLength={20}
                  placeholder={t('system.userAccount.mobilePlaceholder')}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="status"
                label={t('system.userAccount.status')}
                rules={[{ required: true }]}
              >
                <Select options={statusOptions} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </section>
      <section className="user-role-modal-section">
        <h2 className="user-role-modal-section__title">
          {t('system.userAccount.wizardStepRoles')}
        </h2>
        <UserRoleSelectionSection
          model={roles}
          fieldId="user-account-editor-roles"
          disabled={saving}
        />
      </section>
    </Modal>
  )
}
