// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { useSetupStore } from '@/stores/setupStore'

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
}))

import { InitialSetupView } from './InitialSetupView'

describe('InitialSetupView 表单交互契约', () => {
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
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    useSetupStore.setState({
      status: { setupRequired: true, accountConfigured: false },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('首项聚焦落在 setupToken，提交按钮为原生 submit 以支持回车提交', () => {
    act(() => {
      root.render(createElement(InitialSetupView))
    })

    const setupTokenInput = container.querySelector<HTMLInputElement>(
      'input[id="setupToken"]',
    )
    const loginNameInput = container.querySelector<HTMLInputElement>(
      'input[id="accountLoginName"]',
    )
    expect(setupTokenInput).not.toBeNull()
    expect(loginNameInput).not.toBeNull()
    expect(document.activeElement).toBe(setupTokenInput)

    const submitButton = container.querySelector<HTMLButtonElement>(
      'form button[type="submit"]',
    )
    expect(submitButton).not.toBeNull()
  })
})
