import dayjs from 'dayjs'
import i18next from 'i18next'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readRequestError } from '@/api/core/request-errors'
import {
  acquireQuoteSheetEditLock,
  fetchQuoteSheetEditLock,
  releaseQuoteSheetEditLock,
} from '@/api/market/quote-edit-locks'
import {
  fetchQuoteProjectConfig,
  type QuoteProjectConfigPayload,
  type QuoteProjectConfigRecord,
  saveQuoteProjectConfig,
  updateQuoteProjectHrb400eFallback,
} from '@/api/market/quote-project-configs'
import {
  addQuoteSheetItem,
  createQuoteSheet,
  deleteQuoteSheet,
  deleteQuoteSheetItem,
  fetchQuoteSheet,
  fetchQuoteSheets,
  type QuoteSheetRecord,
  reorderQuoteSheetItems,
  updateQuoteSheet,
  updateQuoteSheetHeader,
  updateQuoteSheetItem,
} from '@/api/market/quote-sheets'
import { ENDPOINTS } from '@/constants/endpoints'
import { registerBeforeLogout, useAuthStore } from '@/stores/authStore'
import { message, modal } from '@/utils/antd-app'
import { apiBaseUrl } from '@/utils/env'
import { logger } from '@/utils/logger'
import { getToken } from '@/utils/storage'
import {
  DEFAULT_LENGTH_PREMIUM,
  isSeparatorRow,
  makeSheet,
  STEELX_VIRTUAL_BRAND,
} from './core'
import {
  readLastPriceCompareSelection,
  resolveInitialActiveSheetId,
  writeLastPriceCompareSelection,
} from './price-compare-support'
import {
  type ConflictModalInstance,
  type ConflictResolution,
  conflictResourceKey,
  isConflictError,
  isLockConflict,
  isVersionConflict,
  OVERRIDE_MAX_ATTEMPTS,
  type SheetsConflict,
} from './sheet-conflict-policy'
import {
  consumeEffectiveRedo,
  consumeEffectiveUndo,
  createSheetHistory,
  hasEffectiveHistoryEntry,
  pruneSheetFromHistory,
  recordHistoryCommit,
  type SheetHistory,
  type SheetSnapshot,
} from './sheet-history'
import {
  deriveSaveStatus,
  runSerializedTask,
  SAVE_DEBOUNCE_MS,
  type SaveOutcome,
  SHEET_SAVE_KEY_PREFIX,
  type SheetSaveStatus,
  sheetIdOfSaveKey,
} from './sheet-save-queue'
import {
  buildBaseline,
  buildHeaderPayload,
  buildItemPayload,
  buildPayload,
  hasEditedIncompleteRow,
  headerSignature,
  isCompleteRow,
  isMissingBrandsForCreate,
  isPersistable,
  isPersistableRow,
  isServerId,
  itemSignature,
  mergeRowsPreservingIncomplete,
  orderSignature,
  remapInputKeys,
  type SheetBaseline,
  sheetContentFingerprint,
  toPriceSheet,
} from './sheet-snapshot'
import type { Brand, PriceRow, PriceSheet, ProjectConfig } from './types'

/** 跨标签同步频道。 */
const SYNC_CHANNEL = 'aries-price-compare'
/** 聚焦/轮询刷新间隔。 */
const REFRESH_INTERVAL_MS = 30_000
/** 编辑锁续约间隔(页面可见时)。 */
const EDIT_LOCK_RENEW_MS = 60_000
/** 有未保存改动时"服务器有更新"提示的去重 key。 */
const STALE_NOTICE_KEY = 'price-compare-stale'

const CONFLICT_TITLE = i18next.t('priceCompareStore.conflictTitle')
const CONFLICT_CONTENT = i18next.t('priceCompareStore.conflictContent')
const CONFLICT_OVERWRITE_TEXT = i18next.t('priceCompareStore.conflictOverwrite')
const CONFLICT_RELOAD_TEXT = i18next.t('priceCompareStore.conflictReload')
/** 覆盖重试后仍冲突时的提示文案(保留同一弹窗)。 */
const CONFLICT_RETRY_TEXT = i18next.t('priceCompareStore.conflictRetry')
const STALE_NOTICE_TEXT = i18next.t('priceCompareStore.serverUpdated')
/** 他人签出锁冲突提示(与版本冲突文案区分)。 */
const LOCK_CONFLICT_TEXT = i18next.t('priceCompareStore.lockConflict')

/** 本地快照: 单据列表 + 激活项 + 项目级配置(历史条目)。 */
type Snapshot = SheetSnapshot

/** 西本模式虚拟品牌名(无品牌, 按规格一个价；单一真源在 core.ts)。 */
export { STEELX_VIRTUAL_BRAND }

/** 服务端项目配置记录 -> 本地配置(无品牌时回退单据品牌快照)。 */
export function buildConfigFromRecord(
  record: QuoteProjectConfigRecord,
): ProjectConfig {
  /*
   * 品牌唯一来源是项目资料：后端 `GET /quote-project-configs/{id}` 恒按项目资料派生品牌
   * （2026-11-16 定稿），因此不再有「服务端没返回品牌 → 回退单据品牌快照」的分支 ——
   * 那个分支会在项目资料为空时悄悄造出第二份品牌清单。
   */
  // 西本模式无品牌: 归一为单个虚拟品牌, 复用既有列与保存链路。
  const brands: Brand[] =
    record.quoteSource === 'STEELX'
      ? [{ name: STEELX_VIRTUAL_BRAND, freight: 0 }]
      : record.brands.map((brand) => ({
          name: brand.brandName,
          freight: brand.freight,
          ...(brand.categories.length ? { categories: brand.categories } : {}),
        }))
  return {
    brands,
    lengthPremium: record.lengthPremium,
    hrb400eFallback: record.hrb400eFallback,
    ...(record.products.length ? { products: record.products } : {}),
    ...(record.remark ? { remark: record.remark } : {}),
    version: record.version,
    ...(record.quoteSource ? { quoteSource: record.quoteSource } : {}),
  }
}

/** 本地配置 -> 保存请求体。 */
/**
 * 本地配置 → 保存载荷：**只发运费**。
 *
 * <p>品牌/品种/规格/加价/代取/指定品牌已归并到项目资料（2026-11-16 定稿），
 * `PUT /quote-project-configs/{id}` 只接受 `{brands:[{brandName,freight}], remark?}`。
 * 把其它字段一起发出去会让后端在两个配置点之间做取舍，也会让「改项目资料」与
 * 「改比价运费」互相覆盖。</p>
 */
export function buildConfigPayload(
  config: ProjectConfig,
): QuoteProjectConfigPayload {
  return {
    ...(config.remark ? { remark: config.remark } : {}),
    brands: config.brands.map((brand) => ({
      brandName: brand.name,
      freight: brand.freight,
    })),
  }
}

/**
 * 渲染期派生: 当前项目配置、配置是否已加载, 以及编辑锁视图。
 * <p>集中放在模块级纯函数里有两个目的: 让 hook 本体保持浅层控制流,
 * 并且避免在渲染期读取可变的 serverIdRef(改由单据自身的 serverId 派生)。</p>
 */
function deriveActiveViews(params: {
  active: PriceSheet | undefined
  activeId: string
  configs: Snapshot['configs']
  editLock: EditLockView | null
  lockPendingServerId: string | null
}): {
  config: ProjectConfig
  configLoaded: boolean
  activeLock: EditLockView | null
  lockPending: boolean
  readOnly: boolean
} {
  const { active, activeId, configs, editLock } = params
  const projectId = active?.projectId
  // 注意: 这里直接读 state.configs(而不是 configOf —— 它内部读 stateRef, 渲染期读 ref 会破坏编译器优化)
  const config = (projectId ? configs[projectId] : undefined) ?? emptyConfig()
  // 配置已从服务端加载(区分"未初始化"与"用户显式清空品牌")
  const configLoaded = Boolean(projectId && configs[projectId])
  // editLock 按 serverId 记账: activeId 可能仍是本地 id, 先取单据自身的 serverId
  const activeServerId = active?.serverId ?? activeId
  const activeLock =
    editLock && editLock.sheetId === activeServerId ? editLock : null
  // 锁结论未知(已发起签出但服务端尚未返回): 按只读处理, 不做 fail-open
  const lockPending = Boolean(
    params.lockPendingServerId && params.lockPendingServerId === activeServerId,
  )
  const readOnly =
    lockPending || Boolean(activeLock && activeLock.locked && !activeLock.mine)
  return { config, configLoaded, activeLock, lockPending, readOnly }
}

const emptyConfig = (): ProjectConfig => ({
  brands: [],
  lengthPremium: DEFAULT_LENGTH_PREMIUM,
  hrb400eFallback: false,
  version: '0',
})

/** 当前批次编辑签出状态(供 UI 呈现与只读控制)。 */
export type EditLockView = {
  sheetId: string
  locked: boolean
  mine: boolean
  ownerName?: string
}

export type { SheetSaveStatus, SheetsConflict }
// 对外导出保持原样: 类型已迁到独立模块, 调用方仍从本模块导入。
export { buildItemPayload, itemSignature }

export type SheetsStore = {
  loading: boolean
  sheets: PriceSheet[]
  activeId: string
  active: PriceSheet
  rows: PriceRow[]
  /** 未处理的乐观并发冲突; 由冲突弹窗驱动处理 */
  conflict: SheetsConflict | null
  /** 当前项目配置 */
  config: ProjectConfig
  /** 当前项目配置是否已从服务端加载(未加载时不应自动回填品牌) */
  configLoaded: boolean
  /** 当前批次编辑签出状态; null 表示未签出/降级可编辑 */
  editLock: EditLockView | null
  /** 已发起签出但尚未拿到服务端锁结论: 此期间按只读处理(避免锁未知即可编辑) */
  lockPending: boolean
  /** 保存遇到 409 锁冲突的批次 serverId; 非 null 时需要给用户"放弃本地改动并重载"的出口 */
  lockConflict: string | null
  /** 当前批次是否只读(被他人签出, 或锁结论未知) */
  readOnly: boolean
  /** 本页是否存在任一未落库改动(供关闭 Tab/刷新前的未保存拦截) */
  hasUnsavedChanges: boolean
  /** 当前批次的保存状态 */
  saveStatus: SheetSaveStatus
  /** 手动重试保存当前批次 */
  retrySave: () => void
  /** 放弃本地未落库改动并重新从服务端加载(用于解开 409 造成的刷新停摆) */
  discardLocalChangesAndReload: (sheetId: string) => void
  setConfig: (patch: Partial<ProjectConfig>) => void
  /** 切换项目资料中的 HRB400E 代取开关（直连 PATCH 接口持久化，不再走假保存 PUT）。 */
  setHrb400eFallback: (enabled: boolean) => Promise<void>
  setBrands: (value: Brand[] | ((current: Brand[]) => Brand[])) => void
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  setRows: (updater: (rows: PriceRow[]) => PriceRow[]) => void
  /** 实时协作 ton/remark 写回通道：绕过结构只读锁 readOnlyRef，不触发 REST 保存与本地撤销栈。 */
  applyCollabRows: (
    sheetId: string,
    updater: (rows: PriceRow[]) => PriceRow[],
  ) => void
  /** 实时协作 meta.version 单调回填通道：同步边车物化后的权威版本号，避免后续结构 REST 写撞 412。 */
  syncCollabVersion: (sheetId: string, version: string) => void
  setActiveId: (id: string) => void
  patchSheet: (
    id: string,
    patch: Partial<PriceSheet>,
    coalesceKey?: string,
  ) => void
  addSheet: (
    projectId: string,
    projectName: string,
    orderDate: string,
    refDate: string,
    refPeriod: string,
    initial?: { rows?: PriceRow[]; remark?: string },
  ) => void
  assignProjectToUnassigned: (projectId: string, projectName: string) => void
  removeSheet: (id: string) => void
  /** 签出当前批次编辑锁并启动续约; 返回是否成功取得编辑权 */
  acquireEditLock: (id?: string) => Promise<boolean>
  /** 释放批次编辑锁 */
  releaseEditLock: (id?: string) => Promise<void>
  /** 抢占已被他人签出(可能已过期)的批次 */
  takeoverEditLock: (id?: string) => void
}

function defaultState(): Snapshot {
  const a = makeSheet('批次 1', '', '', '', '', '')
  const b = makeSheet('批次 2', '', '', '', '', '')
  return { sheets: [a, b], activeId: a.id, configs: {} }
}

/** 多单据状态: 服务端为数据源, 本地乐观更新 + 防抖自动保存; 支持撤销/重做。 */
export function useSheetsStore(options?: {
  /**
   * 视图当前是否停留在 /price-compare 路由。
   * keep-alive 多标签架构下切走 Tab 不卸载视图, 由调用方依据路由/标签状态传入,
   * 离开时立即释放编辑锁并停止续约, 返回时重新签出; 默认 true 保持既有行为。
   */
  routeActive?: boolean
  /**
   * 暂停当前批次编辑锁（例如预览尚无批次的空项目时），
   * 释放后台隐藏批次的锁并停止续约，回到真实批次后自动重新签出。
   */
  suspendLock?: boolean
}): SheetsStore {
  const routeActive = options?.routeActive ?? true
  const suspendLock = options?.suspendLock ?? false
  const lockActive = routeActive && !suspendLock
  /** 最新锁活跃态: 供 create 成功及 visibilitychange 等非渲染路径判断是否需要签出/续约。 */
  const routeActiveRef = useRef(lockActive)
  useEffect(() => {
    routeActiveRef.current = lockActive
  }, [lockActive])
  const token = useAuthStore((state) => state.token)
  const [state, setState] = useState<Snapshot>(defaultState)
  /**
   * 初值直接由 token 推导: 未登录时无需骨架屏, 也就不必在 effect 里同步 setState
   * (effect 内同步更新会多触发一轮渲染)。
   */
  const [loading, setLoading] = useState(() => Boolean(token))
  /** 服务端单据列表是否已成功加载（仅成功后才允许写回上次选中项目，防止首帧占位或失败请求冲掉存档）。 */
  const [sheetsLoaded, setSheetsLoaded] = useState(false)
  const [, forceRender] = useState(0)
  /**
   * 撤销/重做可用性镜像（基于 protectLockedSheetsInSnapshot 判定有效差异）。
   * historyRef 是可变的, 渲染期读取会破坏 React Compiler 的优化前提, 因此同步到 state。
   */
  const [historyAvailability, setHistoryAvailability] = useState({
    canUndo: false,
    canRedo: false,
  })
  const stateRef = useRef(state)
  const historyRef = useRef<SheetHistory>(createSheetHistory())
  /** 把 historyRef 的有效撤销/重做可用性同步到 state(供渲染期判断按钮状态)。 */
  const syncHistoryDepth = useCallback((snapshot?: Snapshot) => {
    const current = snapshot ?? stateRef.current
    const canUndo = hasEffectiveHistoryEntry(current, historyRef.current.past)
    const canRedo = hasEffectiveHistoryEntry(current, historyRef.current.future)
    setHistoryAvailability((prev) =>
      prev.canUndo === canUndo && prev.canRedo === canRedo
        ? prev
        : { canUndo, canRedo },
    )
  }, [])

  /** 本地单据 id -> 服务端单据 id(新建成功后填充)。 */
  const serverIdRef = useRef<Map<string, string>>(new Map())
  /** 本地数据版本指纹: 每次提交/静默写入自增, 用于刷新期间检测新增编辑。 */
  const dataRevisionRef = useRef(0)
  /** 单据级修订序号: 用于检测在途保存期间是否发生更新的编辑，避免旧请求完成时误清脏标记。 */
  const sheetRevisionRef = useRef<Map<string, number>>(new Map())
  const bumpSheetRevision = useCallback((sheetId: string) => {
    sheetRevisionRef.current.set(
      sheetId,
      (sheetRevisionRef.current.get(sheetId) ?? 0) + 1,
    )
  }, [])
  const sheetTimersRef = useRef<Map<string, number>>(new Map())
  /** 项目级运费防抖 timer 表（按 projectId 隔离，切换项目编辑运费不再互相取消）。 */
  const configTimersRef = useRef<Map<string, number>>(new Map())
  const hydratedRef = useRef(false)
  /**
   * 已完成服务端加载的项目配置: projectId 集合。
   * 未加载完成时 `configOf` 会回退 `emptyConfig()`(brands 为空), 此时保存单据会把
   * 行级 `prices` 变成 `[]`, 后端 `applyItem` 会清空现货价/供应商, 造成数据丢失。
   * 守卫条件: 单据带 projectId 且该项目不在集合内时, 跳过本次保存。
   */
  const configLoadedRef = useRef<Set<string>>(new Set())
  /**
   * 因项目配置未加载而跳过的待保存单据 id -> 跳过时所属项目 id。
   * 配置加载完成后按项目补跑一次; 单据删除或改项目时清理, 避免刷新被永久关闭。
   */
  const configBlockedSaveRef = useRef<Map<string, string>>(new Map())
  /**
   * 保存失败或行不完整被跳过后仍待保存的单据 id。
   * 纳入 `hasPendingSheetSave`, 刷新时按内容指纹比对, 避免静默回滚本地编辑。
   */
  const dirtySheetsRef = useRef<Set<string>>(new Set())
  /**
   * 命中不可自动重试的终态业务错误（如 422 报单规格和数量已锁定）的单据 id：
   * 30s 轮询与窗口聚焦时跳过自动重放，避免无限 422 重试风暴；用户新编辑、手动重试或重载时清理。
   */
  const terminalErrorSheetsRef = useRef<Set<string>>(new Set())
  /**
   * 曾在保存飞行期间经历过「已锁基线 → 解锁」的单据 id：
   * 即使随后又快速重新上锁并被串行队列折叠，也确保先解锁再写行最后再上锁。
   */
  const needsUnlockCycleRef = useRef<Set<string>>(new Set())
  /**
   * UI/会话用的"未落库"集合(比 `dirtySheetsRef` 更宽):
   * ref 只记录保存失败与被跳过的持久未保存(供刷新跳过与重试), 而指示器与
   * "关闭 Tab/刷新前确认"必须覆盖防抖窗口内的瞬时编辑, 否则用户刚输入就关标签会静默丢失。
   */
  const [unsavedSheetIds, setUnsavedSheetIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  )
  /**
   * 每张单据最近一次保存的结果。
   * 缺失表示本会话尚未产生保存结论(如"配置未加载被跳过"), 由脏标记推导为待保存。
   */
  const [saveOutcome, setSaveOutcome] = useState<
    ReadonlyMap<string, SaveOutcome>
  >(() => new Map())
  /** 每张单据在途/排队的保存任务数, 用于精确收敛"保存中"状态。 */
  const sheetSaveCountRef = useRef<Map<string, number>>(new Map())
  /** 同一资源(单据/项目配置)串行保存, 避免并发 PUT 触发乐观锁 409。 */
  const inflightRef = useRef<Set<string>>(new Set())
  const pendingRef = useRef<Set<string>>(new Set())
  /** 排队补跑的最新任务闭包，避免在途期间新闭包被丢弃而重跑旧闭包。 */
  const pendingTasksRef = useRef<Map<string, () => Promise<void>>>(new Map())
  /** 资源键 → 当前在途串行链 Promise（包含 pending 补跑），供 flushPendingSaves 完整等待。 */
  const inflightPromisesRef = useRef<Map<string, Promise<void>>>(new Map())
  const [conflict, setConflict] = useState<SheetsConflict | null>(null)
  /** 当前弹窗中的冲突(带资源键), 非空时不再新建弹窗。 */
  const activeConflictRef = useRef<(SheetsConflict & { key: string }) | null>(
    null,
  )
  /** 其他资源的待处理冲突队列(同一资源去重), 逐个弹窗而非叠加。 */
  const conflictQueueRef = useRef<SheetsConflict[]>([])
  /** 唯一冲突弹窗实例, 用于更新文案或关闭。 */
  const conflictModalRef = useRef<ConflictModalInstance | null>(null)
  /** 打开/收敛冲突弹窗的稳定引用, 供内部互调。 */
  const openConflictRef = useRef<(conflict: SheetsConflict) => void>(() => {})
  const settleConflictRef = useRef<(key: string) => void>(() => {})
  /** 服务端快照基线: 本地单据 id -> 表头/行指纹, 用于行级差异保存。 */
  const baselineRef = useRef<Map<string, SheetBaseline>>(new Map())
  /** "持久未保存挡住刷新"提示是否已弹过(避免每 30s 轮询重复弹); 刷新成功后可再次提示。 */
  const stuckNoticeShownRef = useRef(false)
  const [editLock, setEditLock] = useState<EditLockView | null>(null)
  /** 已发起签出、尚未拿到服务端锁结论的批次(serverId): 此期间按只读处理, 避免 fail-open。 */
  const [lockPendingServerId, setLockPendingServerId] = useState<string | null>(
    null,
  )
  /** 保存遇到 409 锁冲突的批次(serverId): 本地改动被标脏且刷新被挡住, 需给用户出口。 */
  const [lockConflictServerId, setLockConflictServerId] = useState<
    string | null
  >(null)
  /** 已签出批次的服务端 id 与续约定时器(键统一用映射后的 serverId)。 */
  const heldLockRef = useRef<{ sheetId: string; timer: number } | null>(null)
  /** 当前已签出(或已发起签出)批次的服务端 id, 用于切换检测。 */
  const lockedActiveRef = useRef<string | null>(null)
  /** 组件是否已卸载: 阻断飞行中锁请求回写状态或建立续约定时器。 */
  const disposedRef = useRef(false)
  /**
   * 每个服务端单据 id 的锁请求代次: 释放/切走/删除时自增。
   * 飞行中的签出响应回到本地时若代次已变化, 说明目标已失效, 丢弃结果并归还锁。
   */
  const lockRequestGenRef = useRef<Map<string, number>>(new Map())
  /**
   * 同一 serverId 的锁网络操作串行链: 签出/释放严格按入队顺序执行。
   * 否则快速"切走→切回"时后发的 POST 可能先于先发的 DELETE 到达服务端,
   * 导致刚签出的锁被释放请求删除。空闲时同步发起, 保持调用时序。
   */
  const lockOpQueueRef = useRef<Map<string, Promise<void>>>(new Map())
  const syncChannelRef = useRef<BroadcastChannel | null>(null)
  const reloadSheetRef = useRef<(sheetId: string) => Promise<void>>(
    async () => {},
  )
  const overrideSheetRef = useRef<
    (sheetId: string) => Promise<ConflictResolution>
  >(() => Promise.resolve('skipped'))
  const reloadConfigRef = useRef<(projectId: string) => Promise<void>>(
    async () => {},
  )
  const overrideConfigRef = useRef<
    (projectId: string) => Promise<ConflictResolution>
  >(() => Promise.resolve('skipped'))
  /** 保存遇到他人签出锁冲突时的处理(刷新锁状态并提示)。 */
  const handleLockConflictRef = useRef<(sheetId: string) => void>(() => {})
  /** 最新 acquireEditLock, 供 create 成功等非渲染路径触发签出。 */
  const acquireEditLockRef = useRef<
    (id?: string, options?: { force?: boolean }) => Promise<boolean>
  >(() => Promise.resolve(true))

  /** 标记单据存在未落库改动(持久脏标记 + UI 未保存集合)。 */
  const markSheetDirty = useCallback((sheetId: string) => {
    dirtySheetsRef.current.add(sheetId)
    setUnsavedSheetIds((prev) =>
      prev.has(sheetId) ? prev : new Set(prev).add(sheetId),
    )
  }, [])

  /** 仅登记 UI 未保存(编辑已发生但尚未落库, 尚未进入失败/跳过状态)。 */
  const markSheetUnsaved = useCallback((sheetId: string) => {
    setUnsavedSheetIds((prev) =>
      prev.has(sheetId) ? prev : new Set(prev).add(sheetId),
    )
  }, [])

  /** 清除单据的未落库标记(仅当确实存在时更新 state, 避免无谓重渲染)。 */
  const clearSheetDirty = useCallback((sheetId: string) => {
    dirtySheetsRef.current.delete(sheetId)
    terminalErrorSheetsRef.current.delete(sheetId)
    needsUnlockCycleRef.current.delete(sheetId)
    setUnsavedSheetIds((prev) => {
      if (!prev.has(sheetId)) return prev
      const next = new Set(prev)
      next.delete(sheetId)
      return next
    })
  }, [])

  /** 记录单据保存结论; 传 null 表示清除历史结论(回到由脏标记推导)。 */
  const setSheetSaveOutcome = useCallback(
    (
      sheetId: string,
      outcome: 'saving' | 'saved' | 'error' | 'conflict' | null,
    ) => {
      setSaveOutcome((prev) => {
        if (outcome === null) {
          if (!prev.has(sheetId)) return prev
          const next = new Map(prev)
          next.delete(sheetId)
          return next
        }
        if (prev.get(sheetId) === outcome) return prev
        return new Map(prev).set(sheetId, outcome)
      })
    },
    [],
  )

  const runSerialized = useCallback(
    (key: string, task: () => Promise<void>) => {
      // 单据保存的在途状态由串行队列统一记录, 避免 saveSheetNow 的多个提前
      // return 路径遗漏清理而长期停留在"保存中"。
      const sheetId = sheetIdOfSaveKey(key)
      if (sheetId) {
        // 计数而非布尔: 同一单据可能已有任务在跑并排队了新任务, 先结束的任务
        // 不得把仍在排队的保存提前标记为结束。
        sheetSaveCountRef.current.set(
          sheetId,
          (sheetSaveCountRef.current.get(sheetId) ?? 0) + 1,
        )
        setSheetSaveOutcome(sheetId, 'saving')
      }
      const existingChain = inflightPromisesRef.current.get(key)
      let promise: Promise<void>
      if (existingChain) {
        pendingRef.current.add(key)
        pendingTasksRef.current.set(key, task)
        promise = existingChain
      } else {
        promise = runSerializedTask(
          inflightRef.current,
          pendingRef.current,
          key,
          task,
          pendingTasksRef.current,
        )
        inflightPromisesRef.current.set(key, promise)
      }
      return promise.finally(() => {
        if (
          !existingChain &&
          inflightPromisesRef.current.get(key) === promise
        ) {
          inflightPromisesRef.current.delete(key)
        }
        if (!sheetId) return
        const remaining = (sheetSaveCountRef.current.get(sheetId) ?? 1) - 1
        if (remaining > 0) {
          sheetSaveCountRef.current.set(sheetId, remaining)
          return
        }
        sheetSaveCountRef.current.delete(sheetId)
        // 任务已给出结论(saved/error/conflict)时保留结论; 仅清理在途态。
        setSaveOutcome((prev) => {
          if (prev.get(sheetId) !== 'saving') return prev
          const next = new Map(prev)
          next.delete(sheetId)
          return next
        })
      })
    },
    [setSheetSaveOutcome],
  )

  /** 静默写入状态(不进入撤销/重做历史), 用于回填服务端版本、锁定切换与刷新。 */
  const mutate = useCallback(
    (updater: (current: Snapshot) => Snapshot) => {
      const next = updater(stateRef.current)
      if (next === stateRef.current) return
      dataRevisionRef.current += 1
      stateRef.current = next
      setState(next)
      syncHistoryDepth(next)
      forceRender((version) => version + 1)
    },
    [syncHistoryDepth],
  )

  useEffect(() => {
    stateRef.current = state
  }, [state])

  const commit = useCallback(
    (next: Snapshot, coalesceKey?: string) => {
      recordHistoryCommit(
        historyRef.current,
        stateRef.current,
        coalesceKey,
        Date.now(),
      )
      dataRevisionRef.current += 1
      stateRef.current = next
      setState(next)
      syncHistoryDepth(next)
      forceRender((version) => version + 1)
    },
    [syncHistoryDepth],
  )

  const apply = useCallback(
    (updater: (current: Snapshot) => Snapshot, coalesceKey?: string) => {
      const next = updater(stateRef.current)
      if (next === stateRef.current) return
      commit(next, coalesceKey)
    },
    [commit],
  )

  const configOf = useCallback(
    (projectId: string): ProjectConfig =>
      (projectId && stateRef.current.configs[projectId]) || emptyConfig(),
    [],
  )

  /** 最新 scheduleSaveSheet, 供配置加载完成后的补跑使用(避免声明顺序依赖)。 */
  const scheduleSaveSheetRef = useRef<(sheetId: string) => void>(() => {})

  /**
   * 项目配置加载完成后, 补跑此前因配置未就绪而跳过的单据保存。
   * 与 scheduleSaveSheet 通过 ref 解耦, 便于在更早的回调中引用。
   */
  const flushBlockedSaves = useCallback((projectId: string) => {
    if (!projectId) return
    const projectIdBySheet = new Map(
      stateRef.current.sheets.map((sheet) => [sheet.id, sheet.projectId]),
    )
    for (const [sheetId, blockedProjectId] of [
      ...configBlockedSaveRef.current,
    ]) {
      const currentProjectId = projectIdBySheet.get(sheetId)
      // 单据已删除或已换项目: 该补跑已无意义, 直接清理, 否则会永久关闭刷新
      if (
        currentProjectId === undefined ||
        currentProjectId !== blockedProjectId
      ) {
        configBlockedSaveRef.current.delete(sheetId)
        continue
      }
      if (blockedProjectId !== projectId) continue
      configBlockedSaveRef.current.delete(sheetId)
      scheduleSaveSheetRef.current(sheetId)
    }
  }, [])

  /**
   * 丢弃撤销/重做历史。
   * 初次加载会用 commit 写入快照, 若不清理, 用户打开页面后第一次撤销会回退到
   * "加载前的空状态"(整表消失), 这是无人期望的"撤销"。
   */
  const resetHistory = useCallback(() => {
    historyRef.current = createSheetHistory()
    syncHistoryDepth()
  }, [syncHistoryDepth])

  /**
   * 回填单据服务端版本、保存时间与可选的锁定运费/品牌快照(不进入撤销历史)。
   * <p>行级写接口只回传版本、拿不到服务端 updatedAt, 因此没有 updatedAt 时用写成功的本地
   * 时刻兜底 —— 否则"只改单元格"的保存永远刷不出新的保存时间。</p>
   */
  const applySheetSaveMeta = useCallback(
    (
      sheetId: string,
      version: string | undefined,
      updatedAt?: string,
      extras?: { lockedFreight?: number | null; brands?: Brand[] },
    ) => {
      if (!version && !updatedAt && !extras) return
      const savedAt = updatedAt ?? new Date().toISOString()
      mutate((current) => ({
        ...current,
        sheets: current.sheets.map((sheet) =>
          sheet.id === sheetId
            ? {
                ...sheet,
                ...(version ? { version } : {}),
                ...(version || updatedAt ? { savedAt } : {}),
                ...(extras && 'lockedFreight' in extras
                  ? { lockedFreight: extras.lockedFreight }
                  : {}),
                ...(extras?.brands ? { brands: extras.brands } : {}),
              }
            : sheet,
        ),
      }))
    },
    [mutate],
  )

  /**
   * 回填单据 serverId(不进入撤销历史)。
   * 同时写入 ref(命令式路径使用)与 state(渲染期派生 activeServerId 使用, 避免渲染期读 ref)。
   */
  const bindSheetServerId = useCallback(
    (sheetId: string, serverId: string) => {
      serverIdRef.current.set(sheetId, serverId)
      // 补恒等映射：新建单据签出在途时 lockedActiveRef 存的是 serverId，切走时 releaseEditLock(serverId) 必须能查到
      serverIdRef.current.set(serverId, serverId)
      mutate((current) => ({
        ...current,
        sheets: current.sheets.map((sheet) =>
          sheet.id === sheetId ? { ...sheet, serverId } : sheet,
        ),
      }))
    },
    [mutate],
  )

  /** 回填项目配置服务端版本(不进入撤销历史)。 */
  const applyConfigVersion = useCallback(
    (projectId: string, version: string | undefined) => {
      if (!version) return
      mutate((current) => {
        const currentConfig = current.configs[projectId]
        if (!currentConfig || currentConfig.version === version) return current
        return {
          ...current,
          configs: {
            ...current.configs,
            [projectId]: { ...currentConfig, version },
          },
        }
      })
    },
    [mutate],
  )

  /** 广播本标签保存成功, 触发其他标签按同一规则刷新。 */
  const broadcastSaved = useCallback(() => {
    syncChannelRef.current?.postMessage({ type: 'saved' })
  }, [])

  /** 冲突时取消该资源的待执行保存: 清理防抖 timer 与串行排队项。 */
  const cancelPendingSave = useCallback((key: string) => {
    if (key.startsWith('sheet:')) {
      const sheetId = key.slice('sheet:'.length)
      const timer = sheetTimersRef.current.get(sheetId)
      if (timer !== undefined) {
        window.clearTimeout(timer)
        sheetTimersRef.current.delete(sheetId)
      }
    } else if (key.startsWith('config:')) {
      const projectId = key.slice('config:'.length)
      const timer = configTimersRef.current.get(projectId)
      if (timer !== undefined) {
        window.clearTimeout(timer)
        configTimersRef.current.delete(projectId)
      }
    }
    pendingRef.current.delete(key)
    pendingTasksRef.current.delete(key)
  }, [])

  /** 打开唯一冲突弹窗; 同一时刻只会存在一个 modal。 */
  const openConflict = useCallback(
    (target: SheetsConflict) => {
      const key = conflictResourceKey(target.kind, target.id)
      cancelPendingSave(key)
      activeConflictRef.current = { ...target, key }
      setConflict(target)
      const scopeText =
        target.kind === 'config'
          ? i18next.t('priceCompareStore.scopeConfig')
          : target.kind === 'item'
            ? i18next.t('priceCompareStore.scopeItem')
            : i18next.t('priceCompareStore.scopeHeader')
      const instance = modal.confirm({
        title: CONFLICT_TITLE,
        content: `${scopeText}：${CONFLICT_CONTENT}`,
        okText: CONFLICT_OVERWRITE_TEXT,
        cancelText: CONFLICT_RELOAD_TEXT,
        closable: false,
        // antd 6 已废弃 maskClosable，等价写法是 mask.closable（antd normalizeMaskConfig 同义）。
        mask: { closable: false },
        onOk: async () => {
          const runOverride =
            target.kind === 'config'
              ? overrideConfigRef.current
              : overrideSheetRef.current
          const result = await runOverride(target.id)
          if (result === 'conflict') {
            conflictModalRef.current?.update?.({
              content: `${scopeText}：${CONFLICT_RETRY_TEXT}`,
            })
            throw new Error(CONFLICT_RETRY_TEXT)
          }
          cancelPendingSave(key)
          settleConflictRef.current(key)
        },
        onCancel: async () => {
          cancelPendingSave(key)
          const runReload =
            target.kind === 'config'
              ? reloadConfigRef.current
              : reloadSheetRef.current
          await runReload(target.id)
          settleConflictRef.current(key)
        },
      }) as ConflictModalInstance | undefined
      conflictModalRef.current = instance ?? null
    },
    [cancelPendingSave],
  )

  /** 关闭当前弹窗并推进队列中的下一个资源冲突。 */
  const settleConflict = useCallback((key: string) => {
    if (activeConflictRef.current?.key !== key) return
    conflictModalRef.current?.destroy?.()
    conflictModalRef.current = null
    activeConflictRef.current = null
    setConflict(null)
    const next = conflictQueueRef.current.shift()
    if (next) openConflictRef.current(next)
  }, [])

  /** 乐观并发冲突: 同资源复用弹窗, 不同资源排队, 避免叠加多个 modal。 */
  const handleConflict = useCallback(
    (kind: 'sheet' | 'config' | 'item', id: string, itemId?: string) => {
      const key = conflictResourceKey(kind, id)
      const active = activeConflictRef.current
      if (active) {
        cancelPendingSave(key)
        if (active.key === key) {
          if (itemId && active.itemId !== itemId) {
            activeConflictRef.current = { ...active, itemId }
            setConflict({ kind, id, itemId })
          }
          return
        }
        if (
          !conflictQueueRef.current.some(
            (queued) => conflictResourceKey(queued.kind, queued.id) === key,
          )
        ) {
          conflictQueueRef.current.push({
            kind,
            id,
            ...(itemId ? { itemId } : {}),
          })
        }
        return
      }
      openConflictRef.current({ kind, id, ...(itemId ? { itemId } : {}) })
    },
    [cancelPendingSave],
  )

  /** 重新加载(丢弃本地改动): 拉取服务端最新覆盖本地。 */
  const reloadSheet = useCallback(
    async (sheetId: string) => {
      try {
        const serverId = serverIdRef.current.get(sheetId) ?? sheetId
        const record = await fetchQuoteSheet(serverId)
        serverIdRef.current.set(sheetId, record.id)
        const fresh: PriceSheet = { ...toPriceSheet(record), id: sheetId }
        baselineRef.current.set(sheetId, buildBaseline(fresh))
        // 已丢弃本地改动: 清除脏标记, 否则刷新会被永久关闭
        clearSheetDirty(sheetId)
        setSheetSaveOutcome(sheetId, null)
        mutate((current) => ({
          ...current,
          sheets: current.sheets.map((sheet) =>
            sheet.id === sheetId ? fresh : sheet,
          ),
        }))
      } catch (error) {
        logger.error(i18next.t('priceCompareStore.reloadSheetFailed'), error)
        message.error(i18next.t('priceCompareStore.reloadSheetFailed'))
      }
    },
    [clearSheetDirty, mutate, setSheetSaveOutcome],
  )

  /** 新增行拿到服务端 id 后, 把本地行 id 与 inputs 键迁移到服务端 id。 */
  const remapItemId = useCallback(
    (sheetId: string, fromId: string, toId: string) => {
      mutate((current) => ({
        ...current,
        sheets: current.sheets.map((sheet) =>
          sheet.id === sheetId
            ? {
                ...sheet,
                rows: sheet.rows.map((row) =>
                  row.id === fromId ? { ...row, id: toId } : row,
                ),
                inputs: remapInputKeys(sheet.inputs, fromId, toId),
              }
            : sheet,
        ),
      }))
    },
    [mutate],
  )

  /**
   * 写成功后用服务端明细回填本地行 id(该出口是行 id 对齐的唯一实现)。
   *
   * <p>为什么必须有: 服务端在「按位置复用既有行」的整单 PUT 中, 只对本地新增、服务端
   * 尚无对应行的位置生成新雪花 id; 本地临时行 id(如 {@code abc123})会保留在本地。若不同步
   * 回填, 后续行级写会带该临时 id 打到 {@code items/{localId}}, 被后端
   * {@code MethodArgumentTypeMismatchException} 判为参数非法 → 400(cannot parse to Long),
   * 且不会再有任何新增请求帮它对齐, 该单据的行级保存将永久失败。</p>
   *
   * <p>两条写路径(create 与 override 整单 PUT)共用本出口: 匹配策略为逐项校验行类型与商品
   * 字段一致才回填; 任何一项对不上(行数变化/顺序变化/字段被归一)就整体放弃, 宁可不回填
   * 也不能把行 id 张冠李戴。</p>
   *
   * @return 对齐后的本地单据(未对齐或单据不存在时返回原对象), 供调用方直接重建基线,
   *         避免在重试循环内再查一次列表
   */
  const alignRowIds = useCallback(
    (
      sheetId: string,
      items: QuoteSheetRecord['items'],
    ): PriceSheet | undefined => {
      const sheet = stateRef.current.sheets.find((item) => item.id === sheetId)
      if (!sheet) return undefined
      // 与 buildPayload 的过滤/顺序保持一致: 只有可落库行会被提交
      const localRows = sheet.rows.filter(isPersistableRow)
      if (localRows.length !== items.length) return sheet
      const matched = localRows.every((row, index) => {
        const item = items[index]
        if (!item) return false
        const rowType = isSeparatorRow(row) ? 'SEPARATOR' : 'PRODUCT'
        return (
          item.rowType === rowType &&
          (item.category ?? '') === (row.category ?? '') &&
          (item.material ?? '') === (row.material ?? '') &&
          (item.length ?? '') === (row.length ?? '')
        )
      })
      if (!matched) return sheet
      localRows.forEach((row, index) => {
        const serverId = items[index]?.id
        if (serverId && serverId !== row.id) {
          remapItemId(sheetId, row.id, serverId)
        }
      })
      return (
        stateRef.current.sheets.find((item) => item.id === sheetId) ?? sheet
      )
    },
    [remapItemId],
  )

  /** 以我的覆盖: 取服务端最新版本后原样重发本地内容, 冲突时重试一次。 */
  const overrideSheet = useCallback(
    async (sheetId: string): Promise<ConflictResolution> => {
      const sheet = stateRef.current.sheets.find((item) => item.id === sheetId)
      if (!sheet) return 'skipped'
      const payload = buildPayload(sheet, configOf(sheet.projectId))
      if (!payload) return 'skipped'
      const serverId = serverIdRef.current.get(sheetId)
      if (!serverId) return 'skipped'
      for (let attempt = 0; attempt < OVERRIDE_MAX_ATTEMPTS; attempt += 1) {
        try {
          const latest = await fetchQuoteSheet(serverId)
          let workingVersion = latest.version
          const serverSpecLocked = Boolean(latest.specQuantityLocked)
          const localSpecLocked = Boolean(sheet.specQuantityLocked)
          let saved: QuoteSheetRecord
          // 服务端或本地处于「规格数量已锁定」时，单次整单 PUT 会被后端 checkSpecQuantityLockedForReplace 422 拒绝：
          // 拆为「服务端已锁先解锁 → 整单 PUT（specQuantityLocked=false）→ 本地需要锁定再上锁」。
          if (serverSpecLocked || localSpecLocked) {
            if (serverSpecLocked) {
              const unlocked = await updateQuoteSheetHeader(
                serverId,
                { ...buildHeaderPayload(sheet), specQuantityLocked: false },
                workingVersion,
              )
              workingVersion = unlocked.version ?? workingVersion
            }
            saved = await updateQuoteSheet(
              serverId,
              { ...payload, specQuantityLocked: false },
              workingVersion,
            )
            workingVersion = saved.version ?? workingVersion
            if (localSpecLocked) {
              const relocked = await updateQuoteSheetHeader(
                serverId,
                { ...buildHeaderPayload(sheet), specQuantityLocked: true },
                workingVersion,
              )
              saved = {
                ...saved,
                specQuantityLocked: true,
                lockedFreight:
                  relocked.lockedFreight !== undefined
                    ? relocked.lockedFreight
                    : saved.lockedFreight,
                brands: relocked.brands?.length
                  ? relocked.brands
                  : saved.brands,
                version: relocked.version ?? saved.version,
                updatedAt: relocked.updatedAt ?? saved.updatedAt,
              }
            }
          } else {
            saved = await updateQuoteSheet(serverId, payload, workingVersion)
          }
          applySheetSaveMeta(sheetId, saved.version, saved.updatedAt, {
            ...(saved.lockedFreight !== undefined
              ? { lockedFreight: saved.lockedFreight }
              : {}),
            ...(saved.brands?.length
              ? {
                  brands: saved.brands.map((brand) => ({
                    name: brand.brandName,
                    freight: brand.freight,
                  })),
                }
              : {}),
          })
          // 先按服务端明细回填行 id, 再基于对齐后的行重建基线:
          // 否则本地临时行 id 既留在行上, 又被基线记成"已保存", 之后的行级写会打到
          // items/{localId} 被后端判为参数非法(400), 且不会再有新增请求帮它对齐。
          const aligned = alignRowIds(sheetId, saved.items ?? []) ?? sheet
          baselineRef.current.set(
            sheetId,
            buildBaseline({
              ...aligned,
              version: saved.version ?? aligned.version,
            }),
          )
          clearSheetDirty(sheetId)
          setSheetSaveOutcome(sheetId, 'saved')
          broadcastSaved()
          return 'ok'
        } catch (error) {
          if (isConflictError(error)) continue
          message.error(
            error instanceof Error
              ? `${i18next.t('priceCompareStore.saveSheetFailed')}：${error.message}`
              : i18next.t('priceCompareStore.saveSheetFailed'),
          )
          return 'error'
        }
      }
      return 'conflict'
    },
    [
      alignRowIds,
      applySheetSaveMeta,
      broadcastSaved,
      clearSheetDirty,
      configOf,
      setSheetSaveOutcome,
    ],
  )

  /** 重新加载(丢弃本地改动)项目配置。 */
  const reloadConfig = useCallback(
    async (projectId: string) => {
      try {
        const record = await fetchQuoteProjectConfig(projectId)
        const fresh = buildConfigFromRecord(record)
        mutate((current) => ({
          ...current,
          configs: { ...current.configs, [projectId]: fresh },
        }))
        configLoadedRef.current.add(projectId)
        flushBlockedSaves(projectId)
      } catch (error) {
        logger.error('重新加载比价配置失败', error)
        message.error(i18next.t('priceCompareStore.reloadConfigFailed'))
      }
    },
    [flushBlockedSaves, mutate],
  )

  /** 以我的覆盖: 取服务端最新版本后原样重发本地项目配置, 冲突时重试一次。 */
  const overrideConfig = useCallback(
    async (projectId: string): Promise<ConflictResolution> => {
      const config = stateRef.current.configs[projectId]
      if (!config) return 'skipped'
      for (let attempt = 0; attempt < OVERRIDE_MAX_ATTEMPTS; attempt += 1) {
        try {
          const latest = await fetchQuoteProjectConfig(projectId)
          const saved = await saveQuoteProjectConfig(
            projectId,
            buildConfigPayload(config),
            latest.version,
          )
          applyConfigVersion(projectId, saved.version)
          broadcastSaved()
          return 'ok'
        } catch (error) {
          if (isConflictError(error)) continue
          message.error(
            error instanceof Error
              ? `${i18next.t('priceCompareStore.saveConfigFailed')}：${error.message}`
              : i18next.t('priceCompareStore.saveConfigFailed'),
          )
          return 'error'
        }
      }
      return 'conflict'
    },
    [applyConfigVersion, broadcastSaved],
  )

  useEffect(() => {
    reloadSheetRef.current = reloadSheet
    overrideSheetRef.current = overrideSheet
    reloadConfigRef.current = reloadConfig
    overrideConfigRef.current = overrideConfig
  }, [reloadSheet, overrideSheet, reloadConfig, overrideConfig])

  useEffect(() => {
    openConflictRef.current = openConflict
    settleConflictRef.current = settleConflict
  }, [openConflict, settleConflict])

  const saveSheetNow = useCallback(
    async (sheetId: string) => {
      const saveKey = `${SHEET_SAVE_KEY_PREFIX}${sheetId}`
      await runSerialized(saveKey, async () => {
        const sheet = stateRef.current.sheets.find(
          (item) => item.id === sheetId,
        )
        if (!sheet) return
        const startRevision = sheetRevisionRef.current.get(sheet.id) ?? 0
        const markDirty = () => markSheetDirty(sheet.id)
        const finalizeSaveState = () => {
          const currentRevision = sheetRevisionRef.current.get(sheet.id) ?? 0
          const hasNewerEdits =
            currentRevision !== startRevision ||
            sheetTimersRef.current.has(sheet.id) ||
            pendingRef.current.has(saveKey)
          if (hasNewerEdits) {
            // 在途保存期间又产生了新的编辑：绝不清脏、不误报「已保存」，
            // 若当前既无防抖定时器也未入 pending 队列，补一次待执行保存。
            markSheetUnsaved(sheet.id)
            setSheetSaveOutcome(sheet.id, null)
            if (
              !sheetTimersRef.current.has(sheet.id) &&
              !pendingRef.current.has(saveKey)
            ) {
              pendingRef.current.add(saveKey)
            }
            return
          }
          const latestSheet = stateRef.current.sheets.find(
            (item) => item.id === sheet.id,
          )
          if (latestSheet && hasEditedIncompleteRow(latestSheet)) {
            // 仍存在用户已录入吨位/已开/备注但未选规格的半成品行：保留会话未保存守卫，
            // 同时允许常规刷新（刷新时会由 mergeRowsPreservingIncomplete 保留该行）。
            dirtySheetsRef.current.delete(sheet.id)
            terminalErrorSheetsRef.current.delete(sheet.id)
            markSheetUnsaved(sheet.id)
            setSheetSaveOutcome(sheet.id, null)
            return
          }
          clearSheetDirty(sheet.id)
          setSheetSaveOutcome(sheet.id, 'saved')
        }
        // 项目配置未加载完成: 跳过保存并登记补跑, 避免用空品牌清空服务端现货价
        if (sheet.projectId && !configLoadedRef.current.has(sheet.projectId)) {
          configBlockedSaveRef.current.set(sheet.id, sheet.projectId)
          markDirty()
          return
        }
        const config = configOf(sheet.projectId)
        const serverId = serverIdRef.current.get(sheet.id)
        const fail = (error: unknown, fallback: string) => {
          // 写失败后仍保留本地编辑并置脏: 纳入未保存判定, 聚焦时可重试且不被刷新覆盖
          markDirty()
          // 422（如「报单规格和数量已锁定」等终态业务校验拒绝）不应在 30s 轮询与聚焦时无限重放；
          // 明确呈现报错，待用户解锁/重新编辑或手动点击重试后再恢复保存。
          if (readRequestError(error).status === 422) {
            terminalErrorSheetsRef.current.add(sheet.id)
          }
          setSheetSaveOutcome(sheet.id, 'error')
          // 同一单据保存失败会被刷新反复重试: 用固定 key 覆盖旧提示, 避免叠加多条 error。
          message.error({
            content:
              error instanceof Error
                ? `${fallback}：${error.message}`
                : fallback,
            key: `sheet-save-fail:${sheet.id}`,
          })
        }

        if (!serverId) {
          const created = buildPayload(sheet, config)
          if (!created) {
            if (isMissingBrandsForCreate(sheet, config)) {
              markSheetUnsaved(sheet.id)
              message.warning({
                content: i18next.t('priceCompareStore.noBrandsCannotSave'),
                key: `sheet-no-brands:${sheet.id}`,
              })
            }
            return
          }
          try {
            const saved = await createQuoteSheet(created)
            bindSheetServerId(sheet.id, saved.id)
            applySheetSaveMeta(sheet.id, saved.version, saved.updatedAt, {
              ...(saved.lockedFreight !== undefined
                ? { lockedFreight: saved.lockedFreight }
                : {}),
              ...(saved.brands?.length
                ? {
                    brands: saved.brands.map((brand) => ({
                      name: brand.brandName,
                      freight: brand.freight,
                    })),
                  }
                : {}),
            })
            // 先对齐行 id, 再基于对齐后的行重建基线(否则基线仍按本地 id 记账)
            const aligned = alignRowIds(sheet.id, saved.items ?? []) ?? sheet
            baselineRef.current.set(
              sheet.id,
              buildBaseline({
                ...aligned,
                version: saved.version ?? aligned.version,
              }),
            )
            broadcastSaved()
            finalizeSaveState()
            // create 只拿到 serverId 就返回, 不会触发依赖 serverIdRef 的切换 effect;
            // 若该单据仍是当前激活批次, 显式补一次签出, 避免新批次无编辑锁。
            // 已离开比价路由时不签出(否则会在后台续约占锁); 返回时由切换 effect 补签。
            if (
              routeActiveRef.current &&
              stateRef.current.activeId === sheet.id
            ) {
              // 记录已签出的 serverId, 避免 activeId 重映射到 serverId 后再重复释放/签出
              lockedActiveRef.current = saved.id
              void acquireEditLockRef.current(sheet.id)
            }
          } catch (error) {
            fail(error, i18next.t('priceCompareStore.saveSheetFailed'))
          }
          return
        }

        let version = sheet.version
        const baseline =
          baselineRef.current.get(sheet.id) ?? buildBaseline(sheet)
        const nextHeaderSignature = headerSignature(sheet)
        const headerChanged = nextHeaderSignature !== baseline.header
        // 若在途期间经历过「解锁→改行→再上锁」，即使当前与基线同为 locked=true，
        // 也必须先下发解锁 header、保存行变更后再重新上锁，防止 422。
        const needsUnlockCycle =
          needsUnlockCycleRef.current.has(sheet.id) &&
          baseline.specQuantityLocked &&
          Boolean(sheet.specQuantityLocked)
        // 同一次防抖保存中若正在上锁（false → true），必须先把待保存的行删/改/增/重排落库，
        // 最后再发 header 上锁；若正在解锁（true → false），则先发 header 解锁再落行改动。
        const deferHeaderUntilAfterItems =
          needsUnlockCycle ||
          (headerChanged &&
            !baseline.specQuantityLocked &&
            Boolean(sheet.specQuantityLocked))

        const saveHeader = async (
          overrideSpecLocked?: boolean,
        ): Promise<boolean> => {
          const targetSpecLocked =
            overrideSpecLocked ?? Boolean(sheet.specQuantityLocked)
          const headerPayload =
            overrideSpecLocked === undefined
              ? buildHeaderPayload(sheet)
              : {
                  ...buildHeaderPayload(sheet),
                  specQuantityLocked: overrideSpecLocked,
                }
          try {
            const saved = await updateQuoteSheetHeader(
              serverId,
              headerPayload,
              version,
            )
            version = saved.version ?? version
            applySheetSaveMeta(sheet.id, version, saved.updatedAt, {
              ...(saved.lockedFreight !== undefined
                ? { lockedFreight: saved.lockedFreight }
                : {}),
              ...(saved.brands?.length
                ? {
                    brands: saved.brands.map((brand) => ({
                      name: brand.brandName,
                      freight: brand.freight,
                    })),
                  }
                : {}),
            })
            if (overrideSpecLocked === undefined) {
              baseline.header = nextHeaderSignature
            }
            baseline.specQuantityLocked = targetSpecLocked
            if (!targetSpecLocked) {
              needsUnlockCycleRef.current.delete(sheet.id)
            }
            return true
          } catch (error) {
            if (isVersionConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleConflict('sheet', sheetId)
              return false
            }
            if (isLockConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleLockConflictRef.current(sheetId)
              return false
            }
            fail(error, i18next.t('priceCompareStore.saveSheetHeaderFailed'))
            return false
          }
        }

        if (needsUnlockCycle) {
          if (!(await saveHeader(false))) return
        } else if (headerChanged && !deferHeaderUntilAfterItems) {
          if (!(await saveHeader())) return
        }

        const currentRowIds = new Set(sheet.rows.map((row) => row.id))
        for (const itemId of [...baseline.items.keys()]) {
          if (currentRowIds.has(itemId)) continue
          try {
            const deleted = await deleteQuoteSheetItem(
              serverId,
              itemId,
              version,
            )
            version = deleted.version ?? version
            baseline.items.delete(itemId)
            applySheetSaveMeta(sheet.id, version)
          } catch (error) {
            if (isVersionConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleConflict('item', sheetId, itemId)
              return
            }
            if (isLockConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleLockConflictRef.current(sheetId)
              return
            }
            fail(error, i18next.t('priceCompareStore.deleteItemFailed'))
            return
          }
        }

        for (const row of sheet.rows) {
          const payload = buildItemPayload(sheet, row, config.brands)
          if (!payload) {
            // 未选商品的空行无法持久化: 置脏保留本地行, 刷新不得静默丢弃
            markDirty()
            continue
          }
          const signature = itemSignature(row, sheet.inputs)
          const known = baseline.items.has(row.id)
          if (known && baseline.items.get(row.id) === signature) continue
          try {
            if (known) {
              const saved = await updateQuoteSheetItem(
                serverId,
                row.id,
                payload,
                version,
              )
              version = saved.version ?? version
              baseline.items.set(row.id, signature)
            } else {
              const created = await addQuoteSheetItem(
                serverId,
                payload,
                version,
              )
              version = created.version ?? version
              const createdItem = created.item
              if (createdItem) {
                const remappedRow = { ...row, id: createdItem.id }
                const remappedInputs = remapInputKeys(
                  sheet.inputs,
                  row.id,
                  createdItem.id,
                )
                remapItemId(sheetId, row.id, createdItem.id)
                baseline.items.set(
                  createdItem.id,
                  itemSignature(remappedRow, remappedInputs),
                )
              }
            }
            applySheetSaveMeta(sheet.id, version)
          } catch (error) {
            if (isVersionConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleConflict('item', sheetId, row.id)
              return
            }
            if (isLockConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleLockConflictRef.current(sheetId)
              return
            }
            fail(error, i18next.t('priceCompareStore.saveItemFailed'))
            return
          }
        }
        // 行顺序需要单独提交: 行级保存不带位置, 拖动换位不会改变任何行内容
        const currentSheet =
          stateRef.current.sheets.find((item) => item.id === sheetId) ?? sheet
        const nextOrder = orderSignature(currentSheet)
        if (nextOrder && nextOrder !== baseline.order) {
          const orderIds = currentSheet.rows
            .filter(isPersistableRow)
            .map((row) => row.id)
          if (!orderIds.every(isServerId)) {
            // 理论上不可达(行级循环已回填服务端行 id): 保守置脏并提示, 绝不假装已保存
            fail(
              new Error(i18next.t('priceCompareStore.reorderItemsPending')),
              i18next.t('priceCompareStore.reorderItemsFailed'),
            )
            return
          }
          try {
            const reordered = await reorderQuoteSheetItems(
              serverId,
              orderIds,
              version,
            )
            version = reordered.version ?? version
            applySheetSaveMeta(sheet.id, version, reordered.updatedAt)
            baseline.order = nextOrder
          } catch (error) {
            if (isVersionConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleConflict('sheet', sheetId)
              return
            }
            if (isLockConflict(error)) {
              setSheetSaveOutcome(sheetId, 'conflict')
              handleLockConflictRef.current(sheetId)
              return
            }
            fail(error, i18next.t('priceCompareStore.reorderItemsFailed'))
            return
          }
        }

        if (deferHeaderUntilAfterItems) {
          if (!(await saveHeader())) return
        }

        broadcastSaved()
        finalizeSaveState()
      })
    },
    [
      alignRowIds,
      applySheetSaveMeta,
      bindSheetServerId,
      broadcastSaved,
      clearSheetDirty,
      configOf,
      handleConflict,
      markSheetDirty,
      markSheetUnsaved,
      remapItemId,
      runSerialized,
      setSheetSaveOutcome,
    ],
  )

  const scheduleSaveSheet = useCallback(
    (sheetId: string) => {
      // 用户产生新编辑意图：清除之前的终态 422 阻止标记，重新进入自动保存。
      terminalErrorSheetsRef.current.delete(sheetId)
      // 编辑即登记"未保存": 防抖窗口内的编辑也必须被指示器与关闭确认看到。
      // 无服务端 id 且尚不可持久化的单据(新建空批次)不登记, 否则会长期显示未保存。
      const sheet = stateRef.current.sheets.find((item) => item.id === sheetId)
      if (
        sheet &&
        (serverIdRef.current.has(sheetId) ||
          isPersistable(sheet, configOf(sheet.projectId)) ||
          isMissingBrandsForCreate(sheet, configOf(sheet.projectId)))
      ) {
        markSheetUnsaved(sheetId)
      }
      const existing = sheetTimersRef.current.get(sheetId)
      if (existing) window.clearTimeout(existing)
      const timer = window.setTimeout(() => {
        sheetTimersRef.current.delete(sheetId)
        void saveSheetNow(sheetId)
      }, SAVE_DEBOUNCE_MS)
      sheetTimersRef.current.set(sheetId, timer)
    },
    [configOf, markSheetUnsaved, saveSheetNow],
  )

  useEffect(() => {
    scheduleSaveSheetRef.current = scheduleSaveSheet
  }, [scheduleSaveSheet])

  const saveConfigNow = useCallback(
    async (projectId: string) => {
      if (!projectId) return
      await runSerialized(`config:${projectId}`, async () => {
        const config = stateRef.current.configs[projectId]
        if (!config) return
        try {
          const saved = await saveQuoteProjectConfig(
            projectId,
            buildConfigPayload(config),
            config.version,
          )
          applyConfigVersion(projectId, saved.version)
          broadcastSaved()
        } catch (error) {
          if (isConflictError(error)) {
            handleConflict('config', projectId)
            return
          }
          message.error(
            error instanceof Error
              ? `${i18next.t('priceCompareStore.saveConfigFailed')}：${error.message}`
              : i18next.t('priceCompareStore.saveConfigFailed'),
          )
        }
      })
    },
    [applyConfigVersion, broadcastSaved, handleConflict, runSerialized],
  )

  const scheduleSaveConfig = useCallback(
    (projectId: string) => {
      if (!projectId) return
      const existing = configTimersRef.current.get(projectId)
      if (existing !== undefined) window.clearTimeout(existing)
      const timer = window.setTimeout(() => {
        configTimersRef.current.delete(projectId)
        void saveConfigNow(projectId)
      }, SAVE_DEBOUNCE_MS)
      configTimersRef.current.set(projectId, timer)
    },
    [saveConfigNow],
  )

  /** 供卸载/隐藏时调用最新保存函数, 避免依赖变量带来的闭包失效。 */
  const saveSheetNowRef = useRef(saveSheetNow)
  const saveConfigNowRef = useRef(saveConfigNow)
  useEffect(() => {
    saveSheetNowRef.current = saveSheetNow
    saveConfigNowRef.current = saveConfigNow
  }, [saveSheetNow, saveConfigNow])

  /**
   * 清空防抖 timer 并补跑最后一次保存(卸载/页面隐藏时避免丢失编辑)。
   * 循环排空在途与 pending 补跑链，确保全部写请求结束后才 resolve（供释放编辑锁前等待落库）。
   */
  const flushPendingSaves = useCallback(async (): Promise<void> => {
    while (true) {
      const sheetIds = [...sheetTimersRef.current.keys()]
      for (const sheetId of sheetIds) {
        const timer = sheetTimersRef.current.get(sheetId)
        if (timer !== undefined) window.clearTimeout(timer)
        sheetTimersRef.current.delete(sheetId)
      }
      const tasks: Promise<unknown>[] = sheetIds.map((sheetId) =>
        saveSheetNowRef.current(sheetId),
      )
      const configProjectIds = [...configTimersRef.current.keys()]
      for (const projectId of configProjectIds) {
        const timer = configTimersRef.current.get(projectId)
        if (timer !== undefined) window.clearTimeout(timer)
        configTimersRef.current.delete(projectId)
        tasks.push(saveConfigNowRef.current(projectId))
      }
      for (const inflight of inflightPromisesRef.current.values()) {
        tasks.push(inflight)
      }
      if (tasks.length === 0) break
      await Promise.allSettled(tasks)
      if (
        sheetTimersRef.current.size === 0 &&
        configTimersRef.current.size === 0 &&
        inflightPromisesRef.current.size === 0 &&
        pendingRef.current.size === 0
      ) {
        break
      }
    }
  }, [])

  /**
   * 拉取服务端单据覆盖本地。
   * <p>返回 `applied` 已应用; `skipped` 因瞬时状态(防抖计时器/请求在途)或保存失败
   * (错误已另行提示)跳过; `stuck` 因"配置未加载被跳过"这类**无独立报错**的持久阻塞跳过,
   * 需补一次提示让用户知道刷新被挡住。</p>
   */
  const refreshSheets = useCallback(async (): Promise<
    'applied' | 'skipped' | 'stuck'
  > => {
    // 瞬时未保存: 防抖计时器或保存请求在途, 很快会自动落库, 不据此提示。
    const hasTransientPendingSave = () =>
      sheetTimersRef.current.size > 0 ||
      [...inflightRef.current, ...pendingRef.current].some((key) =>
        key.startsWith('sheet:'),
      )
    // 配置未加载被跳过时 saveSheetNow 静默返回, 用户看不到任何报错, 需在此补提示。
    const hasStuckPendingSave = () => configBlockedSaveRef.current.size > 0
    // 保存失败的脏单据已由 error toast 告知, 刷新只需跳过, 不再叠加"服务器有更新"。
    const hasPendingSheetSave = () =>
      hasTransientPendingSave() ||
      hasStuckPendingSave() ||
      dirtySheetsRef.current.size > 0
    const pendingStatus = (): 'skipped' | 'stuck' =>
      hasStuckPendingSave() ? 'stuck' : 'skipped'
    if (hasPendingSheetSave()) {
      return pendingStatus()
    }
    if (activeConflictRef.current || conflictQueueRef.current.length > 0) {
      return 'skipped'
    }
    const revision = dataRevisionRef.current
    const records = await fetchQuoteSheets()
    // await 期间出现新编辑或新保存/冲突: 放弃本次刷新, 避免覆盖本地改动
    if (dataRevisionRef.current !== revision) return 'skipped'
    if (hasPendingSheetSave()) {
      return pendingStatus()
    }
    if (activeConflictRef.current || conflictQueueRef.current.length > 0) {
      return 'skipped'
    }
    if (!records.length) return 'applied'
    const serverSheets = records.map(toPriceSheet)
    const serverIds = new Set(serverSheets.map((sheet) => sheet.id))
    // 保留已有"本地 id -> 服务端 id"映射(含服务端列表暂未反映的新建单据),
    // 再为服务端单据补恒等映射。避免本地新建单据丢失映射后被再次 create。
    const nextServerMap = new Map(serverIdRef.current)
    for (const sheet of serverSheets) {
      if (!nextServerMap.has(sheet.id)) nextServerMap.set(sheet.id, sheet.id)
    }
    serverIdRef.current = nextServerMap
    for (const sheet of serverSheets) {
      baselineRef.current.set(sheet.id, buildBaseline(sheet))
    }
    const current = stateRef.current
    const localById = new Map(current.sheets.map((sheet) => [sheet.id, sheet]))
    // 本地 id 可能尚未与服务端对齐(新建单据): 用 serverId 映射反查本地单据对象
    const localByServerId = new Map<string, PriceSheet>()
    for (const sheet of current.sheets) {
      const serverId = serverIdRef.current.get(sheet.id) ?? sheet.id
      if (!localByServerId.has(serverId)) localByServerId.set(serverId, sheet)
    }
    // 待保存编辑的本地内容与服务端不同: 保留本地, 避免静默回滚 (基线仍按服务端保存)
    const mergedServerSheets = serverSheets.map((serverSheet) => {
      const local = localById.get(serverSheet.id)
      if (
        local &&
        dirtySheetsRef.current.has(serverSheet.id) &&
        sheetContentFingerprint(local) !== sheetContentFingerprint(serverSheet)
      ) {
        return local
      }
      // 未选商品的空行不落库: 用服务端内容覆盖时保留本地未完成商品行及其本地位次
      const localCounterpart = local ?? localByServerId.get(serverSheet.id)
      if (
        localCounterpart?.rows.some(
          (row) => !isSeparatorRow(row) && !isCompleteRow(row),
        )
      ) {
        return {
          ...serverSheet,
          rows: mergeRowsPreservingIncomplete(
            localCounterpart.rows,
            serverSheet.rows,
          ),
        }
      }
      return serverSheet
    })
    const localOnly = current.sheets.filter((sheet) => {
      const serverId = serverIdRef.current.get(sheet.id)
      return !serverId || !serverIds.has(serverId)
    })
    const next = [...mergedServerSheets, ...localOnly]
    if (!next.length) return 'applied'
    // 本地 id 可能已被服务端 id 取代: 反查映射后再判断存在性, 避免列表重建时 activeId 回跳
    const activeServerId =
      serverIdRef.current.get(current.activeId) ?? current.activeId
    mutate((snapshot) => ({
      ...snapshot,
      sheets: next,
      activeId: next.some((sheet) => sheet.id === activeServerId)
        ? activeServerId
        : next[0].id,
    }))
    return 'applied'
  }, [mutate])

  /** 拉取服务端项目配置覆盖本地; 有未保存改动或未决冲突时跳过(返回 false)。 */
  const refreshConfig = useCallback(
    async (projectId: string): Promise<boolean> => {
      if (!projectId) return true
      const hasPendingConfig = () =>
        configTimersRef.current.has(projectId) ||
        inflightRef.current.has(`config:${projectId}`) ||
        pendingRef.current.has(`config:${projectId}`) ||
        inflightRef.current.has(`config-hrb400e:${projectId}`) ||
        pendingRef.current.has(`config-hrb400e:${projectId}`)
      if (activeConflictRef.current || conflictQueueRef.current.length > 0) {
        return false
      }
      if (hasPendingConfig()) {
        return false
      }
      const revision = dataRevisionRef.current
      const record = await fetchQuoteProjectConfig(projectId)
      if (dataRevisionRef.current !== revision) return false
      if (activeConflictRef.current || conflictQueueRef.current.length > 0) {
        return false
      }
      if (hasPendingConfig()) {
        return false
      }
      const fresh = buildConfigFromRecord(record)
      mutate((current) => ({
        ...current,
        configs: { ...current.configs, [projectId]: fresh },
      }))
      configLoadedRef.current.add(projectId)
      flushBlockedSaves(projectId)
      return true
    },
    [flushBlockedSaves, mutate],
  )

  /**
   * 聚焦/轮询/跨标签共用的刷新入口。
   * <p>仅在"持久未保存(保存失败/配置未加载)挡住刷新"时提示一次(同一阻塞不重复弹);
   * 瞬时未保存(防抖/请求在途)与冲突态静默跳过, 避免误报"服务器有更新"。</p>
   */
  const refreshFromServer = useCallback(async () => {
    if (!token || !hydratedRef.current) return
    try {
      // 重试此前保存失败/被跳过的单据, 避免本地编辑一直停留在未落库状态；
      // 422 终态业务拒绝（如规格数量已锁定）跳过自动轮询重试，防止每 30s 无限重放。
      for (const sheetId of [...dirtySheetsRef.current]) {
        if (terminalErrorSheetsRef.current.has(sheetId)) continue
        if (stateRef.current.sheets.some((sheet) => sheet.id === sheetId)) {
          scheduleSaveSheetRef.current(sheetId)
        } else {
          clearSheetDirty(sheetId)
        }
      }
      // 先就绪项目配置: 配置加载完成会补跑此前被跳过的保存, 再刷新单据列表,
      // 确保"配置未加载时被跳过的编辑"不会被静默覆盖
      const projectId =
        stateRef.current.sheets.find(
          (sheet) => sheet.id === stateRef.current.activeId,
        )?.projectId ?? ''
      if (projectId) await refreshConfig(projectId)
      const sheetsStatus = await refreshSheets()
      if (sheetsStatus === 'applied') {
        stuckNoticeShownRef.current = false
      } else if (sheetsStatus === 'stuck' && !stuckNoticeShownRef.current) {
        // 配置未加载会一直挡住刷新且无其它报错: 同一阻塞只提示一次。
        stuckNoticeShownRef.current = true
        message.info({ content: STALE_NOTICE_TEXT, key: STALE_NOTICE_KEY })
      }
    } catch (error) {
      logger.error('刷新比价数据失败', error)
    }
  }, [clearSheetDirty, refreshConfig, refreshSheets, token])

  // 聚焦与每 30s 轮询: 无未保存改动时静默刷新, 否则轻提示避免覆盖本地编辑
  useEffect(() => {
    const onFocus = () => {
      void refreshFromServer()
    }
    window.addEventListener('focus', onFocus)
    const timer = window.setInterval(() => {
      void refreshFromServer()
    }, REFRESH_INTERVAL_MS)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.clearInterval(timer)
    }
  }, [refreshFromServer])

  // 跨标签同步: 本标签保存成功后广播, 其他标签收到后按同一规则刷新
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return
    let channel: BroadcastChannel
    try {
      channel = new window.BroadcastChannel(SYNC_CHANNEL)
    } catch {
      return
    }
    syncChannelRef.current = channel
    channel.onmessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === 'saved') {
        void refreshFromServer()
      }
    }
    return () => {
      channel.onmessage = null
      channel.close()
      syncChannelRef.current = null
    }
  }, [refreshFromServer])

  // 初次加载: 拉取全部单据(服务端为唯一数据源)
  useEffect(() => {
    if (hydratedRef.current) return
    // 未登录: loading 初值已为 false, 直接返回, 不做同步 setState
    if (!token) return
    hydratedRef.current = true
    const controller = new AbortController()
    fetchQuoteSheets(controller.signal)
      .then((records) => {
        setSheetsLoaded(true)
        if (!records.length) return
        const sheets = records.map(toPriceSheet)
        for (const sheet of sheets) {
          serverIdRef.current.set(sheet.id, sheet.id)
          baselineRef.current.set(sheet.id, buildBaseline(sheet))
        }
        const initialActiveId =
          resolveInitialActiveSheetId(
            sheets,
            readLastPriceCompareSelection(),
          ) ?? sheets[0].id
        commit({
          sheets,
          activeId: initialActiveId,
          configs: stateRef.current.configs,
        })
        // 初次加载不是用户编辑: 清掉历史, 避免第一次撤销把整表撤没
        resetHistory()
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          logger.error('加载比价单失败', error)
          message.error(i18next.t('priceCompareStore.loadSheetsFailed'))
        }
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [token, commit, resetHistory])

  const clearHeldLockTimer = useCallback(() => {
    const held = heldLockRef.current
    if (held) {
      window.clearInterval(held.timer)
      heldLockRef.current = null
    }
  }, [])

  /**
   * 同一 serverId 的锁网络操作串行执行。链空闲时同步发起(保持调用时序),
   * 链繁忙时排到当前链尾之后, 保证释放一定发生在同 serverId 的后续签出之前。
   */
  const runLockOp = useCallback(
    <T>(serverId: string, op: () => Promise<T>): Promise<T> => {
      const previous = lockOpQueueRef.current.get(serverId)
      const start = () => op()
      const next = previous ? previous.then(start, start) : start()
      const tail = next.then(
        () => {
          if (lockOpQueueRef.current.get(serverId) === tail) {
            lockOpQueueRef.current.delete(serverId)
          }
        },
        () => {
          if (lockOpQueueRef.current.get(serverId) === tail) {
            lockOpQueueRef.current.delete(serverId)
          }
        },
      )
      lockOpQueueRef.current.set(serverId, tail)
      return next
    },
    [],
  )

  const applyLockState = useCallback(
    (sheetId: string, lock: { mine: boolean; ownerName?: string } | null) => {
      setEditLock(
        lock
          ? {
              sheetId,
              locked: true,
              mine: lock.mine,
              ...(lock.ownerName ? { ownerName: lock.ownerName } : {}),
            }
          : null,
      )
    },
    [],
  )

  /** 保存遇到他人签出锁冲突: 刷新锁状态并提示(区别于版本冲突弹窗)。 */
  const handleLockConflict = useCallback(
    (sheetId: string) => {
      const serverId = serverIdRef.current.get(sheetId)
      void (async () => {
        if (serverId) {
          try {
            const lock = await fetchQuoteSheetEditLock(serverId)
            // 统一按 serverId 记账, 与 acquire/release/activeLock 口径一致
            applyLockState(
              serverId,
              lock.locked
                ? {
                    mine: lock.mine,
                    ...(lock.ownerName ? { ownerName: lock.ownerName } : {}),
                  }
                : null,
            )
          } catch {
            // 锁状态刷新失败不影响提示
          }
        }
        // 记录冲突批次: 本地改动已被标脏, 会挡住后续刷新; 需要给用户明确的出口。
        setLockConflictServerId(serverId ?? sheetId)
        // 同一单据反复触发锁冲突只保留一条提示, 避免叠加。
        message.warning({
          content: LOCK_CONFLICT_TEXT,
          key: `sheet-lock-conflict:${serverId ?? sheetId}`,
        })
      })()
    },
    [applyLockState],
  )

  useEffect(() => {
    handleLockConflictRef.current = handleLockConflict
  }, [handleLockConflict])

  const releaseEditLock = useCallback(
    async (id?: string) => {
      const requested =
        id ?? heldLockRef.current?.sheetId ?? stateRef.current.activeId
      // 键统一用映射后的 serverId(heldLockRef 本身也存 serverId)
      const resolved = serverIdRef.current.get(requested)
      const serverId =
        resolved ??
        (heldLockRef.current?.sheetId === requested ? requested : undefined)
      if (serverId) {
        // 自增代次: 使该单据飞行中的签出请求失效, 不再回写状态或建立续约定时器
        lockRequestGenRef.current.set(
          serverId,
          (lockRequestGenRef.current.get(serverId) ?? 0) + 1,
        )
      }
      if (heldLockRef.current?.sheetId === serverId) clearHeldLockTimer()
      setEditLock((current) =>
        current && current.sheetId === serverId ? null : current,
      )
      if (!serverId) return
      try {
        // 与签出串行: 保证释放发生在同 serverId 的后续签出之前;
        // 任务内先补跑并等待收尾保存落库, 避免无锁保存被服务端拒绝而丢编辑。
        await runLockOp(serverId, async () => {
          await flushPendingSaves()
          await releaseQuoteSheetEditLock(serverId)
        })
      } catch (error) {
        if (!isConflictError(error)) logger.error('释放编辑锁失败', error)
      }
    },
    [clearHeldLockTimer, flushPendingSaves, runLockOp],
  )

  const acquireEditLock = useCallback(
    async (id?: string, options?: { force?: boolean }): Promise<boolean> => {
      const target = id ?? stateRef.current.activeId
      const serverId = serverIdRef.current.get(target)
      // 尚未落库或锁接口失败: 降级为可编辑, 不阻断
      if (!serverId) return true
      // 锁状态与代次统一按 serverId 记账, 避免本地 id 重映射后错配
      const generation = (lockRequestGenRef.current.get(serverId) ?? 0) + 1
      lockRequestGenRef.current.set(serverId, generation)
      /** 请求期间已卸载/已切走/已释放: 响应过期, 丢弃结果。 */
      const isStale = () =>
        disposedRef.current ||
        lockRequestGenRef.current.get(serverId) !== generation
      try {
        // 与释放串行, 避免同一 serverId 的 DELETE 与 POST 交错
        const lock = await runLockOp(serverId, () =>
          acquireQuoteSheetEditLock(serverId, options),
        )
        if (isStale()) {
          // 迟到的签出响应:
          // - 若代次已变化(释放或新一轮签出): 不能归还, 否则会误删新一轮刚签出的锁;
          //   释放自身会发 DELETE, 新签出会持有该锁, 均无需此处兜底。
          // - 若仅因组件卸载: 没有其他操作会释放刚取得的锁, 必须归还, 否则锁泄漏到 TTL。
          const generationChanged =
            lockRequestGenRef.current.get(serverId) !== generation
          if (disposedRef.current && !generationChanged) {
            void runLockOp(serverId, () =>
              releaseQuoteSheetEditLock(serverId),
            ).catch(() => {})
          }
          return false
        }
        applyLockState(serverId, {
          mine: lock.mine,
          ...(lock.ownerName ? { ownerName: lock.ownerName } : {}),
        })
        clearHeldLockTimer()
        const timer = window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            void acquireEditLockRef.current(target)
          }
        }, EDIT_LOCK_RENEW_MS)
        heldLockRef.current = { sheetId: serverId, timer }
        return lock.mine
      } catch (error) {
        if (isStale()) return false
        if (isConflictError(error)) {
          let ownerName: string | undefined
          try {
            const current = await fetchQuoteSheetEditLock(serverId)
            ownerName = current.ownerName
          } catch {
            ownerName = undefined
          }
          if (isStale()) return false
          // 已失去/未取得该锁: 停止其续约, 避免继续对同一批次发起无效续约。
          if (heldLockRef.current?.sheetId === serverId) clearHeldLockTimer()
          applyLockState(serverId, {
            mine: false,
            ...(ownerName ? { ownerName } : {}),
          })
          return false
        }
        if (heldLockRef.current?.sheetId === serverId) clearHeldLockTimer()
        setEditLock((current) =>
          current && current.sheetId === serverId ? null : current,
        )
        return true
      }
    },
    [applyLockState, clearHeldLockTimer, runLockOp],
  )

  useEffect(() => {
    acquireEditLockRef.current = acquireEditLock
  }, [acquireEditLock])

  const takeoverEditLock = useCallback((id?: string) => {
    const target = id ?? stateRef.current.activeId
    modal.confirm({
      title: i18next.t('priceCompareStore.takeoverTitle'),
      content: i18next.t('priceCompareStore.takeoverContent'),
      okText: i18next.t('priceCompareStore.takeoverOk'),
      cancelText: i18next.t('common.cancel'),
      onOk: async () => {
        const acquired = await acquireEditLockRef.current(target, {
          force: true,
        })
        if (!acquired)
          message.warning(i18next.t('priceCompareStore.takeoverFailedShort'))
      },
    })
  }, [])

  // 卸载 / React 19 <Activity> 隐藏与恢复生命周期：
  // 声明在签出 effect 之前，确保 <Activity> 恢复显示时先将 disposedRef 复位为 false，
  // 避免后续签出被 isStale() 误判为已卸载而永久瘫痪并立刻 DELETE。
  // 清理阶段同步清空 lockedActiveRef 并复用 releaseEditLock，通过 runLockOp(serverId)
  // 串行执行「收尾保存 → DELETE」，杜绝 <Activity> 隐藏后快速恢复时旧 DELETE 误删新锁。
  useEffect(() => {
    disposedRef.current = false
    return () => {
      disposedRef.current = true
      const held = lockedActiveRef.current ?? heldLockRef.current?.sheetId
      lockedActiveRef.current = null
      if (held) {
        void releaseEditLock(held)
      } else {
        void flushPendingSaves()
      }
    }
  }, [flushPendingSaves, releaseEditLock])

  // 登出前释放编辑锁：在 authStore.signOut 清除 token 与服务端注销之前执行，
  // 避免清除 token 后再发无鉴权 DELETE 撞 401 弹出误导性过期提示。
  useEffect(() => {
    if (typeof registerBeforeLogout !== 'function') return
    return registerBeforeLogout(async () => {
      const held = lockedActiveRef.current ?? heldLockRef.current?.sheetId
      lockedActiveRef.current = null
      if (held) {
        await releaseEditLock(held)
      } else {
        await flushPendingSaves()
      }
    })
  }, [flushPendingSaves, releaseEditLock])

  // 切换批次 / 切换路由 / 空项目预览: 释放上一批次锁并签出新批次(按 serverId 记账)。
  // 离开 /price-compare 或预览尚无批次的空项目时释放并停止续约(保留页面本地状态), 返回时重新签出。
  useEffect(() => {
    if (loading) return
    if (!token) {
      // 令牌已清空：正常登出已由 registerBeforeLogout 提前释放锁；
      // 其余令牌失效场景不再发无鉴权 DELETE（必撞 401），仅停止本地续约并清理锁态。
      const held = lockedActiveRef.current ?? heldLockRef.current?.sheetId
      if (held) {
        const serverId = serverIdRef.current.get(held) ?? held
        lockRequestGenRef.current.set(
          serverId,
          (lockRequestGenRef.current.get(serverId) ?? 0) + 1,
        )
      }
      clearHeldLockTimer()
      lockedActiveRef.current = null
      setEditLock(null)
      return
    }
    if (!hydratedRef.current) return
    const previous = lockedActiveRef.current
    // 离开比价路由或处于空项目预览: 立即入队归还锁(任务内部先等待收尾保存落库), 返回时由下方分支重新签出。
    // 入队必须同步, 否则重新签出可能先于释放到达服务端而误删新锁。
    if (!lockActive) {
      lockedActiveRef.current = null
      if (previous) {
        void releaseEditLock(previous)
      } else {
        void flushPendingSaves()
      }
      return
    }
    const target = state.activeId
    if (!target) {
      // 无激活批次时也要归还原有锁, 避免持有旧锁却无人续约/释放
      if (previous) {
        lockedActiveRef.current = null
        void releaseEditLock(previous)
      }
      return
    }
    const targetServerId = serverIdRef.current.get(target)
    if (targetServerId && previous === targetServerId) return
    // 未落库批次: 清空持有标记, 待 create 成功后由 saveSheetNow 显式签出
    lockedActiveRef.current = targetServerId ?? null
    // 先释放上一批次锁并停止其续约; 即使目标批次尚未落库也要执行, 否则旧锁会泄漏
    if (previous && previous !== targetServerId) void releaseEditLock(previous)
    if (!targetServerId) return
    // 锁结论未知期间先按只读处理: 否则切到"他人已签出"的批次后, 在收到锁响应之前
    // 这段时间 UI 是可编辑的, 用户输入会被接受, 随后 409 把整批卡在脏数据里。
    setLockPendingServerId(targetServerId)
    void acquireEditLock(target).finally(() => {
      setLockPendingServerId((current) =>
        current === targetServerId ? null : current,
      )
    })
  }, [
    state.activeId,
    lockActive,
    token,
    loading,
    acquireEditLock,
    clearHeldLockTimer,
    releaseEditLock,
    flushPendingSaves,
  ])

  // 页面隐藏/恢复与关闭/刷新(pagehide keepalive):
  // - visibilitychange hidden 补跑防抖保存；切回 visible 立即复核当前锁状态；
  // - pagehide 通过 keepalive fetch 主动 DELETE 编辑锁，修复关闭/刷新页面导致的 120s 锁泄漏。
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingSaves()
        return
      }
      if (
        document.visibilityState === 'visible' &&
        routeActiveRef.current &&
        lockedActiveRef.current &&
        stateRef.current.activeId
      ) {
        void acquireEditLockRef.current(stateRef.current.activeId)
      }
    }
    const onPageHide = () => {
      void flushPendingSaves()
      const sheetId = heldLockRef.current?.sheetId ?? lockedActiveRef.current
      if (!sheetId) return
      clearHeldLockTimer()
      lockedActiveRef.current = null
      const authToken = useAuthStore.getState().token || getToken()
      const headers: Record<string, string> = {}
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`
      }
      if (typeof fetch === 'function') {
        try {
          void fetch(
            `${apiBaseUrl}${ENDPOINTS.QUOTE_SHEET_EDIT_LOCK(sheetId)}`,
            {
              method: 'DELETE',
              keepalive: true,
              credentials: 'include',
              headers,
            },
          ).catch(() => {})
        } catch {
          // 页面卸载兜底释放：忽略非标准运行环境限制
        }
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [clearHeldLockTimer, flushPendingSaves])

  const active = useMemo(
    () =>
      state.sheets.find((sheet) => sheet.id === state.activeId) ??
      state.sheets[0],
    [state.sheets, state.activeId],
  )
  const activeProjectId = active?.projectId ?? ''
  const activeServerSheetId = active?.serverId ?? ''

  // 记住当前停留的项目与批次：单页导航切去其他页面再切回（或刷新）时默认回到上一个项目，
  // 不再每次落回服务端第一张单据（如「仓库」）。仅在服务端单据成功加载后写回，避免首帧占位覆盖存档。
  useEffect(() => {
    if (!sheetsLoaded) return
    if (!activeProjectId && !activeServerSheetId) return
    writeLastPriceCompareSelection({
      ...(activeProjectId ? { projectId: activeProjectId } : {}),
      ...(activeServerSheetId ? { sheetId: activeServerSheetId } : {}),
    })
  }, [activeProjectId, activeServerSheetId, sheetsLoaded])
  const { config, configLoaded, activeLock, lockPending, readOnly } =
    deriveActiveViews({
      active,
      activeId: state.activeId,
      configs: state.configs,
      editLock,
      lockPendingServerId,
    })
  /** 撤销/重做可用性来自 historyAvailability 镜像(渲染期不读 historyRef)。 */
  const canUndo = historyAvailability.canUndo
  const canRedo = historyAvailability.canRedo
  const readOnlyRef = useRef(false)
  useEffect(() => {
    readOnlyRef.current = readOnly
  }, [readOnly])

  // 切换项目时按需加载项目配置; 后端无品牌时用单据品牌兜底(保留运费)
  useEffect(() => {
    const projectId = active?.projectId
    if (!token || !projectId) return
    if (state.configs[projectId]) {
      // 配置已在本地(含其他路径写入): 视为已加载, 允许该项目单据保存
      configLoadedRef.current.add(projectId)
      return
    }
    const controller = new AbortController()
    void (async () => {
      try {
        const record = await fetchQuoteProjectConfig(
          projectId,
          controller.signal,
        )
        // 服务端配置加载不是用户编辑: 静默写入, 不进入撤销历史, 也不据此判定本地有改动
        mutate((current) => {
          if (current.configs[projectId]) return current
          return {
            ...current,
            configs: {
              ...current.configs,
              [projectId]: buildConfigFromRecord(record),
            },
          }
        })
        configLoadedRef.current.add(projectId)
        flushBlockedSaves(projectId)
      } catch (error) {
        if (!controller.signal.aborted) {
          logger.error('加载比价配置失败', error)
        }
      }
    })()
    return () => controller.abort()
  }, [active?.projectId, flushBlockedSaves, mutate, state.configs, token])

  const applyHistoryTransition = useCallback(
    (direction: 'undo' | 'redo') => {
      // 只读态(他人签出)禁用撤销/重做, 且不进入历史回滚
      if (readOnlyRef.current) return
      const current = stateRef.current
      const guarded =
        direction === 'undo'
          ? consumeEffectiveUndo(historyRef.current, current)
          : consumeEffectiveRedo(historyRef.current, current)
      if (!guarded) {
        // 遇到全为空操作快照时已全部弹空，同步按钮禁用态，彻底杜绝撤销栈卡死
        syncHistoryDepth(current)
        return
      }
      const target = guarded.snapshot
      dataRevisionRef.current += 1
      stateRef.current = target
      setState(target)
      syncHistoryDepth(target)
      forceRender((version) => version + 1)
      // 仅对实际变化（含已锁单据的 openedTon 回滚）排期保存，绝不回滚已锁单据的规格/吨位
      for (const sheetId of guarded.changedSheetIds) {
        bumpSheetRevision(sheetId)
        scheduleSaveSheet(sheetId)
      }
      for (const projectId of guarded.changedConfigProjectIds) {
        scheduleSaveConfig(projectId)
      }
    },
    [
      bumpSheetRevision,
      scheduleSaveConfig,
      scheduleSaveSheet,
      syncHistoryDepth,
    ],
  )

  const undo = useCallback(
    () => applyHistoryTransition('undo'),
    [applyHistoryTransition],
  )

  const redo = useCallback(
    () => applyHistoryTransition('redo'),
    [applyHistoryTransition],
  )

  const setConfig = (patch: Partial<ProjectConfig>) => {
    const projectId = active?.projectId ?? ''
    if (!projectId) return
    apply((current) => {
      const prev = current.configs[projectId] ?? emptyConfig()
      return {
        ...current,
        configs: { ...current.configs, [projectId]: { ...prev, ...patch } },
      }
    })
    scheduleSaveConfig(projectId)
  }

  /**
   * 切换项目「HRB400E 代取」快捷开关：乐观更新界面，并走独立串行队列调用 PATCH 持久化到项目资料
   * (`md_project.quote_hrb400e_fallback`)；与运费 PUT 分离队列且每次读取最新意图，避免快点被丢弃或冲掉待保存运费。
   */
  const setHrb400eFallback = useCallback(
    async (enabled: boolean) => {
      const activeSheet =
        stateRef.current.sheets.find(
          (sheet) => sheet.id === stateRef.current.activeId,
        ) ?? stateRef.current.sheets[0]
      const projectId = activeSheet?.projectId ?? ''
      if (!projectId) return
      const previous =
        stateRef.current.configs[projectId]?.hrb400eFallback ?? false
      if (previous === enabled) return
      mutate((current) => {
        const prev = current.configs[projectId] ?? emptyConfig()
        return {
          ...current,
          configs: {
            ...current.configs,
            [projectId]: { ...prev, hrb400eFallback: enabled },
          },
        }
      })
      if (!token) return
      const hrbQueueKey = `config-hrb400e:${projectId}`
      await runSerialized(hrbQueueKey, async () => {
        const desired =
          stateRef.current.configs[projectId]?.hrb400eFallback ?? enabled
        try {
          const saved = await updateQuoteProjectHrb400eFallback(
            projectId,
            desired,
          )
          const hasPendingFreight =
            configTimersRef.current.has(projectId) ||
            inflightRef.current.has(`config:${projectId}`) ||
            pendingRef.current.has(`config:${projectId}`)
          const hasQueuedToggle = pendingRef.current.has(hrbQueueKey)
          mutate((current) => {
            const prev = current.configs[projectId] ?? emptyConfig()
            const fromServer = buildConfigFromRecord(saved)
            const nextConfig: ProjectConfig = {
              ...fromServer,
              ...(hasPendingFreight
                ? { brands: prev.brands, remark: prev.remark }
                : {}),
              ...(hasQueuedToggle
                ? { hrb400eFallback: prev.hrb400eFallback }
                : {}),
            }
            return {
              ...current,
              configs: {
                ...current.configs,
                [projectId]: nextConfig,
              },
            }
          })
          broadcastSaved()
        } catch (error) {
          mutate((current) => {
            const prev = current.configs[projectId] ?? emptyConfig()
            // 仅当状态仍停留在本次失败的目标值时才回滚，避免覆盖随后产生的新点击意图
            if (prev.hrb400eFallback !== desired) return current
            return {
              ...current,
              configs: {
                ...current.configs,
                [projectId]: { ...prev, hrb400eFallback: !desired },
              },
            }
          })
          message.error(
            error instanceof Error
              ? `${i18next.t('priceCompareStore.saveConfigFailed')}：${error.message}`
              : i18next.t('priceCompareStore.saveConfigFailed'),
          )
        }
      })
    },
    [broadcastSaved, mutate, runSerialized, token],
  )

  const setBrands = (value: Brand[] | ((current: Brand[]) => Brand[])) => {
    const projectId = active?.projectId ?? ''
    if (!projectId) return
    apply((current) => {
      const prev = current.configs[projectId] ?? emptyConfig()
      const brands = typeof value === 'function' ? value(prev.brands) : value
      return {
        ...current,
        configs: { ...current.configs, [projectId]: { ...prev, brands } },
      }
    })
    scheduleSaveConfig(projectId)
  }

  const updateActiveRows = (updater: (rows: PriceRow[]) => PriceRow[]) => {
    const activeId = stateRef.current.activeId
    if (readOnlyRef.current) return
    let changed = false
    apply((current) => {
      const target = current.sheets.find((sheet) => sheet.id === activeId)
      if (!target) return current
      const nextRows = updater(target.rows)
      if (nextRows === target.rows) return current
      changed = true
      return {
        ...current,
        sheets: current.sheets.map((sheet) =>
          sheet.id === activeId ? { ...sheet, rows: nextRows } : sheet,
        ),
      }
    })
    if (!changed) return
    bumpSheetRevision(activeId)
    scheduleSaveSheet(activeId)
  }

  /**
   * 实时协作 ton/remark 写回通道：绕过结构只读锁 `readOnlyRef`，
   * 让非持锁者在协作模式下也能实时收发吨位与备注更新；同时同步基线行签名且不触发 REST 保存/本地撤销栈。
   */
  const applyCollabRows = useCallback(
    (sheetId: string, updater: (rows: PriceRow[]) => PriceRow[]) => {
      mutate((current) => {
        let changed = false
        const sheets = current.sheets.map((sheet) => {
          if (sheet.id !== sheetId && sheet.serverId !== sheetId) return sheet
          const nextRows = updater(sheet.rows)
          if (nextRows === sheet.rows) return sheet
          changed = true
          const updatedSheet = { ...sheet, rows: nextRows }
          const baseline = baselineRef.current.get(sheet.id)
          if (baseline) {
            for (const row of nextRows) {
              if (baseline.items.has(row.id)) {
                baseline.items.set(
                  row.id,
                  itemSignature(row, updatedSheet.inputs),
                )
              }
            }
          }
          return updatedSheet
        })
        return changed ? { ...current, sheets } : current
      })
    },
    [mutate],
  )

  /**
   * 实时协作 `meta.version` 单调回填通道：
   * 边车把 ton/openedTon/remark 物化到 Postgres 后递增单据版本并广播到 Y.Doc，
   * 前端必须同步最新版本，避免随后的结构性 REST 写入携带过期 `X-Resource-Version` 撞 412。
   */
  const syncCollabVersion = useCallback(
    (sheetId: string, version: string) => {
      const nextNum = Number(version)
      if (!version || !Number.isFinite(nextNum)) return
      mutate((current) => {
        let changed = false
        const sheets = current.sheets.map((sheet) => {
          if (sheet.id !== sheetId && sheet.serverId !== sheetId) return sheet
          const currentNum = Number(sheet.version)
          if (Number.isFinite(currentNum) && nextNum <= currentNum) return sheet
          changed = true
          return { ...sheet, version }
        })
        return changed ? { ...current, sheets } : current
      })
    },
    [mutate],
  )

  const setActiveId = (id: string) => {
    const next = { ...stateRef.current, activeId: id }
    stateRef.current = next
    setState(next)
    syncHistoryDepth(next)
  }

  const patchSheet = (
    id: string,
    patch: Partial<PriceSheet>,
    coalesceKey?: string,
  ) => {
    if (readOnlyRef.current && id === stateRef.current.activeId) return
    const patchKeys = Object.keys(patch)
    if (!patchKeys.length) return
    // 仅清理/刷新派生缓存 inputs 不进入撤销历史，也不触发无意义的 REST 保存
    const inputsOnlyPatch = patchKeys.every((key) => key === 'inputs')
    if (inputsOnlyPatch) {
      mutate((current) => ({
        ...current,
        sheets: current.sheets.map((sheet) =>
          sheet.id === id ? { ...sheet, ...patch } : sheet,
        ),
      }))
      return
    }
    // 改项目后原项目的"被跳过保存"已失效: 清理后由新的保存流程按新项目重新登记
    if (patch.projectId !== undefined) configBlockedSaveRef.current.delete(id)
    const prevSheet = stateRef.current.sheets.find((sheet) => sheet.id === id)
    const specLockToggled =
      patch.specQuantityLocked !== undefined &&
      Boolean(patch.specQuantityLocked) !==
        Boolean(prevSheet?.specQuantityLocked)
    if (
      specLockToggled &&
      !patch.specQuantityLocked &&
      baselineRef.current.get(id)?.specQuantityLocked
    ) {
      needsUnlockCycleRef.current.add(id)
    }
    // 规格数量锁切换时乐观快照/清理运费，使界面立即显示冻结运费并在服务端返回后对齐权威值
    let effectivePatch: Partial<PriceSheet> = patch
    if (specLockToggled && prevSheet) {
      if (patch.specQuantityLocked) {
        const liveBrands = configOf(prevSheet.projectId).brands
        effectivePatch = {
          ...patch,
          ...(liveBrands.length
            ? {
                brands: liveBrands.map((brand) => ({
                  name: brand.name,
                  freight: brand.freight,
                })),
              }
            : {}),
          lockedFreight:
            patch.lockedFreight !== undefined
              ? patch.lockedFreight
              : (liveBrands[0]?.freight ?? prevSheet.lockedFreight ?? null),
        }
      } else {
        effectivePatch = {
          ...patch,
          lockedFreight: null,
        }
      }
    }
    const lockOnlyPatch = patchKeys.every(
      (key) =>
        key === 'locked' ||
        key === 'specQuantityLocked' ||
        key === 'lockedFreight',
    )
    const updater = (current: Snapshot): Snapshot => ({
      ...current,
      sheets: current.sheets.map((sheet) =>
        sheet.id === id ? { ...sheet, ...effectivePatch } : sheet,
      ),
    })
    // 纯锁开关不压入撤销栈（锁状态受 protectLockedSheetsInSnapshot 保护，压栈会造出空操作快照）
    if (lockOnlyPatch) {
      mutate(updater)
    } else {
      apply(updater, coalesceKey)
    }
    bumpSheetRevision(id)
    if (specLockToggled) {
      // 规格数量锁定切换立即落库，不参与 800ms 防抖折叠：
      // 避免「解锁→改行→再上锁」被折叠成 headerChanged=false 而触发后端 422。
      terminalErrorSheetsRef.current.delete(id)
      const existingTimer = sheetTimersRef.current.get(id)
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer)
        sheetTimersRef.current.delete(id)
      }
      const nextSheet = stateRef.current.sheets.find((sheet) => sheet.id === id)
      if (
        nextSheet &&
        (serverIdRef.current.has(id) ||
          isPersistable(nextSheet, configOf(nextSheet.projectId)))
      ) {
        markSheetUnsaved(id)
      }
      void saveSheetNow(id)
      return
    }
    scheduleSaveSheet(id)
  }

  const addSheet = (
    projectId: string,
    projectName: string,
    orderDate: string,
    refDate: string,
    refPeriod: string,
    initial?: { rows?: PriceRow[]; remark?: string },
  ) => {
    const count =
      stateRef.current.sheets.filter((sheet) => sheet.projectId === projectId)
        .length + 1
    const baseSheet = makeSheet(
      `批次 ${count}`,
      projectId,
      projectName,
      orderDate || dayjs().format('YYYY-MM-DD'),
      refDate,
      refPeriod,
    )
    const sheet: PriceSheet = {
      ...baseSheet,
      ...(initial?.rows ? { rows: initial.rows } : {}),
      ...(initial?.remark !== undefined ? { remark: initial.remark } : {}),
    }
    apply((current) => ({
      ...current,
      sheets: [...current.sheets, sheet],
      activeId: sheet.id,
    }))
    bumpSheetRevision(sheet.id)
    scheduleSaveSheet(sheet.id)
  }

  const assignProjectToUnassigned = (projectId: string, projectName: string) =>
    apply((current) => {
      if (!projectId || !current.sheets.some((sheet) => !sheet.projectId))
        return current
      for (const sheet of current.sheets) {
        if (!sheet.projectId) bumpSheetRevision(sheet.id)
      }
      return {
        ...current,
        sheets: current.sheets.map((sheet) =>
          sheet.projectId ? sheet : { ...sheet, projectId, projectName },
        ),
      }
    })

  const removeSheet = (id: string) => {
    const serverId = serverIdRef.current.get(id)
    serverIdRef.current.delete(id)
    baselineRef.current.delete(id)
    sheetRevisionRef.current.delete(id)
    // 清理待保存登记: 已删除单据不应再阻塞刷新或触发补跑
    configBlockedSaveRef.current.delete(id)
    if (serverId) configBlockedSaveRef.current.delete(serverId)
    clearSheetDirty(id)
    if (serverId) clearSheetDirty(serverId)
    // 使该单据飞行中的签出请求失效, 并停止其续约定时器, 避免删除后仍续约
    if (serverId) {
      lockRequestGenRef.current.set(
        serverId,
        (lockRequestGenRef.current.get(serverId) ?? 0) + 1,
      )
    }
    // 清理本地 id 的代次键, 避免 Map 随删除无限增长
    lockRequestGenRef.current.delete(id)
    if (heldLockRef.current?.sheetId === serverId) clearHeldLockTimer()
    setEditLock((current) =>
      current && current.sheetId === serverId ? null : current,
    )
    // 清理该单据的防抖保存 timer 与排队项, 避免删除后仍触发保存
    const timer = sheetTimersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      sheetTimersRef.current.delete(id)
    }
    pendingRef.current.delete(`sheet:${id}`)
    pendingTasksRef.current.delete(`sheet:${id}`)
    // 清理指向该单据的冲突弹窗/队列, 避免弹窗指向已删除单据后重新加载 404
    const isSheetConflict = (item: SheetsConflict) =>
      item.kind !== 'config' && item.id === id
    conflictQueueRef.current = conflictQueueRef.current.filter(
      (item) => !isSheetConflict(item),
    )
    if (
      activeConflictRef.current &&
      isSheetConflict(activeConflictRef.current)
    ) {
      conflictModalRef.current?.destroy?.()
      conflictModalRef.current = null
      activeConflictRef.current = null
      setConflict(null)
      const nextConflict = conflictQueueRef.current.shift()
      if (nextConflict) openConflictRef.current(nextConflict)
    }
    // 删除批次会直接向服务端发 DELETE，不可撤回：从历史中剔除该单据并使用 mutate，不压入撤销栈
    pruneSheetFromHistory(historyRef.current, id)
    mutate((current) => {
      const removedIndex = current.sheets.findIndex((sheet) => sheet.id === id)
      const removed = current.sheets[removedIndex]
      const next = current.sheets.filter((sheet) => sheet.id !== id)
      if (!next.length) return current
      if (id !== current.activeId || !removed) {
        return { ...current, sheets: next }
      }
      /*
       * 删除当前批次后必须留在**原项目**：先在同项目内找前一个批次，
       * 没有前一个就取同项目的第一个；只有该项目已经没有任何批次时，
       * 才按原位置落到相邻项目，避免删除后直接跳到第一个项目的批次。
       */
      const sameProject = next.filter(
        (sheet) => sheet.projectId === removed.projectId,
      )
      let nextActiveId =
        next[Math.min(Math.max(removedIndex, 0), next.length - 1)]?.id ??
        next[0]?.id ??
        current.activeId
      if (sameProject.length) {
        const beforeCount = current.sheets
          .slice(0, Math.max(removedIndex, 0))
          .filter((sheet) => sheet.projectId === removed.projectId).length
        nextActiveId =
          sameProject[Math.max(0, beforeCount - 1)]?.id ?? sameProject[0].id
      }
      return { ...current, sheets: next, activeId: nextActiveId }
    })
    if (serverId) {
      void deleteQuoteSheet(serverId).catch((error) => {
        logger.error('删除比价单失败', error)
        message.error(i18next.t('priceCompareStore.deleteSheetFailed'))
      })
    }
  }

  const saveStatus = deriveSaveStatus(
    saveOutcome.get(state.activeId),
    unsavedSheetIds,
    state.activeId,
  )
  /** 本页是否存在任一未落库改动(多批次合并判定)。 */
  const hasUnsavedChanges = unsavedSheetIds.size > 0

  /** 手动重试当前批次的保存(保存失败后无需等待下一次防抖/轮询)。 */
  const retrySave = useCallback(() => {
    const sheetId = stateRef.current.activeId
    if (!sheetId) return
    // 手动重试视为明确新意图：清除终态 422 阻断与失败结论
    terminalErrorSheetsRef.current.delete(sheetId)
    setSheetSaveOutcome(sheetId, null)
    void saveSheetNowRef.current(sheetId)
  }, [setSheetSaveOutcome])

  /**
   * 放弃本地未落库改动并重新加载。
   * 409 后 dirtySheetsRef 会一直挡住 refreshSheets(静默 skipped), 用户既看不到
   * 任何说明也没有出口; 这里清掉脏标记与"配置未加载被跳过"的标记后立刻刷新。
   */
  const discardLocalChangesAndReload = useCallback(
    (sheetId: string) => {
      clearSheetDirty(sheetId)
      setSheetSaveOutcome(sheetId, null)
      configBlockedSaveRef.current.delete(sheetId)
      setLockConflictServerId(null)
      void refreshFromServer()
    },
    [clearSheetDirty, refreshFromServer, setSheetSaveOutcome],
  )

  return {
    loading,
    sheets: state.sheets,
    activeId: state.activeId,
    active,
    rows: active?.rows ?? [],
    conflict,
    config,
    configLoaded,
    editLock: activeLock,
    lockPending,
    lockConflict: lockConflictServerId,
    readOnly,
    hasUnsavedChanges,
    saveStatus,
    retrySave,
    discardLocalChangesAndReload,
    setConfig,
    setHrb400eFallback,
    setBrands,
    canUndo: canUndo && !readOnly,
    canRedo: canRedo && !readOnly,
    undo,
    redo,
    setRows: updateActiveRows,
    applyCollabRows,
    syncCollabVersion,
    setActiveId,
    patchSheet,
    addSheet,
    assignProjectToUnassigned,
    removeSheet,
    acquireEditLock,
    releaseEditLock,
    takeoverEditLock,
  }
}
