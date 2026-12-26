import { Col, Form, Input, Modal, Row, Segmented, Typography } from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StatusTag } from '@/components/StatusTag'
import { STATUS } from '@/constants/status-constants'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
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
import { UserIdentityBanner } from '@/views/system/UserIdentityBanner'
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
  onSave: (submit: UserAccountEditorSubmit) => void
  onClose: () => void
}

export interface UserAccountEditorSubmit {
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
 * 用户账号的新建 / 编辑弹层（一屏分段式：基本信息 + 角色分配）。
 *
 * <p>上半为「基本信息」对称栅格表单，下半为「角色卡片网格 + 折叠式有效权限预览」，
 * 任何时刻右下角都能直接点击保存。调用方通过 `key` 在每次打开时重挂载本组件，保证表单初值重置。</p>
 *
 * <p><b>三段视觉线</b>：`.user-role-modal` 挂在 Modal 根节点上，由
 * `user-role-page.css` 给标题区补下边框、底栏补上边框，标题/内容/操作区不再糊成一团；
 * 两个 `.user-role-modal-section` 之间也有一条细线分隔。</p>
 *
 * <p><b>栅格对称</b>：改造前 5 个字段全塞进 2 列 `<Row>`，第 5 项「状态」只能占半行、
 * 右边空出半格缺口。现在「状态」单独整行（右侧带语义提示），其余字段严格成对出现。</p>
 */
export function UserAccountEditorModal({
  open,
  user,
  saving,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const [form] = Form.useForm<UserFormValues>()
  const editing = Boolean(user)
  const userId = user?.id
  const sessionKey = open ? (userId ?? 'create') : ''
  const [dirtySessionKey, setDirtySessionKey] = useState('')
  const dirty = open && dirtySessionKey === sessionKey
  const roles = useUserRoleSelection(open, userId ?? '')

  const wrappedRoles = useMemo(
    () => ({
      ...roles,
      setRoleIds: (nextRoleIds: string[]) => {
        setDirtySessionKey(sessionKey)
        roles.setRoleIds(nextRoleIds)
      },
    }),
    [roles, sessionKey],
  )

  const { sentinelId, handleRequestClose } = useOverlayUnsavedGuard({
    open,
    dirty,
    saving,
    moduleKey: 'user-account',
    mode: editing ? 'edit' : 'create',
    recordId: userId,
    onClose,
  })

  const statusOptions = [
    { value: STATUS.NORMAL, label: t('system.userAccount.statusNormal') },
    { value: STATUS.DISABLED, label: t('system.userAccount.statusDisabled') },
  ]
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

  /*
   * 状态提示跟随当前选中值实时切换：`Form.useWatch` 在字段挂载前返回 undefined，
   * 因此用表单初值兜底，避免首帧闪一下「停用后……」再跳成正确文案。
   */
  const initialStatus = user?.status ?? STATUS.NORMAL
  const watchedStatus = Form.useWatch('status', form)
  const currentStatus = watchedStatus ?? initialStatus
  const statusHintId = 'user-account-editor-status-hint'
  const statusHint =
    currentStatus === STATUS.DISABLED
      ? t('system.userAccount.statusHintDisabled')
      : t('system.userAccount.statusHintEnabled')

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
      centered
      title={
        editing
          ? t('system.userAccount.editUser')
          : t('system.userAccount.newUser')
      }
      width="min(780px, calc(100vw - 32px))"
      rootClassName="user-role-modal"
      footer={
        <ModalFooterActions
          saving={saving}
          submitDisabled={!roles.ready}
          onSubmit={() => {
            void submit()
          }}
          onClose={handleRequestClose}
        />
      }
      onCancel={handleRequestClose}
      destroyOnHidden
      mask={{ closable: false, blur: true }}
    >
      {open ? <span id={sentinelId} hidden aria-hidden="true" /> : null}
      {/*
       * 编辑态才渲染目标用户身份条：新建态没有「目标账号」可言，
       * 显示一个空头像加占位名只会让人以为已经选中了谁。
       */}
      {user ? (
        <UserIdentityBanner
          loginName={user.loginName}
          userName={user.userName}
          status={<StatusTag status={user.status} statusMap={statusMap} />}
          extra={
            user.mobile ? (
              <Typography.Text type="secondary">{user.mobile}</Typography.Text>
            ) : undefined
          }
        />
      ) : null}
      <section className="user-role-modal-section">
        <h2 className="user-role-modal-section__title">
          {t('system.userAccount.wizardStepBasic')}
        </h2>
        <Form
          form={form}
          layout="vertical"
          initialValues={user ? userToFormValues(user) : emptyUserFormValues()}
          onValuesChange={() => setDirtySessionKey(sessionKey)}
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
            {/*
             * 编辑态没有「密码」字段（改密走独立的重置密码弹窗），此时 4 个字段正好 2×2：
             * 账号 / 姓名，手机号 / 状态。若手机号仍占整行，状态就会落单——正是改造前
             * 「第 5 项单独占半行」那个缺口的翻版。
             * 新建态 5 个字段 → 账号 / 姓名、密码 / 手机号、状态整行。
             */}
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
            <Col span={editing ? 12 : 24}>
              {/*
               * 状态提示交给 `Form.Item` 的 `extra` 渲染，而不是拿一个 `<span>` 和
               * 控件并排放在 flex 里 —— 并排时提示会悬在「标签」与「控件」的半腰上，
               * 无论 `align-items` 怎么调都对不齐。`extra` 天然贴齐控件左缘、位于其下方。
               */}
              <Form.Item
                name="status"
                label={t('system.userAccount.status')}
                rules={[{ required: true }]}
                extra={<span id={statusHintId}>{statusHint}</span>}
              >
                <Segmented
                  options={statusOptions}
                  aria-describedby={statusHintId}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </section>
      <section className="user-role-modal-section">
        {/*
         * 这里不再渲染「角色分配」二级标题：`UserRoleSelectionSection` 自己的
         * 「所属角色」已经是这段的唯一标题，两层同义标题叠在一起只会互相削弱。
         */}
        <UserRoleSelectionSection
          model={wrappedRoles}
          fieldId="user-account-editor-roles"
          disabled={saving}
        />
      </section>
    </Modal>
  )
}
