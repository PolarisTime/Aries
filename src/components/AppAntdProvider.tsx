import { App as AntdApp, ConfigProvider } from 'antd'
import type { ConfigProviderProps } from 'antd/es/config-provider'
import type { ReactNode } from 'react'
import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { getAntdLocale } from '@/config/antd-locale'
import { useThemeMode } from '@/hooks/useThemeMode'
import { applyPersonalFontSize } from '@/layouts/usePersonalSettings'
import {
  DEFAULT_UI_DENSITY,
  useUiSettingsStore,
} from '@/stores/uiSettingsStore'
import { buildAntdTheme } from '@/styles/antd-theme'
import { bindAntdAppApi } from '@/utils/antd-app'

interface Props {
  children: ReactNode
}

const ANTD_MODAL_CONFIG: ConfigProviderProps['modal'] = {
  centered: true,
  mask: { blur: true },
}

const ANTD_CARD_CONFIG: ConfigProviderProps['card'] = {
  variant: 'outlined',
}

const ANTD_FORM_CONFIG: ConfigProviderProps['form'] = {
  scrollToFirstError: true,
}

const ANTD_TABLE_CONFIG: ConfigProviderProps['table'] = {
  styles: {
    header: {
      cell: { verticalAlign: 'middle' },
    },
    body: {
      cell: { verticalAlign: 'middle' },
    },
  },
}

function AntdAppRuntimeBridge({ children }: Props) {
  const appApi = AntdApp.useApp()

  useEffect(() => {
    bindAntdAppApi(appApi)
    return () => {
      bindAntdAppApi(null)
    }
  }, [appApi])

  return children
}

export function AppAntdProvider({ children }: Props) {
  const { i18n } = useTranslation()
  const { resolvedTheme } = useThemeMode()
  const fontSize = useUiSettingsStore((state) => state.settings?.fontSize ?? 14)
  const density = useUiSettingsStore(
    (state) => state.settings?.density ?? DEFAULT_UI_DENSITY,
  )

  useEffect(() => {
    applyPersonalFontSize(fontSize, '--app-font-size', density)
  }, [fontSize, density])

  const darkMode = resolvedTheme === 'dark'
  const themeConfig = useMemo(
    () =>
      buildAntdTheme({
        borderRadius: 6,
        cssVarKey: 'ant',
        fontSize,
        darkMode,
        density,
      }),
    [fontSize, darkMode, density],
  )

  return (
    <ConfigProvider
      locale={getAntdLocale(i18n.language)}
      theme={themeConfig}
      modal={ANTD_MODAL_CONFIG}
      card={ANTD_CARD_CONFIG}
      form={ANTD_FORM_CONFIG}
      table={ANTD_TABLE_CONFIG}
    >
      <AntdApp className="leo-antd-app">
        <AntdAppRuntimeBridge>{children}</AntdAppRuntimeBridge>
      </AntdApp>
    </ConfigProvider>
  )
}
