// @vitest-environment jsdom

import { theme } from 'antd'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '@/i18n'
import { AppAntdProvider } from '@/components/AppAntdProvider'
import {
  DEFAULT_UI_DENSITY,
  normalizePersonalSettings,
  resolveUiDensity,
  useUiSettingsStore,
} from '@/stores/uiSettingsStore'

function TokenProbe({
  onToken,
}: {
  onToken: (token: ReturnType<typeof theme.useToken>['token']) => void
}) {
  const { token } = theme.useToken()
  onToken(token)
  return createElement('div', { 'data-testid': 'probe' }, 'ok')
}

describe('AppAntdProvider 紧凑密度与全局主题契约', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    useUiSettingsStore.getState().clearSettings()
    localStorage.clear()
    delete document.documentElement.dataset.density
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    useUiSettingsStore.getState().clearSettings()
    localStorage.clear()
    delete document.documentElement.dataset.density
  })

  it('默认密度为 default，切换为 compact 后实时同步 data-density、控件高度与 AntD compactAlgorithm', () => {
    const captured: {
      token: ReturnType<typeof theme.useToken>['token'] | null
    } = { token: null }

    act(() => {
      root.render(
        createElement(
          AppAntdProvider,
          null,
          createElement(TokenProbe, {
            onToken: (next) => {
              captured.token = next
            },
          }),
        ),
      )
    })

    expect(resolveUiDensity()).toBe(DEFAULT_UI_DENSITY)
    expect(document.documentElement.dataset.density).toBe('default')
    expect(
      document.documentElement.style.getPropertyValue('--app-control-height'),
    ).toBe('32px')
    expect(captured.token?.controlHeight).toBe(32)
    expect(captured.token?.controlHeightSM).toBe(24)
    expect(captured.token?.controlHeightLG).toBe(40)

    act(() => {
      useUiSettingsStore.getState().patchSettings({ density: 'compact' })
    })

    expect(resolveUiDensity()).toBe('compact')
    expect(document.documentElement.dataset.density).toBe('compact')
    expect(
      document.documentElement.style.getPropertyValue('--app-control-height'),
    ).toBe('28px')
    expect(
      document.documentElement.style.getPropertyValue(
        '--app-control-height-lg',
      ),
    ).toBe('36px')
    expect(captured.token?.controlHeight).toBe(28)
    expect(captured.token?.controlHeightSM).toBe(24)
    expect(captured.token?.controlHeightLG).toBe(36)
  })

  it('normalizePersonalSettings 仅保留合法 density 并过滤非法值', () => {
    expect(normalizePersonalSettings({ density: 'compact' })?.density).toBe(
      'compact',
    )
    expect(normalizePersonalSettings({ density: 'default' })?.density).toBe(
      'default',
    )
    expect(
      normalizePersonalSettings({
        density: 'dense' as unknown as 'compact',
      }),
    ).toBeNull()
  })
})
