// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { ModuleTablePagination } from './ModuleTablePagination'

describe('ModuleTablePagination', () => {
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

  afterEach(async () => {
    act(() => root.unmount())
    container.remove()
    await i18n.changeLanguage('zh-CN')
  })

  it('分页控件文案随 i18n.language 在 zh-CN 与 en-US 间切换', async () => {
    const render = () => {
      act(() => {
        root.render(
          createElement(ModuleTablePagination, {
            total: 100,
            currentPage: 1,
            pageSize: 20,
            currentItemCount: 20,
            overviewItems: [],
            onPageChange: vi.fn(),
          }),
        )
      })
    }

    render()
    expect(container.textContent).toContain('/ 页')

    await act(async () => {
      await i18n.changeLanguage('en-US')
    })
    render()
    expect(container.textContent).toContain('/ page')
    expect(container.textContent).not.toContain('/ 页')
  })
})
