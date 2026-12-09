import type { TFunction } from 'i18next'
import type { Permission } from '@/shared/schemas'

export interface PermissionGroup {
  resource: string
  actions: Permission[]
}

export const OTHER_RESOURCE = 'other'

const ACTION_ORDER = [
  'read',
  'create',
  'update',
  'delete',
  'audit',
  'unaudit',
  'complete',
  'confirm',
  'print',
  'export',
  'import',
  'preview',
  'backfill',
  'rollback',
  'rebuild',
  'sync',
]

function actionRank(action: string) {
  const index = ACTION_ORDER.indexOf(action)
  return index === -1 ? ACTION_ORDER.length : index
}

function compareActions(left: Permission, right: Permission) {
  const rankDiff = actionRank(left.action) - actionRank(right.action)
  return rankDiff !== 0 ? rankDiff : left.action.localeCompare(right.action)
}

/**
 * 按 resource 归组权限码，组间按资源名字典序，组内按标准动作顺序。
 * 全局通配 `*` 不进入矩阵（由调用方单独提示），故在此剔除。
 */
export function groupPermissionsByResource(
  permissions: Permission[],
): PermissionGroup[] {
  const byResource = new Map<string, Permission[]>()
  for (const permission of permissions) {
    if (isWildcardPermission(permission.code)) continue
    const resource = permission.resource.trim() || OTHER_RESOURCE
    const list = byResource.get(resource)
    if (list) {
      list.push(permission)
    } else {
      byResource.set(resource, [permission])
    }
  }
  return [...byResource.entries()]
    .map(([resource, actions]) => ({
      resource,
      actions: actions.toSorted(compareActions),
    }))
    .sort((left, right) => left.resource.localeCompare(right.resource))
}

export function groupPermissionCodes(group: PermissionGroup): string[] {
  return group.actions.map((permission) => permission.code)
}

export function isGroupFullySelected(
  group: PermissionGroup,
  selected: ReadonlySet<string>,
): boolean {
  const codes = groupPermissionCodes(group)
  return codes.length > 0 && codes.every((code) => selected.has(code))
}

export function isGroupPartiallySelected(
  group: PermissionGroup,
  selected: ReadonlySet<string>,
): boolean {
  const codes = groupPermissionCodes(group)
  const selectedCount = codes.filter((code) => selected.has(code)).length
  return selectedCount > 0 && selectedCount < codes.length
}

/** 资源级全选/取消：返回新的选中集合，不修改入参。 */
export function toggleGroupSelection(
  group: PermissionGroup,
  selected: ReadonlySet<string>,
  checked: boolean,
): Set<string> {
  const next = new Set(selected)
  for (const code of groupPermissionCodes(group)) {
    if (checked) {
      next.add(code)
    } else {
      next.delete(code)
    }
  }
  return next
}

export function togglePermissionSelection(
  selected: ReadonlySet<string>,
  code: string,
  checked: boolean,
): Set<string> {
  const next = new Set(selected)
  if (checked) {
    next.add(code)
  } else {
    next.delete(code)
  }
  return next
}

export function getActionLabel(action: string, t: TFunction): string {
  const key = `system.role.actions.${action}`
  const translated = t(key)
  return translated === key ? action : translated
}

/** 资源分组标题文案；未登记时回退资源码本身。 */
export function getResourceLabel(resource: string, t: TFunction): string {
  const key = `system.role.resources.${resource}`
  const translated = t(key)
  return translated === key ? resource : translated
}

/** 字段级权限的字段名文案；未登记时回退字段码本身。 */
export function getFieldLabel(field: string, t: TFunction): string {
  const key = `system.role.fields.${field}`
  const translated = t(key)
  return translated === key ? field : translated
}

/**
 * 权限项展示文案：字段级权限显示「动作·字段」(如「查看·金额」)，避免与普通
 * `资源:动作` 权限（同为「查看」「编辑」）在矩阵中重名无法区分。
 */
export function getPermissionLabel(
  permission: Permission,
  t: TFunction,
): string {
  const action = getActionLabel(permission.action, t)
  return permission.field
    ? `${action}·${getFieldLabel(permission.field, t)}`
    : action
}

/**
 * 拆解权限码为资源/动作/字段：`资源:动作[:字段]`。
 * 供有效权限预览等仅持有字符串码的场景复用（避免 `split(':')` 丢弃字段段）。
 */
export function parsePermissionCode(code: string): {
  resource: string
  action: string
  field?: string
} {
  const [resource = '', action = '', field] = code.split(':')
  return { resource, action, field: field || undefined }
}

/** 由权限码得到「动作[·字段]」展示文案（无需完整权限对象）。 */
export function getPermissionCodeLabel(code: string, t: TFunction): string {
  const { action, field } = parsePermissionCode(code)
  const actionLabel = getActionLabel(action, t)
  return field ? `${actionLabel}·${getFieldLabel(field, t)}` : actionLabel
}

export const WILDCARD_PERMISSION = '*'

export function isWildcardPermission(code: string): boolean {
  return code === WILDCARD_PERMISSION
}

/** `*` 为全局通配（超级管理员），需单独提示，不进入矩阵。 */
export function hasWildcardPermission(permissions: readonly string[]): boolean {
  return permissions.some(isWildcardPermission)
}

/**
 * 超级管理员的角色编码（后端内置数据，其权限落库为通配 `*`）。
 *
 * <p>只用于**列表页**的展示口径，不要拿它做授权判断。</p>
 */
export const SUPER_ADMIN_ROLE_CODE = 'SUPER_ADMIN'

/**
 * 列表行是否是「拥有全局通配权限」的角色。
 *
 * <p><b>为什么需要这个函数而不是直接看 permissions</b>：角色列表接口返回的是
 * `RoleResponse`，它只有 `permissionCount` 没有 `permissions`（只有
 * `RoleDetailResponse` 才带权限数组）。因此列表侧拿不到 `['*']`，只能退一步按
 * 「内置 + 编码等于 {@link SUPER_ADMIN_ROLE_CODE} + 权限数恰为 1」判定。</p>
 *
 * <p><b>为什么必须判</b>：通配角色的 `permissionCount` 是 **1**（后端只存了一条 `*`），
 * 直接显示数字 1 会让管理员以为超级管理员只有一项权限 —— 这是明确的信息错误。</p>
 *
 * <p><b>为什么还要卡 `permissionCount === 1`</b>：只按编码判定的话，一旦有人把
 * `SUPER_ADMIN` 的权限改成了若干具体项，列表会继续显示「全部 (*)」，与真实授权不符。
 * 加上权限数这一条后，这种情况会自然退回数字显示 —— 两个条件同时成立才认定通配，
 * 把误判窗口收到最小。要彻底消除仍需接口回传 `permissions` 或 `wildcard` 布尔位，
 * 那属于后端契约改动，本轮交接文档明确「零后端接口改动」。</p>
 */
export function isWildcardRole(role: {
  code: string
  builtin: boolean
  permissionCount: number
}): boolean {
  return (
    role.builtin &&
    role.code === SUPER_ADMIN_ROLE_CODE &&
    role.permissionCount === 1
  )
}

/**
 * 角色列表「权限数」列要显示的内容。
 *
 * <p>返回结构化结果而不是直接返回字符串：调用方需要知道「这是通配」才能选不同的胶囊样式
 * （`.user-role-count-capsule--wildcard`）与 tooltip。</p>
 */
export function resolveRolePermissionCount(role: {
  code: string
  builtin: boolean
  permissionCount: number
}): { wildcard: boolean; count: number } {
  return {
    wildcard: isWildcardRole(role),
    count: role.permissionCount,
  }
}

/** 内置角色不可删除。 */
export function canDeleteRole(role: { builtin: boolean }): boolean {
  return !role.builtin
}

/** 内置角色 code 只读。 */
export function canEditRoleCode(role: { builtin: boolean }): boolean {
  return !role.builtin
}
