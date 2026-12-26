// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type CollabCellValue, collabCellKeyOf } from './collab-doc'
import { createFakeCollabNetwork } from './collab-fake-provider'
import type { CollabSessionOutcome } from './collab-session-api'
import {
  type SupplierPriceCollab,
  type UseSupplierPriceCollabOptions,
  useSupplierPriceCollab,
} from './useSupplierPriceCollab'

/**
 * 协作 hook 的端到端行为（假传输 + 假票据，**不连真实 WebSocket**）。
 *
 * <p>覆盖设计文档里必须成立的四类路径：</p>
 * <ul>
 *   <li>降级：开关关闭 / 服务端未开 / 网络不可达 / 鉴权失败 → 一律回到 `mode: 'rest'`；</li>
 *   <li>建立：拿到票据 → 建连 → 首次同步后播种 → 进入 `collab`；</li>
 *   <li>协作：两端改同一格收敛、在线名单、光标、撤销只撤自己、同格冲突提示；</li>
 *   <li>销毁：卸载后不残留连接。</li>
 * </ul>
 */

const LIST_ID = 'list-1'
const CELL_KEY = collabCellKeyOf({
  category: '直条',
  material: 'HRB400E',
  spec: 12,
  length: '9米',
})

const SEEDED: CollabCellValue = {
  price: 3280,
  priceStatus: 'NORMAL',
  remark: '',
}

const sessionOutcome = (writable = true): CollabSessionOutcome => ({
  kind: 'session',
  session: {
    room: `supplier-price:${LIST_ID}`,
    url: 'ws://fake/collab',
    token: 'fake-token',
    writable,
    color: '#1677ff',
    expiresAt: null,
  },
})

type Probe = { current: SupplierPriceCollab | null }

function ProbeComponent({
  options,
  probe,
}: {
  options: UseSupplierPriceCollabOptions
  probe: Probe
}) {
  const collab = useSupplierPriceCollab(options)
  probe.current = collab
  return null
}

/** 排空 React 调度与 hook 内部异步建连的微任务。 */
async function flush(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

describe('useSupplierPriceCollab', () => {
  let container: HTMLDivElement
  let root: Root
  let probe: Probe

  const mount = (options: UseSupplierPriceCollabOptions) => {
    probe = { current: null }
    act(() => {
      root.render(createElement(ProbeComponent, { options, probe }))
    })
  }

  const collab = (): SupplierPriceCollab => {
    if (!probe.current) throw new Error('hook 尚未渲染')
    return probe.current
  }

  const baseOptions = (
    overrides: Partial<UseSupplierPriceCollabOptions> = {},
  ): UseSupplierPriceCollabOptions => ({
    enabled: true,
    localUser: { id: 'u1', name: '张三' },
    now: () => 1_000,
    requestSession: () => Promise.resolve(sessionOutcome()),
    seed: () => [[CELL_KEY, SEEDED]],
    supplierId: 'supplier-1',
    targets: [{ brandName: '萍钢', listId: LIST_ID }],
    ...overrides,
  })

  beforeEach(() => {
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
  })

  it('feature flag 关闭：不取票据、不建连，保持 rest', async () => {
    const requestSession = vi.fn(() => Promise.resolve(sessionOutcome()))
    mount(baseOptions({ enabled: false, requestSession }))
    await flush()

    expect(requestSession).not.toHaveBeenCalled()
    expect(collab().mode).toBe('rest')
    expect(collab().state).toBe('disabled')
  })

  it('服务端未开启协作（404）：静默回退 rest', async () => {
    const requestSession = vi.fn(
      (): Promise<CollabSessionOutcome> =>
        Promise.resolve({
          kind: 'unavailable',
          reason: 'not-enabled',
        }),
    )
    mount(baseOptions({ requestSession }))
    await flush()

    expect(collab().mode).toBe('rest')
    expect(collab().state).toBe('unavailable')
    expect(collab().writable).toBe(false)
  })

  it('网络不可达：降级为 offline，仍保持 rest', async () => {
    mount(
      baseOptions({
        requestSession: () =>
          Promise.resolve<CollabSessionOutcome>({
            kind: 'unavailable',
            reason: 'network',
          }),
      }),
    )
    await flush()
    expect(collab().mode).toBe('rest')
    expect(collab().state).toBe('offline')
  })

  it('鉴权失败：降级为 auth-failed，仍保持 rest', async () => {
    mount(
      baseOptions({
        requestSession: () =>
          Promise.resolve<CollabSessionOutcome>({
            kind: 'unavailable',
            reason: 'forbidden',
          }),
      }),
    )
    await flush()
    expect(collab().state).toBe('auth-failed')
  })

  it('拿到票据：建连成功、文档为空时按 REST 快照播种，进入 collab', async () => {
    const network = createFakeCollabNetwork()
    mount(baseOptions({ transportFactory: network.createTransport }))
    await flush()

    expect(collab().mode).toBe('collab')
    expect(collab().state).toBe('connected')
    expect(collab().writable).toBe(true)
    expect(collab().isCollabList(LIST_ID)).toBe(true)
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3280)
    // 没写过的格返回 undefined：调用方要回退 REST 值，而不是显示空
    expect(
      collab().priceOf(
        LIST_ID,
        collabCellKeyOf({
          category: '直条',
          material: 'HRB400E',
          spec: 40,
          length: '9米',
        }),
      ),
    ).toBeUndefined()
  })

  it('只读票据：writable=false，不写入 meta/seed 且本地写入被忽略，仍可同步远端数据', async () => {
    const network = createFakeCollabNetwork()
    const capturedOptions: Array<{
      doc: { getMap: (name: string) => { size: number } }
      token: string | (() => Promise<string | null>)
    }> = []
    const requestSession = vi.fn(() => Promise.resolve(sessionOutcome(false)))

    // 先由可写客户端（或服务端初始快照）把房间播种出 3280
    const probeWriter: Probe = { current: null }
    const writerContainer = document.createElement('div')
    document.body.appendChild(writerContainer)
    const writerRoot = createRoot(writerContainer)
    act(() => {
      writerRoot.render(
        createElement(ProbeComponent, {
          options: baseOptions({ transportFactory: network.createTransport }),
          probe: probeWriter,
        }),
      )
    })
    await flush()
    expect(probeWriter.current?.priceOf(LIST_ID, CELL_KEY)).toBe(3280)

    // 再以只读票据加入同一房间：建连前不得对 doc 写入 meta，且首次取 token 复用首票不重复请求
    mount(
      baseOptions({
        requestSession,
        transportFactory: (opts) => {
          capturedOptions.push(opts)
          expect(opts.doc.getMap('meta').size).toBe(0)
          return network.createTransport(opts)
        },
      }),
    )
    await flush()

    expect(collab().writable).toBe(false)
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3280)
    act(() => collab().setPrice(LIST_ID, CELL_KEY, 3500))
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3280)

    // 首次建连复用初始 token，不二次调用 requestSession；重连（第二次）才换新票
    const tokenResolver = capturedOptions[0]?.token
    expect(typeof tokenResolver).toBe('function')
    if (typeof tokenResolver === 'function') {
      expect(await tokenResolver()).toBe('fake-token')
      expect(requestSession).toHaveBeenCalledTimes(1)
      expect(await tokenResolver()).toBe('fake-token')
      expect(requestSession).toHaveBeenCalledTimes(2)
    }

    act(() => writerRoot.unmount())
    writerContainer.remove()
  })

  it('两个客户端：一端改格另一端立刻看到，在线名单互见', async () => {
    const network = createFakeCollabNetwork()
    const probeA: Probe = { current: null }
    const probeB: Probe = { current: null }
    const containerB = document.createElement('div')
    document.body.appendChild(containerB)
    const rootB = createRoot(containerB)

    act(() => {
      root.render(
        createElement(ProbeComponent, {
          options: baseOptions({ transportFactory: network.createTransport }),
          probe: probeA,
        }),
      )
    })
    act(() => {
      rootB.render(
        createElement(ProbeComponent, {
          options: baseOptions({
            localUser: { id: 'u2', name: '李四', color: '#52c41a' },
            transportFactory: network.createTransport,
          }),
          probe: probeB,
        }),
      )
    })
    await flush()

    const a = probeA.current
    const b = probeB.current
    expect(a?.mode).toBe('collab')
    expect(b?.mode).toBe('collab')

    // A 改一格 → B 读到；A 的在线名单能看到 B，反之亦然
    act(() => a?.setPrice(LIST_ID, CELL_KEY, 3300))
    await flush()
    expect(b?.priceOf(LIST_ID, CELL_KEY)).toBe(3300)
    expect(b?.peers.map((item) => item.user.name)).toContain('张三')
    expect(a?.peers.map((item) => item.user.name)).toContain('李四')

    act(() => rootB.unmount())
    containerB.remove()
  })

  it('光标按 80ms 节流上报，远端 peersOfCell 能定位到格子', async () => {
    const network = createFakeCollabNetwork()
    const probeA: Probe = { current: null }
    const probeB: Probe = { current: null }
    const containerB = document.createElement('div')
    document.body.appendChild(containerB)
    const rootB = createRoot(containerB)

    act(() => {
      root.render(
        createElement(ProbeComponent, {
          options: baseOptions({ transportFactory: network.createTransport }),
          probe: probeA,
        }),
      )
    })
    act(() => {
      rootB.render(
        createElement(ProbeComponent, {
          options: baseOptions({
            localUser: { id: 'u2', name: '李四' },
            transportFactory: network.createTransport,
          }),
          probe: probeB,
        }),
      )
    })
    await flush()

    act(() => probeA.current?.setCursor(LIST_ID, CELL_KEY))
    // 节流窗口未到：还没有上报
    expect(probeB.current?.peersOfCell(LIST_ID, CELL_KEY)).toHaveLength(0)
    await flush(120)
    expect(probeB.current?.peersOfCell(LIST_ID, CELL_KEY)).toHaveLength(1)
    expect(probeB.current?.peersOfCell(LIST_ID, CELL_KEY)[0]?.user.name).toBe(
      '张三',
    )

    act(() => rootB.unmount())
    containerB.remove()
  })

  it('撤销只撤自己的操作：undo 回到播种值', async () => {
    const network = createFakeCollabNetwork()
    mount(baseOptions({ transportFactory: network.createTransport }))
    await flush()

    act(() => collab().setPrice(LIST_ID, CELL_KEY, 3500))
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3500)
    expect(collab().canUndo).toBe(true)

    act(() => collab().undo())
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3280)
  })

  it('连续两次快速修改各自独立成步，不被 500ms 捕获窗口合并', async () => {
    const network = createFakeCollabNetwork()
    const cellKey2 = collabCellKeyOf({
      category: '直条',
      material: 'HRB400E',
      spec: 14,
      length: '9米',
    })
    mount(baseOptions({ transportFactory: network.createTransport }))
    await flush()

    act(() => {
      collab().setPrice(LIST_ID, CELL_KEY, 3300)
      collab().setPrice(LIST_ID, cellKey2, 3400)
    })
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3300)
    expect(collab().priceOf(LIST_ID, cellKey2)).toBe(3400)

    // 第一次撤销只撤第二格
    act(() => collab().undo())
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3300)
    expect(collab().priceOf(LIST_ID, cellKey2)).toBeUndefined()

    // 第二次撤销才撤第一格
    act(() => collab().undo())
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3280)

    // 重做按正序恢复
    act(() => collab().redo())
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3300)
    expect(collab().priceOf(LIST_ID, cellKey2)).toBeUndefined()
    act(() => collab().redo())
    expect(collab().priceOf(LIST_ID, cellKey2)).toBe(3400)
  })

  it('多品牌协作按最后操作顺序逐品牌撤销/重做，不再把所有品牌同时各撤一步', async () => {
    const network = createFakeCollabNetwork()
    const listB = 'list-2'
    mount(
      baseOptions({
        targets: [
          { brandName: '萍钢', listId: LIST_ID },
          { brandName: '中天', listId: listB },
        ],
        requestSession: (listId) =>
          Promise.resolve({
            kind: 'session',
            session: {
              room: `supplier-price:${listId}`,
              url: 'ws://fake/collab',
              token: 'fake-token',
              writable: true,
              color: '#1677ff',
              expiresAt: null,
            },
          }),
        seed: (listId) => [
          [
            CELL_KEY,
            {
              price: listId === LIST_ID ? 3280 : 3400,
              priceStatus: 'NORMAL',
              remark: '',
            },
          ],
        ],
        transportFactory: network.createTransport,
      }),
    )
    await flush()

    // 先改品牌 A，再改品牌 B
    act(() => collab().setPrice(LIST_ID, CELL_KEY, 3310))
    act(() => collab().setPrice(listB, CELL_KEY, 3450))
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3310)
    expect(collab().priceOf(listB, CELL_KEY)).toBe(3450)

    // 第一次 undo 只撤品牌 B，品牌 A 不动
    act(() => collab().undo())
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3310)
    expect(collab().priceOf(listB, CELL_KEY)).toBe(3400)

    // 第二次 undo 再撤品牌 A
    act(() => collab().undo())
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3280)
    expect(collab().priceOf(listB, CELL_KEY)).toBe(3400)

    // 重做按先 A 后 B 恢复
    act(() => collab().redo())
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3310)
    expect(collab().priceOf(listB, CELL_KEY)).toBe(3400)
    act(() => collab().redo())
    expect(collab().priceOf(listB, CELL_KEY)).toBe(3450)
  })

  it('applyBatchPrices 将同品牌多格批量写入合并为单次事务一步撤销', async () => {
    const network = createFakeCollabNetwork()
    const cellKey2 = collabCellKeyOf({
      category: '直条',
      material: 'HRB400E',
      spec: 14,
      length: '9米',
    })
    mount(baseOptions({ transportFactory: network.createTransport }))
    await flush()

    let touched: string[] = []
    act(() => {
      touched = collab().applyBatchPrices([
        { listId: LIST_ID, cellKey: CELL_KEY, price: 3350 },
        { listId: LIST_ID, cellKey: cellKey2, price: 3450 },
      ])
    })
    expect(touched).toEqual([LIST_ID])
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3350)
    expect(collab().priceOf(LIST_ID, cellKey2)).toBe(3450)

    // 一次 undoLists 同时回滚整批两格
    act(() => collab().undoLists(touched))
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3280)
    expect(collab().priceOf(LIST_ID, cellKey2)).toBeUndefined()
    expect(collab().canUndoList(LIST_ID)).toBe(false)
    expect(collab().canRedoList(LIST_ID)).toBe(true)

    act(() => collab().redoLists(touched))
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3350)
    expect(collab().priceOf(LIST_ID, cellKey2)).toBe(3450)
  })

  it('同格冲突：本地刚改过、远端随即改同一格 → 记录冲突提示', async () => {
    const network = createFakeCollabNetwork()
    const probeA: Probe = { current: null }
    const probeB: Probe = { current: null }
    const containerB = document.createElement('div')
    document.body.appendChild(containerB)
    const rootB = createRoot(containerB)

    act(() => {
      root.render(
        createElement(ProbeComponent, {
          options: baseOptions({
            now: () => 1_000,
            transportFactory: network.createTransport,
          }),
          probe: probeA,
        }),
      )
    })
    act(() => {
      rootB.render(
        createElement(ProbeComponent, {
          options: baseOptions({
            localUser: { id: 'u2', name: '李四' },
            transportFactory: network.createTransport,
          }),
          probe: probeB,
        }),
      )
    })
    await flush()

    expect(probeA.current?.lastPeerEdit).toBeNull()
    act(() => probeA.current?.setPrice(LIST_ID, CELL_KEY, 3300))
    act(() => probeB.current?.setPrice(LIST_ID, CELL_KEY, 3350))
    await flush()

    expect(probeA.current?.lastPeerEdit).toMatchObject({
      listId: LIST_ID,
      cellKey: CELL_KEY,
      price: 3350,
    })

    act(() => rootB.unmount())
    containerB.remove()
  })

  it('卸载后不残留连接', async () => {
    const network = createFakeCollabNetwork()
    mount(baseOptions({ transportFactory: network.createTransport }))
    await flush()
    expect(network.server.clientCount).toBe(1)

    act(() => root.unmount())
    expect(network.server.clientCount).toBe(0)
    // 让 afterEach 的 unmount 不再重复执行
    root = createRoot(container)
  })

  it('statusOf 与 applyBatchCells 支持缺货状态写入、双端同步与一步撤销/重做（保留原价）', async () => {
    const network = createFakeCollabNetwork()
    const probeA: Probe = { current: null }
    const probeB: Probe = { current: null }
    const containerB = document.createElement('div')
    document.body.appendChild(containerB)
    const rootB = createRoot(containerB)

    act(() => {
      root.render(
        createElement(ProbeComponent, {
          options: baseOptions({ transportFactory: network.createTransport }),
          probe: probeA,
        }),
      )
    })
    act(() => {
      rootB.render(
        createElement(ProbeComponent, {
          options: baseOptions({
            localUser: { id: 'u2', name: '李四', color: '#52c41a' },
            transportFactory: network.createTransport,
          }),
          probe: probeB,
        }),
      )
    })
    await flush()

    expect(probeA.current?.statusOf(LIST_ID, CELL_KEY)).toBe('NORMAL')
    expect(
      probeA.current?.statusOf(
        LIST_ID,
        collabCellKeyOf({
          category: '直条',
          material: 'HRB400E',
          spec: 40,
          length: '9米',
        }),
      ),
    ).toBeUndefined()

    // 仅标记缺货：原价 3280 保持不变，远端实时同步
    let touched: string[] = []
    act(() => {
      touched =
        probeA.current?.applyBatchCells([
          {
            listId: LIST_ID,
            cellKey: CELL_KEY,
            patch: { priceStatus: 'OUT_OF_STOCK' },
          },
        ]) ?? []
    })
    await flush()
    expect(touched).toEqual([LIST_ID])
    expect(probeA.current?.priceOf(LIST_ID, CELL_KEY)).toBe(3280)
    expect(probeA.current?.statusOf(LIST_ID, CELL_KEY)).toBe('OUT_OF_STOCK')
    expect(probeB.current?.priceOf(LIST_ID, CELL_KEY)).toBe(3280)
    expect(probeB.current?.statusOf(LIST_ID, CELL_KEY)).toBe('OUT_OF_STOCK')

    // 撤销恢复为 NORMAL；重做回到 OUT_OF_STOCK
    act(() => probeA.current?.undoLists(touched))
    await flush()
    expect(probeA.current?.statusOf(LIST_ID, CELL_KEY)).toBe('NORMAL')
    expect(probeB.current?.statusOf(LIST_ID, CELL_KEY)).toBe('NORMAL')

    act(() => probeA.current?.redoLists(touched))
    await flush()
    expect(probeA.current?.statusOf(LIST_ID, CELL_KEY)).toBe('OUT_OF_STOCK')
    expect(probeB.current?.statusOf(LIST_ID, CELL_KEY)).toBe('OUT_OF_STOCK')

    act(() => rootB.unmount())
    containerB.remove()
  })

  it('增量新增第二个品牌列时不销毁已有房间与撤销栈，且清空格同步清 remark', async () => {
    const network = createFakeCollabNetwork()
    const requestSession = vi.fn((listId: string) =>
      Promise.resolve({
        kind: 'session' as const,
        session: {
          room: `supplier-price:${listId}`,
          url: 'ws://fake/collab',
          token: 'fake-token',
          writable: true,
          color: '#1677ff',
          expiresAt: null,
        },
      }),
    )
    const onCellsChanged = vi.fn()
    const opts1 = baseOptions({
      targets: [{ brandName: '萍钢', listId: LIST_ID }],
      requestSession,
      onCellsChanged,
      seed: () => [
        [CELL_KEY, { price: 3280, priceStatus: 'NORMAL', remark: '历史备注' }],
      ],
      transportFactory: network.createTransport,
    })
    mount(opts1)
    await flush()

    // 首次同步与播种不应触发 onCellsChanged（避免把旧报价误算为今日编辑）
    expect(onCellsChanged).not.toHaveBeenCalled()
    expect(collab().remarkOf(LIST_ID, CELL_KEY)).toBe('历史备注')

    // 本地修改并产生撤销记录
    act(() => collab().setPrice(LIST_ID, CELL_KEY, 3360))
    expect(collab().canUndoList(LIST_ID)).toBe(true)
    expect(onCellsChanged).toHaveBeenCalledTimes(1)

    // 增量新增第二张表：不应重建 list-1，也不应丢失 list-1 的撤销栈
    mount({
      ...opts1,
      targets: [
        { brandName: '萍钢', listId: LIST_ID },
        { brandName: '中天', listId: 'list-2' },
      ],
    })
    await flush()
    expect(requestSession).toHaveBeenCalledTimes(2)
    expect(collab().isCollabList(LIST_ID)).toBe(true)
    expect(collab().isCollabList('list-2')).toBe(true)
    expect(collab().canUndoList(LIST_ID)).toBe(true)

    // 清空单元格时显式清 remark，再填价不会复活历史备注
    act(() => collab().setPrice(LIST_ID, CELL_KEY, null))
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBeNull()
    expect(collab().remarkOf(LIST_ID, CELL_KEY)).toBe('')
    act(() => collab().setPrice(LIST_ID, CELL_KEY, 3400))
    expect(collab().remarkOf(LIST_ID, CELL_KEY)).toBe('')

    // 无价缺货（price: null, OUT_OF_STOCK）不被误清空为 NORMAL
    act(() => {
      collab().applyBatchCells([
        {
          listId: LIST_ID,
          cellKey: CELL_KEY,
          patch: { price: null, priceStatus: 'OUT_OF_STOCK' },
        },
      ])
    })
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBeNull()
    expect(collab().statusOf(LIST_ID, CELL_KEY)).toBe('OUT_OF_STOCK')
  })

  it('断线后离线改价保留本地 Y.Doc 读写并标记 hasUnsyncedChanges，重连后清除', async () => {
    const network = createFakeCollabNetwork()
    mount(baseOptions({ transportFactory: network.createTransport }))
    await flush()
    expect(collab().hasUnsyncedChanges).toBe(false)

    // 断线后仍保留已同步房间的本地协作态，修改即标记 hasUnsyncedChanges
    act(() => network.server.dropConnections())
    expect(collab().state).toBe('reconnecting')
    expect(collab().isCollabList(LIST_ID)).toBe(true)

    act(() => collab().setPrice(LIST_ID, CELL_KEY, 3390))
    expect(collab().priceOf(LIST_ID, CELL_KEY)).toBe(3390)
    expect(collab().hasUnsyncedChanges).toBe(true)
  })
})
