import { useQuery } from '@tanstack/react-query'
import { Alert, Modal, Skeleton } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listPermissions } from '@/api/system/permissions'
import { getRole } from '@/api/system/roles'
import { QUERY_KEYS } from '@/constants/query-keys'
import type { RoleResponse } from '@/shared/schemas'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
import { RolePermissionMatrixEditor } from '@/views/system/RolePermissionMatrixEditor'
import {
  hasWildcardPermission,
  isWildcardPermission,
} from '@/views/system/role-permission-utils'
import { RoleTemplateBar } from '@/views/system/role-template-bar'

interface Props {
  role: RoleResponse | null
  saving: boolean
  onSave: (payload: { id: string; permissions: string[] }) => void
  onClose: () => void
}

/**
 * 独立「配置权限」弹窗：只做一件事——把某个角色的权限矩阵配好。
 *
 * <p>改造前这里只有一条光秃秃的矩阵：管理员想「先套业务员模板再微调」时无处可点，
 * 必须回到编辑弹层绕一圈。现在顶部接入共享的 {@link RoleTemplateBar}，
 * 与编辑弹层的权限页签完全同一套模板条与差异提示。</p>
 *
 * <p>调用方需按角色 id 传 `key`：本组件内的「用户改动」状态按弹窗实例保存，
 * 换角色必须重挂载，否则会串到上一个角色的权限选择。</p>
 */
export function RolePermissionMatrixModal({
  role,
  saving,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const roleId = role?.id ?? ''
  /** 用户改动后的完整选择；null 表示还没动过，沿用来源角色的权限。 */
  const [edited, setEdited] = useState<string[] | null>(null)

  const catalogQuery = useQuery({
    queryKey: QUERY_KEYS.permissions,
    queryFn: ({ signal }) => listPermissions(signal),
    enabled: Boolean(roleId),
  })

  const roleQuery = useQuery({
    queryKey: QUERY_KEYS.role(roleId),
    queryFn: ({ signal }) => getRole(roleId, signal),
    enabled: Boolean(roleId),
  })
  const wildcard = hasWildcardPermission(roleQuery.data?.permissions ?? [])

  const effectiveSelected = edited ?? roleQuery.data?.permissions ?? []
  /*
   * 角色权限没加载出来就不许保存：本弹窗的保存是**整份覆盖**，把「没加载出来」
   * 当成「用户清空了」会直接清空该角色的授权。加载失败也不放行，宁愿让用户重开。
   */
  const ready = Boolean(roleQuery.data)

  const handleSave = () => {
    if (!roleId) return
    onSave({
      id: roleId,
      permissions: effectiveSelected.filter(
        (code) => !isWildcardPermission(code),
      ),
    })
  }

  return (
    <Modal
      open={Boolean(role)}
      title={t('system.role.permissionMatrixTitle', { name: role?.name ?? '' })}
      width="min(1280px, calc(100vw - 32px))"
      footer={
        <ModalFooterActions
          saving={saving}
          submitDisabled={!ready || wildcard}
          onSubmit={handleSave}
          onClose={onClose}
        />
      }
      onCancel={onClose}
      destroyOnHidden
    >
      <div className="role-permission-modal-body">
        {/* 与新建/编辑弹层共用同一个矩阵编辑器与模板条：两处看到的结构、分组、
            动作列、模板影响面必须一致，否则「配置权限」与编辑弹层里的权限页签
            会对同一份数据给出不同印象。 */}
        {roleQuery.data ? (
          <div className="role-permission-tab">
            <RoleTemplateBar
              selected={effectiveSelected}
              onApply={setEdited}
              disabled={wildcard}
            />
            <RolePermissionMatrixEditor
              permissions={catalogQuery.data ?? []}
              selected={effectiveSelected}
              onChange={setEdited}
              loading={catalogQuery.isLoading}
              wildcard={wildcard}
            />
          </div>
        ) : roleQuery.isError ? (
          <Alert
            type="error"
            showIcon
            title={t('system.role.loadFailed')}
            description={t('system.role.permissionsSaveFailed')}
          />
        ) : (
          <Skeleton active paragraph={{ rows: 8 }} />
        )}
      </div>
    </Modal>
  )
}
