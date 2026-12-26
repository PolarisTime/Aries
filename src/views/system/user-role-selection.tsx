import { SearchOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Checkbox,
  Collapse,
  Empty,
  Input,
  Skeleton,
  Tag,
  Typography,
} from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listRoles } from '@/api/system/roles'
import { getUserRoles } from '@/api/system/user-roles'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STATUS } from '@/constants/status-constants'
import type { RoleResponse } from '@/shared/schemas'
import { EffectivePermissionsPreview } from '@/views/system/EffectivePermissionsPreview'
import { resolveRolePermissionCount } from '@/views/system/role-permission-utils'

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

export interface UserRoleSelectionModel {
  /** 当前生效的角色集合（未改动时等于服务端已存角色）。 */
  readonly roleIds: string[]
  /** 用户改动角色。 */
  readonly setRoleIds: (roleIds: string[]) => void
  /**
   * 角色目录（`listRoles` 原样返回的列表数据）。
   *
   * <p>改造前这里只留下 `{ value, label }` 两个字段的下拉选项 —— 卡片网格要展示的
   * 内置标记、权限数量与角色描述在装配下拉选项时就被丢掉了。这一层不做任何裁剪，
   * 展示层想用哪个字段直接取。</p>
   */
  readonly roles: readonly RoleResponse[]
  /** 角色目录仍在加载中：决定卡片区显示骨架还是网格。 */
  readonly roleOptionsLoading: boolean
  /** 无 `roles:read` 权限等：角色区降级为提示，保存时不下发角色。 */
  readonly rolesUnavailable: boolean
  /** 服务端已存角色已就绪（新建账号恒为 true）。 */
  readonly ready: boolean
  /** 当前角色勾选是否相对服务端已存角色发生了变更。 */
  readonly dirty: boolean
}

function hasRoleSelectionChanges(
  edited: readonly string[] | null,
  baseline: readonly string[],
): boolean {
  if (edited === null) return false
  const prev = new Set(baseline)
  const next = new Set(edited)
  if (prev.size !== next.size) return true
  for (const id of next) {
    if (!prev.has(id)) return true
  }
  return false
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
    roles: roleOptionsQuery.data?.content ?? [],
    roleOptionsLoading: roleOptionsQuery.isPending,
    rolesUnavailable: roleOptionsQuery.isError || userRolesQuery.isError,
    // 新建账号没有已存角色可等；编辑态必须等服务端结果或明确的失败态。
    ready: !userId || Boolean(userRolesQuery.data) || userRolesQuery.isError,
    dirty: hasRoleSelectionChanges(edited, savedRoleIds),
  }
}

export interface UserRoleSelectionSectionProps {
  model: UserRoleSelectionModel
  /**
   * DOM id 前缀。
   *
   * <p>角色选择已从单个 `<Select>` 换成「一张卡一个原生 `<input type="checkbox">`」，
   * 因此这里不再是某一个控件的 id，而是卡片 checkbox / 搜索框共用的命名空间前缀
   * ——两处调用（编辑用户弹层、分配角色弹窗）同时挂载时 id 也不会撞。</p>
   */
  fieldId: string
  /** 无写权限或提交中：只读展示。 */
  disabled?: boolean
}

/**
 * 角色选择区的展示层：可点选角色卡片网格 + 折叠式有效权限预览。
 *
 * <p><b>为什么从下拉改成卡片网格</b>：原 `<Select mode="multiple">` 在下拉里只显示
 * 「角色名 (编码)」，管理员看不到「内置还是自定义」「这个角色有多少权限」「角色是干什么的」，
 * 只能靠角色名猜。卡片把这四项摊平，且勾选状态直接反映所选，不需要展开下拉回看。</p>
 *
 * <p><b>为什么每张卡是 `<label>`</b>：整卡可点，且键盘 Tab 能落到原生 checkbox、
 * Space 能切换 —— 比在 `div` 上挂 `onClick` 多出来的是真正的键盘与读屏支持。
 * 卡片区的可访问名由 `role="group"` + `aria-label` 提供。</p>
 *
 * <p>预览默认折叠：管理员多数时候只关心「给了哪几个角色」，需要核对细粒度权限时
 * 再展开，避免一进弹窗就被上百个权限标签压住。勾选与预览之间没有中间状态，
 * 卡片一勾，折叠区里的权限并集立刻跟着变。</p>
 */
export function UserRoleSelectionSection({
  model,
  fieldId,
  disabled = false,
}: UserRoleSelectionSectionProps) {
  const { t } = useTranslation()
  const [keyword, setKeyword] = useState('')

  const selectedSet = new Set(model.roleIds)
  const normalizedKeyword = keyword.trim().toLowerCase()
  const visibleRoles = normalizedKeyword
    ? model.roles.filter(
        (role) =>
          role.name.toLowerCase().includes(normalizedKeyword) ||
          role.code.toLowerCase().includes(normalizedKeyword),
      )
    : model.roles
  // 计数只统计「角色目录里还在的角色」：已删角色的关联仍留在服务端，
  // 直接取 roleIds.length 会出现「已选 3 / 共 2」这种自相矛盾的数字。
  const selectedInList = model.roles.filter((role) =>
    selectedSet.has(role.id),
  ).length

  if (model.rolesUnavailable) {
    return (
      <Alert
        type="warning"
        showIcon
        title={t('system.userAccount.rolesUnavailable')}
      />
    )
  }

  if (!model.ready || model.roleOptionsLoading) {
    return <Skeleton active paragraph={{ rows: 3 }} />
  }

  // 视觉标题与卡片区的可访问名共用同一份文案，避免两处以后各自漂移。
  const groupLabel = t('system.userAccount.rolesLabel')

  const toggleRole = (roleId: string, checked: boolean) => {
    if (checked) {
      // 幂等：重复勾选同一个角色不应把 id 塞两遍（保存时会写入重复的角色关联）。
      if (selectedSet.has(roleId)) return
      model.setRoleIds([...model.roleIds, roleId])
      return
    }
    model.setRoleIds(model.roleIds.filter((id) => id !== roleId))
  }

  /*
   * 卡片网格单独提成常量：这样 `role="group"` 才能和 `<div` 挤在同一行，
   * 让下面那条**单行** biome 豁免精确命中这一个节点 —— 文件级豁免会把同类规则
   * 在整个文件上全部关掉，将来这里写出真正的 a11y 问题也不会被拦。
   */
  const cardGrid = (
    // biome-ignore lint/a11y/useSemanticElements: `<fieldset>` 语义等价，但自带 border/margin 与 `min-inline-size: min-content`，会破坏 `.user-role-card-grid` 的 CSS grid 布局；本文件无权改样式（样式收口在 user-role-page.css）
    <div role="group" className="user-role-card-grid" aria-label={groupLabel}>
      {visibleRoles.map((role) => {
        const selected = selectedSet.has(role.id)
        const { wildcard, count } = resolveRolePermissionCount(role)
        /*
         * 通配角色（`builtin` 的 SUPER_ADMIN）后端只存了 `*` 一条，
         * `permissionCount` 因此是 1；直接显示「权限数 1」是信息错误而非排版问题，
         * 与角色列表的权限数胶囊共用同一份文案口径。
         */
        let permissionText = ''
        if (wildcard) {
          permissionText = t('system.role.permissionTotalAll')
        } else if (Number.isFinite(count)) {
          permissionText = `${t('system.role.permissionCount')} ${count}`
        }
        const cardClassName = [
          'user-role-card',
          selected ? 'is-selected' : '',
          disabled ? 'is-disabled' : '',
        ]
          .filter(Boolean)
          .join(' ')

        /*
         * 整卡就是 antd `<Checkbox>` 自己渲染的那个 `<label class="ant-checkbox-wrapper">`
         * —— 不再用外层 `<label htmlFor>` 去包它。
         *
         * <p>为什么必须消灭外层 label：`<label>` 的内容模型**禁止**再嵌套 `<label>`
         * （HTML 规范），而 antd `Checkbox` 内部必然渲染一个 label。双层 label 会让
         * 「点卡片空白区」和「点勾选框」走两条不同的激活路径，读屏激活时还可能双触发；
         * 之前靠 `onClick={stopPropagation}` 压制只是掩盖症状。</p>
         *
         * <p>现在只有一层 label：原生 `<input type="checkbox">` 在卡内，
         * 整卡点击与键盘 Tab/Space 都直接作用在同一个控件上，可访问名就是卡内文字
         * （角色名 / 编码 / 权限数），不需要额外的 `aria-label`。</p>
         */
        return (
          <Checkbox
            key={role.id}
            className={cardClassName}
            checked={selected}
            disabled={disabled}
            onChange={(event) => toggleRole(role.id, event.target.checked)}
          >
            <span className="user-role-card__body">
              <span className="user-role-card__head">
                <span className="user-role-card__name" title={role.name}>
                  {role.name}
                </span>
                {role.builtin || role.status === STATUS.DISABLED ? (
                  <span className="user-role-card__tags">
                    {role.builtin ? (
                      <Tag color="blue">{t('system.role.builtin')}</Tag>
                    ) : null}
                    {role.status === STATUS.DISABLED ? (
                      <Tag>{t('system.userAccount.statusDisabled')}</Tag>
                    ) : null}
                  </span>
                ) : null}
              </span>
              <span className="user-role-card__meta">
                <span className="user-role-card__code" title={role.code}>
                  {role.code}
                </span>
                <span className="user-role-card__permission">
                  {permissionText}
                </span>
              </span>
              <span
                className="user-role-card__desc"
                title={role.description ?? undefined}
              >
                {(role.description ?? '').trim() ||
                  t('system.userAccount.roleNoDescription')}
              </span>
            </span>
          </Checkbox>
        )
      })}
    </div>
  )

  return (
    <div className="user-role-selection">
      {/*
       * 可见标题保留在选区自己身上：外层弹层不再另起「角色分配」二级标题，
       * 否则同一个选择区会被两层同义标题压住（改造前正是这种叠罗汉）。
       */}
      {/*
       * 用与「基本信息」同款的 `.user-role-modal-section__title`（带 3px 主色竖条）
       * 而不是普通 `<span>`：改造后第一段有二级标题、第二段只有一行灰字，标题大纲是断的。
       * 文案与卡片区的 `aria-label` 共用同一个变量，不会漂移。
       */}
      <h2 className="user-role-modal-section__title">{groupLabel}</h2>
      <div className="user-role-card-grid__toolbar">
        <Input
          id={`${fieldId}-search`}
          allowClear
          className="user-role-card-grid__search"
          prefix={<SearchOutlined />}
          value={keyword}
          disabled={disabled}
          placeholder={t('system.userAccount.searchRoles')}
          aria-label={t('system.userAccount.searchRoles')}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <span className="user-role-card-grid__count">
          {t('system.userAccount.roleGridCount', {
            selected: selectedInList,
            total: model.roles.length,
          })}
        </span>
      </div>
      {visibleRoles.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t('system.userAccount.roleGridEmpty')}
        />
      ) : (
        cardGrid
      )}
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
