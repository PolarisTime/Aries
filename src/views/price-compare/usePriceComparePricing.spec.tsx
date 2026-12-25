// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PriceSheet } from './types'

const api = vi.hoisted(() => ({
  fetchMaterialPriceMatches: vi.fn(),
  fetchSteelQuoteCalendars: vi.fn(),
}))

vi.mock('@/api/market/steel-quotes', () => api)
vi.mock('@/utils/antd-app', () => ({
  message: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}))

import { usePriceComparePricing } from './usePriceComparePricing'

const sheet: PriceSheet = {
  id: 's1',
  name: '批次',
  status: 'QUOTING',
  projectId: 'p1',
  projectName: '项目',
  orderDate: '2026-09-22',
  refDate: '2026-09-22',
  refPeriod: '上午',
  lengthPremium: 30,
  inputs: {},
  rows: [],
}

describe('usePriceComparePricing 数据源联动', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(() => {
    api.fetchMaterialPriceMatches.mockReset().mockResolvedValue([])
    api.fetchSteelQuoteCalendars.mockReset().mockResolvedValue([])
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      await Promise.resolve()
    })
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
  })

  function Harness({
    source,
    region,
    data = {},
    quoteConfigReady = true,
  }: {
    source?: 'MYSTEEL' | 'STEELX'
    region?: string
    data?: Record<
      string,
      Record<string, Record<string, Record<string, Record<string, number>>>>
    >
    quoteConfigReady?: boolean
  }) {
    usePriceComparePricing({
      active: sheet,
      data,
      isAuthenticated: true,
      quoteSource: source,
      quoteRegion: region,
      quoteConfigReady,
    })
    return null
  }

  async function render(
    source?: 'MYSTEEL' | 'STEELX',
    region?: string,
    extra?: {
      data?: Record<
        string,
        Record<string, Record<string, Record<string, Record<string, number>>>>
      >
      quoteConfigReady?: boolean
    },
  ) {
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Harness, { source, region, ...extra }),
        ),
      )
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  it('日历请求按数据源/地区区分(西本不复用 Mysteel 时段)', async () => {
    await render('STEELX', '杭州')
    const last = api.fetchSteelQuoteCalendars.mock.calls.at(-1)
    // 参数: (from, to, signal, source, region)
    expect(last?.[3]).toBe('STEELX')
    expect(last?.[4]).toBe('杭州')
  })

  it('日历未加载时回退单据时段, 发出非空时段请求', async () => {
    // 日历返回空 → calendarPeriods 为空 → 应回退 sheet.refPeriod(上午)
    await render('STEELX', '杭州')
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    const calls = api.fetchMaterialPriceMatches.mock.calls
    // 至少一次请求携带 period=上午
    expect(calls.some((c) => c[1] === '上午')).toBe(true)
  })

  it('同日同时段跨地区/跨数据源切换必须发起新地区网价请求，绝不因其它分桶已有数据跳过（B8）', async () => {
    const hangzhouData = {
      '2026-09-22': {
        上午: { 中天: { '螺纹钢|HRB400E': { '12': 3300 } } },
      },
    }
    await render('MYSTEEL', '杭州', { data: hangzhouData })
    expect(
      api.fetchMaterialPriceMatches.mock.calls.some(
        (c) => c[2]?.source === 'MYSTEEL' && c[2]?.region === '杭州',
      ),
    ).toBe(true)

    api.fetchMaterialPriceMatches.mockClear()
    await render('MYSTEEL', '上海', { data: hangzhouData })
    expect(
      api.fetchMaterialPriceMatches.mock.calls.some(
        (c) => c[2]?.source === 'MYSTEEL' && c[2]?.region === '上海',
      ),
    ).toBe(true)

    api.fetchMaterialPriceMatches.mockClear()
    await render('STEELX', '杭州', { data: hangzhouData })
    expect(
      api.fetchMaterialPriceMatches.mock.calls.some(
        (c) => c[2]?.source === 'STEELX' && c[2]?.region === '杭州',
      ),
    ).toBe(true)
  })

  it('项目取价配置未就绪（quoteConfigReady=false）时不提前用默认地区发请求（B8）', async () => {
    await render(undefined, undefined, { quoteConfigReady: false })
    expect(api.fetchSteelQuoteCalendars).not.toHaveBeenCalled()
    expect(api.fetchMaterialPriceMatches).not.toHaveBeenCalled()

    await render('MYSTEEL', '上海', { quoteConfigReady: true })
    expect(
      api.fetchMaterialPriceMatches.mock.calls.some(
        (c) => c[2]?.source === 'MYSTEEL' && c[2]?.region === '上海',
      ),
    ).toBe(true)
  })
})
