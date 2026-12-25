import type { PriceSheet, ProjectConfig } from './types'

/**
 * 本地快照与撤销/重做历史。
 *
 * <p>从 `useSheetsStore` 抽出的独立职责：只处理「历史栈」这一件事，
 * 不含任何 React 状态、网络或弹窗逻辑，便于直接单测。</p>
 */

/** 撤销/重做历史上限(快照数)。 */
export const HISTORY_LIMIT = 50

/** 同一 coalesceKey 的连续编辑在该窗口内合并为一条历史。 */
export const COALESCE_MS = 800

/** 本地快照: 单据列表 + 激活项 + 项目级配置。 */
export type SheetSnapshot = {
  sheets: PriceSheet[]
  activeId: string
  /** 项目级配置: projectId -> 配置 */
  configs: Record<string, ProjectConfig>
}

/** 撤销/重做历史栈。 */
export type SheetHistory = {
  past: SheetSnapshot[]
  future: SheetSnapshot[]
  /** 上一条历史的合并键(空串表示不合并)。 */
  lastKey: string
  /** 上一条历史的记录时刻(毫秒)。 */
  lastTime: number
}

export function createSheetHistory(): SheetHistory {
  return { past: [], future: [], lastKey: '', lastTime: 0 }
}

/** 是否应把本次提交合并进上一条历史(同一 coalesceKey 且在合并窗口内)。 */
export function shouldCoalesceHistory(
  history: SheetHistory,
  coalesceKey: string | undefined,
  now: number,
): boolean {
  return (
    Boolean(coalesceKey) &&
    coalesceKey === history.lastKey &&
    now - history.lastTime < COALESCE_MS
  )
}

/**
 * 记录一次提交。
 *
 * <p>需要新条目时把 `current` 压入 `past` 并清空 `future`；合并窗口内则跳过压栈，
 * 让同一批连续编辑(如逐字输入)只占一条历史。</p>
 *
 * @return 是否新增了历史条目(调用方据此把深度同步到 state)
 */
export function recordHistoryCommit(
  history: SheetHistory,
  current: SheetSnapshot,
  coalesceKey: string | undefined,
  now: number,
): boolean {
  const coalesce = shouldCoalesceHistory(history, coalesceKey, now)
  if (!coalesce) {
    history.past = [...history.past.slice(-(HISTORY_LIMIT - 1)), current]
    history.future = []
  }
  history.lastKey = coalesceKey ?? ''
  history.lastTime = now
  return !coalesce
}

/**
 * 取上一条撤销目标并推进历史栈。
 *
 * @param current 撤销前的当前快照(进入 future，供重做)
 * @return 目标快照；无历史时返回 undefined 且不改动历史
 */
export function takeUndoSnapshot(
  history: SheetHistory,
  current: SheetSnapshot,
): SheetSnapshot | undefined {
  if (!history.past.length) return undefined
  const target = history.past[history.past.length - 1]
  history.past = history.past.slice(0, -1)
  history.future = [current, ...history.future].slice(0, HISTORY_LIMIT)
  history.lastKey = ''
  return target
}

/**
 * 取重做目标并推进历史栈。
 *
 * @param current 重做前的当前快照(回到 past，供再次撤销)
 * @return 目标快照；无重做项时返回 undefined 且不改动历史
 */
export function takeRedoSnapshot(
  history: SheetHistory,
  current: SheetSnapshot,
): SheetSnapshot | undefined {
  if (!history.future.length) return undefined
  const target = history.future[0]
  history.future = history.future.slice(1)
  history.past = [...history.past.slice(-(HISTORY_LIMIT - 1)), current]
  history.lastKey = ''
  return target
}

/**
 * 当前激活单据是否锁定了规格和数量。
 *
 * <p>锁定期间撤销/重做会回退规格/吨位，被后端 422 拒绝后本地与服务端不一致，
 * 因此该判断是撤销/重做可用性的唯一出口。</p>
 */
export function isSpecQuantityLocked(snapshot: SheetSnapshot): boolean {
  const activeSheet = snapshot.sheets.find(
    (sheet) => sheet.id === snapshot.activeId,
  )
  return Boolean(activeSheet?.specQuantityLocked)
}

/** 比较两张单据的内容是否相同（按结构、表头、行与配置字段，忽略保存时间/版本号）。 */
function isSheetContentEqual(a: PriceSheet, b: PriceSheet): boolean {
  if (a === b) return true
  if (
    a.name !== b.name ||
    a.projectId !== b.projectId ||
    a.projectName !== b.projectName ||
    a.orderDate !== b.orderDate ||
    a.refDate !== b.refDate ||
    a.refPeriod !== b.refPeriod ||
    a.remark !== b.remark ||
    a.locked !== b.locked ||
    a.specQuantityLocked !== b.specQuantityLocked ||
    a.rows.length !== b.rows.length
  ) {
    return false
  }
  for (let i = 0; i < a.rows.length; i += 1) {
    const left = a.rows[i]
    const right = b.rows[i]
    if (
      left.id !== right.id ||
      left.rowType !== right.rowType ||
      left.category !== right.category ||
      left.material !== right.material ||
      left.spec !== right.spec ||
      left.length !== right.length ||
      left.ton !== right.ton ||
      left.openedTon !== right.openedTon ||
      left.remark !== right.remark ||
      left.locked !== right.locked
    ) {
      return false
    }
  }
  return true
}

/**
 * 撤销/重做保护锁态单据：
 * <ul>
 *   <li>任意单据当前处于 `specQuantityLocked=true` 时，整张单据原样保留当前版本（不回滚其行/规格/吨位），
 *       避免跨批次撤销/重做在非当前已锁批次上触发后端 422；</li>
 *   <li>未锁单据仍保留当前的并发锁字段（`locked` / `specQuantityLocked`），避免历史回滚覆盖锁开关。</li>
 * </ul>
 */
export function protectLockedSheetsInSnapshot(
  current: SheetSnapshot,
  candidate: SheetSnapshot,
): {
  snapshot: SheetSnapshot
  changedSheetIds: string[]
  changedConfigProjectIds: string[]
  hasEffectiveChange: boolean
} {
  const currentById = new Map(current.sheets.map((sheet) => [sheet.id, sheet]))
  const protectedSheets: PriceSheet[] = candidate.sheets.map((sheet) => {
    const cur = currentById.get(sheet.id)
    if (!cur) return sheet
    if (cur.specQuantityLocked) {
      // 该单据已被规格数量锁定：跨批次撤销/重做绝不允许回滚其行数据
      return cur
    }
    return {
      ...sheet,
      locked: cur.locked,
      specQuantityLocked: cur.specQuantityLocked,
    }
  })

  // 如果某张已锁单据在候选历史里不存在（例如跨批次撤销新建），同样必须保留，防止被撤销删掉
  const candidateIds = new Set(candidate.sheets.map((sheet) => sheet.id))
  for (const cur of current.sheets) {
    if (cur.specQuantityLocked && !candidateIds.has(cur.id)) {
      protectedSheets.push(cur)
    }
  }

  const changedSheetIds: string[] = []
  for (const nextSheet of protectedSheets) {
    if (nextSheet.specQuantityLocked) continue
    const cur = currentById.get(nextSheet.id)
    if (!cur || !isSheetContentEqual(cur, nextSheet)) {
      changedSheetIds.push(nextSheet.id)
    }
  }

  const changedConfigProjectIds: string[] = []
  const projectIds = new Set([
    ...Object.keys(current.configs),
    ...Object.keys(candidate.configs),
  ])
  for (const projectId of projectIds) {
    if (current.configs[projectId] !== candidate.configs[projectId]) {
      changedConfigProjectIds.push(projectId)
    }
  }

  const protectedIds = new Set(protectedSheets.map((sheet) => sheet.id))
  const removedUnlockedSheet = current.sheets.some(
    (sheet) => !sheet.specQuantityLocked && !protectedIds.has(sheet.id),
  )
  const hasEffectiveChange =
    changedSheetIds.length > 0 ||
    changedConfigProjectIds.length > 0 ||
    removedUnlockedSheet

  const nextActiveId = protectedIds.has(candidate.activeId)
    ? candidate.activeId
    : protectedIds.has(current.activeId)
      ? current.activeId
      : (protectedSheets[0]?.id ?? '')

  return {
    snapshot: {
      ...candidate,
      sheets: protectedSheets,
      activeId: nextActiveId,
    },
    changedSheetIds,
    changedConfigProjectIds,
    hasEffectiveChange,
  }
}
