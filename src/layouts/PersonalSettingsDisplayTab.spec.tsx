// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { PersonalSettingsDisplayTab } from './PersonalSettingsDisplayTab'

const themeInitScript = readFileSync(
  path.resolve(process.cwd(), 'public/theme-init.js'),
  'utf8',
)

function runThemeInit() {
  runInNewContext(themeInitScript, {
    localStorage,
    sessionStorage,
    document,
    window,
  })
}

describe('PersonalSettingsDisplayTab 与 theme-init 预注水契约', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.clear()
    sessionStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    localStorage.clear()
    sessionStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('字号 Select、界面密度 Segmented 与三个 Radio.Group 均带可访问 aria-label，说明文本包在 .personal-setting-block 内', () => {
    const onDensityChange = vi.fn()
    act(() => {
      root.render(
        createElement(PersonalSettingsDisplayTab, {
          fontSize: 14,
          layoutMode: 'top',
          themeMode: 'system',
          density: 'default',
          onDensityChange,
          editorActionPlacement: 'bottom',
          selectRecentEnabled: true,
          onFontSizeChange: vi.fn(),
          onLayoutModeChange: vi.fn(),
          onThemeModeChange: vi.fn(),
          onEditorActionPlacementChange: vi.fn(),
          onSelectRecentEnabledChange: vi.fn(),
          onResetDisplay: vi.fn(),
          onSaveDisplay: vi.fn(),
        }),
      )
    })

    expect(
      container.querySelector(
        `[aria-label="${i18n.t('layouts.settings.fontSize')}"]`,
      ),
    ).not.toBeNull()
    expect(
      container.querySelector(
        `[aria-label="${i18n.t('layouts.settings.density.label')}"]`,
      ),
    ).not.toBeNull()
    expect(
      container.querySelector(
        `[aria-label="${i18n.t('layouts.settings.navLayout')}"]`,
      ),
    ).not.toBeNull()
    expect(
      container.querySelector(
        `[aria-label="${i18n.t('layouts.settings.themeMode')}"]`,
      ),
    ).not.toBeNull()
    expect(
      container.querySelector(
        `[aria-label="${i18n.t('layouts.settings.editorActions.label')}"]`,
      ),
    ).not.toBeNull()

    const descriptions = Array.from(
      container.querySelectorAll('.personal-layout-mode-desc'),
    )
    expect(descriptions).toHaveLength(4)
    for (const desc of descriptions) {
      expect(desc.closest('.personal-setting-block')).not.toBeNull()
    }
    expect(descriptions[0]?.textContent).toBe(
      i18n.t('layouts.settings.density.defaultDesc'),
    )

    const compactOption = Array.from(
      container.querySelectorAll<HTMLElement>('.ant-segmented-item'),
    ).find(
      (node) =>
        node.textContent?.trim() === i18n.t('layouts.settings.density.compact'),
    )
    expect(compactOption).toBeTruthy()
    act(() => {
      compactOption?.click()
    })
    expect(onDensityChange).toHaveBeenCalledWith('compact')
  })

  it('theme-init.js 优先按 aries-user 推导账号隔离键，避免暗色模式刷新闪白', () => {
    localStorage.setItem(
      'aries-user',
      JSON.stringify({ id: '9001', loginName: 'alice' }),
    )
    localStorage.setItem(
      'aries-personal-settings:9001',
      JSON.stringify({ state: { settings: { themeMode: 'dark' } } }),
    )
    // 裸键不存在（已迁移删除），此前会回落到系统亮色导致闪白
    localStorage.removeItem('aries-personal-settings')

    runThemeInit()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('theme-init.js 支持 sessionStorage 登录态并可回落到旧裸键', () => {
    sessionStorage.setItem(
      'aries-user',
      JSON.stringify({ id: '9002', loginName: 'bob' }),
    )
    localStorage.setItem(
      'aries-personal-settings',
      JSON.stringify({ state: { settings: { themeMode: 'dark' } } }),
    )

    runThemeInit()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })
})
