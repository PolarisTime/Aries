// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

const locationState = vi.hoisted(() => ({ pathname: '/sales-order' }))
const openTabMock = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-router', () => ({
  useLocation: () => locationState,
}))
vi.mock('@/layouts/tabs/use-tab-open', () => ({
  useTabOpen: () => openTabMock,
}))

import { AppBreadcrumb } from '@/layouts/AppBreadcrumb'

describe('AppBreadcrumb —— 页眉导航面包屑', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    openTabMock.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function renderAt(pathname: string) {
    locationState.pathname = pathname
    act(() => {
      root.render(createElement(AppBreadcrumb))
    })
  }

  it('工作台根路径不渲染孤立的单节点面包屑条', () => {
    renderAt('/dashboard')
    expect(container.querySelector('.leo-breadcrumb')).toBeNull()
    expect(container.innerHTML).toBe('')
  })

  it('业务子页渲染首页图标链接、静态分组与带 aria-current="page" 的当前页', () => {
    renderAt('/sales-order')

    const nav = container.querySelector('.leo-breadcrumb')
    expect(nav).not.toBeNull()

    const anchor = container.querySelector<HTMLAnchorElement>(
      'a.leo-breadcrumb-anchor',
    )
    expect(anchor).not.toBeNull()
    expect(anchor?.getAttribute('href')).toBe('/dashboard')
    expect(anchor?.querySelector('.leo-breadcrumb-home-icon')).not.toBeNull()

    const group = container.querySelector('.leo-breadcrumb-group')
    expect(group?.textContent?.trim()).toBeTruthy()

    const current = container.querySelector('.leo-breadcrumb-current')
    expect(current?.getAttribute('aria-current')).toBe('page')
    expect(current?.textContent?.trim()).toBeTruthy()

    const seps = Array.from(container.querySelectorAll('.leo-breadcrumb-sep'))
    expect(seps.length).toBeGreaterThan(0)
    expect(seps.every((sep) => sep.textContent === '/')).toBe(true)
  })

  it('普通左键点击根节点走客户端路由 openTab，修饰键点击放行浏览器原生行为', () => {
    renderAt('/sales-order')

    const anchor = container.querySelector<HTMLAnchorElement>(
      'a.leo-breadcrumb-anchor',
    )
    expect(anchor).not.toBeNull()

    const plainEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
    })
    act(() => {
      anchor?.dispatchEvent(plainEvent)
    })
    expect(plainEvent.defaultPrevented).toBe(true)
    expect(openTabMock).toHaveBeenCalledWith({ pathname: '/dashboard' })

    openTabMock.mockClear()
    const ctrlEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
      ctrlKey: true,
    })
    act(() => {
      anchor?.dispatchEvent(ctrlEvent)
    })
    expect(ctrlEvent.defaultPrevented).toBe(false)
    expect(openTabMock).not.toHaveBeenCalled()
  })
})
