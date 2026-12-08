// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { AppHeaderUserCapsule } from './AppHeaderUserCapsule'

describe('AppHeaderUserCapsule 共享用户胶囊', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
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
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  const renderCapsule = async (props: {
    backendOnline?: boolean
    currentUserName?: string
    currentUserLoginName?: string
  }) => {
    await act(async () => {
      root.render(
        createElement(AppHeaderUserCapsule, {
          backendOnline: props.backendOnline,
          clockDisplay: { dateText: '2026年12月08日', timeText: '23:30:00' },
          currentUserLoginName: props.currentUserLoginName ?? 'admin_prod',
          currentUserName: props.currentUserName ?? '系统管理员',
          userMenu: {
            items: [{ key: 'settings', label: '个人设置' }],
          },
        }),
      )
      await Promise.resolve()
    })
  }

  it('顶部导航模式不传 backendOnline 时不渲染状态点，且胶囊具完整无障碍属性', async () => {
    await renderCapsule({})

    expect(container.querySelector('.app-header-status-dot')).toBeNull()
    expect(container.textContent).toContain('2026年12月08日')
    expect(container.textContent).toContain('23:30:00')
    expect(container.textContent).toContain('系统管理员')
    expect(container.textContent).toContain('admin_prod')

    const trigger = container.querySelector<HTMLButtonElement>(
      '.app-top-user-trigger',
    )
    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger?.getAttribute('aria-expanded')).toBe('false')
    expect(trigger?.getAttribute('aria-label')).toBe(
      i18n.t('layouts.userMenu.openFor', { name: '系统管理员' }),
    )
  })

  it('侧边导航模式传入 backendOnline 时渲染在线/离线状态圆点及读屏标签', async () => {
    await renderCapsule({ backendOnline: true })
    const onlineDot = container.querySelector('.app-header-status-dot')
    expect(onlineDot?.classList.contains('is-online')).toBe(true)
    expect(onlineDot?.getAttribute('role')).toBe('img')
    expect(onlineDot?.getAttribute('aria-label')).toBe(
      i18n.t('layouts.sideNav.apiOnline'),
    )

    await renderCapsule({ backendOnline: false })
    const offlineDot = container.querySelector('.app-header-status-dot')
    expect(offlineDot?.classList.contains('is-offline')).toBe(true)
    expect(offlineDot?.getAttribute('aria-label')).toBe(
      i18n.t('layouts.sideNav.apiOffline'),
    )
  })

  it('点击用户胶囊开关菜单时同步更新 aria-expanded', async () => {
    await renderCapsule({ backendOnline: true })
    const trigger = container.querySelector<HTMLButtonElement>(
      '.app-top-user-trigger',
    )
    expect(trigger?.getAttribute('aria-expanded')).toBe('false')

    await act(async () => {
      trigger?.click()
      await Promise.resolve()
    })

    expect(trigger?.getAttribute('aria-expanded')).toBe('true')
  })

  it('姓名为空时自动回落展示登录账号', async () => {
    await renderCapsule({
      currentUserName: '   ',
      currentUserLoginName: 'ops_user',
    })

    expect(container.querySelector('.app-top-user-avatar')?.textContent).toBe(
      'O',
    )
    expect(
      container.querySelector('.app-top-user-copy strong')?.textContent,
    ).toBe('ops_user')
    expect(
      container
        .querySelector('.app-top-user-trigger')
        ?.getAttribute('aria-label'),
    ).toBe(i18n.t('layouts.userMenu.openFor', { name: 'ops_user' }))
  })
})
