import { ReloadOutlined } from '@ant-design/icons'
import { Menu } from 'antd'
import type { MenuProps } from 'antd/es/menu'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { AppHeaderUserCapsule } from '@/layouts/AppHeaderUserCapsule'
import type { AppLayoutClockDisplay } from '@/layouts/app-layout-utils'
import {
  LazyAppHeaderSearch,
  type LazyAppHeaderSearchProps,
} from '@/layouts/LazyAppHeaderSearch'
import { preloadMenuTarget } from '@/layouts/layout-menu-items'

type LayoutHeaderSearchProps = Omit<LazyAppHeaderSearchProps, 'className'>

interface Props {
  backendOnline: boolean
  clockDisplay: AppLayoutClockDisplay
  currentUserLoginName: string
  currentUserName: string
  onDashboardClick: () => void
  onMenuClick: MenuProps['onClick']
  search: LayoutHeaderSearchProps
  selectedKeys: string[]
  shellFontStyle: CSSProperties
  topBrandMark: string
  topMenuItems: NonNullable<MenuProps['items']>
  userMenu: MenuProps
}

export function AppTopNavigationHeader({
  backendOnline,
  clockDisplay,
  currentUserLoginName,
  currentUserName,
  onDashboardClick,
  onMenuClick,
  search,
  selectedKeys,
  shellFontStyle,
  topBrandMark,
  topMenuItems,
  userMenu,
}: Props) {
  const { t } = useTranslation()
  const devTimeString = new Date().toLocaleTimeString()

  return (
    <div className="app-header-bar app-header-bar-top">
      <div className="app-top-nav-left">
        <button
          type="button"
          className="app-top-brand"
          aria-label={t('hooks.openPages.workbench')}
          onClick={onDashboardClick}
        >
          <span className="app-top-brand-mark">{topBrandMark}</span>
        </button>

        <div
          className="app-top-menu-shell"
          onMouseOverCapture={preloadMenuTarget}
          onFocusCapture={preloadMenuTarget}
        >
          <Menu
            selectedKeys={selectedKeys}
            items={topMenuItems}
            mode="horizontal"
            className="leo-top-menu"
            onClick={onMenuClick}
          />
        </div>
      </div>

      <div className="app-top-nav-right" style={shellFontStyle}>
        {import.meta.env.DEV ? (
          <button
            type="button"
            className="app-dev-refresh-btn"
            title={devTimeString}
            onClick={() => {
              if ('caches' in window) {
                void caches
                  .keys()
                  .then((keys) =>
                    Promise.all(keys.map((k) => caches.delete(k))),
                  )
                  .catch(() => {})
              }
              window.location.reload()
            }}
          >
            <ReloadOutlined />
            {t('common.refresh')}
          </button>
        ) : null}
        <LazyAppHeaderSearch
          className="header-global-search header-global-search-top"
          {...search}
        />

        <AppHeaderUserCapsule
          backendOnline={backendOnline}
          className="user-wrapper-top"
          clockDisplay={clockDisplay}
          currentUserLoginName={currentUserLoginName}
          currentUserName={currentUserName}
          style={shellFontStyle}
          userMenu={userMenu}
        />
      </div>
    </div>
  )
}
