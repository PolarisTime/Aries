// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { ProjectOpeningBalanceToolbar } from './ProjectOpeningBalanceToolbar'

const baseProps = () => ({
  canCreate: true,
  projectSelectOptions: [{ label: '项目甲', value: '101' }],
  customerSelectOptions: [{ label: '客户甲', value: '201' }],
  settlementCompanies: [{ label: '主体A', value: '10' }],
  projectsLoading: false,
  customersLoading: false,
  companiesLoading: false,
  refreshLoading: false,
  cutoffRange: null,
  keyword: '',
  onProjectChange: vi.fn(),
  onCustomerChange: vi.fn(),
  onCompanyChange: vi.fn(),
  onBalanceTypeChange: vi.fn(),
  onStatusChange: vi.fn(),
  onCutoffRangeChange: vi.fn(),
  onKeywordChange: vi.fn(),
  onCreate: vi.fn(),
  onRefresh: vi.fn(),
  onSearch: vi.fn(),
  onReset: vi.fn(),
})

describe('ProjectOpeningBalanceToolbar 命令区与筛选栏布局', () => {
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

  const renderToolbar = (
    overrides: Partial<ReturnType<typeof baseProps>> = {},
  ) => {
    const props = { ...baseProps(), ...overrides }
    act(() => {
      root.render(createElement(ProjectOpeningBalanceToolbar, props))
    })
    return props
  }

  it('将主操作新建按钮与刷新移出狭窄筛选右栏至独立命令区，避免挤压截止日期区间选择器', () => {
    const props = renderToolbar()
    const createLabel = i18n.t('openingBalance.createButton')

    const filterActions = container.querySelector('.finance-filter-actions')
    expect(filterActions).toBeTruthy()
    expect(filterActions?.textContent).not.toContain(createLabel)

    const commandRegion = container.querySelector('.module-grid-command-region')
    expect(commandRegion).toBeTruthy()
    const createButton = Array.from(
      commandRegion?.querySelectorAll('button') ?? [],
    ).find((button) => button.textContent?.includes(createLabel))
    expect(createButton).toBeTruthy()

    const rangeField = container.querySelector<HTMLElement>(
      '.module-filter-field-range',
    )
    expect(rangeField?.style.gridColumn).toBe('span 2')

    act(() => {
      createButton?.click()
    })
    expect(props.onCreate).toHaveBeenCalledTimes(1)
  })

  it('无新建权限时不展示新建按钮，但保留刷新入口', () => {
    const props = renderToolbar({ canCreate: false })
    const createLabel = i18n.t('openingBalance.createButton')

    const commandRegion = container.querySelector('.module-grid-command-region')
    const createButton = Array.from(
      commandRegion?.querySelectorAll('button') ?? [],
    ).find((button) => button.textContent?.includes(createLabel))
    expect(createButton).toBeUndefined()

    const refreshButton = commandRegion?.querySelector<HTMLButtonElement>(
      'button[aria-label="刷新"]',
    )
    expect(refreshButton).toBeTruthy()
    act(() => {
      refreshButton?.click()
    })
    expect(props.onRefresh).toHaveBeenCalledTimes(1)
  })
})
