import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import * as Y from 'yjs'
import { useAuthStore } from '@/stores/authStore'
import {
  isPriceOutOfStock,
  PRICE_STATUS_NORMAL,
} from '../supplier-price-list-model'
import {
  COLLAB_CONFLICT_WINDOW_MS,
  COLLAB_CURSOR_THROTTLE_MS,
  type CollabPriceValue,
} from './collab-config'
import {
  COLLAB_LOCAL_ORIGIN,
  type CollabCellPatch,
  type CollabCellValue,
  isCollabDocEmpty,
  observeCollabCells,
  readCollabCell,
  readCollabPrice,
  seedCollabCells,
  writeCollabCells,
  writeCollabMeta,
} from './collab-doc'
import { attachIndexedDbPersistence } from './collab-indexeddb'
import {
  type CollabPeer,
  type CollabPeerEdit,
  type CollabUser,
  publishCollabCursor,
  publishCollabUser,
  readCollabPeers,
} from './collab-presence'
import {
  type CollabTransport,
  type CollabTransportFactory,
  loadHocuspocusTransportFactory,
} from './collab-provider'
import {
  type CollabSessionOutcome,
  createSessionRefresher,
  requestCollabSession,
} from './collab-session-api'
import {
  type CollabConnectionState,
  type CollabEntryState,
  summarizeCollabState,
} from './collab-status'

/**
 * 供应商价格表实时协作的**生命周期 hook**（设计文档 M3/M4 的前端部分）。
 *
 * <p>职责边界：</p>
 * <ul>
 *   <li>按 `listId` **增量**接管/释放房间（新增一个品牌列时，不销毁已连接品牌房间与撤销栈）；</li>
 *   <li>把「本地改格」翻译成 Y.Doc 写入（清空单元格时同步清 `remark`），把「远端改格」翻译成冲突提示与缓存刷新通知；</li>
 *   <li>已同步过的房间在离线/重连期间保留本地 Y.Doc 读写并标记 `hasUnsyncedChanges`，供页面拦导航/关窗；</li>
 *   <li>任何一步失败都**收敛成降级状态**，由调用方继续走 REST 自动保存（不抛异常）。</li>
 * </ul>
 */

/** 需要协作的一张表。 */
export type CollabTarget = {
  listId: string
  brandName: string
}

/** 文档为空时的播种数据来源（通常返回 REST 快照 + 本地未保存草稿）。 */
export type CollabSeed = (
  listId: string,
) => Iterable<readonly [string, CollabCellValue]>

/** 实时协作房间收到/应用有效格变更后的通知（不包含初始同步与播种）。 */
export type CollabCellsChangedEvent = {
  listId: string
  brandName: string
  remote: boolean
  at: number
}

export type UseSupplierPriceCollabOptions = {
  /** 当前供应商标签页；空表示还没选中供应商。 */
  supplierId: string | undefined
  /** 需要协作的表（品牌列 → listId）。 */
  targets: readonly CollabTarget[]
  /** feature flag；false 时一行代码都不执行（完全回退 REST）。 */
  enabled: boolean
  /** 文档为空时用它播种；不传则只用服务端同步下来的内容。 */
  seed?: CollabSeed
  /** 实时协作产生本地/远端改格时通知调用方（刷新最低价缓存、更新列头编辑时间与非今日标记）。 */
  onCellsChanged?: (event: CollabCellsChangedEvent) => void
  /** 覆盖当前用户（默认取登录态；测试用来模拟不同人）。 */
  localUser?: { id: string; name: string; color?: string }
  /** 测试注入：传输工厂（默认动态加载 @hocuspocus/provider）。 */
  transportFactory?: CollabTransportFactory
  /** 测试注入：取票据函数。 */
  requestSession?: (listId: string) => Promise<CollabSessionOutcome>
  /** 测试注入：时钟。 */
  now?: () => number
  /** 是否启用浏览器 IndexedDB 离线持久化（默认 true；无 indexedDB 环境自动降级 no-op）。 */
  enableOfflinePersistence?: boolean
}

/** 批量写入协作单元格的单条价格载荷。 */
export type CollabBatchPriceWrite = {
  listId: string
  cellKey: string
  price: number | null
}

/** 批量写入协作单元格的单条载荷（支持价格与状态同事务写入，兼容仅改价或仅改状态）。 */
export type CollabBatchCellWrite = {
  listId: string
  cellKey: string
  patch: CollabCellPatch
}

export type SupplierPriceCollab = {
  /** `collab` = 至少一张表已进入协作（含已同步过的离线缓存态）；否则 `rest`。 */
  mode: 'rest' | 'collab'
  state: CollabConnectionState
  /** 所有协作表都可写；只读账号（或只读票据）为 false。 */
  writable: boolean
  /** 离线/重连期间是否存在尚未同步到服务端的本地协作改价（供导航/关闭拦截）。 */
  hasUnsyncedChanges: boolean
  peers: readonly CollabPeer[]
  /** 某格上的远端光标。 */
  peersOfCell: (listId: string, cellKey: string) => CollabPeer[]
  /** 某格的价格：`undefined` = 该表没在协作 / 文档还没有这一格（调用方回退 REST 值）。 */
  priceOf: (listId: string, cellKey: string) => CollabPriceValue
  /** 某格的价格状态：`undefined` = 该表没在协作 / 文档还没有这一格（调用方回退 REST 值）。 */
  statusOf: (listId: string, cellKey: string) => string | undefined
  /** 某格的备注：`undefined` = 该表没在协作 / 文档还没有这一格。 */
  remarkOf: (listId: string, cellKey: string) => string | undefined
  /** 该表是否已进入协作（逐表判断：部分表失败时其余表照常 REST）。 */
  isCollabList: (listId: string) => boolean
  setPrice: (listId: string, cellKey: string, price: number | null) => void
  /** 按 listId 分组、每张表在单次 Yjs 事务中批量写入价格，返回实际产生撤销记录的 listId 列表。 */
  applyBatchPrices: (writes: readonly CollabBatchPriceWrite[]) => string[]
  /** 按 listId 分组、每张表在单次 Yjs 事务中批量写入价格/状态补丁，返回实际产生撤销记录的 listId 列表。 */
  applyBatchCells: (writes: readonly CollabBatchCellWrite[]) => string[]
  setCursor: (listId: string, cellKey: string | null) => void
  undo: () => void
  redo: () => void
  /** 仅撤销指定协作表集合的最近一步（供工作台统一时间线精确调度）。 */
  undoLists: (listIds: readonly string[]) => void
  /** 仅重做指定协作表集合的最近一步（供工作台统一时间线精确调度）。 */
  redoLists: (listIds: readonly string[]) => void
  canUndoList: (listId: string) => boolean
  canRedoList: (listId: string) => boolean
  canUndo: boolean
  canRedo: boolean
  /** 最近一次「自己刚改过、远端又改了同一格」的冲突（设计文档 §8）。 */
  lastPeerEdit: CollabPeerEdit | null
}

/** 协作撤销步骤索引上限（与 REST 历史栈保持一致）。 */
const COLLAB_STEP_HISTORY_LIMIT = 50

type CollabEntry = {
  listId: string
  brandName: string
  doc: Y.Doc
  transport: CollabTransport
  undoManager: Y.UndoManager
  state: CollabEntryState
  writable: boolean
  /** 是否已完成过至少一次服务端首次握手同步。 */
  hasSynced: boolean
  /** 在非 connected 状态下产生过本地修改，等待重连同步。 */
  hasUnsyncedChanges: boolean
  cleanup: () => void
}

/** 票据失败 → 页面级降级状态（UI 文案与是否提示都由它决定）。 */
function fallbackOfUnavailable(
  reason: Extract<CollabSessionOutcome, { kind: 'unavailable' }>['reason'],
): CollabConnectionState {
  if (reason === 'not-enabled') return 'unavailable'
  if (reason === 'forbidden') return 'auth-failed'
  return 'offline'
}

/** 传输层状态 → 协作房间状态（"disconnected" 是自动重连中，"failed" 才是彻底离线）。 */
function entryStateOf(transport: CollabTransport): CollabEntryState {
  switch (transport.state) {
    case 'connected':
      return transport.synced ? 'connected' : 'connecting'
    case 'connecting':
      return 'connecting'
    case 'disconnected':
      return 'reconnecting'
    case 'failed':
      return 'offline'
    case 'authentication-failed':
      return 'auth-failed'
  }
}

function localEditKey(listId: string, cellKey: string): string {
  return `${listId}\u0000${cellKey}`
}

/** 该条目是否处于可读写 Y.Doc 的活跃协作态（含已同步过的离线/重连缓存态，排除鉴权失败）。 */
function isEntryActive(entry: CollabEntry): boolean {
  return (
    entry.state === 'connected' ||
    (entry.hasSynced &&
      (entry.state === 'reconnecting' || entry.state === 'offline'))
  )
}

/**
 * 规范化协作格补丁：
 * 清空价格（`price === null` 且非无价缺货 `OUT_OF_STOCK`）时显式清空 `remark: ''` 与恢复 `NORMAL`，
 * 避免重新填价时复活历史备注。
 */
function normalizeCollabPatch(patch: CollabCellPatch): CollabCellPatch {
  if (
    'price' in patch &&
    patch.price === null &&
    !isPriceOutOfStock(patch.priceStatus)
  ) {
    return {
      ...patch,
      price: null,
      priceStatus: patch.priceStatus ?? PRICE_STATUS_NORMAL,
      remark: patch.remark ?? '',
    }
  }
  return patch
}

function pruneStepHistory(
  history: { past: string[][]; future: string[][] },
  removedIds: ReadonlySet<string>,
): { past: string[][]; future: string[][] } {
  if (removedIds.size === 0) return history
  const filterSteps = (steps: readonly string[][]) =>
    steps
      .map((step) => step.filter((id) => !removedIds.has(id)))
      .filter((step) => step.length > 0)
  return {
    past: filterSteps(history.past),
    future: filterSteps(history.future),
  }
}

/** 协作 hook。未开启/没会话时返回值恒为 `mode: 'rest'`，调用方无感。 */
export function useSupplierPriceCollab(
  options: UseSupplierPriceCollabOptions,
): SupplierPriceCollab {
  const { enabled, supplierId } = options
  const authUser = useAuthStore((state) => state.user)
  const [, bumpRender] = useReducer((tick: number) => tick + 1, 0)
  const [lastPeerEdit, setLastPeerEdit] = useState<CollabPeerEdit | null>(null)

  const entriesRef = useRef<CollabEntry[]>([])
  /** 正在取票据中的 listId → 取消令牌（支持增量移除目标时只取消该目标）。 */
  const pendingTargetsRef = useRef(new Map<string, { cancelled: boolean }>())
  /** 上一次全量会话的上下文键：供应商/用户/开关变化时才全量重建，单增减 targets 只增量更新。 */
  const sessionScopeRef = useRef<string | null>(null)
  /** 多表协作时的操作顺序栈：记录每一步涉及的 listId，避免 undo() 同时把所有品牌各撤一步。 */
  const stepHistoryRef = useRef<{ past: string[][]; future: string[][] }>({
    past: [],
    future: [],
  })
  /** 一次都没连上时的降级原因（`disabled` = 正常未开启）。 */
  const fallbackRef = useRef<CollabConnectionState>('disabled')
  const localEditsRef = useRef(new Map<string, number>())
  const cursorTimersRef = useRef(new Map<string, number>())
  const pendingCursorRef = useRef(new Map<string, string | null>())
  /** 最新入参的镜像：effect 依赖只用「稳定键」，避免每渲染重启连接。 */
  const targetsRef = useRef(options.targets)
  const seedRef = useRef(options.seed)
  const onCellsChangedRef = useRef(options.onCellsChanged)
  const nowRef = useRef(options.now ?? Date.now)
  const transportFactoryRef = useRef(options.transportFactory)
  const requestSessionRef = useRef(
    options.requestSession ?? requestCollabSession,
  )

  /** 稳定引用：它会进 effect 依赖，每次渲染换身份会让连接反复重启。 */
  const bump = useCallback(() => {
    bumpRender()
  }, [])

  // 入参镜像：先于生命周期 effect 执行（按声明顺序），保证新值在同一次提交内可见
  useEffect(() => {
    targetsRef.current = options.targets
    seedRef.current = options.seed
    onCellsChangedRef.current = options.onCellsChanged
    transportFactoryRef.current = options.transportFactory
    requestSessionRef.current = options.requestSession ?? requestCollabSession
    nowRef.current = options.now ?? Date.now
  }, [
    options.now,
    options.onCellsChanged,
    options.requestSession,
    options.seed,
    options.targets,
    options.transportFactory,
  ])

  /*
   * 自己的用户信息：用 useMemo 收敛成稳定对象 —— 它进 effect 依赖，
   * 每次渲染现造字面量会让「建立连接」的 effect 每次都重跑。
   */
  const localUser = useMemo<CollabUser>(
    () => ({
      id: options.localUser?.id ?? authUser?.id ?? '',
      name:
        options.localUser?.name ??
        authUser?.userName?.trim() ??
        authUser?.loginName?.trim() ??
        '',
      color: options.localUser?.color ?? '#1677ff',
    }),
    [authUser?.id, authUser?.loginName, authUser?.userName, options.localUser],
  )

  const targetsKey = options.targets
    .map((target) => `${target.listId}:${target.brandName}`)
    .join('|')

  const tearDownAll = useCallback(() => {
    for (const token of pendingTargetsRef.current.values()) {
      token.cancelled = true
    }
    pendingTargetsRef.current.clear()
    destroyEntries(entriesRef.current)
    entriesRef.current = []
    stepHistoryRef.current = { past: [], future: [] }
    fallbackRef.current = 'disabled'
    setLastPeerEdit(null)
  }, [])

  useEffect(() => {
    if (!enabled || !supplierId || targetsKey === '') {
      if (
        entriesRef.current.length > 0 ||
        pendingTargetsRef.current.size > 0 ||
        sessionScopeRef.current !== null ||
        fallbackRef.current !== 'disabled'
      ) {
        tearDownAll()
        sessionScopeRef.current = null
        bump()
      }
      return
    }

    const scopeKey = `${supplierId}\u0000${localUser.id}\u0000${localUser.name}\u0000${localUser.color}\u0000${options.enableOfflinePersistence !== false}`

    // 供应商 / 用户 / 离线持久化配置变化时全量重建
    if (sessionScopeRef.current !== scopeKey) {
      tearDownAll()
      sessionScopeRef.current = scopeKey
    }

    const desiredById = new Map(
      targetsRef.current.map((target) => [target.listId, target]),
    )

    // 1. 增量移除不再存在的 listId（保留已有房间及其 Y.UndoManager 历史）
    const removedEntries: CollabEntry[] = []
    const keptEntries: CollabEntry[] = []
    for (const entry of entriesRef.current) {
      const target = desiredById.get(entry.listId)
      if (!target) {
        removedEntries.push(entry)
      } else {
        entry.brandName = target.brandName
        keptEntries.push(entry)
      }
    }
    if (removedEntries.length > 0) {
      destroyEntries(removedEntries)
      entriesRef.current = keptEntries
      const removedIds = new Set(removedEntries.map((entry) => entry.listId))
      stepHistoryRef.current = pruneStepHistory(
        stepHistoryRef.current,
        removedIds,
      )
      bump()
    }
    for (const [listId, token] of pendingTargetsRef.current.entries()) {
      if (!desiredById.has(listId)) {
        token.cancelled = true
        pendingTargetsRef.current.delete(listId)
      }
    }

    // 2. 仅为新增的 listId 申请票据并建连，已有房间零中断
    const existingIds = new Set(entriesRef.current.map((entry) => entry.listId))
    const toAdd = targetsRef.current.filter(
      (target) =>
        !existingIds.has(target.listId) &&
        !pendingTargetsRef.current.has(target.listId),
    )
    if (toAdd.length === 0) return

    const tokensByListId = new Map<string, { cancelled: boolean }>()
    for (const target of toAdd) {
      const token = { cancelled: false }
      tokensByListId.set(target.listId, token)
      pendingTargetsRef.current.set(target.listId, token)
    }

    const startIncremental = async () => {
      const granted: {
        target: CollabTarget
        session: Extract<CollabSessionOutcome, { kind: 'session' }>['session']
      }[] = []
      for (const target of toAdd) {
        const token = tokensByListId.get(target.listId)
        if (!token || token.cancelled) continue
        const outcome = await requestSessionRef.current(target.listId)
        if (token.cancelled) continue
        if (outcome.kind === 'unavailable') {
          pendingTargetsRef.current.delete(target.listId)
          fallbackRef.current = fallbackOfUnavailable(outcome.reason)
          bump()
          continue
        }
        granted.push({ target, session: outcome.session })
      }
      if (granted.length === 0) return

      const factory =
        transportFactoryRef.current ?? (await loadHocuspocusTransportFactory())

      for (const { target, session } of granted) {
        const token = tokensByListId.get(target.listId)
        if (!token || token.cancelled) continue
        pendingTargetsRef.current.delete(target.listId)
        if (entriesRef.current.some((item) => item.listId === target.listId)) {
          continue
        }
        const entry = createEntry({
          target,
          session,
          supplierId,
          factory,
          requestSession: requestSessionRef.current,
          localUser,
          bump,
          seedRef,
          onCellsChangedRef,
          nowRef,
          localEditsRef,
          setLastPeerEdit,
          enableOfflinePersistence: options.enableOfflinePersistence !== false,
        })
        entriesRef.current = [...entriesRef.current, entry]
        bump()
        entry.transport.connect()
      }
    }
    void startIncremental()
  }, [
    bump,
    enabled,
    localUser,
    options.enableOfflinePersistence,
    supplierId,
    targetsKey,
    tearDownAll,
  ])

  // 卸载：清计时器 + 取消在途建连 + 销毁所有连接
  useEffect(() => {
    const timers = cursorTimersRef.current
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer)
      timers.clear()
      tearDownAll()
      sessionScopeRef.current = null
    }
  }, [tearDownAll])

  const entries = entriesRef.current
  const activeEntries = entries.filter(isEntryActive)

  const peers: CollabPeer[] = []
  for (const entry of entries) {
    if (entry.state !== 'connected') continue
    const awareness = entry.transport.awareness
    if (!awareness) continue
    peers.push(
      ...readCollabPeers({
        states: awareness.getStates(),
        localClientId: awareness.clientID,
        listId: entry.listId,
      }),
    )
  }

  const writable =
    entries.length > 0 && entries.every((entry) => entry.writable)
  const hasUnsyncedChanges = entries.some((entry) => entry.hasUnsyncedChanges)

  const applyBatchCells = (
    writes: readonly CollabBatchCellWrite[],
  ): string[] => {
    if (writes.length === 0) return []
    const grouped = new Map<
      string,
      { cellKey: string; patch: CollabCellPatch }[]
    >()
    for (const write of writes) {
      const normalized = {
        cellKey: write.cellKey,
        patch: normalizeCollabPatch(write.patch),
      }
      const bucket = grouped.get(write.listId)
      if (bucket) {
        bucket.push(normalized)
      } else {
        grouped.set(write.listId, [normalized])
      }
    }
    const entryByListId = new Map(
      entriesRef.current.map((entry) => [entry.listId, entry]),
    )
    const now = nowRef.current()
    const recordedListIds: string[] = []
    let unsyncedMarked = false
    for (const [listId, cellWrites] of grouped) {
      const entry = entryByListId.get(listId)
      if (!entry || !entry.writable) continue
      const prevTop = entry.undoManager.undoStack.at(-1)
      writeCollabCells(entry.doc, cellWrites)
      // 立即截断捕获窗口：连续快速提交两格时各自独立成步，不被默认 500ms 合并
      entry.undoManager.stopCapturing()
      for (const { cellKey } of cellWrites) {
        localEditsRef.current.set(localEditKey(listId, cellKey), now)
      }
      if (entry.state !== 'connected') {
        entry.hasUnsyncedChanges = true
        unsyncedMarked = true
      }
      if (entry.undoManager.undoStack.at(-1) !== prevTop) {
        recordedListIds.push(listId)
      }
    }
    if (recordedListIds.length > 0) {
      stepHistoryRef.current = {
        past: [...stepHistoryRef.current.past, recordedListIds].slice(
          -COLLAB_STEP_HISTORY_LIMIT,
        ),
        future: [],
      }
    }
    if (unsyncedMarked) bump()
    return recordedListIds
  }

  const applyBatchPrices = (
    writes: readonly CollabBatchPriceWrite[],
  ): string[] =>
    applyBatchCells(
      writes.map(({ listId, cellKey, price }) => ({
        listId,
        cellKey,
        patch:
          price === null
            ? { price: null, priceStatus: PRICE_STATUS_NORMAL, remark: '' }
            : { price },
      })),
    )

  const setPrice = (listId: string, cellKey: string, price: number | null) => {
    applyBatchPrices([{ listId, cellKey, price }])
  }

  const setCursor = (listId: string, cellKey: string | null) => {
    pendingCursorRef.current.set(listId, cellKey)
    if (cursorTimersRef.current.has(listId)) return
    const timer = window.setTimeout(() => {
      cursorTimersRef.current.delete(listId)
      const pending = pendingCursorRef.current.get(listId)
      pendingCursorRef.current.delete(listId)
      const entry = entriesRef.current.find((item) => item.listId === listId)
      const awareness = entry?.transport.awareness
      if (awareness) publishCollabCursor(awareness, pending ?? null)
    }, COLLAB_CURSOR_THROTTLE_MS)
    cursorTimersRef.current.set(listId, timer)
  }

  const undoLists = (listIds: readonly string[]) => {
    const entryByListId = new Map(
      entriesRef.current.map((entry) => [entry.listId, entry]),
    )
    const seen = new Set<string>()
    let unsyncedMarked = false
    for (const listId of listIds) {
      if (seen.has(listId)) continue
      seen.add(listId)
      const entry = entryByListId.get(listId)
      if (entry && entry.writable && entry.undoManager.canUndo()) {
        entry.undoManager.undo()
        if (entry.state !== 'connected') {
          entry.hasUnsyncedChanges = true
          unsyncedMarked = true
        }
      }
    }
    if (unsyncedMarked) bump()
  }

  const redoLists = (listIds: readonly string[]) => {
    const entryByListId = new Map(
      entriesRef.current.map((entry) => [entry.listId, entry]),
    )
    const seen = new Set<string>()
    let unsyncedMarked = false
    for (const listId of listIds) {
      if (seen.has(listId)) continue
      seen.add(listId)
      const entry = entryByListId.get(listId)
      if (entry && entry.writable && entry.undoManager.canRedo()) {
        entry.undoManager.redo()
        if (entry.state !== 'connected') {
          entry.hasUnsyncedChanges = true
          unsyncedMarked = true
        }
      }
    }
    if (unsyncedMarked) bump()
  }

  const canUndoList = (listId: string) =>
    entriesRef.current.some(
      (entry) =>
        entry.listId === listId &&
        entry.writable &&
        entry.undoManager.canUndo(),
    )

  const canRedoList = (listId: string) =>
    entriesRef.current.some(
      (entry) =>
        entry.listId === listId &&
        entry.writable &&
        entry.undoManager.canRedo(),
    )

  const undo = () => {
    const past = [...stepHistoryRef.current.past]
    while (past.length > 0) {
      const step = past.pop()
      if (!step) break
      if (step.some((listId) => canUndoList(listId))) {
        stepHistoryRef.current = {
          past,
          future: [step, ...stepHistoryRef.current.future].slice(
            0,
            COLLAB_STEP_HISTORY_LIMIT,
          ),
        }
        undoLists(step)
        return
      }
    }
    stepHistoryRef.current = { ...stepHistoryRef.current, past }
    const fallback = [...entriesRef.current]
      .reverse()
      .find((entry) => entry.writable && entry.undoManager.canUndo())
    if (fallback) {
      fallback.undoManager.undo()
      if (fallback.state !== 'connected') {
        fallback.hasUnsyncedChanges = true
        bump()
      }
    }
  }

  const redo = () => {
    const future = [...stepHistoryRef.current.future]
    while (future.length > 0) {
      const step = future.shift()
      if (!step) break
      if (step.some((listId) => canRedoList(listId))) {
        stepHistoryRef.current = {
          past: [...stepHistoryRef.current.past, step].slice(
            -COLLAB_STEP_HISTORY_LIMIT,
          ),
          future,
        }
        redoLists(step)
        return
      }
    }
    stepHistoryRef.current = { ...stepHistoryRef.current, future }
    const fallback = [...entriesRef.current]
      .reverse()
      .find((entry) => entry.writable && entry.undoManager.canRedo())
    if (fallback) {
      fallback.undoManager.redo()
      if (fallback.state !== 'connected') {
        fallback.hasUnsyncedChanges = true
        bump()
      }
    }
  }

  return {
    mode: activeEntries.length > 0 ? 'collab' : 'rest',
    state: summarizeCollabState(
      entries.map((entry) => entry.state),
      fallbackRef.current,
    ),
    writable,
    hasUnsyncedChanges,
    peers,
    peersOfCell: (listId, cellKey) =>
      peers.filter(
        (peer) => peer.listId === listId && peer.cursor?.cellKey === cellKey,
      ),
    priceOf: (listId, cellKey) => {
      const entry = entriesRef.current.find((item) => item.listId === listId)
      if (!entry || !isEntryActive(entry)) return undefined
      return readCollabPrice(entry.doc, cellKey)
    },
    statusOf: (listId, cellKey) => {
      const entry = entriesRef.current.find((item) => item.listId === listId)
      if (!entry || !isEntryActive(entry)) return undefined
      return readCollabCell(entry.doc, cellKey)?.priceStatus
    },
    remarkOf: (listId, cellKey) => {
      const entry = entriesRef.current.find((item) => item.listId === listId)
      if (!entry || !isEntryActive(entry)) return undefined
      return readCollabCell(entry.doc, cellKey)?.remark
    },
    isCollabList: (listId) =>
      entriesRef.current.some(
        (entry) => entry.listId === listId && isEntryActive(entry),
      ),
    setPrice,
    applyBatchPrices,
    applyBatchCells,
    setCursor,
    undo,
    redo,
    undoLists,
    redoLists,
    canUndoList,
    canRedoList,
    canUndo: entries.some(
      (entry) => entry.writable && entry.undoManager.canUndo(),
    ),
    canRedo: entries.some(
      (entry) => entry.writable && entry.undoManager.canRedo(),
    ),
    lastPeerEdit,
  }
}

/** 建一条房间 entry：doc / 传输 / 撤销栈 / awareness / 观察者，全部在这里接线。 */
function createEntry(args: {
  target: CollabTarget
  session: Extract<CollabSessionOutcome, { kind: 'session' }>['session']
  supplierId: string
  factory: CollabTransportFactory
  requestSession: (listId: string) => Promise<CollabSessionOutcome>
  localUser: CollabUser
  bump: () => void
  seedRef: { current: CollabSeed | undefined }
  onCellsChangedRef: {
    current: ((event: CollabCellsChangedEvent) => void) | undefined
  }
  nowRef: { current: () => number }
  localEditsRef: { current: Map<string, number> }
  setLastPeerEdit: (edit: CollabPeerEdit | null) => void
  enableOfflinePersistence: boolean
}): CollabEntry {
  const { target, session, supplierId, factory } = args
  const doc = new Y.Doc()
  const offline = args.enableOfflinePersistence
    ? attachIndexedDbPersistence(session.room, doc)
    : null
  // 只读会话不得写入 Y.Doc（避免向边车推送本地 meta/seed 更新）
  if (session.writable) {
    writeCollabMeta(doc, {
      listId: target.listId,
      supplierId,
      brandName: target.brandName,
    })
  }

  const transport = factory({
    url: session.url,
    room: session.room,
    token: createSessionRefresher(
      target.listId,
      args.requestSession,
      session.token,
    ),
    doc,
  })

  const cells = doc.getMap('cells')
  const undoManager = new Y.UndoManager(cells, {
    // 只撤销自己的操作：远端 update 的 origin 不是本地标记，不会被收进栈；
    // captureTimeout: 0 保证每次事务独立成步，不把 500ms 内的两次不同格提交合并成一步。
    trackedOrigins: new Set([COLLAB_LOCAL_ORIGIN]),
    captureTimeout: 0,
  })

  const entry: CollabEntry = {
    listId: target.listId,
    brandName: target.brandName,
    doc,
    transport,
    undoManager,
    state: 'connecting',
    writable: session.writable,
    hasSynced: false,
    hasUnsyncedChanges: false,
    cleanup: () => {},
  }

  const awareness = transport.awareness
  if (awareness) {
    publishCollabUser(awareness, args.localUser)
    awareness.on('change', args.bump)
  }

  let seeding = false
  const seedIfNeeded = () => {
    const seed = args.seedRef.current
    if (!entry.writable || !seed || !isCollabDocEmpty(doc)) return
    const entries = [...seed(target.listId)]
    if (!entries.length) return
    seeding = true
    try {
      seedCollabCells(doc, entries)
    } finally {
      seeding = false
    }
  }

  const unsubscribeTransport = transport.subscribe(() => {
    entry.state = entryStateOf(transport)
    if (entry.state === 'connected') {
      seedIfNeeded()
      entry.hasSynced = true
      entry.hasUnsyncedChanges = false
    }
    args.bump()
  })

  const stopObserve = observeCollabCells(doc, (changes) => {
    const now = args.nowRef.current()
    let hasRemoteChange = false
    for (const change of changes) {
      if (!change.remote) continue
      hasRemoteChange = true
      const editedAt = args.localEditsRef.current.get(
        localEditKey(target.listId, change.cellKey),
      )
      if (
        editedAt !== undefined &&
        now - editedAt <= COLLAB_CONFLICT_WINDOW_MS
      ) {
        args.setLastPeerEdit({
          listId: target.listId,
          cellKey: change.cellKey,
          price: change.value?.price ?? null,
          at: now,
        })
      }
    }
    // 只有首次握手同步与播种之后的实时改动才算真实编辑（不把历史快照同步误当今日编辑）
    if (entry.hasSynced && !seeding) {
      args.onCellsChangedRef.current?.({
        listId: target.listId,
        brandName: entry.brandName,
        remote: hasRemoteChange,
        at: now,
      })
    }
    args.bump()
  })

  const onStack = () => args.bump()
  undoManager.on('stack-item-added', onStack)
  undoManager.on('stack-item-popped', onStack)

  entry.cleanup = () => {
    unsubscribeTransport()
    stopObserve()
    awareness?.off('change', args.bump)
    undoManager.off('stack-item-added', onStack)
    undoManager.off('stack-item-popped', onStack)
    undoManager.destroy()
    offline?.destroy()
    transport.destroy()
    doc.destroy()
  }

  return entry
}

/** 销毁一组 entry（幂等：重复调用只会执行一次 cleanup）。 */
function destroyEntries(entries: readonly CollabEntry[]): void {
  for (const entry of entries) {
    try {
      entry.cleanup()
    } catch {
      // 清理失败不能阻断其它连接销毁：退出页面时的收尾以"尽力"为准
    }
  }
}
