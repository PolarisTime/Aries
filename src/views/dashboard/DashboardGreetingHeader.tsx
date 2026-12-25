import { ReloadOutlined, UserOutlined } from '@ant-design/icons'
import { Avatar, Button, Tooltip } from 'antd'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type { DashboardSummary } from '@/api/system/dashboard'
import { useAuthStore } from '@/stores/authStore'
import { clearPersistedLayoutTabs } from '@/stores/layoutTabsStore'

interface DashboardGreetingHeaderProps {
  /** 保留可选签名以兼容父容器传参；顶部页眉已展示当前时间，问候区不再重复显示跳动时钟。 */
  animatedServerTime?: string
  summary?: DashboardSummary
}

/** 工作台顶部问候语组件：头像 + 欢迎语 + 所属公司 + 轻量刷新入口 */
export function DashboardGreetingHeader({
  summary,
}: DashboardGreetingHeaderProps) {
  const { t } = useTranslation()
  const userId = useAuthStore((state) => state.user?.id)
  const userName = summary?.userName || t('dashboard.info.userName')
  const handleForceRefresh = useCallback(() => {
    clearPersistedLayoutTabs(userId)
    window.location.reload()
  }, [userId])

  return (
    <section className="dashboard-greeting">
      <Avatar size={48} className="dashboard-greeting-avatar">
        <UserOutlined />
      </Avatar>
      <div className="dashboard-greeting-copy">
        <h1>{t('dashboard.greeting.welcome', { name: userName })}</h1>
        <div className="dashboard-greeting-meta">
          <span>
            {t('dashboard.info.companyName')}：
            {summary?.companyName || t('dashboard.values.unconfigured')}
          </span>
        </div>
      </div>
      <Tooltip title={t('common.refresh')}>
        <Button
          type="text"
          size="small"
          icon={<ReloadOutlined />}
          aria-label={t('common.refresh')}
          onClick={handleForceRefresh}
          className="dashboard-force-refresh"
        />
      </Tooltip>
    </section>
  )
}
