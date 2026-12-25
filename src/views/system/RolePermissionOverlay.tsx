import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Skeleton, Tag } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listPermissions } from '@/api/system/permissions'
import { getRole } from '@/api/system/roles'
import { StatusTag } from '@/components/StatusTag'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STATUS } from '@/constants/status-constants'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import type { RoleResponse } from '@/shared/schemas'
import { ModuleDetailHeaderView } from '@/views/modules/components/ModuleDetailHeaderView'
import { WorkspaceOverlay } from '@/views/modules/components/WorkspaceOverlay'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
import { RolePermissionMatrixEditor } from '@/views/system/RolePermissionMatrixEditor'
import {
  hasWildcardPermission,
  isWildcardPermission,
} from '@/views/system/role-permission-utils'
import { RoleTemplateBar } from '@/views/system/role-template-bar'
import '@/styles/module-detail.css'

function hasPermissionChanges(
  edited: readonly string[] | null,
  baseline: readonly string[] | undefined,
): boolean {
  if (edited === null) return false
  const prev = new Set(baseline ?? [])
  const next = new Set(edited)
  if (prev.size !== next.size) return true
  for (const code of next) {
    if (!prev.has(code)) return true
  }
  return false
}

interface Props {
  role: RoleResponse | null
  saving: boolean
  onSave: (payload: { id: string; permissions: string[] }) => void
  onClose: () => void
}

/**
 * 独立「配置权限」**沉浸式二级页**：只做一件事——把某个角色的权限矩阵配好。
 *
 * <p>改造前这里是一枚 1280px 宽的双栏 `Modal`：标题挤在弹窗顶栏、矩阵独自漂在内容区，
 * 管理员想「先套业务员模板再微调」时无处可点，必须回到角色编辑页绕一圈。现在：</p>
 *
 * <ol>
 *   <li>**顶栏目标角色卡**：← 返回 + 角色名称 + 等宽编码 + 「内置」标签 + 状态标签 +
 *       描述单行 meta + 右上 ×（方案 B 隐藏了外层标题栏，这里的 × 是唯一可见关闭入口）；</li>
 *   <li>**权限配置卡**：与 `RoleEditorOverlay` **完全相同**的快捷模板条 + 三栏矩阵，
 *       只是矩阵视口比新建/编辑页高一档（上方没有基本信息卡占位）。</li>
 * </ol>
 *
 * <p><b>调用方约定</b>：按角色 id 传 `key`。本组件的「用户改动」状态按实例保存，
 * 换角色必须重挂载，否则会串到上一个角色的权限选择。</p>
 */
export function RolePermissionOverlay({
  role,
  saving,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const roleId = role?.id ?? ''
  const open = Boolean(role)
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
  const dirty = hasPermissionChanges(edited, roleQuery.data?.permissions)
  const { sentinelId, handleRequestClose } = useOverlayUnsavedGuard({
    open,
    dirty,
    saving,
    moduleKey: 'role-permission',
    mode: 'edit',
    recordId: roleId || undefined,
    onClose,
  })
  /*
   * 角色权限没加载出来就不许保存：本页保存是**整份覆盖**，把「没加载出来」
   * 当成「用户清空了」会直接清空该角色的授权。加载失败也不放行，宁愿让用户重开。
   */
  const ready = Boolean(roleQuery.data)

  const statusMap = {
    [STATUS.NORMAL]: { color: 'green', label: t('system.role.statusNormal') },
    [STATUS.DISABLED]: {
      color: 'default',
      label: t('system.role.statusDisabled'),
    },
  }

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
    <WorkspaceOverlay
      open={open}
      title={t('system.role.permissionMatrixTitle', { name: role?.name ?? '' })}
      onClose={handleRequestClose}
      footer={
        <ModalFooterActions
          saving={saving}
          submitDisabled={!ready || wildcard}
          onSubmit={handleSave}
          onClose={handleRequestClose}
        />
      }
    >
      {open ? <span id={sentinelId} hidden aria-hidden="true" /> : null}
      <div className="module-detail-surface module-detail-surface--plan-b role-overlay-surface">
        {/* ── 顶栏目标角色卡：名称 / 编码 / 内置 / 状态 / 描述 ──────────── */}
        <div className="module-detail-card role-overlay-header-card">
          <ModuleDetailHeaderView
            onBack={handleRequestClose}
            /*
             * 卡片顶栏是**可见**标题（外层 `.workspace-overlay-header` 被方案 B 隐藏）。
             * 原来这里只放角色名，看不出「正在做什么」；改用 `permissionMatrixTitle`
             * 得到「权限矩阵 - 超级管理员」，与 `RoleEditorOverlay` 的「编辑角色 / 新建角色」
             * 保持同一套「动作 + 对象」的表达。
             */
            title={t('system.role.permissionMatrixTitle', {
              name: role?.name ?? '',
            })}
            primaryNo={role?.code ?? undefined}
            /*
             * `status` 槽只放真正的状态标签：`module-detail.css` 会给槽内每枚
             * `.ant-tag` 画一个 6px 状态圆点，把「内置」这类类型标记塞进来会被
             * 误画成状态，且两枚标签 0px 粘连。
             */
            status={
              role ? (
                <StatusTag status={role.status} statusMap={statusMap} />
              ) : null
            }
            actions={
              role?.builtin ? (
                <Tag color="blue">{t('system.role.builtin')}</Tag>
              ) : null
            }
            meta={role?.description || null}
            /* 方案 B 隐藏了外层标题栏，这颗 × 是唯一可见的关闭入口，不能省。 */
            onClose={handleRequestClose}
          />
        </div>

        {/* ── 权限配置卡：加载 / 失败 / 就绪三态 ────────────────────────── */}
        <div className="module-detail-card role-permission-card">
          <div className="role-overlay-section-head">
            <h2 className="module-detail-info__title">
              {t('system.role.wizardStepPermissions')}
            </h2>
            <span className="role-overlay-section-head__meta">
              {wildcard
                ? t('system.role.permissionTotalAll')
                : t('system.role.permissionSelectedCount', {
                    count: effectiveSelected.length,
                  })}
            </span>
          </div>
          <div className="role-permission-card__body role-permission-overlay-body">
            {ready ? (
              <>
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
              </>
            ) : roleQuery.isError ? (
              <Alert
                type="error"
                showIcon
                title={t('system.role.loadFailed')}
                description={
                  roleQuery.error instanceof Error &&
                  roleQuery.error.message.trim()
                    ? roleQuery.error.message.trim()
                    : t('result.error.subTitle')
                }
                action={
                  <Button
                    size="small"
                    loading={roleQuery.isFetching}
                    onClick={() => {
                      void roleQuery.refetch()
                      if (catalogQuery.isError) {
                        void catalogQuery.refetch()
                      }
                    }}
                  >
                    {t('common.retry')}
                  </Button>
                }
              />
            ) : (
              <Skeleton active paragraph={{ rows: 8 }} />
            )}
          </div>
        </div>
      </div>
    </WorkspaceOverlay>
  )
}
