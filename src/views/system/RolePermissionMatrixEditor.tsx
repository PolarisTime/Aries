import {
  CloseOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  Popconfirm,
  Skeleton,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { TFunction } from 'i18next'
import { Fragment, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Permission } from '@/shared/schemas'
import {
  getDomainDefinition,
  PERMISSION_DOMAINS,
  type PermissionDomain,
  resolveDomain,
} from '@/views/system/permission-domains'
import {
  getActionLabel,
  getPermissionLabel,
  getResourceLabel,
  groupPermissionsByResource,
  isGroupFullySelected,
  isGroupPartiallySelected,
  isWildcardPermission,
  togglePermissionSelection,
} from '@/views/system/role-permission-utils'

/** 矩阵常显的 4 个常用动作（其余动作收进「更多」）。顺序即列顺序。 */
const COMMON_ACTIONS = ['read', 'create', 'update', 'delete'] as const
const COMMON_ACTION_SET: ReadonlySet<string> = new Set(COMMON_ACTIONS)

/**
 * 矩阵内所有 checkbox 的公共类名。
 *
 * <p>`src/styles/touch-targets.css` 的全局热区补丁只作用于 `button` / `[role=button]` /
 * `.ant-btn`，**不覆盖 checkbox**。antd 默认勾选框视觉尺寸仅 16×16，直接放进矩阵会让
 * 命中区低于 WCAG 2.2 SC 2.5.8 要求的 24×24。</p>
 *
 * <p>改造前这里是一段内联 `style={{ minWidth: 24, ... }}`；本轮把「零内联样式」定为红线，
 * 热区改由 `user-role-page.css` 的 `.perm-matrix-checkbox.ant-checkbox-wrapper` 承担
 * （视觉尺寸仍 16×16，只放大可点区域），因此组件里不再出现任何 `style={{ ... }}`。</p>
 */
const CHECKBOX_CLASS = 'perm-matrix-checkbox'

/** 资源级通配动作：权限码形如 `资源:*`，语义是「该资源全部动作」。 */
const RESOURCE_WILDCARD_ACTION = '*'

/**
 * 本组件专属的结构性文案（无法复用 `system.role.*` 现有 key 的那几条）。
 *
 * <p><b>为什么不直接写进 locales</b>：本次改动的写作用域不含 `src/locales/`（由他人并发维护），
 * 擅自新增 key 会与其改动冲突。这里沿用 `permission-domains.ts` 已确立的
 * 「`zh` / `en` + 按语言取用」写法，待 locales 收口后整体迁移即可
 * （只需改本常量的取值来源，不动任何调用点）。</p>
 */
const STRUCTURAL_TEXT = {
  domainNavAria: { zh: '业务域导航', en: 'Business domain navigation' },
  onlySelected: { zh: '只看已选', en: 'Only selected' },
  /** 行首资源级全选可访问名的后缀：「销售订单 全部权限」。 */
  allPermissionsSuffix: { zh: '全部权限', en: 'all permissions' },
  /** 通配（`资源:*`）的可见标签。 */
  wildcardAllActions: { zh: '全部动作 *', en: 'All actions *' },
  clearConfirmTitle: { zh: '清空全部权限？', en: 'Clear all permissions?' },
  clearConfirmContent: {
    zh: '将取消当前角色的所有权限勾选。确定继续？',
    en: 'This will uncheck every permission of the role. Continue?',
  },
  removeAriaPrefix: { zh: '移除', en: 'Remove' },
} as const

type StructuralKey = keyof typeof STRUCTURAL_TEXT

function isZh(language: string) {
  return language.toLowerCase().startsWith('zh')
}

/** 按当前界面语言取结构性文案。 */
function structural(key: StructuralKey, language: string) {
  const entry = STRUCTURAL_TEXT[key]
  return isZh(language) ? entry.zh : entry.en
}

/** 单个资源的权限切分结果（矩阵一行的数据）。 */
interface RowPartition {
  /** 常显列的权限（read / create / update / delete，且非字段级）。 */
  readonly common: ReadonlyMap<string, Permission>
  /** 其余动作（非字段级），收进「更多」。 */
  readonly extras: readonly Permission[]
  /** 字段级权限（`资源:动作:字段`），作为该资源的独立子项。 */
  readonly fields: readonly Permission[]
  /** `资源:*` 通配项。 */
  readonly wildcards: readonly Permission[]
}

function partitionRow(actions: readonly Permission[]): RowPartition {
  const plain: Permission[] = []
  const fields: Permission[] = []
  const wildcards: Permission[] = []
  for (const permission of actions) {
    if (permission.field) {
      fields.push(permission)
    } else if (
      permission.action === RESOURCE_WILDCARD_ACTION ||
      isWildcardPermission(permission.code)
    ) {
      wildcards.push(permission)
    } else {
      plain.push(permission)
    }
  }
  // 先建一次 action → permission 的索引，避免在 COMMON_ACTIONS 循环里反复 find
  // （react-doctor 的 js-index-maps：循环内 find 是 O(动作数 × 权限数)）。
  const plainByAction = new Map<string, Permission>()
  for (const permission of plain) {
    // 同一 action 理论上只出现一次；若数据异常取首个，与原先 find 的行为一致。
    if (!plainByAction.has(permission.action)) {
      plainByAction.set(permission.action, permission)
    }
  }
  const common = new Map<string, Permission>()
  for (const action of COMMON_ACTIONS) {
    const found = plainByAction.get(action)
    if (found) common.set(action, found)
  }
  const extras = plain.filter(
    (permission) => !COMMON_ACTION_SET.has(permission.action),
  )
  return { common, extras, fields, wildcards }
}

/**
 * 左栏：业务域导航。
 *
 * <p>独立成组件而不是留在编辑器里，是因为编辑器本体已经很长（三栏 + 矩阵表 + 明细行），
 * 一个大函数里同时读左中右三块，改任何一栏都要在几百行里定位。</p>
 *
 * <p>视觉上这一栏现在有独立底色（`--ant-color-fill-quaternary`）与右侧 1px 竖线
 * （`.perm-matrix-nav`），不再是与中栏只隔 16px 空白的「裸列」。</p>
 */
function DomainNavPanel({
  language,
  navCollapsed,
  onToggleCollapsed,
  activeDomain,
  onSelectDomain,
  domainStats,
  t,
}: {
  language: string
  navCollapsed: boolean
  onToggleCollapsed: () => void
  activeDomain: PermissionDomain
  onSelectDomain: (domain: PermissionDomain) => void
  domainStats: ReadonlyMap<
    PermissionDomain,
    { total: number; selected: number }
  >
  t: TFunction
}) {
  return (
    <nav
      aria-label={structural('domainNavAria', language)}
      className="perm-matrix-nav"
    >
      <div className="perm-matrix-nav__head">
        <span className="perm-matrix-nav__head-title">
          {t('system.role.matrixNavTitle')}
        </span>
        {/*
          图标按钮 + aria-label：折叠后左栏只剩 48px，放不下「Collapse」这样的文字按钮，
          文字会被挤成多行、标题也被迫折行。可见文案收敛为图标，可访问名仍完整。
        */}
        <Tooltip
          title={navCollapsed ? t('common.expand') : t('common.collapse')}
        >
          <Button
            size="small"
            type="text"
            aria-expanded={!navCollapsed}
            aria-controls="role-permission-domain-list"
            aria-label={
              navCollapsed ? t('common.expand') : t('common.collapse')
            }
            icon={navCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            onClick={onToggleCollapsed}
          />
        </Tooltip>
      </div>
      {navCollapsed ? null : (
        /*
          用 `div` 承载而不是 `ul/li`：原生列表的 `list-style` 与 40px 起始内边距
          只能靠内联样式（或新增 CSS 类）清掉，而本轮红线是「组件零内联样式」。
          导航语义由内部 8 个原生 `<button aria-pressed>` 提供，读屏仍是「一组可按下按钮」。
        */
        <div id="role-permission-domain-list" className="perm-matrix-nav__list">
          {PERMISSION_DOMAINS.map((domain) => {
            const definition = getDomainDefinition(domain)
            const label = isZh(language)
              ? definition.labelZh
              : definition.labelEn
            const stats = domainStats.get(domain) ?? { total: 0, selected: 0 }
            const active = domain === activeDomain
            return (
              <button
                key={domain}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectDomain(domain)}
                className={`perm-matrix-domain${active ? ' is-active' : ''}`}
              >
                <span className="perm-matrix-domain__label">{label}</span>
                <span className="perm-matrix-domain__count">
                  {stats.selected}/{stats.total}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </nav>
  )
}

/**
 * 右栏：已选权限汇总（按业务域 → 资源分组，可逐项移除）。
 *
 * <p><b>通配角色（`wildcard: true`，即 `selected = ['*']`）走专属分支</b>，不再遍历
 * `summaryByDomain`：`*` 不在权限目录里，旧实现于是出现「头部已选 1 项 + `Empty 暂无数据`」
 * 的自相矛盾。现在头部计数改为「全部 (*)」，内容区直接渲染
 * `.perm-matrix-wildcard-card` 状态卡（盾牌图标 + 标题 + 说明）。</p>
 */
function SelectedSummaryPanel({
  language,
  locked,
  wildcard,
  selectedCount,
  summaryByDomain,
  onRemove,
  t,
}: {
  language: string
  locked: boolean
  wildcard: boolean
  selectedCount: number
  summaryByDomain: ReadonlyArray<{
    domain: PermissionDomain
    entries: ReadonlyArray<{ resource: string; permissions: Permission[] }>
  }>
  onRemove: (code: string) => void
  t: TFunction
}) {
  return (
    <aside
      aria-label={t('system.role.matrixSummaryTitle')}
      className="perm-matrix-summary"
    >
      <div className="perm-matrix-summary__head">
        <span className="perm-matrix-summary__title">
          {t('system.role.matrixSummaryTitle')}
        </span>
        <span className="perm-matrix-summary__count">
          {wildcard ? (
            <Tag color="blue">{t('system.role.permissionTotalAll')}</Tag>
          ) : (
            t('system.role.permissionSelectedCount', { count: selectedCount })
          )}
        </span>
      </div>
      <div className="perm-matrix-summary__body">
        {wildcard ? (
          <div className="perm-matrix-wildcard-card">
            <div className="perm-matrix-wildcard-card__title">
              <SafetyCertificateOutlined aria-hidden />
              {t('system.role.wildcardCardTitle')}
            </div>
            <div className="perm-matrix-wildcard-card__desc">
              {t('system.role.wildcardNotice')}
            </div>
          </div>
        ) : summaryByDomain.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={t('common.noData')}
          />
        ) : (
          summaryByDomain.map(({ domain, entries }) => {
            const definition = getDomainDefinition(domain)
            const domainLabel = isZh(language)
              ? definition.labelZh
              : definition.labelEn
            return (
              <Fragment key={domain}>
                {entries.map((entry) => {
                  const resourceLabel = getResourceLabel(entry.resource, t)
                  return (
                    <div
                      key={entry.resource}
                      className="perm-matrix-summary__domain"
                    >
                      <span className="perm-matrix-summary__domain-name">
                        {`${domainLabel} · ${resourceLabel}`}
                      </span>
                      <div className="perm-matrix-summary__chips">
                        {entry.permissions.map((permission) => {
                          const permissionLabel = getPermissionLabel(
                            permission,
                            t,
                          )
                          return (
                            <span
                              key={permission.code}
                              className="perm-matrix-summary__chip"
                            >
                              <Tag>{permissionLabel}</Tag>
                              <Button
                                size="small"
                                type="text"
                                disabled={locked}
                                icon={<CloseOutlined />}
                                aria-label={`${structural('removeAriaPrefix', language)} ${resourceLabel} ${permissionLabel}`}
                                onClick={() => onRemove(permission.code)}
                              />
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </Fragment>
            )
          })
        )}
      </div>
    </aside>
  )
}

/**
 * 中栏：工具条（搜索 / 只看已选 / 全选 / 清空）+ 矩阵表格。
 *
 * <p>表格数据行另由 {@link PermissionMatrixRows} 渲染；这里只负责「谁来筛、怎么批量操作」。</p>
 */
function PermissionMatrixPanel({
  language,
  wildcard,
  keyword,
  onKeywordChange,
  onlySelected,
  onToggleOnlySelected,
  onSelectAll,
  onClearAll,
  visibleGroups,
  selectedSet,
  expandedResources,
  onToggleAction,
  onSetGroupSelection,
  onToggleExpanded,
  locked,
  t,
}: {
  language: string
  wildcard: boolean
  keyword: string
  onKeywordChange: (value: string) => void
  onlySelected: boolean
  onToggleOnlySelected: (checked: boolean) => void
  onSelectAll: () => void
  onClearAll: () => void
  visibleGroups: ReadonlyArray<{ resource: string; actions: Permission[] }>
  selectedSet: ReadonlySet<string>
  expandedResources: ReadonlySet<string>
  onToggleAction: (code: string, checked: boolean) => void
  onSetGroupSelection: (
    actions: readonly Permission[],
    checked: boolean,
  ) => void
  onToggleExpanded: (resource: string) => void
  locked: boolean
  t: TFunction
}) {
  // 表头文案由动作码派生，只在渲染用得到，因此放在组件内而不是从调用方传进来。
  const actionColumnLabels = COMMON_ACTIONS.map((action) => ({
    action,
    label: getActionLabel(action, t),
  }))

  return (
    <section
      aria-label={t('system.role.permissions')}
      className="perm-matrix-main"
    >
      <div className="perm-matrix-toolbar">
        {/*
          `aria-label` 与 `placeholder` 走同一个 key：读屏名称与可见提示必须一致，
          且既有契约测试按 `aria-label` 定位该输入框。
        */}
        <Input
          allowClear
          prefix={<SearchOutlined />}
          className="perm-matrix-toolbar__search"
          aria-label={t('system.role.permissionSearchPlaceholder')}
          placeholder={t('system.role.permissionSearchPlaceholder')}
          value={keyword}
          onChange={(event) => onKeywordChange(event.target.value)}
        />
        <Checkbox
          className={CHECKBOX_CLASS}
          checked={onlySelected}
          onChange={(event) => onToggleOnlySelected(event.target.checked)}
        >
          {structural('onlySelected', language)}
        </Checkbox>
        <span className="perm-matrix-toolbar__spacer" aria-hidden />
        {/*
          通配角色的已选计数必须与右栏内容一致：右栏显示「全部 (*)」状态卡时，
          这里若还硬报 `已选 1 项权限`（`selected = ['*']` 的真实长度）就是自相矛盾。
        */}
        <span className="perm-matrix-toolbar__summary">
          {wildcard
            ? t('system.role.permissionTotalAll')
            : t('system.role.permissionSelectedCount', {
                count: selectedSet.size,
              })}
        </span>
        <Popconfirm
          title={t('system.role.selectAllConfirmTitle')}
          description={t('system.role.selectAllConfirmContent')}
          okText={t('common.confirm')}
          cancelText={t('common.cancel')}
          onConfirm={onSelectAll}
        >
          <Button size="small" disabled={locked}>
            {t('system.role.selectAll')}
          </Button>
        </Popconfirm>
        <Popconfirm
          title={structural('clearConfirmTitle', language)}
          description={structural('clearConfirmContent', language)}
          okText={t('common.confirm')}
          cancelText={t('common.cancel')}
          okButtonProps={{ danger: true }}
          onConfirm={onClearAll}
        >
          <Button size="small" danger disabled={locked}>
            {t('system.role.clearAll')}
          </Button>
        </Popconfirm>
      </div>

      {/*
        通配说明：改造前是一行裸露的橙色 `<Typography.Text type="warning">`，
        现在用规范 `Alert` 承载，样式落在 `.perm-matrix-wildcard-alert`。
      */}
      {wildcard ? (
        <Alert
          type="warning"
          showIcon
          className="perm-matrix-wildcard-alert"
          title={t('system.role.wildcardNotice')}
        />
      ) : null}

      {visibleGroups.length === 0 ? (
        <Empty description={t('common.noData')} />
      ) : (
        <div className="perm-matrix-scroll">
          <table className="perm-matrix-table">
            <thead>
              <tr>
                <th scope="col" className="perm-matrix-table__resource-head">
                  {t('system.role.matrixResourceHead')}
                </th>
                {actionColumnLabels.map(({ action, label }) => (
                  <th key={action} scope="col">
                    {label}
                  </th>
                ))}
                <th scope="col">{t('common.more')}</th>
              </tr>
            </thead>
            <tbody>
              <PermissionMatrixRows
                visibleGroups={visibleGroups}
                selectedSet={selectedSet}
                expandedResources={expandedResources}
                onToggleAction={onToggleAction}
                onSetGroupSelection={onSetGroupSelection}
                onToggleExpanded={onToggleExpanded}
                locked={locked}
                language={language}
                t={t}
              />
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/**
 * 矩阵的数据行。
 *
 * <p>单独成组件是因为行内要处理「4 个常用动作列 + 更多展开」这套分支，约 200 行；
 * 留在编辑器主体里会让主函数同时承担状态编排和行渲染两件事。</p>
 *
 * <p>行首资源名用 `<th scope="row">`：无障碍上它确实是该行的行表头，读屏按
 * 「行表头 + 列标题」播报时能念出「销售订单 查看」。视觉样式由
 * `.perm-matrix-table tbody th` 承担（与 `td` 同一套内边距 / 1px 行分隔 / hover / 选中高亮）。</p>
 */
function PermissionMatrixRows({
  visibleGroups,
  selectedSet,
  expandedResources,
  onToggleAction,
  onSetGroupSelection,
  onToggleExpanded,
  locked,
  language,
  t,
}: {
  visibleGroups: ReadonlyArray<{ resource: string; actions: Permission[] }>
  selectedSet: ReadonlySet<string>
  expandedResources: ReadonlySet<string>
  onToggleAction: (code: string, checked: boolean) => void
  onSetGroupSelection: (
    actions: readonly Permission[],
    checked: boolean,
  ) => void
  onToggleExpanded: (resource: string) => void
  locked: boolean
  language: string
  t: TFunction
}) {
  return (
    <>
      {visibleGroups.map((group) => {
        const resourceLabel = getResourceLabel(group.resource, t)
        const allSelected = isGroupFullySelected(group, selectedSet)
        const partial = isGroupPartiallySelected(group, selectedSet)
        const selectedCount = group.actions.filter((permission) =>
          selectedSet.has(permission.code),
        ).length
        const { common, extras, fields, wildcards } = partitionRow(
          group.actions,
        )
        const detailCount = extras.length + fields.length + wildcards.length
        const detailId = `role-permission-detail-${group.resource}`
        const expanded = expandedResources.has(group.resource)
        return (
          <Fragment key={group.resource}>
            <tr className={allSelected ? 'is-selected' : undefined}>
              <th scope="row" className="perm-matrix-table__resource">
                <span className="perm-matrix-resource">
                  <Checkbox
                    className={CHECKBOX_CLASS}
                    checked={allSelected}
                    indeterminate={partial}
                    disabled={locked}
                    onChange={(event) =>
                      onSetGroupSelection(group.actions, event.target.checked)
                    }
                  >
                    <span className="aries-sr-only">
                      {`${resourceLabel} ${structural('allPermissionsSuffix', language)}`}
                    </span>
                  </Checkbox>
                  <span className="perm-matrix-resource__name">
                    {resourceLabel}
                  </span>
                  {allSelected ? (
                    <Tooltip title={structural('wildcardAllActions', language)}>
                      <Tag color="blue">*</Tag>
                    </Tooltip>
                  ) : null}
                  <span className="perm-matrix-resource__count">
                    {selectedCount}/{group.actions.length}
                  </span>
                </span>
              </th>
              {COMMON_ACTIONS.map((action) => {
                const permission = common.get(action)
                return (
                  <td key={action}>
                    {permission ? (
                      <Checkbox
                        className={CHECKBOX_CLASS}
                        checked={selectedSet.has(permission.code)}
                        disabled={locked}
                        onChange={(event) =>
                          onToggleAction(permission.code, event.target.checked)
                        }
                      >
                        <span className="aries-sr-only">
                          {`${resourceLabel} ${getActionLabel(action, t)}`}
                        </span>
                      </Checkbox>
                    ) : (
                      // 「—」用 antd 自己的次要色，而不是内联 `color`
                      <Typography.Text type="secondary">—</Typography.Text>
                    )}
                  </td>
                )
              })}
              <td>
                {detailCount > 0 ? (
                  <Button
                    size="small"
                    type="link"
                    aria-expanded={expanded}
                    aria-controls={detailId}
                    onClick={() => onToggleExpanded(group.resource)}
                  >
                    {t('common.more')} ({detailCount})
                  </Button>
                ) : null}
              </td>
            </tr>
            {expanded && detailCount > 0 ? (
              <tr className="perm-matrix-more-row">
                <td colSpan={1 + COMMON_ACTIONS.length + 1}>
                  <div id={detailId} className="perm-matrix-more-grid">
                    {wildcards.map((permission) => (
                      <Checkbox
                        className={CHECKBOX_CLASS}
                        key={permission.code}
                        checked={selectedSet.has(permission.code)}
                        disabled={locked}
                        onChange={(event) =>
                          onToggleAction(permission.code, event.target.checked)
                        }
                      >
                        <span className="aries-sr-only">
                          {`${resourceLabel} ${structural('wildcardAllActions', language)}`}
                        </span>
                        <Tag color="blue">
                          {structural('wildcardAllActions', language)}
                        </Tag>
                      </Checkbox>
                    ))}
                    {extras.map((permission) => (
                      <Checkbox
                        className={CHECKBOX_CLASS}
                        key={permission.code}
                        checked={selectedSet.has(permission.code)}
                        disabled={locked}
                        onChange={(event) =>
                          onToggleAction(permission.code, event.target.checked)
                        }
                      >
                        <span className="aries-sr-only">{resourceLabel}</span>
                        {getActionLabel(permission.action, t)}
                      </Checkbox>
                    ))}
                    {fields.map((permission) => (
                      <Checkbox
                        className={CHECKBOX_CLASS}
                        key={permission.code}
                        checked={selectedSet.has(permission.code)}
                        disabled={locked}
                        onChange={(event) =>
                          onToggleAction(permission.code, event.target.checked)
                        }
                      >
                        <span className="aries-sr-only">{resourceLabel}</span>
                        <Tag color="purple">
                          {getPermissionLabel(permission, t)}
                        </Tag>
                      </Checkbox>
                    ))}
                  </div>
                </td>
              </tr>
            ) : null}
          </Fragment>
        )
      })}
    </>
  )
}

export interface RolePermissionMatrixEditorProps {
  /**
   * 权限目录（`listPermissions()` 的结果）。由调用方加载后传入：
   * 本组件保持纯展示/交互，不自行发起请求，便于在沉浸页里复用同一份缓存。
   */
  readonly permissions: readonly Permission[]
  /** 受控的已选权限码。 */
  readonly selected: readonly string[]
  /** 已选变化回调；入参为完整的新选中集合（而非增量）。 */
  readonly onChange: (next: string[]) => void
  /** 只读（内置角色等）。 */
  readonly disabled?: boolean
  /** 角色持有全局通配 `*`：权限不可单独勾选，仅提示。 */
  readonly wildcard?: boolean
  /** 权限目录加载中。 */
  readonly loading?: boolean
}

/**
 * 角色权限编辑器：**业务域 × 资源 × 动作** 三栏矩阵。
 *
 * <p><b>为什么重做</b>：旧选择器把 53 个资源按英文字典序平铺成一列折叠面板 ——
 * 「附件清单导出」排第一、「销售订单」埋在中间；每行只有 `0/5` 计数，看不出具体
 * 勾了 read 还是 delete；52 组要滚很久。用户反馈「太简陋」即指此。</p>
 *
 * <p><b>三栏各回答一个问题</b>：</p>
 * <ul>
 *   <li>左栏「我在哪个业务域」——8 个业务域导航，带「已选/总数」，点选即缩小范围；</li>
 *   <li>中栏「这个资源能做什么」——资源 × 动作矩阵，4 个常用动作常显为列，
 *       其余动作与字段级权限收进该行「更多」，勾选状态一眼可见；</li>
 *   <li>右栏「我到底给了什么」——已选权限按业务域分组汇总，可逐项移除。</li>
 * </ul>
 *
 * <p><b>视觉骨架（样式全部在 `user-role-page.css`，本文件零内联样式）</b>：
 * `.perm-matrix-shell` 是一个 200px / minmax(0,1fr) / 280px 的三列 grid 框体，
 * 左 nav 与右 aside 各有独立底色与 1px 竖线，中栏是
 * `.perm-matrix-toolbar` + `.perm-matrix-scroll > table.perm-matrix-table`
 * （浅灰吸顶表头 + 行 1px 分隔 + hover + 选中行高亮）。</p>
 *
 * <p><b>自由组合全部保留</b>：单权限勾选、资源级全选/反选、全局全选（带确认）、
 * 清空（带确认）、搜索、只看已选、字段级权限独立成项、`资源:*` 通配的视觉表达。</p>
 *
 * <p><b>无障碍</b>：矩阵用真实 `table` + `th[scope]` 表达「行=资源、列=动作」；
 * 每个 checkbox 都带「资源 + 动作」的可访问名（如「销售订单 新增」），
 * 用 `aries-sr-only` 提供读屏文本而视觉上保持矩阵紧凑；业务域导航是一组可聚焦
 * `<button aria-pressed>`（不用裸 div，故不需要 tablist/tab 的 roving tabindex）；
 * 「更多」按钮带 `aria-expanded`/`aria-controls`；命中区由 `.perm-matrix-checkbox`
 * 保证 ≥24×24。</p>
 */
export function RolePermissionMatrixEditor({
  permissions,
  selected,
  onChange,
  disabled = false,
  wildcard = false,
  loading = false,
}: RolePermissionMatrixEditorProps) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language ?? 'zh-CN'
  const locked = disabled || wildcard

  const selectedSet = useMemo(() => new Set(selected), [selected])

  const [activeDomain, setActiveDomain] = useState<PermissionDomain>(
    PERMISSION_DOMAINS[0],
  )
  const [keyword, setKeyword] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)
  const [expandedResources, setExpandedResources] = useState<
    ReadonlySet<string>
  >(() => new Set<string>())
  const [navCollapsed, setNavCollapsed] = useState(false)

  const groups = useMemo(
    () => groupPermissionsByResource([...permissions]),
    [permissions],
  )

  const normalizedKeyword = keyword.trim().toLowerCase()

  /** 每个业务域的「已选/总数」，左栏徽标用。 */
  const domainStats = useMemo(() => {
    const stats = new Map<
      PermissionDomain,
      { total: number; selected: number }
    >()
    for (const domain of PERMISSION_DOMAINS) {
      stats.set(domain, { total: 0, selected: 0 })
    }
    for (const group of groups) {
      const bucket = stats.get(resolveDomain(group.resource))
      if (!bucket) continue
      bucket.total += group.actions.length
      for (const permission of group.actions) {
        if (selectedSet.has(permission.code)) bucket.selected += 1
      }
    }
    return stats
  }, [groups, selectedSet])

  /**
   * 当前可见的资源行：业务域 → 关键字 → 只看已选，三道过滤依次收敛。
   *
   * <p>关键字命中口径与旧选择器一致（资源码/资源中文名/权限码/权限中文名），
   * 但这里**按行过滤**而不是按权限项裁剪：矩阵的列是固定动作，裁剪单项会让
   * 同一资源在筛选前后的列对齐关系变化，反而更难读。</p>
   */
  const visibleGroups = useMemo(() => {
    return groups.filter((group) => {
      /*
       * 有关键字时跨业务域搜索：否则用户在「销售」域里搜「商品资料」会得到空结果，
       * 误以为该资源不存在。业务域导航只在无关键字时作为范围过滤器。
       */
      if (
        !normalizedKeyword &&
        resolveDomain(group.resource) !== activeDomain
      ) {
        return false
      }
      if (onlySelected) {
        const hasSelected = group.actions.some((permission) =>
          selectedSet.has(permission.code),
        )
        if (!hasSelected) return false
      }
      if (!normalizedKeyword) return true
      const resourceLabel = getResourceLabel(group.resource, t).toLowerCase()
      if (
        group.resource.toLowerCase().includes(normalizedKeyword) ||
        resourceLabel.includes(normalizedKeyword)
      ) {
        return true
      }
      return group.actions.some((permission) => {
        if (permission.code.toLowerCase().includes(normalizedKeyword)) {
          return true
        }
        return getPermissionLabel(permission, t)
          .toLowerCase()
          .includes(normalizedKeyword)
      })
    })
  }, [groups, activeDomain, onlySelected, normalizedKeyword, selectedSet, t])

  /** 右栏汇总：已选权限按业务域 → 资源分组。 */
  const summaryByDomain = useMemo(() => {
    const byDomain = new Map<
      PermissionDomain,
      Array<{ resource: string; permissions: Permission[] }>
    >()
    for (const group of groups) {
      const picked = group.actions.filter((permission) =>
        selectedSet.has(permission.code),
      )
      if (picked.length === 0) continue
      const domain = resolveDomain(group.resource)
      const list = byDomain.get(domain)
      const entry = { resource: group.resource, permissions: picked }
      if (list) {
        list.push(entry)
      } else {
        byDomain.set(domain, [entry])
      }
    }
    return PERMISSION_DOMAINS.flatMap((domain) => {
      const entries = byDomain.get(domain)
      return entries ? [{ domain, entries }] : []
    })
  }, [groups, selectedSet])

  const commit = (next: Set<string>) => {
    onChange([...next])
  }

  const toggleOne = (code: string, checked: boolean) => {
    commit(togglePermissionSelection(selectedSet, code, checked))
  }

  const setGroupSelection = (
    actions: readonly Permission[],
    checked: boolean,
  ) => {
    const next = new Set(selectedSet)
    for (const permission of actions) {
      if (checked) next.add(permission.code)
      else next.delete(permission.code)
    }
    commit(next)
  }

  const handleSelectAll = () => {
    const next = new Set(selectedSet)
    for (const group of groups) {
      for (const permission of group.actions) next.add(permission.code)
    }
    commit(next)
  }

  const handleClearAll = () => {
    commit(new Set())
  }

  const toggleExpanded = (resource: string) => {
    setExpandedResources((previous) => {
      const next = new Set(previous)
      if (next.has(resource)) next.delete(resource)
      else next.add(resource)
      return next
    })
  }

  if (loading) {
    return <Skeleton active paragraph={{ rows: 8 }} />
  }

  if (permissions.length === 0) {
    // 目录为空是「没有可配置的权限」，不是加载失败（失败由调用方的 loading/error 态处理），
    // 因此这里用中性空状态，避免把两种语义混成一句会误导排查的提示。
    return <Empty description={t('common.noData')} />
  }

  return (
    <div
      className={`perm-matrix-shell${navCollapsed ? ' perm-matrix-shell--nav-collapsed' : ''}`}
    >
      <DomainNavPanel
        language={language}
        navCollapsed={navCollapsed}
        onToggleCollapsed={() => setNavCollapsed((previous) => !previous)}
        activeDomain={activeDomain}
        onSelectDomain={setActiveDomain}
        domainStats={domainStats}
        t={t}
      />
      <PermissionMatrixPanel
        language={language}
        wildcard={wildcard}
        keyword={keyword}
        onKeywordChange={setKeyword}
        onlySelected={onlySelected}
        onToggleOnlySelected={setOnlySelected}
        onSelectAll={handleSelectAll}
        onClearAll={handleClearAll}
        visibleGroups={visibleGroups}
        selectedSet={selectedSet}
        expandedResources={expandedResources}
        onToggleAction={toggleOne}
        onSetGroupSelection={setGroupSelection}
        onToggleExpanded={toggleExpanded}
        locked={locked}
        t={t}
      />
      <SelectedSummaryPanel
        language={language}
        locked={locked}
        wildcard={wildcard}
        selectedCount={selectedSet.size}
        summaryByDomain={summaryByDomain}
        onRemove={(code) => toggleOne(code, false)}
        t={t}
      />
    </div>
  )
}
