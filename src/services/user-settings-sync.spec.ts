// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/constants/storage'

const getUserAccountSettingsMock = vi.hoisted(() => vi.fn())
const saveUserAccountSettingsMock = vi.hoisted(() => vi.fn())
const messageWarningMock = vi.hoisted(() => vi.fn())

vi.mock('@/api/system/user-preferences', () => ({
  getUserAccountSettings: getUserAccountSettingsMock,
  saveUserAccountSettings: saveUserAccountSettingsMock,
}))
vi.mock('@/utils/antd-app', () => ({
  message: {
    warning: messageWarningMock,
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}))
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}))

import {
  activateUserSettingsSync,
  bootstrapUserSettings,
  flushUserSettings,
  getUserSettingsSyncSnapshot,
  loadUserAccountSettings,
  mergeUserSectionValues,
  patchUserSection,
  readSection,
  resetUserSettingsSyncForTests,
  subscribeUserSection,
} from './user-settings-sync'

const MIRROR_KEY = (userKey: string) =>
  `${STORAGE_KEYS.userSettingsPrefix}${userKey}`

function signIn(id: string) {
  window.localStorage.setItem(
    STORAGE_KEYS.user,
    JSON.stringify({ id, loginName: id }),
  )
}

function emptySettings() {
  return { version: 2, sections: {}, pages: {} }
}

function mirrorOf(userKey: string): {
  sections: Record<string, { value: unknown }>
} {
  const raw = window.localStorage.getItem(MIRROR_KEY(userKey))
  return raw ? JSON.parse(raw) : { sections: {} }
}

/** 排空微任务（mock 的 Promise 在假定时器下要显式推进）。 */
async function settle() {
  await vi.advanceTimersByTimeAsync(0)
}

describe('用户设置同步引擎', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    resetUserSettingsSyncForTests()
    getUserAccountSettingsMock.mockReset()
    saveUserAccountSettingsMock.mockReset()
    messageWarningMock.mockReset()
    getUserAccountSettingsMock.mockResolvedValue(emptySettings())
    saveUserAccountSettingsMock.mockResolvedValue(emptySettings())
    signIn('u1')
  })

  afterEach(() => {
    resetUserSettingsSyncForTests()
    vi.useRealTimers()
  })

  it('1s 防抖把同一窗口内的多个分片合并成一次 PUT', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()

    patchUserSection('ui', { fontSize: 15 })
    patchUserSection('ui', { themeMode: 'dark' })
    patchUserSection('supplierQuote', {
      openSupplierIds: ['s1'],
      activeSupplierId: 's1',
    })

    // 防抖窗口内不发送
    expect(saveUserAccountSettingsMock).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1000)

    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
    const payload = saveUserAccountSettingsMock.mock.calls[0]?.[0] as Record<
      string,
      { value: unknown }
    >
    expect(Object.keys(payload).sort()).toEqual(['supplierQuote', 'ui'])
    // 同一分片内的多次 patch 合并成一个值
    expect(payload.ui?.value).toMatchObject({ fontSize: 15, themeMode: 'dark' })
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])
  })

  it('启动阶段（远端未到）的本地值：服务端没有该分片时才上传', async () => {
    activateUserSettingsSync('u1')
    // 模拟「本地有、服务端空」：先写本地镜像再启动
    window.localStorage.setItem(
      MIRROR_KEY('u1'),
      JSON.stringify({
        sections: {
          ui: {
            value: { fontSize: 18 },
            clientUpdatedAt: '2026-11-01T00:00:00Z',
          },
        },
      }),
    )
    activateUserSettingsSync(null)
    activateUserSettingsSync('u1')

    await bootstrapUserSettings()
    await settle()
    await vi.advanceTimersByTimeAsync(1000)

    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
    const payload = saveUserAccountSettingsMock.mock.calls[0]?.[0] as Record<
      string,
      { value: unknown }
    >
    expect(payload.ui?.value).toEqual({ fontSize: 18 })
  })

  it('启动阶段本地改动不覆盖服务端已有分片（远端赢）', async () => {
    getUserAccountSettingsMock.mockResolvedValue({
      version: 2,
      sections: {
        ui: {
          value: { fontSize: 12 },
          clientUpdatedAt: '2026-11-10T00:00:00Z',
        },
      },
      pages: {},
    })
    activateUserSettingsSync('u1')
    patchUserSection('ui', { fontSize: 30 })
    await bootstrapUserSettings()
    await settle()

    expect(readSection('ui')).toEqual({ fontSize: 12 })
    // 远端已给出该分片，不应把它当成 dirty 上传
    await vi.advanceTimersByTimeAsync(1000)
    expect(saveUserAccountSettingsMock).not.toHaveBeenCalled()
  })

  it('离线时保留 dirty，online 事件立即补发', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()

    const navigatorSpy = vi
      .spyOn(window.navigator, 'onLine', 'get')
      .mockReturnValue(false)
    patchUserSection('ui', { fontSize: 17 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(saveUserAccountSettingsMock).not.toHaveBeenCalled()
    expect(getUserSettingsSyncSnapshot().dirty).toEqual(['ui'])

    navigatorSpy.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    await settle()

    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])
    navigatorSpy.mockRestore()
  })

  it('网络失败按 1s/2s/4s 指数退避重试且不清空 dirty', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockReset()
    saveUserAccountSettingsMock.mockRejectedValue(new Error('network down'))

    patchUserSection('ui', { fontSize: 16 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)

    // 第 1 次重试：+1s
    await vi.advanceTimersByTimeAsync(1000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(2)

    // 第 2 次重试：+2s
    await vi.advanceTimersByTimeAsync(2000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(3)

    // 第 3 次重试：+4s（不是固定 1s）
    await vi.advanceTimersByTimeAsync(3999)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(4)
    expect(getUserSettingsSyncSnapshot().dirty).toEqual(['ui'])
  })

  it('409 冲突：采用服务端值并提示，不再重试本次批量', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()
    /*
     * 真实后端（leo UserSettingsConflictException）的 409 形状：
     * `sections` 是冲突分片**列表**，分片值在 `serverValue` 映射里。
     * 这里用真形状钉住解析（旧用例用的是 `sections` 对象映射，与后端不一致）。
     */
    saveUserAccountSettingsMock.mockRejectedValue({
      response: {
        status: 409,
        data: {
          status: 409,
          sections: ['ui'],
          serverValue: {
            ui: {
              value: { fontSize: 20, themeMode: 'light' },
              clientUpdatedAt: '2026-11-12T00:00:00Z',
            },
          },
        },
      },
    })

    patchUserSection('ui', { fontSize: 16 })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    expect(messageWarningMock).toHaveBeenCalledTimes(1)
    expect(readSection('ui')).toEqual({ fontSize: 20, themeMode: 'light' })
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])

    // 冲突不重试：再等 2s 也不会再发
    await vi.advanceTimersByTimeAsync(2000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
  })

  /*
   * 服务端存着「未来时间戳」的脏数据（dev 库实测 ui.clientUpdatedAt = 2030-01-01）。
   *
   * 不加保护时：客户端用 new Date() 提交 → 服务端判 incoming < existing → 每次 409 →
   * 每次都"采用服务端值 + 弹提示"，这个分片永远写不回去。契约：采用服务端值之后，
   * 下一次提交的时间戳必须**严格大于**服务端那个未来时间戳，才能自愈。
   */
  it('服务端时间戳在未来（历史脏数据）时，下一次提交必须比它更新，否则该分片永久 409', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()

    saveUserAccountSettingsMock.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          status: 409,
          sections: ['ui'],
          serverValue: {
            ui: {
              value: { fontSize: 20 },
              clientUpdatedAt: '2030-01-01T00:00:00Z',
            },
          },
        },
      },
    })

    patchUserSection('ui', { fontSize: 16 })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    expect(readSection('ui')).toEqual({ fontSize: 20 })

    // 采用服务端值后再改一次：时间戳必须追上 2030，否则服务端仍会 409
    saveUserAccountSettingsMock.mockResolvedValue(emptySettings())
    patchUserSection('ui', { fontSize: 18 })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    const sent = saveUserAccountSettingsMock.mock.calls.at(-1)?.[0] as Record<
      string,
      { clientUpdatedAt: string }
    >
    expect(Date.parse(sent.ui.clientUpdatedAt)).toBeGreaterThan(
      Date.parse('2030-01-01T00:00:00Z'),
    )
  })

  /*
   * 真实链路上的 409 形状：全局拦截器（auth-interceptor）会把 axios 错误重包成
   * `new Error(detail)`，只把 status / code / details 挂在新错误上 —— `response` 已经没了。
   * 只读 `error.response.status` 的旧实现会把这个 409 当成"通用失败"，进入指数退避重试：
   * 每 1/2/4… 秒发一次、每次弹一条提示，而设置永远同步不上去（实测就是这样）。
   *
   * `supplierQuote` 是隐式视图偏好：遇到 409 时按服务端顶层状态恢复并保留本地独有的
   * `materialTabs`、采纳服务端时间戳（下次编辑自动单调追平）、**不弹干扰性 warning**、不重试。
   */
  it('识别拦截器包装后的 supplierQuote 409：静默合并 materialTabs、采纳服务端时间戳且不重试', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()

    const wrapped = Object.assign(
      new Error('设置已在其他设备更新，请采用服务端值：supplierQuote'),
      {
        status: 409,
        code: 4090,
        details: {
          status: 409,
          sections: ['supplierQuote'],
          serverValue: {
            supplierQuote: {
              value: {
                openSupplierIds: ['srv-1'],
                activeSupplierId: 'srv-1',
                materialTabs: {
                  'srv-1': { 直条: 'HRB400' },
                  shared: { 直条: 'HRB400E' },
                },
              },
              clientUpdatedAt: '2030-01-01T00:00:00.000Z',
            },
          },
        },
      },
    )
    saveUserAccountSettingsMock.mockRejectedValueOnce(wrapped)

    patchUserSection('supplierQuote', {
      openSupplierIds: ['local-1'],
      activeSupplierId: 'local-1',
      materialTabs: {
        'local-only': { 盘螺: 'HRB400E' },
        shared: { 直条: 'HRB400', 盘螺: 'HRB400' },
      },
    })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    expect(readSection('supplierQuote')).toEqual({
      openSupplierIds: ['srv-1'],
      activeSupplierId: 'srv-1',
      materialTabs: {
        'local-only': { 盘螺: 'HRB400E' },
        'srv-1': { 直条: 'HRB400' },
        shared: { 直条: 'HRB400E', 盘螺: 'HRB400' },
      },
    })
    // supplierQuote 409 静默自愈，不弹打扰用户的 warning
    expect(messageWarningMock).not.toHaveBeenCalled()
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])

    // 不再重试（旧行为会 1s/2s/4s 反复发）
    await vi.advanceTimersByTimeAsync(4000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)

    // 下一次本地修改自动单调追过服务端时间戳，不再 409
    saveUserAccountSettingsMock.mockResolvedValueOnce(emptySettings())
    patchUserSection('supplierQuote', { activeSupplierId: 'local-only' })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    const sent = saveUserAccountSettingsMock.mock.calls.at(-1)?.[0] as Record<
      string,
      { clientUpdatedAt: string }
    >
    expect(Date.parse(sent.supplierQuote.clientUpdatedAt)).toBeGreaterThan(
      Date.parse('2030-01-01T00:00:00.000Z'),
    )
  })

  it('识别拦截器包装后的 ui 409：采用服务端值、提示一次且不重试', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()

    const wrapped = Object.assign(
      new Error('设置已在其他设备更新，请采用服务端值：ui'),
      {
        status: 409,
        code: 4090,
        details: {
          status: 409,
          sections: ['ui'],
          serverValue: {
            ui: {
              value: { fontSize: 18, themeMode: 'dark' },
              clientUpdatedAt: '2026-11-16T08:25:27.977Z',
            },
          },
        },
      },
    )
    saveUserAccountSettingsMock.mockRejectedValueOnce(wrapped)

    patchUserSection('ui', { fontSize: 14 })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    expect(readSection('ui')).toEqual({ fontSize: 18, themeMode: 'dark' })
    expect(messageWarningMock).toHaveBeenCalledTimes(1)
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])
    await vi.advanceTimersByTimeAsync(4000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
  })

  it('layoutTabs 仅本地持久化：忽略本地 patch、旧镜像残留与远端历史分片，绝不发 PUT', async () => {
    window.localStorage.setItem(
      MIRROR_KEY('u1'),
      JSON.stringify({
        sections: {
          layoutTabs: {
            value: { tabs: [{ pathname: '/sales-order' }] },
            clientUpdatedAt: '2026-12-20T00:00:00Z',
          },
        },
      }),
    )
    getUserAccountSettingsMock.mockResolvedValue({
      version: 2,
      sections: {
        layoutTabs: {
          value: { tabs: [{ pathname: '/purchase-order' }] },
          clientUpdatedAt: '2026-12-19T00:00:00Z',
        },
      },
      pages: {},
    })
    const listener = vi.fn()
    activateUserSettingsSync('u1')
    subscribeUserSection('layoutTabs', listener)

    await bootstrapUserSettings()
    await settle()

    patchUserSection('layoutTabs', {
      tabs: [{ pathname: '/dashboard' }],
      activeTabPath: '/dashboard',
    })
    await vi.advanceTimersByTimeAsync(2000)

    expect(readSection('layoutTabs')).toBeNull()
    expect(listener).not.toHaveBeenCalled()
    expect(saveUserAccountSettingsMock).not.toHaveBeenCalled()
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])
  })

  it('同浏览器另一标签页已写入更新的 supplierQuote 镜像时，写前自动追平基线与时间戳', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()

    // 模拟另一标签页写入 localStorage（尚未投递 storage 事件）
    window.localStorage.setItem(
      MIRROR_KEY('u1'),
      JSON.stringify({
        sections: {
          supplierQuote: {
            value: {
              openSupplierIds: ['s1'],
              activeSupplierId: 's1',
              materialTabs: { s1: { 直条: 'HRB400' } },
            },
            clientUpdatedAt: '2030-06-01T00:00:00.000Z',
          },
        },
      }),
    )

    patchUserSection('supplierQuote', {
      materialTabs: { s2: { 直条: 'HRB400E' } },
    })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    const payload = saveUserAccountSettingsMock.mock.calls[0]?.[0] as Record<
      string,
      {
        value: {
          openSupplierIds?: string[]
          materialTabs?: Record<string, unknown>
        }
        clientUpdatedAt: string
      }
    >
    expect(payload.supplierQuote?.value.openSupplierIds).toEqual(['s1'])
    expect(payload.supplierQuote?.value.materialTabs).toEqual({
      s1: { 直条: 'HRB400' },
      s2: { 直条: 'HRB400E' },
    })
    expect(
      Date.parse(payload.supplierQuote?.clientUpdatedAt ?? ''),
    ).toBeGreaterThan(Date.parse('2030-06-01T00:00:00.000Z'))
  })

  it('413 超限：停用该分片、本地仍可用、不再重试', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()
    saveUserAccountSettingsMock.mockRejectedValue({
      response: { status: 413, data: {} },
    })

    patchUserSection('ui', { huge: 'x'.repeat(40 * 1024) })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    expect(getUserSettingsSyncSnapshot().disabled).toEqual(['ui'])
    expect(messageWarningMock).toHaveBeenCalledTimes(1)
    // 本地仍然生效
    expect((readSection('ui') as { huge?: string }).huge).toHaveLength(
      40 * 1024,
    )

    patchUserSection('ui', { fontSize: 18 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
  })

  it('401 未认证：只写本地，不重试、不提示', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()
    saveUserAccountSettingsMock.mockRejectedValue({
      response: { status: 401, data: {} },
    })

    patchUserSection('ui', { fontSize: 19 })
    await vi.advanceTimersByTimeAsync(1000)
    await settle()

    expect(messageWarningMock).not.toHaveBeenCalled()
    expect(readSection('ui')).toEqual({ fontSize: 19 })
    await vi.advanceTimersByTimeAsync(5000)
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
  })

  it('本地镜像按账号隔离，切换账号不会串号', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    patchUserSection('ui', { fontSize: 15 })
    await vi.advanceTimersByTimeAsync(1000)

    expect(mirrorOf('u1').sections.ui?.value).toEqual({ fontSize: 15 })

    signIn('u2')
    activateUserSettingsSync('u2')
    expect(readSection('ui')).toBeNull()

    patchUserSection('supplierQuote', {
      openSupplierIds: ['s2'],
      activeSupplierId: 's2',
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(mirrorOf('u2').sections.supplierQuote?.value).toEqual({
      openSupplierIds: ['s2'],
      activeSupplierId: 's2',
    })
    // u1 的镜像不受影响
    expect(mirrorOf('u1').sections.ui?.value).toEqual({ fontSize: 15 })
  })

  it('旧键一次性迁移：读旧 → 写新 → 删旧', () => {
    window.localStorage.setItem(
      STORAGE_KEYS.userSettingsLegacyKey,
      JSON.stringify({
        sections: {
          ui: {
            value: { fontSize: 21 },
            clientUpdatedAt: '2026-11-01T00:00:00Z',
          },
        },
      }),
    )
    signIn('u7')
    activateUserSettingsSync('u7')

    expect(readSection('ui')).toEqual({ fontSize: 21 })
    expect(
      window.localStorage.getItem(STORAGE_KEYS.userSettingsLegacyKey),
    ).toBeNull()
    expect(mirrorOf('u7').sections.ui?.value).toEqual({ fontSize: 21 })
  })

  it('多标签页：storage 事件把其它标签页的本地值同步进来（且不回写）', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    const listener = vi.fn()
    subscribeUserSection('ui', listener)
    saveUserAccountSettingsMock.mockClear()

    const nextRaw = JSON.stringify({
      sections: {
        ui: {
          value: { themeMode: 'dark' },
          clientUpdatedAt: '2026-11-12T00:00:00Z',
        },
      },
    })
    window.localStorage.setItem(MIRROR_KEY('u1'), nextRaw)
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: MIRROR_KEY('u1'),
        newValue: nextRaw,
      }),
    )

    expect(listener).toHaveBeenCalledWith({ themeMode: 'dark' }, 'storage')
    expect(readSection('ui')).toEqual({ themeMode: 'dark' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(saveUserAccountSettingsMock).not.toHaveBeenCalled()
  })

  it('v1 数据（只有 pages）：照常读取，提交只带 sections', async () => {
    getUserAccountSettingsMock.mockResolvedValue({
      version: 1,
      sections: {},
      pages: {
        'page-a': { orderedKeys: ['a'], hiddenKeys: ['b'] },
      },
    })
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()

    const settings = await loadUserAccountSettings()
    expect(settings?.pages['page-a']).toEqual({
      orderedKeys: ['a'],
      hiddenKeys: ['b'],
    })

    patchUserSection('ui', { fontSize: 14 })
    await vi.advanceTimersByTimeAsync(1000)
    const payload = saveUserAccountSettingsMock.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >
    expect(Object.keys(payload)).toEqual(['ui'])
  })

  it('启动读取与列设置合流：并发调用只发一次 GET', async () => {
    activateUserSettingsSync('u1')
    getUserAccountSettingsMock.mockClear()
    const first = loadUserAccountSettings()
    const second = loadUserAccountSettings()
    await settle()
    await Promise.all([first, second])
    expect(getUserAccountSettingsMock).toHaveBeenCalledTimes(1)
  })

  it('未登录（匿名）只写本地，不发请求', async () => {
    window.localStorage.removeItem(STORAGE_KEYS.user)
    activateUserSettingsSync(null)
    await bootstrapUserSettings()
    patchUserSection('ui', { fontSize: 13 })
    await vi.advanceTimersByTimeAsync(1000)

    expect(getUserAccountSettingsMock).not.toHaveBeenCalled()
    expect(saveUserAccountSettingsMock).not.toHaveBeenCalled()
    expect(readSection('ui')).toEqual({ fontSize: 13 })
  })

  it('supplierQuote 分片的 materialTabs 按 supplierId 深度合并', () => {
    const merged = mergeUserSectionValues(
      'supplierQuote',
      { openSupplierIds: ['s1'], materialTabs: { s1: { 直条: 'HRB400' } } },
      { materialTabs: { s2: { 直条: 'HRB400E' } } },
    ) as {
      openSupplierIds: string[]
      materialTabs: Record<string, unknown>
    }
    expect(merged.openSupplierIds).toEqual(['s1'])
    expect(merged.materialTabs).toEqual({
      s1: { 直条: 'HRB400' },
      s2: { 直条: 'HRB400E' },
    })
  })

  it('flushUserSettings 可显式触发（不依赖定时器）', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    patchUserSection('ui', { fontSize: 22 })
    await flushUserSettings()
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(1)
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])
  })

  it('多分片合并提交遇 supplierQuote 静默 409 时，仅清冲突分片并立即重试未冲突的 ui（A4）', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()
    saveUserAccountSettingsMock.mockClear()

    saveUserAccountSettingsMock
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            status: 409,
            sections: ['supplierQuote'],
            serverValue: {
              supplierQuote: {
                value: {
                  openSupplierIds: ['srv-1'],
                  activeSupplierId: 'srv-1',
                  materialTabs: { 'srv-1': { 直条: 'HRB400' } },
                },
                clientUpdatedAt: '2026-12-20T00:00:00.000Z',
              },
            },
          },
        },
      })
      .mockResolvedValueOnce(emptySettings())

    patchUserSection('ui', { fontSize: 19, themeMode: 'dark' })
    patchUserSection('supplierQuote', { activeSupplierId: 'local-1' })

    // 首次提交合并了 ui + supplierQuote，收到 supplierQuote 409
    await vi.advanceTimersByTimeAsync(1000)
    // scheduleFlush(0) 立即触发重试（Node 定时器最小 1ms 粒度），仅重发未冲突的 ui
    await vi.advanceTimersByTimeAsync(1)
    await settle()

    expect(messageWarningMock).not.toHaveBeenCalled()
    expect(saveUserAccountSettingsMock).toHaveBeenCalledTimes(2)
    const retryPayload = saveUserAccountSettingsMock.mock
      .calls[1]?.[0] as Record<string, { value: unknown }>
    expect(Object.keys(retryPayload)).toEqual(['ui'])
    expect(retryPayload.ui?.value).toMatchObject({
      fontSize: 19,
      themeMode: 'dark',
    })
    expect(readSection('ui')).toMatchObject({ fontSize: 19, themeMode: 'dark' })
    expect(readSection('supplierQuote')).toMatchObject({
      activeSupplierId: 'srv-1',
    })
    expect(getUserSettingsSyncSnapshot().dirty).toEqual([])
  })

  it('跨标签页 storage 事件按时间戳守卫：旧镜像不回滚本标签页更新的 ui，同时采纳更新的其它分片', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()

    patchUserSection('ui', { fontSize: 20 })
    await flushUserSettings()
    const currentMirror = JSON.parse(
      window.localStorage.getItem(MIRROR_KEY('u1')) ?? '{}',
    ) as { sections?: Record<string, { clientUpdatedAt?: string }> }
    const currentUiTs = currentMirror.sections?.ui?.clientUpdatedAt ?? ''
    expect(currentUiTs).toBeTruthy()

    const uiListener = vi.fn()
    const quoteListener = vi.fn()
    subscribeUserSection('ui', uiListener)
    subscribeUserSection('supplierQuote', quoteListener)

    // 模拟滞后标签页写出旧 ui + 新 supplierQuote
    const staleRaw = JSON.stringify({
      sections: {
        ui: {
          value: { fontSize: 12 },
          clientUpdatedAt: '2020-01-01T00:00:00.000Z',
        },
        supplierQuote: {
          value: { activeSupplierId: 's9' },
          clientUpdatedAt: '2030-01-01T00:00:00.000Z',
        },
      },
    })
    window.localStorage.setItem(MIRROR_KEY('u1'), staleRaw)
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: MIRROR_KEY('u1'),
        newValue: staleRaw,
      }),
    )

    // 较旧的 ui 被拦截，较新的 supplierQuote 被采纳
    expect(readSection('ui')).toEqual({ fontSize: 20 })
    expect(uiListener).not.toHaveBeenCalled()
    expect(readSection('supplierQuote')).toEqual({ activeSupplierId: 's9' })
    expect(quoteListener).toHaveBeenCalledWith(
      { activeSupplierId: 's9' },
      'storage',
    )
  })

  it('另一标签页先写新 ui 后本标签页改 supplierQuote，writeMirror 不把新 ui 写回旧值', async () => {
    activateUserSettingsSync('u1')
    await bootstrapUserSettings()
    await settle()

    patchUserSection('ui', { fontSize: 14 })
    await flushUserSettings()

    // 另一标签页直接写入了更新的 ui（storage 事件尚未投递）
    window.localStorage.setItem(
      MIRROR_KEY('u1'),
      JSON.stringify({
        sections: {
          ui: {
            value: { fontSize: 22 },
            clientUpdatedAt: '2030-05-01T00:00:00.000Z',
          },
        },
      }),
    )

    patchUserSection('supplierQuote', { activeSupplierId: 's3' })
    expect(mirrorOf('u1').sections.ui?.value).toEqual({ fontSize: 22 })
    expect(mirrorOf('u1').sections.supplierQuote?.value).toEqual({
      activeSupplierId: 's3',
    })
  })
})
