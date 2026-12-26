// @vitest-environment jsdom
import dayjs from 'dayjs'
import { Activity, act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/constants/storage'
import { useAuthStore } from '@/stores/authStore'
import { message, modal } from '@/utils/antd-app'
import { makeRow } from './core'
import {
  readLastPriceCompareSelection,
  writeLastPriceCompareSelection,
} from './price-compare-support'
import {
  buildConfigFromRecord,
  buildConfigPayload,
  type SheetsStore,
  STEELX_VIRTUAL_BRAND,
  useSheetsStore,
} from './useSheetsStore'

const api = vi.hoisted(() => ({
  fetchQuoteSheets: vi.fn(),
  fetchQuoteSheet: vi.fn(),
  createQuoteSheet: vi.fn(),
  updateQuoteSheet: vi.fn(),
  deleteQuoteSheet: vi.fn(),
  updateQuoteSheetHeader: vi.fn(),
  addQuoteSheetItem: vi.fn(),
  updateQuoteSheetItem: vi.fn(),
  deleteQuoteSheetItem: vi.fn(),
  reorderQuoteSheetItems: vi.fn(),
  fetchQuoteProjectConfig: vi.fn(),
  saveQuoteProjectConfig: vi.fn(),
  updateQuoteProjectHrb400eFallback: vi.fn(),
  acquireQuoteSheetEditLock: vi.fn(),
  fetchQuoteSheetEditLock: vi.fn(),
  releaseQuoteSheetEditLock: vi.fn(),
}))

vi.mock('@/api/market/quote-sheets', () => ({
  fetchQuoteSheets: api.fetchQuoteSheets,
  fetchQuoteSheet: api.fetchQuoteSheet,
  createQuoteSheet: api.createQuoteSheet,
  updateQuoteSheet: api.updateQuoteSheet,
  deleteQuoteSheet: api.deleteQuoteSheet,
  updateQuoteSheetHeader: api.updateQuoteSheetHeader,
  addQuoteSheetItem: api.addQuoteSheetItem,
  updateQuoteSheetItem: api.updateQuoteSheetItem,
  deleteQuoteSheetItem: api.deleteQuoteSheetItem,
  reorderQuoteSheetItems: api.reorderQuoteSheetItems,
}))

vi.mock('@/api/market/quote-edit-locks', () => ({
  acquireQuoteSheetEditLock: api.acquireQuoteSheetEditLock,
  fetchQuoteSheetEditLock: api.fetchQuoteSheetEditLock,
  releaseQuoteSheetEditLock: api.releaseQuoteSheetEditLock,
}))

vi.mock('@/api/market/quote-project-configs', () => ({
  fetchQuoteProjectConfig: api.fetchQuoteProjectConfig,
  saveQuoteProjectConfig: api.saveQuoteProjectConfig,
  updateQuoteProjectHrb400eFallback: api.updateQuoteProjectHrb400eFallback,
}))

vi.mock('@/utils/antd-app', () => ({
  message: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    loading: vi.fn(),
    destroy: vi.fn(),
  },
  modal: {
    confirm: vi.fn(),
  },
}))

function sheetRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: '9001',
    sheetNo: '9001',
    name: '批次 1',
    projectId: '100',
    projectName: '云潮筝鸣府',
    orderDate: '2026-09-16',
    refDate: '2026-09-16',
    refPeriod: '上午',
    lengthPremium: 30,
    locked: false,
    status: 'QUOTING',
    version: '0',
    brands: [{ brandName: '中天', freight: 30, sortOrder: 0 }],
    items: [
      {
        id: '7001',
        rowType: 'PRODUCT',
        category: '螺纹钢',
        material: 'HRB400',
        spec: 12,
        length: '9米',
        prices: [
          {
            brandName: '中天',
            spotPrice: 3200,
            supplierId: '5001',
            supplierName: '杭州物资',
          },
        ],
      },
    ],
    ...overrides,
  }
}

const configRecord = {
  projectId: '100',
  lengthPremium: 30,
  hrb400eFallback: false,
  products: [],
  designatedBrands: [],
  version: '0',
  brands: [{ brandName: '中天', freight: 30, categories: [], sortOrder: 0 }],
}

describe('useSheetsStore 服务端数据源', () => {
  let container: HTMLDivElement
  let root: Root
  let rootUnmounted: boolean

  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    rootUnmounted = false
    api.fetchQuoteSheets.mockReset().mockResolvedValue([sheetRecord()])
    api.fetchQuoteSheet.mockReset().mockResolvedValue(sheetRecord())
    api.createQuoteSheet.mockReset()
    api.updateQuoteSheet.mockReset().mockResolvedValue(sheetRecord())
    api.deleteQuoteSheet.mockReset().mockResolvedValue(undefined)
    api.updateQuoteSheetHeader
      .mockReset()
      .mockResolvedValue(sheetRecord({ version: '1' }))
    api.addQuoteSheetItem.mockReset().mockResolvedValue({
      item: {
        id: '7002',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        prices: [],
      },
      version: '1',
    })
    api.updateQuoteSheetItem.mockReset().mockResolvedValue({
      item: {
        id: '7001',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        prices: [],
      },
      version: '1',
    })
    api.deleteQuoteSheetItem.mockReset().mockResolvedValue({ version: '1' })
    api.reorderQuoteSheetItems
      .mockReset()
      .mockResolvedValue(sheetRecord({ version: '2' }))
    api.acquireQuoteSheetEditLock.mockReset().mockResolvedValue({
      sheetId: '9001',
      locked: true,
      mine: true,
      ttlSeconds: 120,
    })
    api.fetchQuoteSheetEditLock.mockReset().mockResolvedValue({
      sheetId: '9001',
      locked: false,
      mine: false,
      ttlSeconds: 120,
    })
    api.releaseQuoteSheetEditLock.mockReset().mockResolvedValue(undefined)
    api.fetchQuoteProjectConfig.mockReset().mockResolvedValue(configRecord)
    api.saveQuoteProjectConfig.mockReset().mockResolvedValue(configRecord)
    vi.mocked(modal.confirm).mockReset()
    vi.mocked(message.info).mockReset()
    useAuthStore.setState({ token: 'token', isAuthenticated: true })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    if (!rootUnmounted) act(() => root.unmount())
    container.remove()
    window.localStorage.clear()
    vi.useRealTimers()
  })

  function renderStore(routeActive = true, suspendLock = false) {
    let result!: SheetsStore
    let currentRoute = routeActive
    let currentSuspend = suspendLock
    function Probe({ active, suspend }: { active: boolean; suspend: boolean }) {
      result = useSheetsStore({ routeActive: active, suspendLock: suspend })
      return null
    }
    act(() => {
      root.render(
        createElement(Probe, {
          active: currentRoute,
          suspend: currentSuspend,
        }),
      )
    })
    return {
      get current() {
        return result
      },
      setRouteActive(next: boolean) {
        currentRoute = next
        act(() => {
          root.render(
            createElement(Probe, {
              active: currentRoute,
              suspend: currentSuspend,
            }),
          )
        })
      },
      setSuspendLock(next: boolean) {
        currentSuspend = next
        act(() => {
          root.render(
            createElement(Probe, {
              active: currentRoute,
              suspend: currentSuspend,
            }),
          )
        })
      },
    }
  }

  async function hydrate(store: { current: SheetsStore }) {
    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    return store
  }

  it('从服务端加载单据与项目配置, 不回填 localStorage', async () => {
    const store = renderStore()
    await hydrate(store)

    expect(api.fetchQuoteSheets).toHaveBeenCalledTimes(1)
    expect(store.current.loading).toBe(false)
    expect(store.current.sheets).toHaveLength(1)
    expect(store.current.active.name).toBe('批次 1')
    expect(store.current.rows).toHaveLength(1)
    expect(store.current.config.brands).toHaveLength(1)
    expect(localStorage.getItem('aries-price-compare-v5')).toBeNull()
  })

  it('表头变更后防抖只发头字段(不携带 brands/items)', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetHeader).toHaveBeenCalledTimes(1)
    const [id, payload] = api.updateQuoteSheetHeader.mock.calls[0] as [
      string,
      { locked: boolean; brands?: unknown; items?: unknown },
    ]
    expect(id).toBe('9001')
    expect(payload.locked).toBe(true)
    expect(payload.brands).toBeUndefined()
    expect(payload.items).toBeUndefined()
  })

  it('读回时把 spotSourceMaterial 映射进本地 inputs', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({
        items: [
          {
            id: '7001',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400',
            spec: 12,
            length: '9米',
            prices: [
              {
                brandName: '中天',
                spotPrice: 3420,
                supplierId: '5001',
                supplierName: '浙江铁都钢材有限公司',
                spotSourceMaterial: 'HRB400E',
              },
            ],
          },
        ],
      }),
    ])

    const store = renderStore()
    await hydrate(store)

    expect(store.current.sheets[0].inputs['中天:7001'].spotSourceMaterial).toBe(
      'HRB400E',
    )
  })

  it('解锁行时 payload 必须显式携带 locked=false(否则后端保留原值)', async () => {
    const store = renderStore()
    await hydrate(store)

    // 先锁定
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({ ...row, locked: true })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    api.updateQuoteSheetItem.mockClear()

    // 再解锁
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({ ...row, locked: false })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    const [, , payload] = api.updateQuoteSheetItem.mock.calls[0] as [
      string,
      string,
      { locked?: boolean },
    ]
    expect(payload.locked).toBe(false)
  })

  it('单独切换行锁定会下发行级保存', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({ ...row, locked: true })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    const [, , payload] = api.updateQuoteSheetItem.mock.calls[0] as [
      string,
      string,
      { locked?: boolean },
    ]
    expect(payload.locked).toBe(true)
  })

  it('单据级锁定下改吨位: locked 与 ton 在同一次行级保存下发, 载荷不含任何采购字段', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({ ...row, locked: true, ton: 12.5 })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    const [, , payload] = api.updateQuoteSheetItem.mock.calls[0] as [
      string,
      string,
      Record<string, unknown>,
    ]
    expect(payload.locked).toBe(true)
    expect(payload.ton).toBe(12.5)
    // 比价页已与采购订单彻底解耦: 载荷不得再带任何采购前缀字段
    expect(
      Object.keys(payload).filter((key) => /^purchase/i.test(key)),
    ).toEqual([])
  })

  it('行备注随行级保存下发', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({ ...row, remark: '甲方指定' })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    const [, , payload] = api.updateQuoteSheetItem.mock.calls[0] as [
      string,
      string,
      { remark?: string },
    ]
    expect(payload.remark).toBe('甲方指定')
  })

  it('后端返回的行备注回填到本地行', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({
        items: [
          {
            id: '7001',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400',
            spec: 12,
            length: '9米',
            remark: '急单',
            prices: [],
          },
        ],
      }),
    ])
    const store = renderStore()
    await hydrate(store)

    expect(store.current.rows[0].remark).toBe('急单')
  })

  it('不完整单据不触发保存', async () => {
    api.fetchQuoteSheets.mockResolvedValue([])
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { refPeriod: '下午' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200)
    })

    expect(api.createQuoteSheet).not.toHaveBeenCalled()
    expect(api.updateQuoteSheet).not.toHaveBeenCalled()
  })

  it('表头保存携带 If-Match 版本号并回填新版本', async () => {
    api.updateQuoteSheetHeader.mockResolvedValue(sheetRecord({ version: '1' }))
    const store = renderStore()
    await hydrate(store)
    expect(store.current.active.version).toBe('0')

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    const [, , expectedVersion] = api.updateQuoteSheetHeader.mock.calls[0] as [
      string,
      unknown,
      string,
    ]
    expect(expectedVersion).toBe('0')
    expect(store.current.active.version).toBe('1')
  })

  it('行删除调用行级删除端点并携带 If-Match', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.setRows((list) => list.filter((row) => row.id !== '7001'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.deleteQuoteSheetItem).toHaveBeenCalledTimes(1)
    expect(api.deleteQuoteSheetItem.mock.calls[0]).toEqual([
      '9001',
      '7001',
      '0',
    ])
  })

  it('新增行调用行级新增端点', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.setRows((list) => [
        ...list,
        {
          id: 'local1',
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        },
      ])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.addQuoteSheetItem).toHaveBeenCalledTimes(1)
    expect(api.addQuoteSheetItem.mock.calls[0][0]).toBe('9001')
  })

  it('空行不落库, 聚焦刷新后仍在原位置保留', async () => {
    const store = renderStore()
    await hydrate(store)
    expect(store.current.rows).toHaveLength(1)

    // 在完整行之后插入一个空行隔断
    act(() => {
      store.current.setRows((list) => [
        ...list,
        {
          id: 'local-empty',
          category: '',
          material: '',
          spec: null,
          length: '',
        },
      ])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(store.current.rows).toHaveLength(2)
    expect(store.current.rows[1].id).toBe('local-empty')
    expect(api.addQuoteSheetItem).not.toHaveBeenCalled()

    api.fetchQuoteSheets.mockClear()

    // 服务端仍只有完整行: 刷新应执行且空行按原位置保留
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(api.fetchQuoteSheets).toHaveBeenCalledTimes(1)
    expect(store.current.rows).toHaveLength(2)
    expect(store.current.rows[0].id).toBe('7001')
    expect(store.current.rows[1].id).toBe('local-empty')
  })

  it('隔断行随行级新增端点落库并携带 rowType', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.setRows((list) => [
        ...list,
        {
          id: 'local-sep',
          rowType: 'SEPARATOR',
          category: '',
          material: '',
          spec: null,
          length: '',
        },
      ])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.addQuoteSheetItem).toHaveBeenCalledTimes(1)
    expect(api.addQuoteSheetItem.mock.calls[0][1]).toEqual({
      rowType: 'SEPARATOR',
    })
  })

  it('隔断行刷新后按服务端为准保留(rowType 还原)', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({
        items: [
          {
            id: '7001',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400',
            spec: 12,
            length: '9米',
            prices: [],
          },
          { id: '7002', rowType: 'SEPARATOR', prices: [] },
        ],
      }),
    ])
    const store = renderStore()
    await hydrate(store)

    expect(store.current.rows.map((row) => row.rowType)).toEqual([
      'PRODUCT',
      'SEPARATOR',
    ])

    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(store.current.rows.map((row) => row.rowType)).toEqual([
      'PRODUCT',
      'SEPARATOR',
    ])
  })

  it('行级写后回填服务端权威版本而非本地 +1 猜测', async () => {
    api.updateQuoteSheetItem.mockResolvedValue({
      item: {
        id: '7001',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        prices: [],
      },
      version: '7',
    })
    const store = renderStore()
    await hydrate(store)
    expect(store.current.active.version).toBe('0')

    act(() => {
      store.current.setRows((list) =>
        list.map((row, index) => (index === 0 ? { ...row, ton: 5 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    expect(store.current.active.version).toBe('7')
  })

  it('加载时用服务端 updatedAt 作为当前批次保存时间', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ updatedAt: '2026-10-09T13:50:43.120000+08:00' }),
    ])
    const store = renderStore()
    await hydrate(store)

    expect(store.current.active.savedAt).toBe(
      '2026-10-09T13:50:43.120000+08:00',
    )
  })

  it('表头保存成功后用服务端 updatedAt 刷新保存时间', async () => {
    api.updateQuoteSheetHeader.mockResolvedValue(
      sheetRecord({ version: '2', updatedAt: '2026-10-09T14:00:00+08:00' }),
    )
    const store = renderStore()
    await hydrate(store)
    expect(store.current.active.savedAt).toBeUndefined()

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(store.current.active.version).toBe('2')
    expect(store.current.active.savedAt).toBe('2026-10-09T14:00:00+08:00')
  })

  it('行级写只回传版本时用写成功时刻兜底, 只改单元格也能刷新保存时间', async () => {
    vi.setSystemTime(new Date('2026-10-09T06:10:00.000Z'))
    const store = renderStore()
    await hydrate(store)
    expect(store.current.active.savedAt).toBeUndefined()

    act(() => {
      store.current.setRows((list) =>
        list.map((row, index) => (index === 0 ? { ...row, ton: 5 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    // 行级写接口没有 updatedAt: 兜底时刻为写成功时的本地时钟
    expect(store.current.active.savedAt).toMatch(
      /^2026-10-09T06:10:0\d\.\d{3}Z$/,
    )
  })

  it('保存遇到他人签出锁冲突时提示并进入只读(不弹版本冲突窗)', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 409, code: 4090 })
    api.fetchQuoteSheetEditLock.mockResolvedValue({
      sheetId: '9001',
      locked: true,
      mine: false,
      ownerName: '李四',
      ttlSeconds: 120,
    })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(vi.mocked(message.warning)).toHaveBeenCalled()
    expect(vi.mocked(modal.confirm)).not.toHaveBeenCalled()
    expect(store.current.readOnly).toBe(true)
    expect(store.current.editLock?.ownerName).toBe('李四')
  })

  it('签出响应返回前按只读处理(锁状态未知不做 fail-open)', async () => {
    let settleLock!: (value: unknown) => void
    api.acquireQuoteSheetEditLock.mockReturnValue(
      new Promise((resolve) => {
        settleLock = resolve
      }),
    )
    const store = renderStore()
    await hydrate(store)

    // 已发起签出但服务端尚未返回: 此时必须只读, 否则用户能编辑"他人已签出"的批次
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalled()
    expect(store.current.lockPending).toBe(true)
    expect(store.current.readOnly).toBe(true)

    await act(async () => {
      settleLock({
        sheetId: '9001',
        locked: true,
        mine: true,
        ttlSeconds: 120,
      })
      await Promise.resolve()
    })
    expect(store.current.lockPending).toBe(false)
    expect(store.current.readOnly).toBe(false)
  })

  it('409 锁冲突后可用 discardLocalChangesAndReload 放弃本地改动并恢复刷新', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 409, code: 4090 })
    api.fetchQuoteSheetEditLock.mockResolvedValue({
      sheetId: '9001',
      locked: true,
      mine: false,
      ownerName: '李四',
      ttlSeconds: 120,
    })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    // 冲突被记录: UI 据此给出"放弃我的改动并重新加载"出口
    expect(store.current.lockConflict).toBe('9001')
    expect(store.current.readOnly).toBe(true)

    api.fetchQuoteSheets.mockClear()
    api.updateQuoteSheetHeader.mockResolvedValue(sheetRecord({ version: '2' }))
    act(() => {
      store.current.discardLocalChangesAndReload(store.current.activeId)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })

    expect(store.current.lockConflict).toBeNull()
    // 脏标记被清掉后刷新不再被静默跳过
    expect(api.fetchQuoteSheets).toHaveBeenCalled()
  })

  it('保存冲突时提示并支持重新加载丢弃本地改动', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 412, code: 4120 })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)
    expect(store.current.conflict).toEqual({
      kind: 'sheet',
      id: store.current.activeId,
    })

    api.fetchQuoteSheet.mockResolvedValue(sheetRecord({ locked: false }))
    const options = vi.mocked(modal.confirm).mock.calls[0][0] as {
      onCancel: () => Promise<void>
    }
    await act(async () => {
      await options.onCancel()
    })

    expect(store.current.conflict).toBeNull()
    expect(store.current.active.locked).toBe(false)
  })

  it('同一资源连续两次 409 只弹一次冲突弹窗', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 412, code: 4120 })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)

    act(() => {
      store.current.patchSheet(store.current.activeId, { name: '批次 1 改' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)
    expect(store.current.conflict).toEqual({
      kind: 'sheet',
      id: store.current.activeId,
    })
  })

  it('以我的覆盖成功后回填最新版本且不重发旧版本', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 412, code: 4120 })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)

    api.fetchQuoteSheet.mockResolvedValue(sheetRecord({ version: '5' }))
    api.updateQuoteSheet.mockResolvedValue(sheetRecord({ version: '6' }))
    const options = vi.mocked(modal.confirm).mock.calls[0][0] as {
      onOk: () => Promise<void>
    }
    await act(async () => {
      await options.onOk()
    })

    expect(api.updateQuoteSheet).toHaveBeenCalledTimes(1)
    expect(api.updateQuoteSheet.mock.calls[0][2]).toBe('5')
    expect(store.current.active.version).toBe('6')
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)
    expect(store.current.conflict).toBeNull()
  })

  it('以我的覆盖仍冲突时保留同一弹窗且重试一次', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 412, code: 4120 })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)

    api.fetchQuoteSheet.mockResolvedValue(sheetRecord({ version: '5' }))
    api.updateQuoteSheet.mockRejectedValue({ status: 412, code: 4120 })
    const options = vi.mocked(modal.confirm).mock.calls[0][0] as {
      onOk: () => Promise<void>
    }
    await act(async () => {
      try {
        await options.onOk()
      } catch {
        // 预期仍冲突: onOk 抛错以保持弹窗打开
      }
    })

    expect(api.updateQuoteSheet).toHaveBeenCalledTimes(2)
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)
    expect(store.current.conflict).not.toBeNull()
  })

  it('「以我的覆盖」带回的服务端行 id 会回填, 后续行级写不再带本地临时 id(400 回归)', async () => {
    // 新增行落库失败: 本地临时行 id 保留在本地(未被服务端接纳)
    api.addQuoteSheetItem.mockRejectedValue(new Error('boom'))
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.setRows((list) => [
        ...list,
        {
          id: 'abc123',
          rowType: 'PRODUCT',
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        },
      ])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(store.current.rows.map((row) => row.id)).toEqual(['7001', 'abc123'])

    // 表头冲突 → 「以我的覆盖」整单 PUT: 服务端为本地新增行生成雪花 id 9999
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 412, code: 4120 })
    act(() => {
      store.current.patchSheet(store.current.activeId, { name: '批次 1 改' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)

    api.updateQuoteSheet.mockResolvedValue(
      sheetRecord({
        name: '批次 1 改',
        version: '9',
        items: [
          {
            id: '7001',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400',
            spec: 12,
            length: '9米',
            prices: [],
          },
          {
            id: '9999',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400E',
            spec: 12,
            length: '9米',
            prices: [],
          },
        ],
      }),
    )
    const options = vi.mocked(modal.confirm).mock.calls[0][0] as {
      onOk: () => Promise<void>
    }
    await act(async () => {
      await options.onOk()
    })

    // 覆盖响应里的服务端行 id 必须已回填到本地行
    expect(store.current.rows.map((row) => row.id)).toEqual(['7001', '9999'])

    // 再改这一行的现货价触发行级写: itemId 必须是服务端 id
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => (row.id === '9999' ? { ...row, ton: 3 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    const writtenIds = [
      ...api.updateQuoteSheetItem.mock.calls.map((call) => call[1]),
      ...api.deleteQuoteSheetItem.mock.calls.map((call) => call[1]),
    ]
    expect(writtenIds).toContain('9999')
    // 本地临时 id 绝不允许作为 itemId 发出去(后端按 Long 解析会 400)
    expect(writtenIds).not.toContain('abc123')
  })

  it('聚焦时无未保存改动则静默刷新', async () => {
    const store = renderStore()
    await hydrate(store)
    api.fetchQuoteSheets.mockClear()

    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(api.fetchQuoteSheets).toHaveBeenCalledTimes(1)
  })

  it('防抖窗口内聚焦(瞬时未保存)静默跳过, 不误报服务器更新', async () => {
    const store = renderStore()
    await hydrate(store)
    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    api.fetchQuoteSheets.mockClear()
    vi.mocked(message.info).mockClear()

    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    // 保存仍在防抖中, 服务器未变: 不刷新也不提示
    expect(api.fetchQuoteSheets).not.toHaveBeenCalled()
    expect(vi.mocked(message.info)).not.toHaveBeenCalled()
  })

  it('保存失败挡住刷新时不再叠加"服务器有更新"提示(仅保留 error)', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 500 })
    const store = renderStore()
    await hydrate(store)
    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    // 保存失败已弹 error; 刷新不得再叠加 info, 否则一次操作出现两条 toast
    expect(vi.mocked(message.error)).toHaveBeenCalledTimes(1)
    vi.mocked(message.info).mockClear()
    vi.mocked(message.error).mockClear()

    // 连续三轮轮询: 保存一直失败, 服务器未变
    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(31_000)
      })
    }
    expect(vi.mocked(message.info)).not.toHaveBeenCalled()
    // 重试失败沿用同一 key, 覆盖旧提示而不叠加多条 error
    expect(vi.mocked(message.error)).toHaveBeenCalledTimes(3)
    const keys = vi
      .mocked(message.error)
      .mock.calls.map((call) => (call[0] as { key?: string }).key)
    expect(new Set(keys).size).toBe(1)
  })

  it('同一单据多次锁冲突只保留一条 warning', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 409, code: 4090 })
    const store = renderStore()
    await hydrate(store)
    vi.mocked(message.warning).mockClear()
    for (let i = 0; i < 3; i += 1) {
      act(() => {
        store.current.patchSheet(store.current.activeId, { name: `n${i}` })
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(900)
      })
    }
    expect(vi.mocked(message.warning).mock.calls.length).toBeGreaterThan(0)
    const keys = vi
      .mocked(message.warning)
      .mock.calls.map((call) => (call[0] as { key?: string }).key)
    expect(new Set(keys).size).toBe(1)
  })

  it('签出成功标记为我正在编辑且可编辑', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.acquireEditLock()
    })

    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledWith(
      '9001',
      undefined,
    )
    expect(store.current.editLock?.mine).toBe(true)
    expect(store.current.readOnly).toBe(false)
  })

  it('被他人签出时只读并显示对方名称', async () => {
    api.acquireQuoteSheetEditLock.mockRejectedValue({ status: 409, code: 4090 })
    api.fetchQuoteSheetEditLock.mockResolvedValue({
      sheetId: '9001',
      locked: true,
      mine: false,
      ownerName: '李四',
      ttlSeconds: 120,
    })
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.acquireEditLock()
    })

    expect(store.current.readOnly).toBe(true)
    expect(store.current.editLock?.ownerName).toBe('李四')
  })

  it('释放编辑锁调用 DELETE 并清除状态', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.acquireEditLock()
      await store.current.releaseEditLock()
    })

    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledWith('9001')
    expect(store.current.editLock).toBeNull()
  })

  it('接管走二次确认弹窗', async () => {
    const store = renderStore()
    await hydrate(store)
    act(() => {
      void store.current.takeoverEditLock()
    })

    expect(vi.mocked(modal.confirm)).toHaveBeenCalled()
  })

  it('本地新建单据落库后聚焦刷新不重复且不再次创建', async () => {
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({ id: '9002', name: '批次 2' }),
    )
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    const localId = store.current.activeId
    expect(store.current.sheets).toHaveLength(2)

    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)

    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord(),
      sheetRecord({ id: '9002', name: '批次 2' }),
    ])
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    const ids = store.current.sheets.map((sheet) => sheet.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    expect(ids).toContain('9001')
    expect(ids).toContain('9002')
    expect(ids).not.toContain(localId)
    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)
  })

  it('本地新建单据空行隔断刷新后仍保留', async () => {
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({ id: '9002', name: '批次 2' }),
    )
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    // 补全默认行使其落库, 再追加一个空行隔断
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)

    act(() => {
      store.current.setRows((list) => [
        ...list,
        {
          id: 'local-empty',
          category: '',
          material: '',
          spec: null,
          length: '',
        },
      ])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord(),
      sheetRecord({ id: '9002', name: '批次 2' }),
    ])
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    const emptyRow = store.current.rows.find(
      (row) => row.category === '' && row.material === '',
    )
    expect(emptyRow, '本地新建单据的空行隔断应保留').toBeTruthy()
  })

  it('刷新列表缺少已创建单据时保留本地单据与本地→服务端映射', async () => {
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({ id: '9002', name: '批次 2' }),
    )
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    const localId = store.current.activeId
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)

    // 服务端列表暂未包含新单据(陈旧): 本地单据应保留而不是被丢弃
    api.fetchQuoteSheets.mockResolvedValue([sheetRecord()])
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(store.current.sheets.map((sheet) => sheet.id)).toContain(localId)

    // 映射仍保留: 再次编辑走更新(9002)而不是重新创建
    act(() => {
      store.current.patchSheet(localId, { name: '批次 2 改' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)
    expect(api.updateQuoteSheetHeader).toHaveBeenCalledTimes(1)
    expect(api.updateQuoteSheetHeader.mock.calls[0][0]).toBe('9002')
  })

  it('冲突弹窗打开期间刷新不覆盖本地改动且仍可覆盖', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 412, code: 4120 })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { name: '本地改名' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)
    expect(store.current.active.name).toBe('本地改名')

    api.fetchQuoteSheets.mockClear()
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ name: '服务端改名' }),
    ])
    api.fetchQuoteProjectConfig.mockClear()
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.fetchQuoteSheets).not.toHaveBeenCalled()
    expect(api.fetchQuoteProjectConfig).not.toHaveBeenCalled()
    expect(store.current.active.name).toBe('本地改名')

    api.fetchQuoteSheet.mockResolvedValue(sheetRecord({ version: '5' }))
    api.updateQuoteSheet.mockResolvedValue(sheetRecord({ version: '6' }))
    const options = vi.mocked(modal.confirm).mock.calls[0][0] as {
      onOk: () => Promise<void>
    }
    await act(async () => {
      await options.onOk()
    })
    expect(api.updateQuoteSheet).toHaveBeenCalledTimes(1)
    const payload = api.updateQuoteSheet.mock.calls[0][1] as { name: string }
    expect(payload.name).toBe('本地改名')
    expect(store.current.conflict).toBeNull()
  })

  it('刷新 await 期间的新编辑不会被覆盖', async () => {
    const store = renderStore()
    await hydrate(store)

    let resolveFetch!: (value: unknown) => void
    api.fetchQuoteSheets.mockClear()
    api.fetchQuoteSheets.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )

    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await Promise.resolve()
    })
    expect(api.fetchQuoteSheets).toHaveBeenCalledTimes(1)

    act(() => {
      store.current.patchSheet(store.current.activeId, { name: '等待中改名' })
    })

    await act(async () => {
      resolveFetch([sheetRecord({ name: '服务端改名' })])
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(store.current.active.name).toBe('等待中改名')
  })

  it('表头保存返回 428 时进入版本冲突处理而非泛化报错', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 428, code: 4280 })
    const store = renderStore()
    await hydrate(store)
    vi.mocked(message.error).mockClear()

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)
    expect(store.current.conflict).toEqual({
      kind: 'sheet',
      id: store.current.activeId,
    })
    expect(vi.mocked(message.error)).not.toHaveBeenCalled()
  })

  it('删除单据时关闭指向它的冲突弹窗', async () => {
    api.updateQuoteSheetHeader.mockRejectedValue({ status: 412, code: 4120 })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(vi.mocked(modal.confirm)).toHaveBeenCalledTimes(1)
    const targetId = store.current.activeId

    act(() => {
      store.current.removeSheet(targetId)
    })
    expect(store.current.conflict).toBeNull()
  })

  it('删除当前批次后停留在原项目，切到同项目相邻批次', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({
        id: '9001',
        sheetNo: '9001',
        name: '项目A 批次1',
        projectId: '100',
        projectName: '项目A',
      }),
      sheetRecord({
        id: '9002',
        sheetNo: '9002',
        name: '项目A 批次2',
        projectId: '100',
        projectName: '项目A',
      }),
      sheetRecord({
        id: '9003',
        sheetNo: '9003',
        name: '项目B 批次1',
        projectId: '200',
        projectName: '项目B',
      }),
    ])
    const store = renderStore()
    await hydrate(store)

    expect(store.current.active.id).toBe('9001')
    act(() => {
      store.current.removeSheet('9001')
    })

    // 同项目还有批次：必须留在项目A，并切到相邻的批次2
    expect(store.current.active.projectId).toBe('100')
    expect(store.current.active.id).toBe('9002')
  })

  it('项目配置未加载完成时跳过保存, 加载完成后再发完整 prices', async () => {
    let resolveConfig!: (value: typeof configRecord) => void
    api.fetchQuoteProjectConfig.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConfig = resolve
        }),
    )
    const store = renderStore()
    await hydrate(store)
    // 配置仍处于未加载状态
    expect(store.current.configLoaded).toBe(false)
    api.updateQuoteSheetItem.mockClear()
    api.updateQuoteSheetHeader.mockClear()

    act(() => {
      store.current.setRows((list) =>
        list.map((row, index) => (index === 0 ? { ...row, ton: 5 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    // 配置未加载: 不得发出任何写请求, 更不能发 prices: [] 清空服务端现货价
    expect(api.updateQuoteSheetItem).not.toHaveBeenCalled()
    expect(api.updateQuoteSheetHeader).not.toHaveBeenCalled()

    await act(async () => {
      resolveConfig(configRecord)
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    const [, itemId, payload] = api.updateQuoteSheetItem.mock.calls[0] as [
      string,
      string,
      { ton?: number },
    ]
    expect(itemId).toBe('7001')
    // 现货价不再随保存下发；触发行级写的是吨位
    expect(payload.ton).toBe(5)
  })

  /*
   * 用户报的缺陷：新建批次后在明细里录入内容报「保存商品行失败：itemId: 参数格式错误」，
   * 后端 400，instance 形如 /quote-sheets/{id}/items/oj7n4e。
   * `oj7n4e` 不是雪花 id，而是 makeRow() 生成的**本地临时行 id**。
   *
   * 根因：基线（baseline.items）本意是"服务端已存在的行"，却由 buildBaseline 直接把
   * sheet.rows 里**所有**行记进去 —— 包括永远不会被提交的空行（buildItemPayload 对
   * 不完整行返回 null）。于是空行先被误记为"已保存"，等用户把它填成可落库行时，
   * `baseline.items.has(row.id)` 命中本地临时 id，走 update 打到 items/{本地 id} → 400。
   */
  it('新建批次时空行不得被记入基线, 后续录入应新增(POST)而不是更新本地临时 id', async () => {
    // 服务端新建的单据只回带真正提交的那一行
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({
        id: '9002',
        name: '批次 2',
        items: [
          {
            id: '7701',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400E',
            spec: 12,
            length: '9米',
            prices: [],
          },
        ],
      }),
    )
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    // 第一行填完整；同时追加一行空行（它不会被提交，服务端也不会有它）
    act(() => {
      store.current.setRows((list) => [
        ...list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
        makeRow(),
      ])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)

    api.addQuoteSheetItem.mockClear()
    api.updateQuoteSheetItem.mockClear()

    // 录入那行空行 —— 这正是用户报错的时机
    act(() => {
      store.current.setRows((list) =>
        list.map((row) =>
          row.category
            ? row
            : {
                ...row,
                category: '螺纹钢',
                material: 'HRB400E',
                spec: 16,
                length: '9米',
              },
        ),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    // 关键断言：绝不能把本地临时行 id 当服务端行 id 去 PUT
    // （修复前这里会是 ['0kyl0v'] 这种 makeRow() 生成的 6 位随机串）
    expect(api.updateQuoteSheetItem.mock.calls.map((c) => c[1])).toEqual([])
    expect(api.addQuoteSheetItem).toHaveBeenCalledTimes(1)

    // 新增成功后本地行 id 必须回填为服务端 id，否则下一次编辑又会打到临时 id
    expect(store.current.rows.map((row) => row.id)).toEqual(['7701', '7002'])
    for (const row of store.current.rows) {
      expect(row.id).toMatch(/^[1-9]\d*$/)
    }
  })

  it('新建批次 create 成功后自动签出该单据', async () => {
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({ id: '9002', name: '批次 2' }),
    )
    const store = renderStore()
    await hydrate(store)
    api.acquireQuoteSheetEditLock.mockClear()

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledWith(
      '9002',
      undefined,
    )
  })

  it('离开路由后新批次落库不后台签出, 返回后补签出', async () => {
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({ id: '9002', name: '批次 2' }),
    )
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.releaseEditLock()
    })
    api.acquireQuoteSheetEditLock.mockClear()
    api.releaseQuoteSheetEditLock.mockClear()

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    act(() => store.setRouteActive(false))
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)
    // 已离开路由: create 成功也不得后台签出/续约
    expect(api.acquireQuoteSheetEditLock).not.toHaveBeenCalled()

    // 返回路由后由切换 effect 补签出
    act(() => store.setRouteActive(true))
    await act(async () => {
      await Promise.resolve()
    })
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledWith(
      '9002',
      undefined,
    )
    expect(store.current.editLock?.mine).toBe(true)
  })

  it('切到未落库批次时释放上一批次编辑锁', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.acquireEditLock()
    })
    expect(store.current.editLock?.sheetId).toBe('9001')
    api.releaseQuoteSheetEditLock.mockClear()

    await act(async () => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
      // 释放任务内部先等待收尾保存, 需推进微任务
      for (let i = 0; i < 4; i += 1) {
        await Promise.resolve()
      }
    })

    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledWith('9001')
  })

  it('卸载时释放当前批次编辑锁', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.acquireEditLock()
    })
    api.releaseQuoteSheetEditLock.mockClear()

    await act(async () => {
      root.unmount()
      await vi.advanceTimersByTimeAsync(0)
    })
    rootUnmounted = true

    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledWith('9001')
  })

  it('离开比价路由立即释放编辑锁且不再续约', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.acquireEditLock()
    })
    expect(store.current.editLock?.mine).toBe(true)
    api.releaseQuoteSheetEditLock.mockClear()
    api.acquireQuoteSheetEditLock.mockClear()

    await act(async () => {
      store.setRouteActive(false)
      // 释放排在收尾保存之后, 需推进微任务
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledWith('9001')
    expect(store.current.editLock).toBeNull()
    // 页面保持可见: 推进多个续约周期也不得再签出/续约
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000)
    })
    expect(api.acquireQuoteSheetEditLock).not.toHaveBeenCalled()
  })

  it('返回比价路由重新签出编辑锁', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.acquireEditLock()
    })
    act(() => store.setRouteActive(false))
    api.releaseQuoteSheetEditLock.mockClear()
    api.acquireQuoteSheetEditLock.mockClear()

    act(() => store.setRouteActive(true))
    // 释放与重新签出串行: 需推进微任务等待前序释放完成
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve()
      }
    })

    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledWith(
      '9001',
      undefined,
    )
    expect(store.current.editLock?.mine).toBe(true)
    expect(store.current.readOnly).toBe(false)
  })

  it('离开路由后迟到签出响应不误删返回时重新签出的锁', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.releaseEditLock()
    })
    api.acquireQuoteSheetEditLock.mockClear()
    api.releaseQuoteSheetEditLock.mockClear()

    let resolveFirst!: (value: unknown) => void
    api.acquireQuoteSheetEditLock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        }),
    )
    let pending!: Promise<boolean>
    act(() => {
      pending = store.current.acquireEditLock('9001')
    })
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledTimes(1)

    // 首次签出响应仍未返回时离开并返回路由(释放与第二次签出串行排队在其后)
    act(() => store.setRouteActive(false))
    act(() => store.setRouteActive(true))

    // 迟到的首次响应到达: 代次已变化, 不得额外归还; 链继续推进释放与第二次签出
    await act(async () => {
      resolveFirst({
        sheetId: '9001',
        locked: true,
        mine: true,
        ttlSeconds: 120,
      })
      await pending
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve()
      }
    })

    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledTimes(2)
    expect(store.current.editLock?.mine).toBe(true)
    // 迟到响应不得追加释放: 仅离开路由自身的一次释放
    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledTimes(1)
    // 新锁续约正常: 推进一个周期应再次签出/续约
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledTimes(3)
  })

  it('规格数量锁定随表头 PUT 携带 specQuantityLocked', async () => {
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet(store.current.activeId, {
        specQuantityLocked: true,
      })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.updateQuoteSheetHeader).toHaveBeenCalledTimes(1)
    const [id, payload] = api.updateQuoteSheetHeader.mock.calls[0] as [
      string,
      { specQuantityLocked?: boolean; brands?: unknown; items?: unknown },
    ]
    expect(id).toBe('9001')
    expect(payload.specQuantityLocked).toBe(true)
    expect(payload.brands).toBeUndefined()
    expect(payload.items).toBeUndefined()
  })

  it('防抖窗口内先改行吨位再点击锁定规格和数量：必须先提交行修改，再发 header 上锁', async () => {
    const store = renderStore()
    await hydrate(store)
    api.updateQuoteSheetHeader.mockClear()
    api.updateQuoteSheetItem.mockClear()

    const callOrder: string[] = []
    let serverLocked = false
    api.updateQuoteSheetHeader.mockImplementation(
      (_id: string, payload: { specQuantityLocked?: boolean }) => {
        callOrder.push('header')
        serverLocked = Boolean(payload.specQuantityLocked)
        return Promise.resolve({
          version: '2',
          updatedAt: '2026-12-07T10:51:29Z',
        })
      },
    )
    api.updateQuoteSheetItem.mockImplementation(() => {
      callOrder.push('item')
      if (serverLocked) {
        return Promise.reject(new Error('报单规格和数量已锁定，请先解锁再修改'))
      }
      return Promise.resolve({
        item: {
          id: 'item-1',
          rowType: 'PRODUCT',
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
          ton: 25,
          locked: false,
          prices: [],
        },
        version: '2',
      })
    })

    // 模拟在 TonCell 改完吨位后直接点击「锁定规格和数量」（同一防抖窗口内先后触发）
    act(() => {
      store.current.setRows((rows) =>
        rows.map((r, i) => (i === 0 ? { ...r, ton: 25 } : r)),
      )
      store.current.patchSheet(store.current.activeId, {
        specQuantityLocked: true,
      })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(callOrder).toEqual(['item', 'header'])
    expect(store.current.saveStatus).toBe('saved')
  })

  it('防抖窗口内先解锁再改行吨位：必须先发 header 解锁，再提交行修改', async () => {
    const store = renderStore()
    await hydrate(store)
    // 先把服务端基线切到锁定态
    act(() => {
      store.current.patchSheet(store.current.activeId, {
        specQuantityLocked: true,
      })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    api.updateQuoteSheetHeader.mockClear()
    api.updateQuoteSheetItem.mockClear()

    const callOrder: string[] = []
    let serverLocked = true
    api.updateQuoteSheetHeader.mockImplementation(
      (_id: string, payload: { specQuantityLocked?: boolean }) => {
        callOrder.push('header')
        serverLocked = Boolean(payload.specQuantityLocked)
        return Promise.resolve({
          version: '3',
          updatedAt: '2026-12-07T10:52:00Z',
        })
      },
    )
    api.updateQuoteSheetItem.mockImplementation(() => {
      callOrder.push('item')
      if (serverLocked) {
        return Promise.reject(new Error('报单规格和数量已锁定，请先解锁再修改'))
      }
      return Promise.resolve({
        item: {
          id: 'item-1',
          rowType: 'PRODUCT',
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
          ton: 30,
          locked: false,
          prices: [],
        },
        version: '4',
      })
    })

    act(() => {
      store.current.patchSheet(store.current.activeId, {
        specQuantityLocked: false,
      })
      store.current.setRows((rows) =>
        rows.map((r, i) => (i === 0 ? { ...r, ton: 30 } : r)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(callOrder).toEqual(['header', 'item'])
    expect(store.current.saveStatus).toBe('saved')
  })

  it('签出请求飞行中卸载不再续约且归还刚拿到的锁', async () => {
    const store = renderStore()
    await hydrate(store)
    // 清除初始自动签出留下的锁与计时器, 隔离本次飞行中的签出
    await act(async () => {
      await store.current.releaseEditLock()
    })
    api.acquireQuoteSheetEditLock.mockClear()
    api.releaseQuoteSheetEditLock.mockClear()

    let resolveLock!: (value: unknown) => void
    api.acquireQuoteSheetEditLock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLock = resolve
        }),
    )

    let pending!: Promise<boolean>
    act(() => {
      pending = store.current.acquireEditLock()
    })
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledTimes(1)

    act(() => root.unmount())
    rootUnmounted = true

    await act(async () => {
      resolveLock({
        sheetId: '9001',
        locked: true,
        mine: true,
        ttlSeconds: 120,
      })
      await pending
    })

    // 已卸载: 不回写状态、不建续约, 立即归还刚拿到的锁
    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledWith('9001')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(130_000)
    })
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledTimes(1)
  })

  it('切走后迟到的签出响应不回写状态也不再续约', async () => {
    const store = renderStore()
    await hydrate(store)
    await act(async () => {
      await store.current.releaseEditLock()
    })
    api.acquireQuoteSheetEditLock.mockClear()
    api.releaseQuoteSheetEditLock.mockClear()

    let resolveLock!: (value: unknown) => void
    api.acquireQuoteSheetEditLock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLock = resolve
        }),
    )
    let pending!: Promise<boolean>
    act(() => {
      pending = store.current.acquireEditLock('9001')
    })

    // 迟到响应到达前, 该目标已被释放(代次自增); 释放串行排在迟到的签出之后
    let releasePromise!: Promise<void>
    act(() => {
      releasePromise = store.current.releaseEditLock('9001')
    })
    await act(async () => {
      resolveLock({
        sheetId: '9001',
        locked: true,
        mine: true,
        ttlSeconds: 120,
      })
      await pending
      await releasePromise
    })

    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledWith('9001')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(130_000)
    })
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledTimes(1)
  })

  it('配置未加载时被跳过的编辑在聚焦刷新后仍保留并补发', async () => {
    // 首次配置加载挂起: 保持未加载, 使编辑落入 configBlockedSaveRef
    api.fetchQuoteProjectConfig.mockImplementationOnce(
      () => new Promise(() => {}),
    )
    const store = renderStore()
    await hydrate(store)
    expect(store.current.configLoaded).toBe(false)
    api.updateQuoteSheetItem.mockClear()
    api.fetchQuoteSheets.mockClear()

    act(() => {
      store.current.setRows((list) =>
        list.map((row, index) => (index === 0 ? { ...row, ton: 5 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetItem).not.toHaveBeenCalled()

    // 聚焦: 先加载配置(默认 mock 可解析)并补跑被跳过的保存, 再判断刷新
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(api.fetchQuoteSheets).not.toHaveBeenCalled()
    // 本地编辑（吨位）在配置未加载期间保留，不丢
    expect(store.current.rows[0].ton).toBe(5)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    const [, , payload] = api.updateQuoteSheetItem.mock.calls[0] as [
      string,
      string,
      { ton?: number },
    ]
    expect(payload.ton).toBe(5)
  })

  it('刷新重建列表时 activeId 跟随本地→服务端映射, 不回跳', async () => {
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({ id: '9002', name: '批次 2' }),
    )
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    const localId = store.current.activeId
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)
    expect(store.current.activeId).toBe(localId)

    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord(),
      sheetRecord({ id: '9002', name: '批次 2' }),
    ])
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(store.current.sheets.map((sheet) => sheet.id)).not.toContain(localId)
    expect(store.current.activeId).toBe('9002')
  })

  it('A→B→A 后迟到的旧签出响应不归还新一轮已持锁', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord(),
      sheetRecord({ id: '9002', name: '批次 2' }),
    ])
    const store = renderStore()
    await hydrate(store)
    // 清掉初始自动签出, 隔离本次飞行中的签出
    await act(async () => {
      await store.current.releaseEditLock()
    })
    api.acquireQuoteSheetEditLock.mockClear()
    api.releaseQuoteSheetEditLock.mockClear()

    let resolveOld!: (value: unknown) => void
    api.acquireQuoteSheetEditLock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve
        }),
    )
    let pending!: Promise<boolean>
    act(() => {
      pending = store.current.acquireEditLock('9001')
    })

    // A -> B -> A: 切换串行排队在迟到的旧签出之后
    act(() => {
      store.current.setActiveId('9002')
    })
    act(() => {
      store.current.setActiveId('9001')
    })

    // 旧响应此时才回到本地: 代次已过期, 链继续推进后续切换与新一轮签出
    await act(async () => {
      resolveOld({
        sheetId: '9001',
        locked: true,
        mine: true,
        ttlSeconds: 120,
      })
      await pending
      for (let i = 0; i < 12; i += 1) {
        await Promise.resolve()
      }
    })

    // 最终应持有 A 批次(9001), 旧响应不得删除新一轮锁
    expect(store.current.editLock?.sheetId).toBe('9001')
    expect(store.current.editLock?.mine).toBe(true)
    expect(store.current.readOnly).toBe(false)
  })

  it('行保存普通失败后聚焦刷新不覆盖本地且会重试保存', async () => {
    const store = renderStore()
    await hydrate(store)
    api.updateQuoteSheetItem.mockRejectedValueOnce(new Error('boom'))

    act(() => {
      store.current.setRows((list) =>
        list.map((row, index) => (index === 0 ? { ...row, ton: 5 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    expect(vi.mocked(message.error)).toHaveBeenCalled()

    api.fetchQuoteSheets.mockClear()
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    // 存在保存失败的脏编辑: 不覆盖本地
    expect(api.fetchQuoteSheets).not.toHaveBeenCalled()
    expect(store.current.rows[0].ton).toBe(5)

    // 聚焦触发的重试保存
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(2)
  })

  it('配置未加载被跳过的保存随单据删除而清理, 不永久关闭刷新', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord(),
      sheetRecord({ id: '9002', name: '批次 2' }),
    ])
    // 首次配置加载挂起: 保持未加载, 使编辑落入 configBlockedSaveRef
    api.fetchQuoteProjectConfig.mockImplementationOnce(
      () => new Promise(() => {}),
    )
    const store = renderStore()
    await hydrate(store)
    expect(store.current.configLoaded).toBe(false)

    const sheetId = store.current.activeId
    const inputKey = `中天:${store.current.rows[0].id}`
    act(() => {
      store.current.patchSheet(sheetId, {
        inputs: { [inputKey]: { spot: 3350, supplierId: '5001' } },
      })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetItem).not.toHaveBeenCalled()

    // 删除挂起保存的单据: 其 blocked 登记应被清理
    act(() => {
      store.current.removeSheet(sheetId)
    })
    api.fetchQuoteSheets.mockClear()
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(api.fetchQuoteSheets).toHaveBeenCalled()
  })

  it('addSheet 缺省报单日期使用本地时区而非 UTC', async () => {
    const nodeEnv = (
      globalThis as unknown as {
        process: { env: Record<string, string | undefined> }
      }
    ).process.env
    const originalTz = nodeEnv.TZ
    nodeEnv.TZ = 'Asia/Shanghai'
    try {
      // 23:30 UTC = 次日 07:30 (+08:00)
      vi.setSystemTime(new Date('2026-09-16T23:30:00Z'))
      api.fetchQuoteSheets.mockResolvedValue([])
      const store = renderStore()
      await hydrate(store)

      act(() => {
        store.current.addSheet('100', '云潮筝鸣府', '', '', '')
      })

      expect(store.current.active.orderDate).toBe(dayjs().format('YYYY-MM-DD'))
      expect(store.current.active.orderDate).toBe('2026-09-17')
    } finally {
      if (originalTz === undefined) delete nodeEnv.TZ
      else nodeEnv.TZ = originalTz
    }
  })

  it('编辑后立即进入未保存状态, 落库后转为已保存', async () => {
    const store = renderStore()
    await hydrate(store)
    expect(store.current.saveStatus).toBe('idle')
    expect(store.current.hasUnsavedChanges).toBe(false)

    // 防抖窗口内(尚未发出任何请求)也必须可见, 否则用户刚输入就关标签会静默丢失
    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    expect(store.current.saveStatus).toBe('dirty')
    expect(store.current.hasUnsavedChanges).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(store.current.saveStatus).toBe('saved')
    expect(store.current.hasUnsavedChanges).toBe(false)
  })

  it('保存请求在途时状态为保存中', async () => {
    const store = renderStore()
    await hydrate(store)

    let settleItem!: (value: unknown) => void
    api.updateQuoteSheetItem.mockReturnValueOnce(
      new Promise((resolve) => {
        settleItem = resolve
      }),
    )
    act(() => {
      store.current.setRows((list) =>
        list.map((row, index) => (index === 0 ? { ...row, ton: 5 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(store.current.saveStatus).toBe('saving')

    await act(async () => {
      settleItem({
        item: {
          id: '7001',
          category: '螺纹钢',
          material: 'HRB400',
          spec: 12,
          length: '9米',
          prices: [],
        },
        version: '1',
      })
      await Promise.resolve()
    })
    expect(store.current.saveStatus).toBe('saved')
  })

  it('保存失败后状态为失败并保留未保存, retrySave 重试成功后转已保存', async () => {
    const store = renderStore()
    await hydrate(store)
    api.updateQuoteSheetHeader.mockRejectedValueOnce(new Error('boom'))

    act(() => {
      store.current.patchSheet(store.current.activeId, { locked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(store.current.saveStatus).toBe('error')
    // 失败仍是未保存: 关闭标签页必须继续拦截
    expect(store.current.hasUnsavedChanges).toBe(true)

    const callsBefore = api.updateQuoteSheetHeader.mock.calls.length
    act(() => {
      store.current.retrySave()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetHeader.mock.calls.length).toBe(callsBefore + 1)
    expect(store.current.saveStatus).toBe('saved')
    expect(store.current.hasUnsavedChanges).toBe(false)
  })

  it('新建单据 create 响应带回的服务端行 id 会立即回填到本地行', async () => {
    api.createQuoteSheet.mockResolvedValue(
      sheetRecord({
        id: '9002',
        name: '批次 2',
        items: [
          {
            id: '7701',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400E',
            spec: 12,
            length: '9米',
            prices: [],
          },
        ],
      }),
    )
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    act(() => {
      store.current.setRows((list) =>
        list.map((row) => ({
          ...row,
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
        })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.createQuoteSheet).toHaveBeenCalledTimes(1)
    // 行 id 已对齐: 否则后续行级更新会打到 items/{本地 id} 被后端判为非法(400)
    expect(store.current.rows.map((row) => row.id)).toEqual(['7701'])
  })

  it('行顺序变化时提交 item-order 子资源(拖动换位才会在刷新后保留)', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord(),
      sheetRecord({
        id: '9002',
        name: '批次 2',
        items: [
          {
            id: '7001',
            rowType: 'PRODUCT',
            category: '螺纹钢',
            material: 'HRB400',
            spec: 12,
            length: '9米',
            prices: [],
          },
          { id: '7002', rowType: 'SEPARATOR', prices: [] },
        ],
      }),
    ])
    const store = renderStore()
    await hydrate(store)
    // 切到含隔断行的批次并把它拖到最前(越过隔断行)
    act(() => store.current.setActiveId('9002'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(store.current.rows.map((row) => row.id)).toEqual(['7001', '7002'])

    api.reorderQuoteSheetItems.mockClear()
    act(() => {
      store.current.setRows((list) => [list[1], list[0]])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.reorderQuoteSheetItems).toHaveBeenCalledTimes(1)
    expect(api.reorderQuoteSheetItems.mock.calls[0]?.slice(0, 2)).toEqual([
      '9002',
      ['7002', '7001'],
    ])
    expect(store.current.saveStatus).toBe('saved')
  })

  it('仅内容变化不提交行顺序, 且重复保存不会重复提交', async () => {
    const store = renderStore()
    await hydrate(store)
    api.reorderQuoteSheetItems.mockClear()

    // 内容编辑(备注)不应触发顺序提交
    act(() => {
      store.current.patchSheet(store.current.activeId, { remark: '内容变化' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.reorderQuoteSheetItems).not.toHaveBeenCalled()

    // 换序提交一次后, 顺序基线已更新: 再次保存不重复提交
    act(() => {
      store.current.setRows((list) => [...list].reverse())
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    const callsAfterReorder = api.reorderQuoteSheetItems.mock.calls.length
    act(() => {
      store.current.patchSheet(store.current.activeId, { remark: '再改一次' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.reorderQuoteSheetItems.mock.calls.length).toBe(callsAfterReorder)
  })

  it('撤销/重做可用性来自历史深度镜像, 编辑后可撤销、撤销后可重做', async () => {
    const store = renderStore()
    await hydrate(store)
    expect(store.current.canUndo).toBe(false)
    expect(store.current.canRedo).toBe(false)

    act(() => {
      store.current.patchSheet(store.current.activeId, { remark: '第一次' })
    })
    expect(store.current.canUndo).toBe(true)
    expect(store.current.active.remark).toBe('第一次')

    act(() => {
      store.current.undo()
    })
    expect(store.current.active.remark).toBeUndefined()
    expect(store.current.canUndo).toBe(false)
    expect(store.current.canRedo).toBe(true)

    act(() => {
      store.current.redo()
    })
    expect(store.current.active.remark).toBe('第一次')
    expect(store.current.canRedo).toBe(false)
  })

  it('新建批次尚未具备可落库内容时不显示未保存', async () => {
    const store = renderStore()
    await hydrate(store)

    // 空批次(行均为未选商品的空行)不满足 isPersistable: 不应长期显示"未保存"
    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-09-16',
        '2026-09-16',
        '上午',
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.createQuoteSheet).not.toHaveBeenCalled()
    expect(store.current.saveStatus).toBe('idle')
    expect(store.current.hasUnsavedChanges).toBe(false)
  })

  /*
   * 单页导航切走再切回（组件卸载后重新挂载）：默认恢复上次停留的项目与批次，
   * 不再每次退回服务端列表第一项（如「仓库」项目）。
   */
  it('切到其他页面再切回（卸载重挂）时默认恢复到上一个项目与批次', async () => {
    const warehouseSheet = sheetRecord({
      id: '9001',
      name: '批次 1',
      projectId: '100',
      projectName: '仓库',
    })
    const otherProjectBatch1 = sheetRecord({
      id: '9002',
      name: '批次 1',
      projectId: '200',
      projectName: '苏州欧帝',
    })
    const otherProjectBatch2 = sheetRecord({
      id: '9003',
      name: '批次 2',
      projectId: '200',
      projectName: '苏州欧帝',
    })
    api.fetchQuoteSheets.mockResolvedValue([
      warehouseSheet,
      otherProjectBatch1,
      otherProjectBatch2,
    ])

    const firstMount = renderStore()
    await hydrate(firstMount)
    expect(firstMount.current.active.projectId).toBe('100')

    // 切到项目 200 的批次 2
    act(() => {
      firstMount.current.setActiveId('9003')
    })
    expect(firstMount.current.active.projectId).toBe('200')
    expect(firstMount.current.activeId).toBe('9003')

    // 模拟单页导航切去其他页面（卸载组件）再切回报单比价（重新挂载）
    act(() => root.unmount())
    root = createRoot(container)
    const secondMount = renderStore()
    await hydrate(secondMount)

    expect(secondMount.current.active.projectId).toBe('200')
    expect(secondMount.current.activeId).toBe('9003')
  })

  it('上次停留的批次已被删除但同项目仍有其他批次时，切回仍回到上一个项目', async () => {
    writeLastPriceCompareSelection({ projectId: '200', sheetId: '9999' })
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ id: '9001', projectId: '100', projectName: '仓库' }),
      sheetRecord({ id: '9002', projectId: '200', projectName: '苏州欧帝' }),
    ])

    const store = renderStore()
    await hydrate(store)

    expect(store.current.active.projectId).toBe('200')
    expect(store.current.activeId).toBe('9002')
  })

  it('单据加载失败时不覆盖已记住的上次项目', async () => {
    writeLastPriceCompareSelection({ projectId: '200', sheetId: '9003' })
    api.fetchQuoteSheets.mockRejectedValueOnce(new Error('network down'))

    const store = renderStore()
    await hydrate(store)

    // 即使页面对占位单据调用 assignProjectToUnassigned，也不得冲掉已存档项目
    act(() => {
      store.current.assignProjectToUnassigned('100', '仓库')
    })
    expect(readLastPriceCompareSelection()).toEqual({
      projectId: '200',
      sheetId: '9003',
    })
  })

  it('上次停留项目按登录账号隔离，不同账号不会互串', async () => {
    window.localStorage.setItem(
      STORAGE_KEYS.user,
      JSON.stringify({ id: 'user-a', loginName: 'alice' }),
    )
    writeLastPriceCompareSelection({ projectId: '200', sheetId: '9002' })

    // 切换到账号 B：不应读到账号 A 的上次项目，安全回落到首个单据
    window.localStorage.setItem(
      STORAGE_KEYS.user,
      JSON.stringify({ id: 'user-b', loginName: 'bob' }),
    )
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ id: '9001', projectId: '100', projectName: '仓库' }),
      sheetRecord({ id: '9002', projectId: '200', projectName: '苏州欧帝' }),
    ])

    const store = renderStore()
    await hydrate(store)

    expect(store.current.active.projectId).toBe('100')
    expect(store.current.activeId).toBe('9001')
  })

  it('B9 Path A：800ms 防抖窗口内「解锁 → 改吨位 → 再上锁」按序落库，不折叠触发 422', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ specQuantityLocked: true }),
    ])
    const store = renderStore()
    await hydrate(store)
    api.updateQuoteSheetHeader.mockClear()
    api.updateQuoteSheetItem.mockClear()

    let serverLocked = true
    const callOrder: string[] = []
    api.updateQuoteSheetHeader.mockImplementation(
      (_id: string, payload: { specQuantityLocked?: boolean }) => {
        serverLocked = Boolean(payload.specQuantityLocked)
        callOrder.push(`header:${serverLocked}`)
        return Promise.resolve({
          version: String(callOrder.length + 1),
          updatedAt: '2026-12-25T05:00:00Z',
        })
      },
    )
    api.updateQuoteSheetItem.mockImplementation(() => {
      callOrder.push('item')
      if (serverLocked) {
        return Promise.reject(
          Object.assign(new Error('报单规格和数量已锁定'), { status: 422 }),
        )
      }
      return Promise.resolve({
        item: {
          id: '7001',
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
          ton: 35,
          prices: [],
        },
        version: String(callOrder.length + 1),
      })
    })

    act(() => {
      store.current.patchSheet(store.current.activeId, {
        specQuantityLocked: false,
      })
      store.current.setRows((rows) =>
        rows.map((row, idx) => (idx === 0 ? { ...row, ton: 35 } : row)),
      )
      store.current.patchSheet(store.current.activeId, {
        specQuantityLocked: true,
      })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })

    expect(callOrder).toEqual(['header:false', 'item', 'header:true'])
    expect(store.current.saveStatus).toBe('saved')
  })

  it('B9 Path A：命中终态 422 后停止 30s 轮询自动重试，手动 retrySave 可重新提交', async () => {
    const store = renderStore()
    await hydrate(store)
    api.updateQuoteSheetItem.mockReset()
    api.updateQuoteSheetItem.mockRejectedValue(
      Object.assign(new Error('报单规格和数量已锁定'), { status: 422 }),
    )

    act(() => {
      store.current.setRows((rows) =>
        rows.map((row, idx) => (idx === 0 ? { ...row, ton: 42 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)
    expect(store.current.saveStatus).toBe('error')

    // 推进多个 30s 轮询周期与聚焦事件，422 不得自动重放
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(95_000)
    })
    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(1)

    // 用户手动点击重试则恢复提交
    api.updateQuoteSheetItem.mockResolvedValueOnce({
      item: {
        id: '7001',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        ton: 42,
        prices: [],
      },
      version: '2',
    })
    await act(async () => {
      store.current.retrySave()
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(api.updateQuoteSheetItem).toHaveBeenCalledTimes(2)
    expect(store.current.saveStatus).toBe('saved')
  })

  it('B9 Path B：跨批次撤销不修改也不保存其它已规格锁定的批次', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ id: '9001', name: '批次 1' }),
      sheetRecord({ id: '9002', name: '批次 2' }),
    ])
    const store = renderStore()
    await hydrate(store)

    // 先改批次 1 吨位并锁定规格数量
    act(() => {
      store.current.setRows((rows) =>
        rows.map((row, idx) => (idx === 0 ? { ...row, ton: 88 } : row)),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    act(() => {
      store.current.patchSheet('9001', { specQuantityLocked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    // 切到未锁定的批次 2，改备注再撤销两次
    act(() => store.current.setActiveId('9002'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    api.updateQuoteSheetItem.mockClear()
    api.updateQuoteSheetHeader.mockClear()

    act(() => {
      store.current.patchSheet('9002', { remark: '临时备注' })
    })
    act(() => {
      store.current.undo()
    })
    // 第二次撤销试图跨回已锁定的 9001：必须被拦截
    act(() => {
      store.current.undo()
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })

    // 9001 仍保持锁后吨位 88，且绝不对 9001 发任何写请求
    const sheet1 = store.current.sheets.find((s) => s.id === '9001')
    expect(sheet1?.rows[0]?.ton).toBe(88)
    expect(
      api.updateQuoteSheetItem.mock.calls.some((call) => call[0] === '9001'),
    ).toBe(false)
    expect(
      api.updateQuoteSheetHeader.mock.calls.some((call) => call[0] === '9001'),
    ).toBe(false)
  })

  it('B9 Path C：版本冲突选择「以我的覆盖」时对已锁定单据先解锁 → 整单 PUT → 再上锁', async () => {
    const store = renderStore()
    await hydrate(store)
    act(() => {
      store.current.patchSheet('9001', { specQuantityLocked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    // 模拟下次表头修改触发 412 版本冲突（服务端也是已锁状态）
    const calls: string[] = []
    api.updateQuoteSheetHeader.mockReset()
    api.updateQuoteSheetHeader
      .mockRejectedValueOnce(
        Object.assign(new Error('版本冲突'), { status: 412 }),
      )
      .mockImplementation(
        (_id: string, payload: { specQuantityLocked?: boolean }) => {
          calls.push(`header:${Boolean(payload.specQuantityLocked)}`)
          return Promise.resolve({
            version: String(calls.length + 5),
            updatedAt: '2026-12-25T05:10:00Z',
          })
        },
      )
    api.fetchQuoteSheet.mockResolvedValue(
      sheetRecord({ version: '5', specQuantityLocked: true }),
    )
    api.updateQuoteSheet.mockImplementation(
      (_id: string, payload: { specQuantityLocked?: boolean }) => {
        calls.push(`replace:${Boolean(payload.specQuantityLocked)}`)
        return Promise.resolve(
          sheetRecord({ version: '7', specQuantityLocked: false }),
        )
      },
    )

    vi.mocked(modal.confirm).mockClear()
    act(() => {
      store.current.patchSheet('9001', { remark: '新备注' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(vi.mocked(modal.confirm)).toHaveBeenCalled()
    const config = vi.mocked(modal.confirm).mock.calls.at(-1)?.[0] as {
      onOk?: () => Promise<void>
    }
    await act(async () => {
      await config?.onOk?.()
    })

    expect(calls).toEqual(['header:false', 'replace:false', 'header:true'])
  })

  it('B10：React 19 <Activity> 隐藏再显示后复位 disposedRef，重新签出编辑锁不再瘫痪', async () => {
    const ActivityContainer = Activity as unknown as React.ComponentType<{
      mode: 'visible' | 'hidden'
      children?: React.ReactNode
    }>
    let latest!: SheetsStore
    function ActivityProbe() {
      latest = useSheetsStore({ routeActive: true })
      return null
    }
    act(() => {
      root.render(
        createElement(
          ActivityContainer,
          { mode: 'visible' },
          createElement(ActivityProbe),
        ),
      )
    })
    await hydrate({
      get current() {
        return latest
      },
    })
    expect(latest.editLock?.mine).toBe(true)

    // 在保存请求在途期间切到 hidden 再立刻切回 visible：
    // 必须严格串行「在途保存 → DELETE → 新 POST」，不能让旧 DELETE 误删恢复后的新锁
    const lockOrder: string[] = []
    let resolveInFlightSave!: (value: unknown) => void
    api.updateQuoteSheetHeader.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInFlightSave = resolve
        }),
    )
    api.releaseQuoteSheetEditLock.mockClear()
    api.releaseQuoteSheetEditLock.mockImplementationOnce(() => {
      lockOrder.push('release')
      return Promise.resolve(undefined)
    })
    api.acquireQuoteSheetEditLock.mockClear()
    api.acquireQuoteSheetEditLock.mockImplementationOnce(() => {
      lockOrder.push('acquire')
      return Promise.resolve({
        sheetId: '9001',
        locked: true,
        mine: true,
        ttlSeconds: 120,
      })
    })

    // 触发待保存变更（处于防抖/在途期间），立刻隐藏再恢复 <Activity>
    act(() => {
      latest.patchSheet('9001', { remark: '切走前编辑' })
    })
    act(() => {
      root.render(
        createElement(
          ActivityContainer,
          { mode: 'hidden' },
          createElement(ActivityProbe),
        ),
      )
    })
    act(() => {
      root.render(
        createElement(
          ActivityContainer,
          { mode: 'visible' },
          createElement(ActivityProbe),
        ),
      )
    })

    // 在途保存尚未完成前，release 与新的 acquire 都必须排队等待保存落库
    expect(lockOrder).toEqual([])
    await act(async () => {
      resolveInFlightSave({
        version: '2',
        updatedAt: '2026-12-25T05:30:00Z',
      })
      for (let i = 0; i < 10; i += 1) {
        await Promise.resolve()
      }
      await vi.advanceTimersByTimeAsync(100)
    })

    expect(lockOrder).toEqual(['release', 'acquire'])
    expect(latest.editLock?.mine).toBe(true)
    expect(latest.readOnly).toBe(false)
  })

  it('B10：pagehide 事件使用 keepalive fetch 释放编辑锁，suspendLock 释放并在恢复后重签', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }))
    const store = renderStore()
    await hydrate(store)
    expect(store.current.editLock?.mine).toBe(true)

    // 预览空项目：suspendLock=true 释放隐藏批次锁
    api.releaseQuoteSheetEditLock.mockClear()
    api.acquireQuoteSheetEditLock.mockClear()
    await act(async () => {
      store.setSuspendLock(true)
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(api.releaseQuoteSheetEditLock).toHaveBeenCalledWith('9001')

    // 离开空项目预览：suspendLock=false 自动重新签出
    await act(async () => {
      store.setSuspendLock(false)
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(api.acquireQuoteSheetEditLock).toHaveBeenCalledWith(
      '9001',
      undefined,
    )

    // 关闭/刷新页面触发 pagehide：发出 keepalive DELETE
    fetchSpy.mockClear()
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/quote-sheets/9001/edit-locks'),
      expect.objectContaining({
        method: 'DELETE',
        keepalive: true,
        credentials: 'include',
        headers: expect.objectContaining({ Authorization: 'Bearer token' }),
      }),
    )
    fetchSpy.mockRestore()
  })

  it('B11：非持锁者只读态下 applyCollabRows 绕过 readOnlyRef 更新 ton/remark 且不触发 REST 保存或本地撤销栈', async () => {
    api.acquireQuoteSheetEditLock.mockRejectedValue({ status: 409, code: 4090 })
    api.fetchQuoteSheetEditLock.mockResolvedValue({
      sheetId: '9001',
      locked: true,
      mine: false,
      ownerName: '李四',
      ttlSeconds: 120,
    })
    const store = renderStore()
    await hydrate(store)
    expect(store.current.readOnly).toBe(true)

    api.updateQuoteSheetItem.mockClear()
    // 普通 setRows 在只读态被拦截
    act(() => {
      store.current.setRows((rows) =>
        rows.map((r) => ({ ...r, ton: 99, remark: 'blocked' })),
      )
    })
    expect(store.current.rows[0]?.ton).not.toBe(99)

    // 实时协作通道 applyCollabRows 成功写回 rows，不走 REST 保存、不入撤销栈
    act(() => {
      store.current.applyCollabRows('9001', (rows) =>
        rows.map((r) => ({ ...r, ton: 55.5, remark: '协作备注' })),
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })

    expect(store.current.rows[0]?.ton).toBe(55.5)
    expect(store.current.rows[0]?.remark).toBe('协作备注')
    expect(api.updateQuoteSheetItem).not.toHaveBeenCalled()
    expect(store.current.canUndo).toBe(false)
  })

  it('P2：addSheet 携带 initial rows/remark 一次提交，单次 undo 即可撤销复制', async () => {
    const store = renderStore()
    await hydrate(store)
    expect(store.current.sheets).toHaveLength(1)

    act(() => {
      store.current.addSheet(
        '100',
        '云潮筝鸣府',
        '2026-12-25',
        '2026-12-25',
        '上午',
        {
          rows: [
            {
              id: 'copy-r1',
              category: '螺纹钢',
              material: 'HRB400E',
              spec: 14,
              length: '9米',
              ton: 20,
            },
          ],
          remark: '复制备注',
        },
      )
    })
    expect(store.current.sheets).toHaveLength(2)
    expect(store.current.active.remark).toBe('复制备注')
    expect(store.current.active.rows[0]?.spec).toBe(14)

    // 单次撤销直接回到原单据，不再需要按两次撤销
    act(() => {
      store.current.undo()
    })
    expect(store.current.sheets).toHaveLength(1)
    expect(store.current.activeId).toBe('9001')
  })

  it('P0-1：锁开关与 inputs 清理不卡死撤销栈；规格数量锁定时仍可撤销/重做 openedTon', async () => {
    const store = renderStore()
    await hydrate(store)

    // 先做一次有效编辑，再切锁开关、清理 inputs：锁开关和 inputs 不应堵死撤销栈
    act(() => {
      store.current.patchSheet('9001', { remark: '新备注' })
    })
    act(() => {
      store.current.patchSheet('9001', { locked: true })
      store.current.patchSheet('9001', { inputs: {} })
    })
    expect(store.current.canUndo).toBe(true)
    act(() => {
      store.current.undo()
    })
    expect(store.current.active.remark).toBeUndefined()
    expect(store.current.active.locked).toBe(true)

    // 规格数量锁定后改 openedTon：canUndo 为 true，undo 只回滚 openedTon 且保留锁后吨位
    act(() => {
      store.current.patchSheet('9001', { specQuantityLocked: true })
    })
    expect(store.current.canUndo).toBe(false)
    act(() => {
      store.current.setRows((rows) =>
        rows.map((row, idx) => (idx === 0 ? { ...row, openedTon: 8 } : row)),
      )
    })
    expect(store.current.active.rows[0]?.openedTon).toBe(8)
    expect(store.current.canUndo).toBe(true)

    act(() => {
      store.current.undo()
    })
    expect(store.current.active.rows[0]?.openedTon).toBeUndefined()
    expect(store.current.active.specQuantityLocked).toBe(true)
    expect(store.current.canRedo).toBe(true)

    act(() => {
      store.current.redo()
    })
    expect(store.current.active.rows[0]?.openedTon).toBe(8)
  })

  it('P2：removeSheet 发 DELETE 后不压入撤销栈且从历史中剔除，Ctrl+Z 绝不复活已删批次', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ id: '9001', name: '批次 1' }),
      sheetRecord({ id: '9002', name: '批次 2' }),
    ])
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.patchSheet('9001', { remark: '删前改动' })
    })
    act(() => {
      store.current.removeSheet('9001')
    })
    expect(store.current.sheets.map((s) => s.id)).toEqual(['9002'])
    expect(store.current.canUndo).toBe(false)

    act(() => {
      store.current.undo()
    })
    expect(store.current.sheets.map((s) => s.id)).toEqual(['9002'])
  })

  it('P0-2：syncCollabVersion 单调更新单据版本号且不污染撤销栈，后续 REST 写携带最新 X-Resource-Version', async () => {
    const store = renderStore()
    await hydrate(store)
    expect(store.current.active.version).toBe('0')

    act(() => {
      store.current.syncCollabVersion('9001', '7')
      // 过期旧版本不得回退
      store.current.syncCollabVersion('9001', '5')
    })
    expect(store.current.active.version).toBe('7')
    expect(store.current.canUndo).toBe(false)

    api.updateQuoteSheetHeader.mockClear()
    act(() => {
      store.current.patchSheet('9001', { remark: '协作后改表头' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(api.updateQuoteSheetHeader).toHaveBeenCalledWith(
      '9001',
      expect.objectContaining({ remark: '协作后改表头' }),
      '7',
    )
  })

  it('P0-6：HRB400E 开关快点 ON→OFF 合并最新意图不重发旧值，且跨项目运费防抖互不取消', async () => {
    api.fetchQuoteSheets.mockResolvedValue([
      sheetRecord({ id: '9001', projectId: '100', projectName: '项目A' }),
      sheetRecord({ id: '9002', projectId: '200', projectName: '项目B' }),
    ])
    api.fetchQuoteProjectConfig.mockImplementation((projectId: string) =>
      Promise.resolve({
        projectId,
        brands: [
          { brandName: '中天', freight: 30, categories: [], sortOrder: 0 },
        ],
        products: [],
        designatedBrands: [],
        lengthPremium: 30,
        hrb400eFallback: false,
        version: '1',
      }),
    )
    const store = renderStore()
    await hydrate(store)

    // 1. HRB400E 快点 ON → OFF：第一次请求挂起期间点 OFF，第二次补跑必须发 false 而非重发 true
    let resolveFirst!: (value: unknown) => void
    const hrbCalls: boolean[] = []
    api.updateQuoteProjectHrb400eFallback.mockImplementation(
      (_projectId: string, enabled: boolean) => {
        hrbCalls.push(enabled)
        if (hrbCalls.length === 1) {
          return new Promise((resolve) => {
            resolveFirst = resolve
          })
        }
        return Promise.resolve({
          projectId: '100',
          brands: [
            { brandName: '中天', freight: 30, categories: [], sortOrder: 0 },
          ],
          products: [],
          designatedBrands: [],
          lengthPremium: 30,
          hrb400eFallback: enabled,
          version: '3',
        })
      },
    )
    let firstPromise!: Promise<void>
    let secondPromise!: Promise<void>
    act(() => {
      firstPromise = store.current.setHrb400eFallback(true)
    })
    act(() => {
      secondPromise = store.current.setHrb400eFallback(false)
    })
    resolveFirst({
      projectId: '100',
      brands: [
        { brandName: '中天', freight: 30, categories: [], sortOrder: 0 },
      ],
      products: [],
      designatedBrands: [],
      lengthPremium: 30,
      hrb400eFallback: true,
      version: '2',
    })
    await act(async () => {
      await Promise.all([firstPromise, secondPromise])
    })
    expect(hrbCalls).toEqual([true, false])
    expect(store.current.config.hrb400eFallback).toBe(false)

    // 2. 800ms 内先后改项目 A 与项目 B 运费：按项目隔离 timer，两者都落库
    api.saveQuoteProjectConfig.mockClear()
    act(() => {
      store.current.setConfig({ brands: [{ name: '中天', freight: 35 }] })
    })
    act(() => {
      store.current.setActiveId('9002')
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    act(() => {
      store.current.setConfig({ brands: [{ name: '中天', freight: 42 }] })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    const savedProjectIds = api.saveQuoteProjectConfig.mock.calls.map(
      (call) => call[0],
    )
    expect(savedProjectIds).toContain('100')
    expect(savedProjectIds).toContain('200')
  })

  it('P0-8：在途保存期间产生更新编辑时，旧保存返回不得误清脏状态且会补跑新编辑', async () => {
    const store = renderStore()
    await hydrate(store)

    let resolveFirst!: (value: unknown) => void
    const savedRemarks: Array<string | undefined> = []
    api.updateQuoteSheetHeader.mockImplementation(
      (_id: string, payload: { remark?: string }) => {
        savedRemarks.push(payload.remark)
        if (savedRemarks.length === 1) {
          return new Promise((resolve) => {
            resolveFirst = resolve
          })
        }
        return Promise.resolve(
          sheetRecord({ version: '3', remark: payload.remark }),
        )
      },
    )

    act(() => {
      store.current.patchSheet('9001', { remark: '第一版' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(850)
    })
    expect(savedRemarks).toEqual(['第一版'])

    // 第一版仍在途时立刻录入第二版
    act(() => {
      store.current.patchSheet('9001', { remark: '第二版' })
    })
    await act(async () => {
      resolveFirst(sheetRecord({ version: '2', remark: '第一版' }))
      await Promise.resolve()
    })
    // 旧请求返回时必须仍保持未保存（不得误报 saved）
    expect(store.current.hasUnsavedChanges).toBe(true)
    expect(store.current.saveStatus).not.toBe('saved')

    // 防抖到期后自动落库第二版并收敛为 saved
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    expect(savedRemarks).toEqual(['第一版', '第二版'])
    expect(store.current.saveStatus).toBe('saved')
    expect(store.current.hasUnsavedChanges).toBe(false)
  })

  it('P0-8：0 品牌项目录入完整商品行无法创建时弹出提示并保持未保存守卫', async () => {
    api.fetchQuoteSheets.mockResolvedValue([])
    api.fetchQuoteProjectConfig.mockResolvedValue({
      projectId: '100',
      brands: [],
      products: [],
      designatedBrands: [],
      lengthPremium: 30,
      hrb400eFallback: false,
      version: '1',
    })
    const store = renderStore()
    await hydrate(store)

    act(() => {
      store.current.addSheet(
        '100',
        '无品牌项目',
        '2026-10-01',
        '2026-10-01',
        '上午',
      )
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    act(() => {
      store.current.setRows(() => [
        {
          id: 'r-new',
          category: '螺纹钢',
          material: 'HRB400E',
          spec: 12,
          length: '9米',
          ton: 20,
        },
      ])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })

    expect(api.createQuoteSheet).not.toHaveBeenCalled()
    expect(store.current.hasUnsavedChanges).toBe(true)
    expect(vi.mocked(message.warning)).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringMatching(/^sheet-no-brands:/),
      }),
    )
  })

  it('User Rule 4：锁定规格数量同步服务端 lockedFreight 与冻结品牌运费，解锁清为 null', async () => {
    const store = renderStore()
    await hydrate(store)

    api.updateQuoteSheetHeader.mockResolvedValueOnce(
      sheetRecord({
        version: '2',
        specQuantityLocked: true,
        lockedFreight: 28,
        brands: [{ brandName: '中天', freight: 28, sortOrder: 0 }],
      }),
    )
    act(() => {
      store.current.patchSheet('9001', { specQuantityLocked: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(store.current.active.lockedFreight).toBe(28)
    expect(store.current.active.brands?.[0]?.freight).toBe(28)

    api.updateQuoteSheetHeader.mockResolvedValueOnce(
      sheetRecord({
        version: '3',
        specQuantityLocked: false,
        lockedFreight: null,
        brands: [{ brandName: '中天', freight: 40, sortOrder: 0 }],
      }),
    )
    act(() => {
      store.current.patchSheet('9001', { specQuantityLocked: false })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(store.current.active.lockedFreight).toBeNull()
    expect(store.current.active.brands?.[0]?.freight).toBe(40)
  })
})

describe('buildConfigFromRecord 西本归一', () => {
  const base = {
    projectId: '1',
    lengthPremium: 30,
    hrb400eFallback: false,
    products: [],
    designatedBrands: [],
    brands: [
      { brandName: '中天', freight: 30, categories: [], sortOrder: 0 },
      { brandName: '永钢', freight: 20, categories: [], sortOrder: 1 },
    ],
    version: '1',
  }

  it('西本项目忽略品牌配置, 归一为单个虚拟品牌「基准价」', () => {
    const config = buildConfigFromRecord({ ...base, quoteSource: 'STEELX' })
    expect(config.brands).toHaveLength(1)
    expect(config.brands[0].name).toBe(STEELX_VIRTUAL_BRAND)
    expect(config.quoteSource).toBe('STEELX')
  })

  it('Mysteel 项目保留原有品牌', () => {
    const config = buildConfigFromRecord({ ...base, quoteSource: 'MYSTEEL' })
    expect(config.brands.map((b) => b.name)).toEqual(['中天', '永钢'])
  })
})

describe('比价配置保存载荷：只写运费（2026-11-16 定稿）', () => {
  it('brands 只带 brandName + freight，其它配置字段一律不下发', () => {
    const payload = buildConfigPayload({
      brands: [
        { name: '中天', freight: 32, categories: ['直条'] },
        { name: '永钢', freight: 20 },
      ],
      lengthPremium: 45,
      hrb400eFallback: true,
      products: ['直条|HRB400E|12|9米'],
      remark: '只改运费',
    })
    expect(payload).toEqual({
      remark: '只改运费',
      brands: [
        { brandName: '中天', freight: 32 },
        { brandName: '永钢', freight: 20 },
      ],
    })
  })

  it('没有备注时载荷里不出现 remark 键', () => {
    const payload = buildConfigPayload({
      brands: [{ name: '中天', freight: 30 }],
      lengthPremium: 0,
      hrb400eFallback: false,
    })
    expect('remark' in payload).toBe(false)
  })
})
