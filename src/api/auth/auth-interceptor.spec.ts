import axios from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { messageErrorMock, handleAuthFailureMock } = vi.hoisted(() => ({
  messageErrorMock: vi.fn(),
  handleAuthFailureMock: vi.fn(),
}))

vi.mock('@/utils/antd-app', () => ({
  message: {
    error: messageErrorMock,
  },
}))

vi.mock('@/api/auth/auth-state', () => ({
  handleAuthFailure: handleAuthFailureMock,
  isAuthSessionSupersededError: () => false,
  refreshAccessToken: vi.fn(),
  retryWithToken: vi.fn(),
}))

vi.mock('@/utils/storage', () => ({
  getToken: () => 'test-token',
}))

import { readRequestError } from '@/api/core/request-errors'
import { setupAuthInterceptors } from './auth-interceptor'

describe('auth-interceptor handled 标记准确性（C13）', () => {
  beforeEach(() => {
    messageErrorMock.mockReset()
    handleAuthFailureMock.mockReset()
  })

  function createClientWithMockAdapter(
    adapter: (config: Record<string, unknown>) => Promise<never>,
  ) {
    const client = axios.create({
      baseURL: '/api/v2.0',
      adapter: adapter as never,
    })
    setupAuthInterceptors(client)
    return client
  }

  it('断网/后端不可达时不弹全局 toast，且不标 handled=true（交给调用方 showError）', async () => {
    const client = createClientWithMockAdapter((config) =>
      Promise.reject(
        new axios.AxiosError(
          'Network Error',
          'ERR_NETWORK',
          config as never,
          {},
        ),
      ),
    )

    let caught: unknown
    try {
      await client.post('/auth/login', {})
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(Error)
    expect(messageErrorMock).not.toHaveBeenCalled()
    expect(handleAuthFailureMock).not.toHaveBeenCalled()
    expect(readRequestError(caught).handled).toBe(false)
  })

  it('GET 请求失败时不弹全局 toast，且不标 handled=true', async () => {
    const client = createClientWithMockAdapter((config) =>
      Promise.reject(
        new axios.AxiosError(
          'Server Error',
          'ERR_BAD_RESPONSE',
          config as never,
          {},
          {
            status: 500,
            statusText: 'Internal Server Error',
            headers: {},
            config: config as never,
            data: { message: '详情加载失败' },
          },
        ),
      ),
    )

    let caught: unknown
    try {
      await client.get('/sales-orders/1')
    } catch (err) {
      caught = err
    }

    expect(messageErrorMock).not.toHaveBeenCalled()
    expect(readRequestError(caught).handled).toBe(false)
    expect(readRequestError(caught).status).toBe(500)
  })

  it('suppressGlobalErrorToast 写请求失败时不弹 toast，且不标 handled=true', async () => {
    const client = createClientWithMockAdapter((config) =>
      Promise.reject(
        new axios.AxiosError(
          'Bad Request',
          'ERR_BAD_REQUEST',
          config as never,
          {},
          {
            status: 422,
            statusText: 'Unprocessable Entity',
            headers: {},
            config: config as never,
            data: { message: '校验失败' },
          },
        ),
      ),
    )

    let caught: unknown
    try {
      await client.post('/sales-orders', {}, {
        suppressGlobalErrorToast: true,
      } as never)
    } catch (err) {
      caught = err
    }

    expect(messageErrorMock).not.toHaveBeenCalled()
    expect(readRequestError(caught).handled).toBe(false)
  })

  it('普通 POST 写请求失败弹全局 toast，并标 handled=true 防止重复提示', async () => {
    const client = createClientWithMockAdapter((config) =>
      Promise.reject(
        new axios.AxiosError(
          'Bad Request',
          'ERR_BAD_REQUEST',
          config as never,
          {},
          {
            status: 422,
            statusText: 'Unprocessable Entity',
            headers: {},
            config: config as never,
            data: { message: '数量不足' },
          },
        ),
      ),
    )

    let caught: unknown
    try {
      await client.post('/sales-orders', {})
    } catch (err) {
      caught = err
    }

    expect(messageErrorMock).toHaveBeenCalledWith('数量不足')
    expect(readRequestError(caught).handled).toBe(true)
  })
})
