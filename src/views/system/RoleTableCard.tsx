import {
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import type { MenuProps, TableColumnsType } from 'antd'
import {
  Button,
  Dropdown,
  Empty,
  Input,
  Select,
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
import { canDeleteRole } from '@/views/system/role-permission-utils'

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

/**
 * 角色列表卡片：与用户账号页**完全同构**的骨架 B 圆角白底单面板。
 *
 * <p>两页保持同构是刻意设计：管理员在「用户账号」与「角色管理」之间来回切换时，
 * 搜索框、状态筛选、刷新与主按钮的位置一模一样，不需要重新建立空间记忆。</p>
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
      title: t('system.role.code'),
      dataIndex: 'code',
      key: 'code',
      width: 180,
      render: (code: string, record) => (
        <Space size={4}>
          <span>{code}</span>
          {record.builtin ? (
            <Tag color="blue">{t('system.role.builtin')}</Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: t('system.role.name'),
      dataIndex: 'name',
      key: 'name',
      width: 160,
    },
    {
      title: t('system.role.descriptionLabel'),
      dataIndex: 'description',
      key: 'description',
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
      width: 100,
      align: 'right',
    },
    {
      title: t('system.role.userCount'),
      dataIndex: 'userCount',
      key: 'userCount',
      width: 100,
      align: 'right',
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 200,
      fixed: 'right',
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
    <div className="surface-panel">
      <div className="surface-toolbar">
        <div className="surface-toolbar__main">
          <Input.Search
            id="role-management-search"
            name="role-management-search"
            allowClear
            value={keywordInput}
            className="w-240"
            placeholder={t('system.role.searchPlaceholder')}
            onChange={(event) => {
              const value = event.target.value
              onKeywordInputChange(value)
              if (!value) {
                onKeywordSearch('')
              }
            }}
            onSearch={onKeywordSearch}
          />
          <Select
            aria-label={t('system.role.status')}
            value={status}
            allowClear
            className="w-160"
            placeholder={t('system.role.statusFilter')}
            options={[
              { value: STATUS.NORMAL, label: t('system.role.statusNormal') },
              {
                value: STATUS.DISABLED,
                label: t('system.role.statusDisabled'),
              },
            ]}
            onChange={(value) => onStatusChange(value)}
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
      <div className="surface-panel__body">
        <Table<RoleResponse>
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={roles}
          loading={loading}
          scroll={{ x: 1080 }}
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
