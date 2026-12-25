// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { CompanySettingProfile } from '@/api/system/company-settings'
import { STATUS } from '@/constants/status-constants'
import { CompanySubjectList } from './company-subject-list'

const companies: CompanySettingProfile[] = [
  {
    id: '1',
    companyName: '公司A',
    taxNo: 'TAX-A',
    status: STATUS.NORMAL,
    remark: '',
    settlementAccounts: [],
  },
  {
    id: '2',
    companyName: '',
    taxNo: '',
    status: STATUS.DISABLED,
    remark: '',
    settlementAccounts: [],
  },
] as CompanySettingProfile[]

const baseProps = {
  companies,
  selectedId: '1',
  isDraft: false,
  deletingId: null,
  onCreate: vi.fn(),
  onDelete: vi.fn(),
  onSelect: vi.fn(),
}

describe('CompanySubjectList 渲染冒烟', () => {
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

  const renderList = (props: Partial<typeof baseProps> = {}) => {
    act(() => {
      root.render(createElement(CompanySubjectList, { ...baseProps, ...props }))
    })
  }

  it('渲染公司列表与选中态，正常状态使用绿色 StatusTag', () => {
    renderList()
    expect(container.textContent).toContain('公司A')
    expect(container.textContent).toContain('TAX-A')
    expect(container.textContent).toContain(i18n.t('modules.status.normal'))
    expect(container.textContent).toContain(i18n.t('modules.status.disabled'))
    expect(
      container.querySelector('.ant-tag-green.ant-tag-filled'),
    ).toBeTruthy()
    expect(container.querySelector('.ant-tag-processing')).toBeNull()
    const activeItem = container.querySelector(
      '.company-subject-selector-item.is-active',
    )
    expect(activeItem).toBeTruthy()
  })

  it('点击主体触发 onSelect，删除按钮不冒泡选中', () => {
    renderList()
    const mainButton = container.querySelector<HTMLButtonElement>(
      '.company-subject-selector-main',
    )
    act(() => {
      mainButton?.click()
    })
    expect(baseProps.onSelect).toHaveBeenCalledWith('1')

    const deleteButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="删除结算主体"]',
    )
    expect(deleteButton).toBeTruthy()
    act(() => {
      deleteButton?.click()
    })
    expect(baseProps.onDelete).toHaveBeenCalledWith('1')
    expect(baseProps.onSelect).toHaveBeenCalledTimes(1)
  })

  it('isDraft 时列表顶部呈现高亮的「新建主体（草稿）」条目', () => {
    renderList({ isDraft: true })
    const draftItem = container.querySelector(
      '.company-subject-selector-item.is-draft',
    )
    expect(draftItem).toBeTruthy()
    expect(draftItem?.classList.contains('is-active')).toBe(true)
    expect(draftItem?.textContent).toContain(
      i18n.t('system.company.draftSubject'),
    )
    expect(draftItem?.textContent).toContain(i18n.t('system.company.draftHint'))
    // 草稿条目必须是列表首项，明确处于新建上下文
    expect(
      container.querySelector(
        '.company-subject-selector-list > .company-subject-selector-item',
      ),
    ).toBe(draftItem)
    // 已在新建上下文中，「新增主体」不可重复触发
    const createButton = Array.from(container.querySelectorAll('button')).find(
      (button) =>
        button.textContent?.includes(i18n.t('system.company.addSubject')),
    )
    expect(createButton?.disabled).toBe(true)
  })

  it('无公司时渲染空态', () => {
    renderList({ companies: [] })
    expect(container.querySelector('.ant-empty')).toBeTruthy()
  })
})
