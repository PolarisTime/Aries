// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  updateCurrentAccount: vi.fn(),
  changeCurrentAccountPassword: vi.fn(),
  navigate: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
}))

vi.mock('@/api/system/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
  updateCurrentAccount: mocks.updateCurrentAccount,
  changeCurrentAccountPassword: mocks.changeCurrentAccountPassword,
}))

vi.mock('@/utils/antd-app', () => ({
  message: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
  modal: { confirm: vi.fn() },
}))

import { AccountPasswordPanel, AccountProfilePanel } from './account-panels'

describe('account-panels 表单提交与按钮契约', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (!window.matchMedia) {
      window.matchMedia = (query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    }
    mocks.getCurrentAccount.mockResolvedValue({
      id: 'u1',
      loginName: 'admin',
      userName: '管理员',
      mobile: '13800000000',
      remark: '初始备注',
    })
    mocks.updateCurrentAccount.mockResolvedValue({
      id: 'u1',
      loginName: 'admin',
      userName: '管理员',
      mobile: '13800000000',
      remark: '初始备注',
    })
    mocks.changeCurrentAccountPassword.mockResolvedValue(undefined)
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
    vi.clearAllMocks()
  })

  const flush = async () => {
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
    }
  }

  const renderNode = async (node: ReactElement) => {
    act(() => {
      root.render(
        createElement(QueryClientProvider, { client: queryClient }, node),
      )
    })
    await flush()
  }

  const typeInto = async (input: HTMLInputElement | null, value: string) => {
    expect(input).toBeTruthy()
    act(() => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, value)
      input?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await flush()
  }

  it('AccountProfilePanel 绑定 onFinish 与 htmlType="submit"，提交表单触发保存', async () => {
    await renderNode(createElement(AccountProfilePanel))

    const form = container.querySelector('form')
    const submitButton = container.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )
    expect(form).toBeTruthy()
    expect(submitButton).toBeTruthy()
    expect(submitButton?.className).toContain('ant-btn-primary')

    act(() => {
      form?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await flush()

    expect(mocks.updateCurrentAccount).toHaveBeenCalledTimes(1)
    expect(mocks.updateCurrentAccount.mock.calls[0]?.[0]).toEqual({
      userName: '管理员',
      mobile: '13800000000',
      remark: '初始备注',
    })
  })

  it('AccountPasswordPanel 绑定 onFinish、htmlType="submit" 且按钮为 primary', async () => {
    await renderNode(createElement(AccountPasswordPanel))

    const form = container.querySelector('form')
    const submitButton = container.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )
    expect(form).toBeTruthy()
    expect(submitButton).toBeTruthy()
    expect(submitButton?.className).toContain('ant-btn-primary')

    const inputs = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type="password"]'),
    )
    expect(inputs).toHaveLength(3)
    await typeInto(inputs[0] ?? null, 'oldPass123')
    await typeInto(inputs[1] ?? null, 'newPass123')
    await typeInto(inputs[2] ?? null, 'newPass123')

    act(() => {
      form?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await flush()

    expect(mocks.changeCurrentAccountPassword).toHaveBeenCalledTimes(1)
    expect(mocks.changeCurrentAccountPassword.mock.calls[0]?.[0]).toEqual({
      currentPassword: 'oldPass123',
      newPassword: 'newPass123',
    })
  })
})
