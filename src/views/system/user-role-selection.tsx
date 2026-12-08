import { useQuery } from '@tanstack/react-query'
import { Alert, Collapse, Select, Skeleton, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listRoles } from '@/api/system/roles'
import { getUserRoles } from '@/api/system/user-roles'
import { QUERY_KEYS } from '@/constants/query-keys'
import { EffectivePermissionsPreview } from '@/views/system/EffectivePermissionsPreview'

const ROLE_OPTIONS_PAGE_SIZE = 200

/**
 * 角色选择 + 折叠式有效权限预览。
 *
 * <p><b>为什么抽成共享块</b>：用户新建/编辑弹层与独立「分配角色」弹窗展示的是
 * 同一件事——「这个账号属于哪些角色，合起来最终能做什么」。改造前两个弹层各写一遍，
 * 结果独立「分配角色」弹窗只有下拉框、没有有效权限预览，管理员改完角色不知道
 * 实际给了什么权限。现在两处共用同一套数据与同一段 UI，不再有口径差。</p>
 *
 * <p><b>为什么用 hook + 展示组件的双出口</b>：弹层需要知道「角色数据是否就绪」
 * 才能决定保存按钮是否可点（未就绪就保存会把已有角色覆盖成空）。把查询与
 * 「未改动时沿用服务端已存角色」这层折叠进 {@link useUserRoleSelection}，
 * 弹层直接读 `ready` / `rolesUnavailable`，不必各自再写一遍 effect 回填。</p>
 */

/** 角色下拉选项。 */
export interface UserRoleOption {
  readonly value: string
  readonly label: string
}

export interface UserRoleSelectionModel {
  /** 当前生效的角色集合（未改动时等于服务端已存角色）。 */
  readonly roleIds: string[]
  /** 用户改动角色。 */
  readonly setRoleIds: (roleIds: string[]) => void
  readonly roleOptions: UserRoleOption[]
  /** 角色选项或账号角色仍在加载中。 */
  readonly rolesLoading: boolean
  /** 无 `roles:read` 权限等：角色区降级为提示，保存时不下发角色。 */
  readonly rolesUnavailable: boolean
  /** 服务端已存角色已就绪（新建账号恒为 true）。 */
  readonly ready: boolean
}

/**
 * 账号角色选择的数据模型。
 *
 * @param enabled 弹层是否打开（关闭时不发请求）。
 * @param userId 编辑中的用户 id；新建账号传空串。
 */
export function useUserRoleSelection(
  enabled: boolean,
  userId: string,
): UserRoleSelectionModel {
  const [edited, setEdited] = useState<string[] | null>(null)

  const roleOptionsQuery = useQuery({
    queryKey: QUERY_KEYS.roles({
      keyword: '',
      status: undefined,
      page: 0,
      size: ROLE_OPTIONS_PAGE_SIZE,
    }),
    queryFn: ({ signal }) =>
      listRoles({ page: 0, size: ROLE_OPTIONS_PAGE_SIZE }, signal),
    enabled,
    retry: false,
  })

  const userRolesQuery = useQuery({
    queryKey: QUERY_KEYS.userRoles(userId),
    queryFn: ({ signal }) => getUserRoles(userId, signal),
    enabled: enabled && Boolean(userId),
    retry: false,
  })

  const savedRoleIds = userRolesQuery.data ?? []

  return {
    roleIds: edited ?? savedRoleIds,
    setRoleIds: setEdited,
    roleOptions: (roleOptionsQuery.data?.content ?? []).map((role) => ({
      value: role.id,
      label: `${role.name} (${role.code})`,
    })),
    rolesLoading: roleOptionsQuery.isPending || userRolesQuery.isPending,
    rolesUnavailable: roleOptionsQuery.isError || userRolesQuery.isError,
    // 新建账号没有已存角色可等；编辑态必须等服务端结果或明确的失败态。
    ready: !userId || Boolean(userRolesQuery.data) || userRolesQuery.isError,
  }
}

export interface UserRoleSelectionSectionProps {
  model: UserRoleSelectionModel
  /** 角色控件的 id：与可见 label 关联，避免读屏只听到「请选择」。 */
  fieldId: string
  /** 无写权限或提交中：只读展示。 */
  disabled?: boolean
}

/**
 * 角色选择区的展示层：可见 label + 多选下拉 + 折叠式有效权限预览。
 *
 * <p>预览默认折叠：管理员多数时候只关心「给了哪几个角色」，需要核对细粒度权限时
 * 再展开，避免一进弹窗就被上百个权限标签压住。</p>
 */
export function UserRoleSelectionSection({
  model,
  fieldId,
  disabled = false,
}: UserRoleSelectionSectionProps) {
  const { t } = useTranslation()

  if (model.rolesUnavailable) {
    return (
      <Alert
        type="warning"
        showIcon
        title={t('system.userAccount.rolesUnavailable')}
      />
    )
  }

  if (!model.ready) {
    return <Skeleton active paragraph={{ rows: 3 }} />
  }

  return (
    <div className="user-role-selection">
      <label className="user-role-selection__label" htmlFor={fieldId}>
        {t('system.userAccount.rolesLabel')}
      </label>
      <Select
        id={fieldId}
        mode="multiple"
        allowClear
        className="user-role-selection__select"
        value={model.roleIds}
        loading={model.rolesLoading}
        disabled={disabled}
        placeholder={t('system.userAccount.rolesPlaceholder')}
        options={model.roleOptions}
        onChange={(next: string[]) => model.setRoleIds(next)}
      />
      <Collapse
        size="small"
        bordered={false}
        className="user-role-selection__preview"
        items={[
          {
            key: 'effective-permissions',
            label: (
              <Typography.Text strong>
                {t('system.userAccount.effectivePermissions')}
              </Typography.Text>
            ),
            children: <EffectivePermissionsPreview roleIds={model.roleIds} />,
          },
        ]}
      />
    </div>
  )
}
