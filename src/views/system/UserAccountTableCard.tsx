import {
  DeleteOutlined,
  DownOutlined,
  KeyOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import type { MenuProps, TableColumnsType } from 'antd'
import { Button, Dropdown, Empty, Input, Select, Space, Table } from 'antd'
import { useTranslation } from 'react-i18next'
import { StatusTag } from '@/components/StatusTag'
import { useHasPermission } from '@/hooks/usePermission'
import type { UserAccountResponse } from '@/shared/schemas'
import { formatDateTime } from '@/utils/formatters'

interface Props {
  users: UserAccountResponse[]
  loading: boolean
  refreshing: boolean
  keywordInput: string
  status?: string
  page: number
  pageSize: number
  total: number
  /** 正在做启用/停用/删除的账号 id：只有该行显示行级 loading。 */
  mutatingId: string | null
  onKeywordInputChange: (value: string) => void
  onKeywordSearch: (value: string) => void
  onStatusChange: (value: string | undefined) => void
  onPageChange: (page: number, pageSize: number) => void
  onRefresh: () => void
  onCreate: () => void
  onEdit: (user: UserAccountResponse) => void
  onReset: (user: UserAccountResponse) => void
  onRoles: (user: UserAccountResponse) => void
  onToggleStatus: (user: UserAccountResponse) => void
  onDelete: (user: UserAccountResponse) => void
}

function formatLastLogin(value: string | null | undefined): string {
  return formatDateTime(value, '--')
}

/**
 * 用户账号列表卡片：骨架 B 的统一圆角白底单面板。
 *
 * <p>结构固定为「单行工具栏（左搜索/状态筛选 → 右刷新 + 主按钮）→ 表格与分页」：
 * 改造前搜索、筛选、刷新、新建散在两行 flex 里且各自贴边，页面看起来像原生组件裸排。</p>
 *
 * <p>行内操作收敛为「编辑 · 分配角色 · 更多 ▾」三条：改造前是 5 个异形控件混拼
 * （2 个图标按钮 + 2 个图标按钮 + 1 个文字按钮），列宽 220px 仍然拥挤，
 * 且「启用/停用」这种低频操作占了最显眼的位置。</p>
 */
export function UserAccountTableCard({
  users,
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
  onReset,
  onRoles,
  onToggleStatus,
  onDelete,
}: Props) {
  const { t } = useTranslation()
  const canWrite = useHasPermission('user-accounts:write')
  const canAssignRoles = useHasPermission('user-accounts:update')

  const statusMap = {
    NORMAL: { color: 'green', label: t('system.userAccount.statusNormal') },
    DISABLED: {
      color: 'default',
      label: t('system.userAccount.statusDisabled'),
    },
  }

  /**
   * 「更多 ▾」菜单：重置密码 / 启用·停用 / 删除。
   *
   * <p>`onClick` 里显式 `stopPropagation`：表格行后续若加整行点击（如打开详情），
   * 菜单项点击不应顺带触发行级动作。</p>
   */
  const buildMoreMenu = (record: UserAccountResponse): MenuProps => {
    const busy = mutatingId === record.id
    const needsWrite = !canWrite || busy
    const items: MenuProps['items'] = [
      {
        key: 'reset-password',
        icon: <KeyOutlined />,
        label: t('system.userAccount.resetPassword'),
        disabled: needsWrite,
      },
      {
        key: 'toggle-status',
        label:
          record.status === 'NORMAL'
            ? t('system.userAccount.disable')
            : t('system.userAccount.enable'),
        disabled: needsWrite,
      },
      { type: 'divider' },
      {
        key: 'delete',
        danger: true,
        icon: <DeleteOutlined />,
        label: t('common.delete'),
        disabled: needsWrite,
      },
    ]
    return {
      items,
      onClick: ({ key, domEvent }) => {
        domEvent.stopPropagation()
        if (key === 'reset-password') onReset(record)
        else if (key === 'toggle-status') onToggleStatus(record)
        else if (key === 'delete') onDelete(record)
      },
    }
  }

  const columns: TableColumnsType<UserAccountResponse> = [
    {
      title: t('system.userAccount.loginName'),
      dataIndex: 'loginName',
      key: 'loginName',
      width: 160,
    },
    {
      title: t('system.userAccount.userName'),
      dataIndex: 'userName',
      key: 'userName',
      width: 160,
    },
    {
      title: t('system.userAccount.mobile'),
      dataIndex: 'mobile',
      key: 'mobile',
      width: 140,
      render: (value: string | null | undefined) => value || '--',
    },
    {
      title: t('system.userAccount.status'),
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (value: string) => (
        <StatusTag status={value} statusMap={statusMap} />
      ),
    },
    {
      title: t('system.userAccount.lastLoginDate'),
      dataIndex: 'lastLoginDate',
      key: 'lastLoginDate',
      width: 170,
      render: (value: string | null | undefined) => formatLastLogin(value),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 220,
      fixed: 'right',
      render: (_value, record) => {
        if (!canWrite && !canAssignRoles) {
          return '--'
        }
        const busy = mutatingId === record.id
        return (
          <Space size={4} className="user-role-row-actions">
            <Button
              type="link"
              size="small"
              disabled={!canWrite || busy}
              onClick={() => onEdit(record)}
            >
              {t('common.edit')}
            </Button>
            <Button
              type="link"
              size="small"
              disabled={!canAssignRoles || busy}
              onClick={() => onRoles(record)}
            >
              {t('system.userAccount.assignRoles')}
            </Button>
            <Dropdown
              trigger={['click']}
              disabled={!canWrite}
              menu={buildMoreMenu(record)}
            >
              {/*
                aria-haspopup 声明这是一个展开菜单的触发器；aria-label 补上账号名，
                否则表格里有 20 行时读屏只能听到 20 个一模一样的「更多」。
              */}
              <Button
                type="link"
                size="small"
                aria-haspopup="menu"
                aria-label={`${t('common.more')}: ${record.loginName}`}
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
            id="user-account-search"
            name="user-account-search"
            allowClear
            value={keywordInput}
            className="w-240"
            placeholder={t('system.userAccount.searchPlaceholder')}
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
            aria-label={t('system.userAccount.status')}
            value={status}
            allowClear
            className="w-160"
            placeholder={t('system.userAccount.statusFilter')}
            options={[
              { value: 'NORMAL', label: t('system.userAccount.statusNormal') },
              {
                value: 'DISABLED',
                label: t('system.userAccount.statusDisabled'),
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
            {t('system.userAccount.newUser')}
          </Button>
        </div>
      </div>
      <div className="surface-panel__body">
        <Table<UserAccountResponse>
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={users}
          loading={loading}
          scroll={{ x: 980 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t('system.userAccount.emptyList')}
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
