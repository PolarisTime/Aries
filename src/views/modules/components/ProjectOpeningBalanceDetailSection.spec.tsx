// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { useAuthStore } from '@/stores/authStore'
import { PROJECT_OPENING_BALANCE_PERMISSIONS } from '@/views/finance/project-opening-balance-model'
import { ProjectOpeningBalanceDetailSection } from './ProjectOpeningBalanceDetailSection'

const navigateMock = vi.hoisted(() => vi.fn())
const getProjectOpeningBalanceSummaryMock = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigateMock,
}))

vi.mock('@/api/finance/project-opening-balances', () => ({
  getProjectOpeningBalanceSummary: getProjectOpeningBalanceSummaryMock,
}))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('ProjectOpeningBalanceDetailSection（方案 B 原生指标块）', () => {
  let host: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    navigateMock.mockReset()
    getProjectOpeningBalanceSummaryMock.mockReset().mockResolvedValue({
      openingReceivableAmount: 12000,
      openingSettledAmount: 5000,
      openingRemainingAmount: 7000,
      openingAdvanceAmount: 1500,
      openingNetBalance: 5500,
      draftCount: 2,
    })
    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: 'u1',
        userName: '测试用户',
        loginName: 'tester',
        permissions: [PROJECT_OPENING_BALANCE_PERMISSIONS.READ],
      },
    })
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    queryClient.clear()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('以方案 B 标题栏 + 4 列原生指标卡呈现期初往来，不再嵌套外层 Card/Descriptions', async () => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(ProjectOpeningBalanceDetailSection, {
            projectId: 'proj-1',
          }),
        ),
      )
    })

    await vi.waitFor(() => {
      expect(host.querySelectorAll('.module-detail-metric')).toHaveLength(4)
    })

    expect(
      host.querySelector('.module-detail-info__title')?.textContent,
    ).toContain('项目期初往来')
    // 4 张指标块本身是原生 AntD v6 Card（.module-detail-metric），但外层不再嵌套容器 Card 或 Descriptions
    expect(
      host.querySelectorAll('.ant-card:not(.module-detail-metric)'),
    ).toHaveLength(0)
    expect(host.querySelector('.ant-descriptions')).toBeNull()
    expect(host.textContent).toContain('¥12000.00')
    expect(host.textContent).toContain('¥5000.00')
    expect(host.textContent).toContain('¥7000.00')
    expect(host.textContent).toContain('¥1500.00')
  })
})
