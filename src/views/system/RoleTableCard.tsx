import {
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import type { MenuProps, TableColumnsType } from 'antd'
import {
  Button,
  Dropdown,
  Empty,
  Input,
  Segmented,
  Space,
  Table,
  Tag,
  Tooltip,
} from 'antd'
import { useTranslation } from 'react-i18next'
import { StatusTag } from '@/components/StatusTag'
import { STATUS } from '@/constants/status-constants'
import { useHasPermission } from '@/hooks/usePermission'
import type { RoleResponse } from '@/shared/schemas'
import {
  canDeleteRole,
  resolveRolePermissionCount,
} from '@/views/system/role-permission-utils'

interface Props {
  roles: RoleResponse[]
  loading: boolean
  refreshing: boolean
  keywordInput: string
  status?: string
  page: number
  pageSize: number
  total: number
  /** 正在做启用/停用/删除的角色 id：只有该行显示行级 loading。 */
  mutatingId: string | null
  onKeywordInputChange: (value: string) => void
  onKeywordSearch: (value: string) => void
  onStatusChange: (value: string | undefined) => void
  onPageChange: (page: number, pageSize: number) => void
  onRefresh: () => void
  onCreate: () => void
  onEdit: (role: RoleResponse) => void
  onClone: (role: RoleResponse) => void
  onPermissions: (role: RoleResponse) => void
  onToggleStatus: (role: RoleResponse) => void
  onDelete: (role: RoleResponse) => void
}

/** `Segmented` 的「全部」档：不是后端枚举值，只在本组件内表达「不限状态」。 */
const STATUS_SEGMENT_ALL = 'all'

/**
 * 角色列表卡片：与用户账号页**完全同构**的骨架 B 圆角白底单面板。
 *
 * <p>两页保持同构是刻意设计：管理员在「用户账号」与「角色管理」之间来回切换时，
 * 搜索框、状态分段、刷新与主按钮的位置一模一样，不需要重新建立空间记忆。</p>
 *
 * <p>针对性修复（对照改造前截图）：</p>
 * <ol>
 *   <li><b>权限数误导</b>：超级管理员（`SUPER_ADMIN`，权限落库为通配 `*`）的
 *       `permissionCount` 是 1，原来直接渲染数字 1；现在走
 *       {@link resolveRolePermissionCount}，通配角色显示「全部 (*)」并加说明 tooltip；</li>
 *   <li><b>首列无层次</b>：原来 `code` 与「内置」标签挤在一行纯文字里，现在加一枚
 *       28×28 的角色类型徽标（内置=主色底盾牌 / 自定义=灰底团队图标）；</li>
 *   <li><b>描述列拉跨</b>：原描述列没有宽度、吃掉了全部剩余空间，中间被撑出约 600px 空白；
 *       现在给每列固定宽度 + `ellipsis`，剩余空间按比例摊到各列，不再单列吞掉；</li>
 *   <li><b>分页悬空</b>：`.user-role-table-panel` 让分页锚定卡底。</li>
 * </ol>
 *
 * <p>行内操作收敛为「配置权限 · 编辑 · 更多 ▾」：配置权限是最高频动作（配角色主要就是配权限），
 * 克隆/启用停用/删除都是低频，收进「更多」后操作列从 5 个异形按钮降到 3 个干净文字链接。</p>
 */
export function RoleTableCard({
  roles,
  loading,
  refreshing,
  keywordInput,
  status,
  page,
  pageSize,
  total,
  mutatingId,
  onKeywordInputChange,
  onKeywordSearch,
  onStatusChange,
  onPageChange,
  onRefresh,
  onCreate,
  onEdit,
  onClone,
  onPermissions,
  onToggleStatus,
  onDelete,
}: Props) {
  const { t } = useTranslation()
  const canWrite = useHasPermission('roles:write')

  const statusMap = {
    [STATUS.NORMAL]: { color: 'green', label: t('system.role.statusNormal') },
    [STATUS.DISABLED]: {
      color: 'default',
      label: t('system.role.statusDisabled'),
    },
  }

  /*
   * 概览细带的统计口径与用户账号页一致（**诚实优先**）：接口只回当前页 + 总数，
   * 仅在「未按状态筛选 + 当前页已含全部数据」时给精确的内置/自定义拆分，
   * 否则退化成「当前展示 N 条」。
   */
  const statusUnfiltered = !status
  const allRowsVisible = roles.length >= total
  const showBreakdown = statusUnfiltered && allRowsVisible && total > 0
  const builtinCount = roles.filter((role) => role.builtin).length
  const customCount = roles.length - builtinCount

  /**
   * 内置角色禁用项的说明。
   *
   * <p>菜单项被 `disabled` 后点不动，用户只会以为「坏了」；把原因挂在 label 上的
   * Tooltip 里，鼠标停在灰掉的项上就能看到「内置角色不可删除」。</p>
   */
  const builtinHint = (label: string, unauthorized: boolean) =>
    unauthorized ? (
      <Tooltip title={t('system.role.builtinHint')}>
        <span>{label}</span>
      </Tooltip>
    ) : (
      label
    )

  /** 「更多 ▾」菜单：克隆 / 启用·停用 / 删除。 */
  const buildMoreMenu = (record: RoleResponse): MenuProps => {
    const busy = mutatingId === record.id
    const items: MenuProps['items'] = [
      {
        key: 'clone',
        icon: <CopyOutlined />,
        label: t('system.role.cloneRole'),
        disabled: busy,
      },
      {
        key: 'toggle-status',
        label: builtinHint(
          record.status === STATUS.NORMAL
            ? t('system.role.disable')
            : t('system.role.enable'),
          record.builtin,
        ),
        disabled: busy || record.builtin,
      },
      { type: 'divider' },
      {
        key: 'delete',
        danger: true,
        icon: <DeleteOutlined />,
        label: builtinHint(t('common.delete'), record.builtin),
        disabled: busy || !canDeleteRole(record),
      },
    ]
    return {
      items,
      onClick: ({ key, domEvent }) => {
        domEvent.stopPropagation()
        if (key === 'clone') onClone(record)
        else if (key === 'toggle-status') onToggleStatus(record)
        else if (key === 'delete') onDelete(record)
      },
    }
  }

  const columns: TableColumnsType<RoleResponse> = [
    {
      /*
       * 角色身份列：类型徽标 + 名称（主行）+ 编码与「内置」（副行）。
       *
       * <p>改造后这里从「编码」「名称」两列合并成一列：两列各自固定 220/160px，
       * 在 1280px 屏幕（含侧边栏）会直接把表格顶出横向滚动条，而编码本身并不需要
       * 独立成列才有意义 —— 它是角色的稳定标识，和头像/名称放在一起正好。</p>
       */
      title: t('system.role.name'),
      key: 'identity',
      width: 240,
      render: (_value, record) => (
        <div className="user-role-identity">
          <span
            aria-hidden
            className={
              record.builtin
                ? 'user-role-badge user-role-badge--builtin'
                : 'user-role-badge user-role-badge--custom'
            }
          >
            {record.builtin ? <SafetyCertificateOutlined /> : <TeamOutlined />}
          </span>
          <span className="user-role-identity__text">
            <span className="user-role-identity__primary" title={record.name}>
              {record.name}
            </span>
            <span className="user-role-identity__secondary">
              <span title={record.code}>{record.code}</span>
              {record.builtin ? (
                <Tag
                  color="blue"
                  variant="filled"
                  className="user-role-identity__flag"
                  style={{ marginInlineEnd: 0 }}
                >
                  {t('system.role.builtin')}
                </Tag>
              ) : null}
            </span>
          </span>
        </div>
      ),
    },
    {
      title: t('system.role.descriptionLabel'),
      dataIndex: 'description',
      key: 'description',
      width: 280,
      ellipsis: true,
      render: (value: string | null | undefined) => value || '--',
    },
    {
      title: t('system.role.status'),
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (value: string) => (
        <StatusTag status={value} statusMap={statusMap} />
      ),
    },
    {
      title: t('system.role.permissionCount'),
      dataIndex: 'permissionCount',
      key: 'permissionCount',
      width: 110,
      align: 'right',
      className: 'tabular-nums',
      render: (value: number, record) => {
        const { wildcard } = resolveRolePermissionCount(record)
        if (wildcard) {
          /*
           * 通配角色的 `permissionCount` 是 1（后端只存了 `*` 这一条）。
           * 直接显示数字 1 会让管理员以为超级管理员只有一项权限 —— 那是信息错误，
           * 不是「显示得不够好看」，因此这里必须换文案。
           */
          return (
            <Tooltip title={t('system.role.wildcardNotice')}>
              <Tag
                color="blue"
                variant="filled"
                className="user-role-count-capsule user-role-count-capsule--wildcard tabular-nums"
                style={{ marginInlineEnd: 0 }}
              >
                {t('system.role.permissionTotalAll')}
              </Tag>
            </Tooltip>
          )
        }
        return (
          <Tag
            variant="filled"
            className="user-role-count-capsule tabular-nums"
            style={{ marginInlineEnd: 0 }}
          >
            {value}
          </Tag>
        )
      },
    },
    {
      title: t('system.role.userCount'),
      dataIndex: 'userCount',
      key: 'userCount',
      width: 90,
      align: 'right',
      className: 'tabular-nums',
      render: (value: number) => (
        <Tag
          variant="filled"
          className="user-role-count-capsule tabular-nums"
          style={{ marginInlineEnd: 0 }}
        >
          {value}
        </Tag>
      ),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 190,
      fixed: 'end',
      render: (_value, record) => {
        if (!canWrite) {
          return '--'
        }
        const busy = mutatingId === record.id
        return (
          <Space size={4} className="user-role-row-actions">
            <Button
              type="link"
              size="small"
              disabled={busy}
              onClick={() => onPermissions(record)}
            >
              {t('system.role.configurePermissions')}
            </Button>
            <Button
              type="link"
              size="small"
              disabled={busy}
              onClick={() => onEdit(record)}
            >
              {t('common.edit')}
            </Button>
            <Dropdown trigger={['click']} menu={buildMoreMenu(record)}>
              {/*
                aria-haspopup 声明这是展开菜单的触发器；aria-label 补上角色名，
                否则表格里多行时读屏只能听到一串一模一样的「更多」。
              */}
              <Button
                type="link"
                size="small"
                aria-haspopup="menu"
                aria-label={`${t('common.more')}: ${record.name}`}
                loading={busy}
              >
                {t('common.more')}
                <DownOutlined />
              </Button>
            </Dropdown>
          </Space>
        )
      },
    },
  ]

  return (
    <div className="surface-panel user-role-table-panel">
      <div className="surface-toolbar">
        <div className="surface-toolbar__main">
          <Input
            id="role-management-search"
            name="role-management-search"
            allowClear
            value={keywordInput}
            className="user-role-toolbar__search"
            prefix={<SearchOutlined />}
            placeholder={t('system.role.searchPlaceholder')}
            onChange={(event) => {
              const value = event.target.value
              onKeywordInputChange(value)
              // 清空即视为一次「搜索空串」：否则列表会停留在上一次的关键字结果上。
              if (!value) {
                onKeywordSearch('')
              }
            }}
            onPressEnter={() => onKeywordSearch(keywordInput)}
          />
          <Segmented
            aria-label={t('system.role.status')}
            value={status ?? STATUS_SEGMENT_ALL}
            options={[
              {
                value: STATUS_SEGMENT_ALL,
                label: t('system.role.filterAll'),
              },
              { value: STATUS.NORMAL, label: t('system.role.statusNormal') },
              {
                value: STATUS.DISABLED,
                label: t('system.role.statusDisabled'),
              },
            ]}
            onChange={(value) => {
              const next = String(value)
              onStatusChange(next === STATUS_SEGMENT_ALL ? undefined : next)
            }}
          />
        </div>
        <div className="surface-toolbar__actions">
          <Button
            icon={<ReloadOutlined />}
            loading={refreshing}
            onClick={onRefresh}
          >
            {t('common.refresh')}
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={!canWrite}
            onClick={onCreate}
          >
            {t('system.role.newRole')}
          </Button>
        </div>
      </div>
      <div className="user-role-summary-strip">
        <span className="user-role-summary-strip__item">
          {t('common.total', { count: total })}
        </span>
        {showBreakdown ? (
          <>
            <span className="user-role-summary-strip__item">
              <span className="user-role-summary-strip__dot user-role-summary-strip__dot--primary" />
              {t('system.role.builtin')}
              <span className="user-role-summary-strip__value">
                {builtinCount}
              </span>
            </span>
            <span className="user-role-summary-strip__item">
              <span className="user-role-summary-strip__dot user-role-summary-strip__dot--muted" />
              {t('system.role.custom')}
              <span className="user-role-summary-strip__value">
                {customCount}
              </span>
            </span>
          </>
        ) : total > 0 ? (
          <span className="user-role-summary-strip__hint">
            {t('system.role.summaryCurrentView', { count: roles.length })}
          </span>
        ) : null}
      </div>
      <div className="surface-panel__body">
        <Table<RoleResponse>
          bordered
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={roles}
          loading={loading}
          scroll={{ x: 1010 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t('system.role.emptyList')}
              />
            ),
          }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (count) => t('common.total', { count }),
            onChange: onPageChange,
          }}
        />
      </div>
    </div>
  )
}
