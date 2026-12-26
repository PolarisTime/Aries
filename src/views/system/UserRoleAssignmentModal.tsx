import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Modal, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { updateUserRoles } from '@/api/system/user-roles'
import { StatusTag } from '@/components/StatusTag'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STATUS } from '@/constants/status-constants'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import { useRequestError } from '@/hooks/useRequestError'
import type { UserAccountResponse } from '@/shared/schemas'
import { message } from '@/utils/antd-app'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
import { UserIdentityBanner } from '@/views/system/UserIdentityBanner'
import {
  UserRoleSelectionSection,
  useUserRoleSelection,
} from '@/views/system/user-role-selection'

interface Props {
  user: UserAccountResponse | null
  onSaved: () => void
  onClose: () => void
}

/**
 * 独立「分配角色」弹窗：复用 {@link UserRoleSelectionSection} 的角色卡片网格与折叠式有效权限预览。
 *
 * <p>改造前这里只有一句标题「分配角色 - 张三」加一个角色下拉框：连续给几个人改角色时，
 * 标题很容易被忽略，改错对象的代价却很大。现在顶部钉一条目标用户身份条
 * （头像 + 姓名 + 登录账号 + 状态），管理员每次抬头都能确认操作对象。</p>
 *
 * <p>改造前这里也只有一个角色下拉框，改完看不到「最终给了哪些权限」；现在与新建/编辑弹层
 * 共用同一套子块，两处口径完全一致。账号缺少 `roles:read` 时由子块降级为提示并禁用保存。</p>
 *
 * <p>调用方需按账号 id 传 `key`：本组件内的「用户改动」状态按弹窗实例保存，
 * 换账号必须重挂载，否则会串到上一个账号的角色选择。</p>
 */
export function UserRoleAssignmentModal({ user, onSaved, onClose }: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { showError } = useRequestError()
  const open = Boolean(user)
  const userId = user?.id ?? ''
  const roles = useUserRoleSelection(open, userId)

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

  const saveMutation = useMutation({
    mutationFn: ({ id, roleIds }: { id: string; roleIds: string[] }) =>
      updateUserRoles(id, roleIds),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['users'] })
      await queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.userRoles(userId),
      })
      message.success(t('system.userAccount.rolesSaved'))
      onSaved()
      closeImmediately()
    },
    onError: (error: Error) =>
      showError(error, t('system.userAccount.rolesSaveFailed')),
  })

  const { sentinelId, handleRequestClose, closeImmediately } =
    useOverlayUnsavedGuard({
      open,
      dirty: roles.dirty,
      saving: saveMutation.isPending,
      moduleKey: 'user-role-assignment',
      mode: 'edit',
      recordId: userId || undefined,
      onClose,
    })

  const handleSubmit = () => {
    if (!user || roles.rolesUnavailable || !roles.ready) return
    saveMutation.mutate({ id: user.id, roleIds: roles.roleIds })
  }

  return (
    <Modal
      open={open}
      centered
      title={t('system.userAccount.assignRolesTitle', {
        name: user?.userName || user?.loginName || '',
      })}
      width="min(700px, calc(100vw - 32px))"
      rootClassName="user-role-modal"
      footer={
        <ModalFooterActions
          saving={saveMutation.isPending}
          submitDisabled={roles.rolesUnavailable || !roles.ready}
          onSubmit={handleSubmit}
          onClose={handleRequestClose}
        />
      }
      onCancel={handleRequestClose}
      destroyOnHidden
      mask={{ closable: false, blur: true }}
    >
      {open ? <span id={sentinelId} hidden aria-hidden="true" /> : null}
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
      <UserRoleSelectionSection
        model={roles}
        fieldId="user-role-assignment-roles"
        disabled={saveMutation.isPending}
      />
    </Modal>
  )
}
