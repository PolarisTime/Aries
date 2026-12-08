import {
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import type { MenuProps } from 'antd/es/menu'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { AppHeaderUserCapsule } from '@/layouts/AppHeaderUserCapsule'
import type { AppLayoutClockDisplay } from '@/layouts/app-layout-utils'
import {
  LazyAppHeaderSearch,
  type LazyAppHeaderSearchProps,
} from '@/layouts/LazyAppHeaderSearch'

type LayoutHeaderSearchProps = Omit<LazyAppHeaderSearchProps, 'className'>

interface Props {
  backendOnline: boolean
  clockDisplay: AppLayoutClockDisplay
  collapsed: boolean
  currentUserLoginName: string
  currentUserName: string
  onToggleCollapsed: () => void
  search: LayoutHeaderSearchProps
  shellFontStyle: CSSProperties
  userMenu: MenuProps
}

/**
 * 侧边导航布局的顶栏。
 *
 * <p>右上角与顶部导航统一渲染共享的「时钟 + 头像双行」用户胶囊：原来这里是
 * 「两枚彩色 Tag（API 正常 / 时间） + 纯文字姓名 + 独立齿轮图标按钮」，
 * 与顶部导航的胶囊完全不是一套造型，切布局时右上角会整体换脸。现在：
 * 后端连通性降级为胶囊左侧的一颗极简状态圆点（`role="img"` + 文案，不靠颜色单独传意），
 * 时钟与用户信息由同一颗胶囊承担，齿轮按钮的职责并入胶囊本身的用户菜单。</p>
 */
export function AppSideNavigationHeader({
  backendOnline,
  clockDisplay,
  collapsed,
  currentUserLoginName,
  currentUserName,
  onToggleCollapsed,
  search,
  shellFontStyle,
  userMenu,
}: Props) {
  const { t } = useTranslation()
  const devTimeString = new Date().toLocaleTimeString()

  return (
    <div className="app-header-bar">
      <button
        type="button"
        className="app-trigger"
        aria-label={
          collapsed
            ? t('layouts.sideNav.expandNavigation')
            : t('layouts.sideNav.collapseNavigation')
        }
        onClick={onToggleCollapsed}
      >
        {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
      </button>

      <LazyAppHeaderSearch className="header-global-search" {...search} />

      <AppHeaderUserCapsule
        backendOnline={backendOnline}
        clockDisplay={clockDisplay}
        currentUserLoginName={currentUserLoginName}
        currentUserName={currentUserName}
        style={shellFontStyle}
        userMenu={userMenu}
      />

      {import.meta.env.DEV ? (
        <button
          type="button"
          className="app-dev-refresh-btn"
          title={devTimeString}
          onClick={() => {
            if ('caches' in window) {
              void caches
                .keys()
                .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
                .catch(() => {})
            }
            window.location.reload()
          }}
        >
          <ReloadOutlined />
          {t('common.refresh')}
        </button>
      ) : null}
    </div>
  )
}
