/*
 * 共享用户胶囊：顶部导航与侧边导航渲染同一颗「时钟 + 头像双行」胶囊。
 *
 * <p>⚠️ 类名沿用历史命名 `app-top-user-*` / `app-top-header-*` / `user-wrapper`，
 * 实际由**顶栏与侧栏共用**，不代表「仅顶部导航」。改名需要同步 `pages.css` 里
 * `@media (max-width: 1280px) .app-top-user-copy small { display: none }` 那条响应式规则
 * （跨写域），收益只是命名洁癖，故有意保留。**勿按 `top` 语义理解或复用这些类名。**</p>
 */
import { DownOutlined } from '@ant-design/icons'
import { Dropdown } from 'antd'
import type { MenuProps } from 'antd/es/menu'
import { type CSSProperties, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppLayoutClockDisplay } from '@/layouts/app-layout-utils'

interface AppHeaderUserCapsuleProps {
  /**
   * 后端连通性。不传 = 该布局不展示在线状态（顶部导航目前不展示）；
   * 侧边导航传入后以极简圆点指示，替代原来那两枚彩色 `Tag` 徽标。
   */
  backendOnline?: boolean
  /** 追加在根节点上的类名（顶部导航用 `user-wrapper-top` 抵掉多余的 margin-left）。 */
  className?: string
  clockDisplay: AppLayoutClockDisplay
  currentUserLoginName: string
  currentUserName: string
  /** 随个人设置字号缩放的壳层样式（与改造前逐字一致）。 */
  style?: CSSProperties
  userMenu: MenuProps
}

/**
 * 顶栏右侧「时钟 + 头像双行」用户胶囊。
 *
 * <p>改造前两种导航布局各画一套：顶部导航是「日期/时间两行 + 头像双行胶囊」，
 * 侧边导航是「两枚彩色 Tag + 纯文字姓名 + 独立齿轮图标按钮」。同一个位置、同一份信息，
 * 却有两套完全不同的造型，切换导航布局时右上角会整体换脸。这里抽成一个共享组件，
 * 两套布局渲染同一颗胶囊，只有「是否展示后端在线状态」不同。</p>
 *
 * <p>无障碍：胶囊整体是一个按钮，可访问名带上当前用户名（`layouts.userMenu.openFor`），
 * 纯图标部分（状态圆点）用 `role="img" + aria-label` 给出语义，不用颜色单独承载信息。</p>
 */
export function AppHeaderUserCapsule({
  backendOnline,
  className,
  clockDisplay,
  currentUserLoginName,
  currentUserName,
  style,
  userMenu,
}: AppHeaderUserCapsuleProps) {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const displayName = currentUserName.trim() || currentUserLoginName
  const avatarText = displayName.charAt(0).toUpperCase() || 'U'
  const backendStatusText =
    backendOnline === undefined
      ? null
      : backendOnline
        ? t('layouts.sideNav.apiOnline')
        : t('layouts.sideNav.apiOffline')

  return (
    <div
      className={`user-wrapper${className ? ` ${className}` : ''}`}
      style={style}
    >
      {backendStatusText ? (
        <span
          className={`app-header-status-dot${
            backendOnline ? ' is-online' : ' is-offline'
          }`}
          role="img"
          aria-label={backendStatusText}
          title={backendStatusText}
        />
      ) : null}

      <div className="app-top-header-meta">
        <span className="app-top-header-date">{clockDisplay.dateText}</span>
        <strong className="app-top-header-time">{clockDisplay.timeText}</strong>
      </div>

      <Dropdown
        menu={userMenu}
        trigger={['click']}
        placement="bottomRight"
        arrow={{ pointAtCenter: true }}
        open={menuOpen}
        onOpenChange={setMenuOpen}
      >
        <button
          type="button"
          className="app-top-user-trigger"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={t('layouts.userMenu.openFor', { name: displayName })}
        >
          <span className="app-top-user-avatar">{avatarText}</span>
          <span className="app-top-user-copy">
            <strong>{displayName}</strong>
            <small>{currentUserLoginName}</small>
          </span>
          <DownOutlined className="app-top-user-caret" />
        </button>
      </Dropdown>
    </div>
  )
}
