import { useQueries } from '@tanstack/react-query'
import { Alert, Space, Tag, Typography } from 'antd'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { getRole } from '@/api/system/roles'
import { QUERY_KEYS } from '@/constants/query-keys'
import {
  getPermissionCodeLabel,
  getResourceLabel,
  isWildcardPermission,
  OTHER_RESOURCE,
  parsePermissionCode,
} from '@/views/system/role-permission-utils'

interface Props {
  /** 参与并集计算的角色 ID 列表。 */
  roleIds: string[]
  /** 是否启用查询（如仅在相关步骤可见时）。 */
  enabled?: boolean
}

interface EffectivePermissionGroup {
  resource: string
  items: { code: string; label: string }[]
}

/**
 * 有效权限预览：实时汇总所选角色的权限并集，按资源分组只读展示。
 * 供用户账号弹层判断「该账号最终能做什么」。
 *
 * <p>展示口径与权限矩阵一致：资源名中文化、字段级权限保留「动作·字段」，
 * 因此此处复用 {@link getResourceLabel}/{@link getPermissionCodeLabel}。</p>
 *
 * <p><b>不渲染自己的标题</b>：调用方（`user-role-selection`）把它挂在折叠面板里，
 * 面板标题已经是「有效权限预览」，本组件再画一个标题就会重复。</p>
 */
export function EffectivePermissionsPreview({
  roleIds,
  enabled = true,
}: Props) {
  const { t } = useTranslation()

  const roleDetailQueries = useQueries({
    queries: roleIds.map((id) => ({
      queryKey: QUERY_KEYS.role(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getRole(id, signal),
      enabled,
      staleTime: 60_000,
    })),
  })

  const effectivePermissions = useMemo(() => {
    const set = new Set<string>()
    for (const query of roleDetailQueries) {
      for (const code of query.data?.permissions ?? []) {
        set.add(code)
      }
    }
    return [...set].toSorted()
  }, [roleDetailQueries])

  const wildcard = effectivePermissions.some(isWildcardPermission)

  const groups = useMemo<EffectivePermissionGroup[]>(() => {
    const map = new Map<string, { code: string; label: string }[]>()
    for (const code of effectivePermissions) {
      if (isWildcardPermission(code)) continue
      const { resource } = parsePermissionCode(code)
      const key = resource || OTHER_RESOURCE
      const items = map.get(key)
      const entry = { code, label: getPermissionCodeLabel(code, t) }
      if (items) {
        items.push(entry)
      } else {
        map.set(key, [entry])
      }
    }
    return [...map.entries()].map(([resource, items]) => ({
      resource,
      items,
    }))
  }, [effectivePermissions, t])

  return (
    <div className="effective-permissions-preview">
      {/* 标题由调用方提供（如 user-role-selection 的折叠面板标题）：这里再渲染一个
          Typography.Title 会在弹层里叠出两个同名标题，且页面内已禁止可见大标题。 */}
      {wildcard ? (
        <Alert
          type="info"
          showIcon
          title={t('system.userAccount.effectivePermissionsWildcard')}
        />
      ) : groups.length === 0 ? (
        <Typography.Text type="secondary">
          {t('system.userAccount.effectivePermissionsEmpty')}
        </Typography.Text>
      ) : (
        /*
         * 分组间距与芯片排版全部交给 `.effective-permissions-preview*`：
         * 原先的 `<Flex gap={8}>` 与 `style={{ marginTop: 4 }}` 是本文件最后两处内联取值，
         * 与 `user-role-page.css` 的 token 体系脱节（写死 4/8px 不吃 `--space-*` 阶梯）。
         */
        groups.map((group) => (
          <div
            key={group.resource}
            className="effective-permissions-preview__group"
          >
            <Typography.Text strong>
              {getResourceLabel(group.resource, t)}
            </Typography.Text>
            <div className="effective-permissions-preview__chips">
              <Space wrap size={4}>
                {group.items.map((item) => (
                  <Tag key={item.code} title={item.code}>
                    {item.label}
                  </Tag>
                ))}
              </Space>
            </div>
          </div>
        ))
      )}
    </div>
  )
}
