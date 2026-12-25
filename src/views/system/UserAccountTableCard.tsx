import {
  DeleteOutlined,
  DownOutlined,
  KeyOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import type { MenuProps, TableColumnsType } from 'antd'
import { Button, Dropdown, Empty, Input, Segmented, Space, Table } from 'antd'
import { useTranslation } from 'react-i18next'
import { StatusTag } from '@/components/StatusTag'
import { useHasPermission } from '@/hooks/usePermission'
import type { UserAccountResponse } from '@/shared/schemas'
import { formatDateTime } from '@/utils/formatters'
import { resolveUserAvatar } from '@/views/system/user-avatar-utils'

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

/** `Segmented` 的「全部」档：不是后端枚举值，只在本组件内用来表达「不限状态」。 */
const STATUS_SEGMENT_ALL = 'all'

/**
 * 用户账号列表卡片：骨架 B 的统一圆角白底单面板。
 *
 * <p>结构固定为「单行工具栏（左搜索 + 状态分段 → 右刷新 + 主按钮）→ 概览细带 →
 * 表格与分页」。</p>
 *
 * <p>四个针对性修复：</p>
 * <ol>
 *   <li><b>分页悬空</b>：白卡加 `.user-role-table-panel`，把高度逐级传给 antd 表格，
 *       分页器吃 `margin-top: auto` 锚定卡底（样式见 `user-role-page.css`）；</li>
 *   <li><b>首屏无概览</b>：工具栏下加 `.user-role-summary-strip` 细带；</li>
 *   <li><b>工具栏元件偏旧</b>：`<Input.Search>` 的方框分隔按钮换成带前缀搜索图标的普通
 *       `Input`（回车/清空即搜），3 态状态筛选由下拉 `Select` 换成平铺 `Segmented`，
 *       少一次点击；</li>
 *   <li><b>身份列无主次</b>：`loginName` 与 `userName` 原本是两列等重的白字，现在合并成
 *       一列「首字头像 + 姓名主行 + 登录名副行」，省下约 160px 横向空间。</li>
 * </ol>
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

  /*
   * 概览细带的统计口径（**诚实优先**）：接口只回当前页 + 总数，不返回全局分类计数。
   * 因此只有在「未按状态筛选 + 当前页已包含全部数据」时才给精确的正常/禁用拆分，
   * 否则退化成「当前展示 N 条」—— 宁可少给信息，也不给一个会随翻页变化的假数。
   */
  const statusUnfiltered = !status
  const allRowsVisible = users.length >= total
  const showBreakdown = statusUnfiltered && allRowsVisible && total > 0
  const normalCount = users.filter((user) => user.status === 'NORMAL').length
  const disabledCount = users.length - normalCount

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
      /*
       * 身份列：头像 + 姓名（主行）+ 登录名（副行）。
       *
       * 列标题用 `system.userAccount.title`（「用户账号」）而不是「用户姓名」：
       * 这一列现在同时承载姓名与登录账号，用任一单字段名当标题都会误导。
       */
      title: t('system.userAccount.title'),
      key: 'identity',
      /*
       * 这一列**故意不给 width**：5 列若全部定宽，宽屏下浏览器会把多出来的空间
       * 按比例摊给每一列，首列身份信息被拉得很稀、右侧却仍显空；留一列弹性后，
       * 多余空间只落在身份列上，其余列的视觉宽度保持稳定。
       */
      render: (_value, record) => {
        const { initial, tone } = resolveUserAvatar(
          record.userName,
          record.loginName,
          record.loginName,
        )
        const disabled = record.status === 'DISABLED'
        const primary = (record.userName ?? '').trim() || record.loginName
        return (
          <div
            className={
              disabled
                ? 'user-role-identity user-role-identity--muted'
                : 'user-role-identity'
            }
          >
            <span
              aria-hidden
              className="user-role-identity__avatar"
              style={{ background: tone.background, color: tone.color }}
            >
              {initial}
            </span>
            <span className="user-role-identity__text">
              <span className="user-role-identity__primary" title={primary}>
                {primary}
              </span>
              {primary === record.loginName ? null : (
                <span
                  className="user-role-identity__secondary"
                  title={record.loginName}
                >
                  {record.loginName}
                </span>
              )}
            </span>
          </div>
        )
      },
    },
    {
      title: t('system.userAccount.mobile'),
      dataIndex: 'mobile',
      key: 'mobile',
      width: 140,
      className: 'user-role-numeric',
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
      className: 'user-role-numeric',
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
    <div className="surface-panel user-role-table-panel">
      <div className="surface-toolbar">
        <div className="surface-toolbar__main">
          <Input
            id="user-account-search"
            name="user-account-search"
            allowClear
            value={keywordInput}
            className="user-role-toolbar__search"
            prefix={<SearchOutlined />}
            placeholder={t('system.userAccount.searchPlaceholder')}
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
            aria-label={t('system.userAccount.status')}
            value={status ?? STATUS_SEGMENT_ALL}
            options={[
              {
                value: STATUS_SEGMENT_ALL,
                label: t('system.userAccount.filterAll'),
              },
              {
                value: 'NORMAL',
                label: t('system.userAccount.statusNormal'),
              },
              {
                value: 'DISABLED',
                label: t('system.userAccount.statusDisabled'),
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
            {t('system.userAccount.newUser')}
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
              <span className="user-role-summary-strip__dot" />
              {t('system.userAccount.statusNormal')}
              <span className="user-role-summary-strip__value">
                {normalCount}
              </span>
            </span>
            <span className="user-role-summary-strip__item">
              <span className="user-role-summary-strip__dot user-role-summary-strip__dot--muted" />
              {t('system.userAccount.statusDisabled')}
              <span className="user-role-summary-strip__value">
                {disabledCount}
              </span>
            </span>
          </>
        ) : total > 0 ? (
          <span className="user-role-summary-strip__hint">
            {t('system.userAccount.summaryCurrentView', {
              count: users.length,
            })}
          </span>
        ) : null}
      </div>
      <div className="surface-panel__body">
        <Table<UserAccountResponse>
          bordered
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={users}
          loading={loading}
          scroll={{ x: 890 }}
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
