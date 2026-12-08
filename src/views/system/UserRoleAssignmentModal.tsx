import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Modal } from 'antd'
import { useTranslation } from 'react-i18next'
import { updateUserRoles } from '@/api/system/user-roles'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useRequestError } from '@/hooks/useRequestError'
import type { UserAccountResponse } from '@/shared/schemas'
import { message } from '@/utils/antd-app'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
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
 * 独立「分配角色」弹窗：复用 {@link UserRoleSelectionSection} 的角色选择与折叠式有效权限预览。
 *
 * <p>改造前这里只有一个角色下拉框，改完看不到「最终给了哪些权限」；现在与新建/编辑弹层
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
      onClose()
    },
    onError: (error: Error) =>
      showError(error, t('system.userAccount.rolesSaveFailed')),
  })

  const handleSubmit = () => {
    if (!user || roles.rolesUnavailable || !roles.ready) return
    saveMutation.mutate({ id: user.id, roleIds: roles.roleIds })
  }

  return (
    <Modal
      open={open}
      title={t('system.userAccount.assignRolesTitle', {
        name: user?.userName || user?.loginName || '',
      })}
      width="min(640px, calc(100vw - 32px))"
      footer={
        <ModalFooterActions
          saving={saveMutation.isPending}
          submitDisabled={roles.rolesUnavailable || !roles.ready}
          onSubmit={handleSubmit}
          onClose={onClose}
        />
      }
      onCancel={onClose}
      destroyOnHidden
    >
      <UserRoleSelectionSection
        model={roles}
        fieldId="user-role-assignment-roles"
        disabled={saveMutation.isPending}
      />
    </Modal>
  )
}
