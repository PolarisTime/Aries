// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import i18n from 'i18next'
import type { OperationLogPage } from '@/api/system/operation-logs'

const api = vi.hoisted(() => ({
  fetchOperationLogs: vi.fn(),
  fetchOperationLogSummary: vi.fn(),
}))

vi.mock('@/api/system/operation-logs', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/api/system/operation-logs')>()
  return {
    ...actual,
    fetchOperationLogs: api.fetchOperationLogs,
    fetchOperationLogSummary: api.fetchOperationLogSummary,
  }
})

vi.mock('@/utils/antd-app', () => ({
  message: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
  modal: { confirm: vi.fn() },
}))

import { OperationLogPage as Page } from './OperationLogPage'

const LOG_OK = {
  id: '1',
  logNo: 'OP1',
  operatorName: '张三',
  loginName: 'zhangsan',
  moduleName: '供应商报价表',
  actionType: '修改',
  businessNo: 'SUP-1',
  requestMethod: 'PUT',
  requestPath: '/api/v2.0/supplier-price-lists/1/items',
  clientIp: '10.0.0.1',
  resultStatus: 'SUCCESS',
  operationTime: '2026-10-28T10:00:00',
  statusCode: 200,
  durationMs: 320,
  requestBody: { items: [{ price: 3280 }] },
  operationCategory: 'BUSINESS',
}

const LOG_FAILED = {
  ...LOG_OK,
  id: '2',
  logNo: 'OP2',
  resultStatus: 'FAILED',
  statusCode: 409,
  durationMs: 1200,
  errorCode: '4090',
  errorMessage: '库存不足',
  requestBody: { password: '***' },
}

const pageResponse: OperationLogPage = {
  content: [LOG_OK, LOG_FAILED],
  totalElements: 2,
  totalPages: 1,
  currentPage: 0,
  pageSize: 30,
  hasMore: false,
}

const summary = {
  total: 2,
  successCount: 1,
  failedCount: 1,
  avgDurationMs: 760,
  byDay: [{ date: '2026-10-28', total: 2, failed: 1 }],
  topFailedModules: [{ moduleName: '供应商报价表', count: 1 }],
}

describe('操作日志页（重做版）', () => {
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

    api.fetchOperationLogs.mockReset().mockResolvedValue(pageResponse)
    api.fetchOperationLogSummary.mockReset().mockResolvedValue(summary)

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
    document.body.innerHTML = ''
  })

  const flush = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  async function render() {
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Page) as ReactNode,
        ),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()
  }

  const click = async (node: Element | null | undefined) => {
    await act(async () => {
      node?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()
  }

  /** 展开高级筛选（操作人/单据号等条件默认折叠，保持筛选条 1 行）。 */
  async function expandFilters() {
    const toggle = Array.from(container.querySelectorAll('button')).find(
      (button) =>
        (button.textContent ?? '').includes(
          i18n.t('modules.pages.operationLog.advancedFilters'),
        ),
    )
    expect(toggle).toBeTruthy()
    await click(toggle)
  }

  const typeInto = async (input: HTMLInputElement | null, value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(input, value)
      input?.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()
  }

  it('渲染概览带、趋势与表格，失败行直接显示失败原因', async () => {
    await render()

    expect(container.textContent).toContain(
      i18n.t('modules.pages.operationLog.summaryTotal'),
    )
    expect(container.textContent).toContain('4090: 库存不足')
    // 结果列与时间列在表格里（不再被挤到屏幕外）
    expect(container.textContent).toContain('成功')
    expect(container.textContent).toContain('失败')
    // 概览带收敛成单块等高条
    expect(container.querySelector('.oplog-summary')).not.toBeNull()
  })

  it('操作人输入先进草稿，回车后才带上 operatorName 重新查询', async () => {
    await render()
    await expandFilters()

    const operator = container.querySelector<HTMLInputElement>(
      `input[aria-label="${i18n.t('modules.pages.operationLog.operatorFilter')}"]`,
    )
    expect(operator).not.toBeNull()

    // 草稿态：只敲键盘不提交，不应再触发请求（改造前每个字符都会打两次）
    const beforeTyping = api.fetchOperationLogs.mock.calls.length
    await typeInto(operator, '张三')
    expect(api.fetchOperationLogs.mock.calls.length).toBe(beforeTyping)

    await act(async () => {
      operator?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()

    const calls = api.fetchOperationLogs.mock.calls
    expect(calls.length).toBeGreaterThan(beforeTyping)
    expect(calls.at(-1)?.[0]).toMatchObject({ operatorName: '张三', page: 0 })
  })

  it('快捷筛选「仅失败」把 resultStatus=失败 传给后端', async () => {
    await render()
    const failedTab = Array.from(
      container.querySelectorAll('.ant-segmented-item-label'),
    ).find((node) =>
      (node.textContent ?? '').includes(
        i18n.t('modules.pages.operationLog.quickFailed'),
      ),
    )
    expect(failedTab).toBeTruthy()
    await click(failedTab)
    await flush()

    const calls = api.fetchOperationLogs.mock.calls
    expect(calls.at(-1)?.[0]).toMatchObject({ resultStatus: 'FAILED' })
  })

  it('点整行（不再是固定「详情」列）打开居中弹窗（零 Drawer），展示请求体、失败原因 Alert 与同单据时间线', async () => {
    await render()
    // 右侧固定的「详情」操作列已移除
    expect(
      Array.from(container.querySelectorAll('button')).some((button) =>
        (button.getAttribute('aria-label') ?? '').includes('OP2'),
      ),
    ).toBe(false)

    const failedRow = container.querySelector<HTMLTableRowElement>(
      'tr.oplog-row--failed',
    )
    expect(failedRow).not.toBeNull()
    expect(failedRow?.getAttribute('title')).toBe(
      i18n.t('modules.pages.operationLog.rowDetailHint'),
    )
    expect(failedRow?.getAttribute('aria-label')).toContain('OP2')

    await click(failedRow)
    await flush()

    const modal = document.querySelector('.oplog-detail-modal')
    expect(modal).not.toBeNull()
    expect(document.querySelector('.ant-drawer')).toBeNull()
    expect(document.body.textContent).toContain('库存不足')
    expect(document.body.textContent).toContain(
      i18n.t('modules.pages.operationLog.sectionRequest'),
    )
    // 失败原因升级成 error Alert，同单据记录升级成可点击时间线
    expect(document.querySelector('.oplog-failure-alert')).not.toBeNull()
    expect(document.querySelector('.oplog-timeline-link')).not.toBeNull()
  })

  it('空值统一渲染短横线 - 且结果列对齐 StatusTag filled 语义样式', async () => {
    api.fetchOperationLogs.mockResolvedValueOnce({
      ...pageResponse,
      content: [
        {
          ...LOG_OK,
          operatorName: '',
          businessNo: '',
          clientIp: '',
        },
        LOG_FAILED,
      ],
    })
    await render()

    const tbodyText = container.querySelector('tbody')?.textContent ?? ''
    expect(tbodyText).not.toContain('—')
    const dashCells = [...container.querySelectorAll('tbody td')].filter(
      (cell) => cell.textContent?.trim() === '-',
    )
    expect(dashCells.length).toBeGreaterThanOrEqual(3)
    expect(
      container.querySelectorAll('tbody .ant-tag-filled').length,
    ).toBeGreaterThanOrEqual(2)
  })

  it('表格带 bordered 且中间结果列不设 fixed:right 避免遮挡后续列', async () => {
    await render()

    expect(container.querySelector('.ant-table-bordered')).not.toBeNull()
    const headers = Array.from(container.querySelectorAll('thead th'))
    const resultHeader = headers.find((th) =>
      (th.textContent ?? '').includes(
        i18n.t('modules.pages.operationLog.result'),
      ),
    )
    expect(resultHeader).toBeTruthy()
    expect(resultHeader?.className).not.toContain('ant-table-cell-fix-right')
    expect(resultHeader?.className).not.toContain('ant-table-cell-fix-end')
  })

  it('日志查询失败时渲染错误 Alert 与重试按钮且不渲染空表格，点重试可恢复', async () => {
    api.fetchOperationLogs.mockRejectedValueOnce(new Error('服务暂时不可用'))
    await render()

    const alert = container.querySelector('.ant-alert-error')
    expect(alert).not.toBeNull()
    expect(alert?.textContent).toContain(i18n.t('emptyState.error.title'))
    expect(alert?.textContent).toContain('服务暂时不可用')
    expect(container.querySelector('.oplog-table')).toBeNull()

    const retryButton = Array.from(
      alert?.querySelectorAll('button') ?? [],
    ).find((button) =>
      (button.textContent ?? '')
        .replace(/\s+/g, '')
        .includes(i18n.t('common.retry')),
    )
    expect(retryButton).toBeTruthy()

    api.fetchOperationLogs.mockResolvedValueOnce(pageResponse)
    await click(retryButton)
    await flush()

    expect(container.querySelector('.ant-alert-error')).toBeNull()
    expect(container.querySelector('.oplog-table')).not.toBeNull()
  })
})
