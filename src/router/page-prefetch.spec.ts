import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  listBusinessModuleMock,
  loadBusinessPageConfigMock,
  getRuntimeConfigMock,
} = vi.hoisted(() => ({
  listBusinessModuleMock: vi.fn(),
  loadBusinessPageConfigMock: vi.fn(),
  getRuntimeConfigMock: vi.fn(),
}))

vi.mock('@/api/business/business-listing', () => ({
  listBusinessModule: listBusinessModuleMock,
}))

vi.mock('@/config/business-page-loader', () => ({
  loadBusinessPageConfig: loadBusinessPageConfigMock,
}))

vi.mock('@/api/system/runtime-config', () => ({
  getRuntimeConfig: getRuntimeConfigMock,
}))

vi.mock('@/router/view-loaders', () => ({
  preloadView: vi.fn(),
}))

import { QUERY_KEYS } from '@/constants/query-keys'
import { queryClient } from '@/lib/query-client'
import { prefetchListData } from './page-prefetch'

describe('page-prefetch 与 useInfiniteBusinessItems 7 元组缓存键对齐（C14）', () => {
  beforeEach(() => {
    queryClient.clear()
    listBusinessModuleMock.mockReset().mockResolvedValue({
      code: 0,
      data: { rows: [], total: 0 },
    })
    loadBusinessPageConfigMock.mockReset()
    getRuntimeConfigMock.mockReset().mockResolvedValue({
      ui: { defaultPageSize: 30 },
    })
  })

  it('无 defaultSort 的业务列表预取键与组件 7 元组查询键完全一致', async () => {
    loadBusinessPageConfigMock.mockResolvedValue({
      key: 'sales-order',
      filters: [],
    })

    await prefetchListData({
      key: 'sales-order',
      titleKey: 'pages.sales-order',
      menuKey: '/sales-order',
      view: 'business-grid',
      icon: 'FileDoneOutlined',
      moduleKey: 'sales-order',
    })

    const expectedKey = QUERY_KEYS.businessGridList(
      'sales-order',
      {},
      1,
      30,
      '',
      '',
    )
    expect(expectedKey).toHaveLength(7)
    expect(queryClient.getQueryData(expectedKey)).toEqual({
      code: 0,
      data: { rows: [], total: 0 },
    })
  })

  it('带 defaultSort 的模块（如 operation-log）将排序字段纳入预取键与请求参数', async () => {
    loadBusinessPageConfigMock.mockResolvedValue({
      key: 'operation-log',
      filters: [],
      defaultSort: { field: 'operationTime', direction: 'desc' },
    })

    await prefetchListData({
      key: 'operation-log',
      titleKey: 'pages.operation-log',
      menuKey: '/operation-log',
      view: 'business-grid',
      icon: 'FileTextOutlined',
      moduleKey: 'operation-log',
    })

    const expectedKey = QUERY_KEYS.businessGridList(
      'operation-log',
      {},
      1,
      30,
      'operationTime',
      'desc',
    )
    expect(queryClient.getQueryData(expectedKey)).toEqual({
      code: 0,
      data: { rows: [], total: 0 },
    })
    expect(listBusinessModuleMock).toHaveBeenCalledWith(
      'operation-log',
      {},
      {
        currentPage: 1,
        pageSize: 30,
        sortBy: 'operationTime',
        sortDirection: 'desc',
      },
      expect.objectContaining({ signal: expect.anything() }),
    )
  })
})
