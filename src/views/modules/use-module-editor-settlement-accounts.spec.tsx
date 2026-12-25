// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STATUS } from '@/constants/status-constants'

const listCompanySettingsMock = vi.hoisted(() => vi.fn())

vi.mock('@/api/system/company-settings', () => ({
  listCompanySettings: listCompanySettingsMock,
}))

import { useModuleEditorSettlementAccounts } from './use-module-editor-settlement-accounts'

describe('useModuleEditorSettlementAccounts（C10）', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient
  let latest: Array<{ label: string; value: string }> = []

  function Probe({ companyId }: { companyId: string }) {
    latest = useModuleEditorSettlementAccounts({
      open: true,
      enabled: true,
      settlementCompanyId: companyId,
    })
    return null
  }

  beforeEach(() => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    listCompanySettingsMock.mockReset()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    latest = []
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
  })

  it('同时过滤 STATUS.DISABLED 英文码与历史中文「停用」账户，仅保留启用账户', async () => {
    listCompanySettingsMock.mockResolvedValue([
      {
        id: '100',
        companyName: '主体甲',
        settlementAccounts: [
          {
            id: '1',
            accountName: '启用账户',
            status: STATUS.NORMAL,
          },
          {
            id: '2',
            accountName: '英文停用账户',
            status: STATUS.DISABLED,
          },
          {
            id: '3',
            accountName: '中文停用账户',
            status: '停用',
          },
        ],
      },
    ])

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Probe, { companyId: '100' }),
        ),
      )
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })

    expect(latest).toEqual([{ label: '启用账户', value: '1' }])
  })
})
