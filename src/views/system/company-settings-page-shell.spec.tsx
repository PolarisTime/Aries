// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import {
  CompanySettingsHeaderActions,
  CompanySettingsPageShell,
} from './company-settings-page-shell'

describe('CompanySettingsPageShell / HeaderActions 渲染冒烟', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    if (!window.matchMedia) {
      window.matchMedia = (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })
    }
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.clearAllMocks()
  })

  it('Shell 渲染骨架 B 容器（.settings-standard-page + .surface-panel）与无障碍标题', () => {
    act(() => {
      root.render(
        createElement(
          CompanySettingsPageShell,
          null,
          createElement('main', null, 'page-body'),
        ),
      )
    })
    expect(container.textContent).toContain('page-body')
    expect(container.querySelector('.settings-standard-page')).toBeTruthy()
    expect(
      container.querySelector('.settings-standard-page > .surface-panel'),
    ).toBeTruthy()
    // 页面标题只保留 AppProPage 视觉隐藏的无障碍 h1，页面内不再渲染可见大标题
    expect(
      container.querySelector('.app-pro-page-accessible-header h1')
        ?.textContent,
    ).toBe(i18n.t('system.companyHeader.title'))
  })

  it('HeaderActions 渲染刷新按钮并触发 onRefresh', () => {
    const onRefresh = vi.fn()
    const onSave = vi.fn()
    act(() => {
      root.render(
        createElement(CompanySettingsHeaderActions, {
          canSave: true,
          loading: false,
          saving: false,
          onRefresh,
          onSave,
        }),
      )
    })
    const refreshButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('刷新'),
    )
    expect(refreshButton).toBeTruthy()
    act(() => {
      refreshButton?.click()
    })
    expect(onRefresh).toHaveBeenCalledTimes(1)
    const saveButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('保存'),
    )
    expect(saveButton).toBeTruthy()
    act(() => {
      saveButton?.click()
    })
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('canSave 为 false 时隐藏保存按钮', () => {
    act(() => {
      root.render(
        createElement(CompanySettingsHeaderActions, {
          canSave: false,
          loading: false,
          saving: false,
          onRefresh: vi.fn(),
          onSave: vi.fn(),
        }),
      )
    })
    expect(container.textContent).not.toContain('保存')
  })
})
