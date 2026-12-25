import { LogoutOutlined, SettingOutlined } from '@ant-design/icons'
import type { MenuProps } from 'antd/es/menu'
import type { TFunction } from 'i18next'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppHeaderSearchProps } from '@/layouts/AppHeaderSearch'
import { AppSideNavigationHeader } from '@/layouts/AppSideNavigationHeader'
import { AppTopNavigationHeader } from '@/layouts/AppTopNavigationHeader'
import type { AppLayoutClockDisplay } from '@/layouts/app-layout-utils'

type LayoutHeaderSearchProps = Omit<AppHeaderSearchProps, 'className'>

interface SharedHeaderProps {
  /** 后端连通性：顶部导航与侧边导航的用户胶囊统一展示极简状态圆点。 */
  backendOnline: boolean
  /** 当前登录账号：两种导航布局的用户胶囊都要展示，故上提到共享属性。 */
  currentUserLoginName: string
  currentUserName: string
  onOpenPersonalSettings: () => void
  onSignOut: () => void
  search: LayoutHeaderSearchProps
  shellFontStyle: CSSProperties
}

interface TopNavigationHeaderProps extends SharedHeaderProps {
  kind: 'top'
  clockDisplay: AppLayoutClockDisplay
  onDashboardClick: () => void
  onMenuClick: MenuProps['onClick']
  selectedKeys: string[]
  topBrandMark: string
  topMenuItems: NonNullable<MenuProps['items']>
}

interface SideNavigationHeaderProps extends SharedHeaderProps {
  clockDisplay: AppLayoutClockDisplay
  collapsed: boolean
  kind: 'side'
  onToggleCollapsed: () => void
}

type AppLayoutHeaderProps = TopNavigationHeaderProps | SideNavigationHeaderProps

function buildUserMenu(
  t: TFunction,
  onOpenPersonalSettings: () => void,
  onSignOut: () => void,
): MenuProps {
  return {
    items: [
      {
        key: 'settings',
        icon: <SettingOutlined />,
        label: t('layouts.userMenu.personalSettings'),
      },
      {
        key: 'logout',
        icon: <LogoutOutlined />,
        label: t('layouts.userMenu.logout'),
        danger: true,
      },
    ],
    onClick: ({ key }) => {
      if (key === 'settings') {
        onOpenPersonalSettings()
        return
      }

      if (key === 'logout') {
        onSignOut()
      }
    },
  }
}

export function AppLayoutHeader(props: AppLayoutHeaderProps) {
  const { t } = useTranslation()
  const userMenu = buildUserMenu(
    t,
    props.onOpenPersonalSettings,
    props.onSignOut,
  )

  if (props.kind === 'top') {
    return <AppTopNavigationHeader {...props} userMenu={userMenu} />
  }

  return <AppSideNavigationHeader {...props} userMenu={userMenu} />
}
