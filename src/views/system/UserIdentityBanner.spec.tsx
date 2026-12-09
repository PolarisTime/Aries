// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '@/i18n'
import { useAuthStore } from '@/stores/authStore'
import { UserIdentityBanner } from './UserIdentityBanner'

/**
 * 目标用户身份条（`UserIdentityBanner`）的契约守卫。
 *
 * <p>守两件容易回归的事：</p>
 * <ol>
 *   <li><b>可访问名走 i18n 且不重复</b>：改造前 `aria-label` 是硬编码中文
 *       `用户身份：${primary}（${loginName}）`，切英文时仍播报中文；而且当姓名与登录号
 *       相同时会念成「admin_prod（admin_prod）」。现在两个文案 key 分开，
 *       由 `primary === loginName` 决定用哪一支。</li>
 *   <li><b>右侧附加区只有一个容器</b>：手机号（`extra`）与状态标签（`status`）各自带
 *       `margin-inline-start: auto` 时会**平分**剩余空间，把手机号挤到条幅正中央、
 *       与右侧状态标签断开。现在两者共用 `.user-identity-banner__aside`。</li>
 * </ol>
 */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('目标用户身份条', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = ResizeObserverStub
    }
    useAuthStore.setState({
      user: { id: 'me', loginName: 'admin', permissions: ['*'] },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const render = (props: Parameters<typeof UserIdentityBanner>[0]) => {
    act(() => {
      root.render(createElement(UserIdentityBanner, props))
    })
  }

  it('姓名与登录号不同：可访问名同时念出两者，副行显示登录号', () => {
    render({ loginName: 'zhangsan', userName: '张三' })
    const banner = container.querySelector('.user-identity-banner')
    expect(banner?.tagName).toBe('SECTION')
    expect(banner?.getAttribute('aria-label')).toBe(
      i18n.t('system.userAccount.identityBannerLabel', {
        primary: '张三',
        secondary: 'zhangsan',
      }),
    )
    expect(
      container.querySelector('.user-identity-banner__primary')?.textContent,
    ).toBe('张三')
    expect(
      container.querySelector('.user-identity-banner__secondary')?.textContent,
    ).toBe('zhangsan')
  })

  it('没有姓名（或姓名等于登录号）：可访问名只念一遍，且不渲染重复副行', () => {
    render({ loginName: 'admin_prod' })
    const banner = container.querySelector('.user-identity-banner')
    expect(banner?.getAttribute('aria-label')).toBe(
      i18n.t('system.userAccount.identityBannerLabelSingle', {
        primary: 'admin_prod',
      }),
    )
    expect(
      container.querySelector('.user-identity-banner__secondary'),
    ).toBeNull()
  })

  it('手机号与状态同时存在时，二者共用一个右对齐容器（不再各带 auto 外边距）', () => {
    render({
      loginName: 'zhangsan',
      userName: '张三',
      extra: createElement('span', null, '13800000000'),
      status: createElement('span', null, '正常'),
    })
    const asides = container.querySelectorAll('.user-identity-banner__aside')
    expect(asides).toHaveLength(1)
    const aside = asides[0]
    expect(aside?.textContent).toContain('13800000000')
    expect(aside?.textContent).toContain('正常')
    // 旧的「各自一个 __status 容器」结构不应再出现
    expect(
      container.querySelectorAll('.user-identity-banner__status'),
    ).toHaveLength(0)
  })

  it('头像首字与配色只由登录名决定，重复渲染保持一致', () => {
    render({ loginName: 'zhangsan', userName: '张三' })
    const avatar = container.querySelector<HTMLElement>(
      '.user-identity-banner__avatar',
    )
    const first = {
      text: avatar?.textContent,
      style: avatar?.getAttribute('style'),
    }
    act(() =>
      root.render(
        createElement(UserIdentityBanner, {
          loginName: 'zhangsan',
          userName: '李四',
        }),
      ),
    )
    const again = container.querySelector<HTMLElement>(
      '.user-identity-banner__avatar',
    )
    expect(again?.getAttribute('style')).toBe(first.style)
    // 首字取姓名首字，姓名变了首字跟着变；颜色不会因为姓名变化而跳
    expect(again?.textContent).toBe('李')
  })
})
