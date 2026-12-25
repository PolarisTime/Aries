// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { CompanySettingProfile } from '@/api/system/company-settings'
import { STATUS } from '@/constants/status-constants'
import { CompanySettingsForm } from './CompanySettingsForm'

const companies: CompanySettingProfile[] = [
  {
    id: '1',
    companyName: '公司A',
    taxNo: 'TAX-A',
    status: STATUS.NORMAL,
    remark: '',
    settlementAccounts: [],
  },
] as CompanySettingProfile[]

const baseProps = {
  companies,
  isFetching: false,
  selectedId: '1',
  onRefresh: vi.fn(),
  onSelect: vi.fn(),
  onSelectSaved: vi.fn(),
  onCreateDraft: vi.fn(),
}

describe('CompanySettingsForm 渲染冒烟', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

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
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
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
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const renderForm = (props: Partial<typeof baseProps> = {}) => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(CompanySettingsForm, { ...baseProps, ...props }),
        ),
      )
    })
  }

  /** 走原生 value setter + input 事件，绕开 React 受控输入的 value tracker。 */
  const typeCompanyName = (value: string) => {
    const input = container.querySelector<HTMLInputElement>('input')
    if (!input) throw new Error('未找到结算主体名称输入框')
    act(() => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  const headerName = () =>
    container.querySelector('.company-settings-editor__name')?.textContent

  it('渲染左右分栏工作台、扁平分段与主体列表', () => {
    renderForm()
    expect(container.textContent).toContain('公司A')
    expect(container.textContent).toContain('主体资料')
    expect(container.textContent).toContain('结算银行')
    expect(container.textContent).toContain('补充说明')
    expect(container.querySelector('.company-settings-workbench')).toBeTruthy()
    expect(container.querySelector('.company-settings-sidebar')).toBeTruthy()
    expect(container.querySelector('.company-settings-editor')).toBeTruthy()
    expect(
      container.querySelector('.company-subject-selector-list'),
    ).toBeTruthy()
    // 无折叠面板、无编辑区套卡：编辑区是 3 个扁平分段
    expect(container.querySelector('.ant-collapse')).toBeNull()
    expect(container.querySelector('.company-settings-editor-card')).toBeNull()
    expect(container.querySelectorAll('.company-settings-section').length).toBe(
      3,
    )
  }, 15_000)

  it('右侧页头固定展示主体名称、绿色 StatusTag 状态标签与刷新/保存', () => {
    renderForm()
    expect(headerName()).toBe('公司A')
    const header = container.querySelector('.company-settings-editor__header')
    expect(header?.textContent).toContain(i18n.t('modules.status.normal'))
    const statusTag = header?.querySelector('.ant-tag-green.ant-tag-filled')
    expect(statusTag).toBeTruthy()
    expect(header?.querySelector('.ant-tag-processing')).toBeNull()
    const headerButtons = Array.from(
      header?.querySelectorAll('button') ?? [],
    ).map((button) => button.textContent ?? '')
    expect(headerButtons.some((text) => text.includes('刷新'))).toBe(true)
    expect(headerButtons.some((text) => text.includes('保存'))).toBe(true)
  })

  it('编辑后页头实时出现「未保存更改」轻提示且主体名跟随输入', async () => {
    renderForm()
    expect(container.textContent).not.toContain(
      i18n.t('system.company.unsavedChanges'),
    )
    typeCompanyName('公司A-改')
    // `Form.useWatch` 的订阅更新落在下一轮微任务，补一次 act 刷新
    await act(async () => {})
    expect(container.textContent).toContain(
      i18n.t('system.company.unsavedChanges'),
    )
    expect(headerName()).toBe('公司A-改')
  })

  it('无选中主体时渲染空态与新增入口', () => {
    renderForm({ selectedId: '', companies: [] })
    expect(container.querySelector('.ant-empty')).toBeTruthy()
    const createButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('新增主体'),
    )
    expect(createButton).toBeTruthy()
    act(() => {
      createButton?.click()
    })
    expect(baseProps.onCreateDraft).toHaveBeenCalled()
  })

  it('新建草稿时左侧列表顶部出现高亮草稿条目且页头显示草稿名称', () => {
    renderForm({ selectedId: 'new' })
    const draftItem = container.querySelector(
      '.company-subject-selector-item.is-draft',
    )
    expect(draftItem).toBeTruthy()
    expect(draftItem?.textContent).toContain(
      i18n.t('system.company.draftSubject'),
    )
    expect(headerName()).toBe(i18n.t('system.company.draftSubject'))
  })
})
