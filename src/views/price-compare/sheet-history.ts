import { isSeparatorRow, normalizeOpenedTon } from './core'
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
 * <p>锁定期间规格/吨位/行结构受保护不可回滚，但允许撤销/重做已开货吨位（`openedTon`）。</p>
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
      normalizeOpenedTon(left.openedTon) !==
        normalizeOpenedTon(right.openedTon) ||
      left.remark !== right.remark ||
      left.locked !== right.locked
    ) {
      return false
    }
  }
  return true
}

export type GuardedHistoryTransition = {
  snapshot: SheetSnapshot
  changedSheetIds: string[]
  changedConfigProjectIds: string[]
  hasEffectiveChange: boolean
}

/**
 * 撤销/重做保护锁态单据：
 * <ul>
 *   <li>任意单据当前处于 `specQuantityLocked=true` 时，保留当前版本的表头、行结构、规格、
 *       报单吨位与行级锁（绝不回滚以免触发后端 422），但**允许回滚/重做已开货吨位（`openedTon`）**；</li>
 *   <li>未锁单据仍保留当前的并发锁字段（`locked` / `specQuantityLocked` / `lockedFreight`），
 *       避免历史回滚覆盖锁开关。</li>
 * </ul>
 */
export function protectLockedSheetsInSnapshot(
  current: SheetSnapshot,
  candidate: SheetSnapshot,
): GuardedHistoryTransition {
  const currentById = new Map(current.sheets.map((sheet) => [sheet.id, sheet]))
  const protectedSheets: PriceSheet[] = candidate.sheets.map((sheet) => {
    const cur = currentById.get(sheet.id)
    if (!cur) return sheet
    if (cur.specQuantityLocked) {
      // 该单据已被规格数量锁定：保持表头/行结构/规格/报单吨位不变，仅允许回滚/重做已开货吨位
      const candidateRowById = new Map(sheet.rows.map((row) => [row.id, row]))
      let openedChanged = false
      const nextRows = cur.rows.map((curRow) => {
        if (isSeparatorRow(curRow)) return curRow
        const candRow = candidateRowById.get(curRow.id)
        if (!candRow || isSeparatorRow(candRow)) return curRow
        const curOpened = normalizeOpenedTon(curRow.openedTon)
        const candOpened = normalizeOpenedTon(candRow.openedTon)
        if (curOpened === candOpened) return curRow
        openedChanged = true
        return { ...curRow, openedTon: candOpened }
      })
      return openedChanged ? { ...cur, rows: nextRows } : cur
    }
    return {
      ...sheet,
      locked: cur.locked,
      specQuantityLocked: cur.specQuantityLocked,
      lockedFreight: cur.lockedFreight,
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

/** 检查历史栈中是否存在至少一条具备实际有效差异的条目（驱动撤销/重做按钮可用性）。 */
export function hasEffectiveHistoryEntry(
  current: SheetSnapshot,
  entries: readonly SheetSnapshot[],
): boolean {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (
      protectLockedSheetsInSnapshot(current, entries[index]).hasEffectiveChange
    ) {
      return true
    }
  }
  return false
}

/**
 * 弹出并应用下一条有效撤销快照：
 * 遇到无实际差异的空操作快照（例如仅含已锁定规格变更或冗余快照）时直接弹出丢弃，
 * 避免堵死整个撤销栈。
 */
export function consumeEffectiveUndo(
  history: SheetHistory,
  current: SheetSnapshot,
): GuardedHistoryTransition | undefined {
  while (history.past.length > 0) {
    const candidate = history.past[history.past.length - 1]
    history.past = history.past.slice(0, -1)
    history.lastKey = ''
    const guarded = protectLockedSheetsInSnapshot(current, candidate)
    if (!guarded.hasEffectiveChange) continue
    history.future = [current, ...history.future].slice(0, HISTORY_LIMIT)
    return guarded
  }
  return undefined
}

/**
 * 弹出并应用下一条有效重做快照：丢弃无实际差异的空操作条目，避免重做栈卡死。
 */
export function consumeEffectiveRedo(
  history: SheetHistory,
  current: SheetSnapshot,
): GuardedHistoryTransition | undefined {
  while (history.future.length > 0) {
    const candidate = history.future[0]
    history.future = history.future.slice(1)
    history.lastKey = ''
    const guarded = protectLockedSheetsInSnapshot(current, candidate)
    if (!guarded.hasEffectiveChange) continue
    history.past = [...history.past.slice(-(HISTORY_LIMIT - 1)), current]
    return guarded
  }
  return undefined
}

/** 从撤销/重做历史中剔除已永久删除的单据，避免删除发往服务端后被 Ctrl+Z 复活。 */
export function pruneSheetFromHistory(
  history: SheetHistory,
  sheetId: string,
): void {
  const prune = (snapshots: SheetSnapshot[]): SheetSnapshot[] =>
    snapshots
      .map((snap) => {
        if (!snap.sheets.some((sheet) => sheet.id === sheetId)) return snap
        const sheets = snap.sheets.filter((sheet) => sheet.id !== sheetId)
        if (!sheets.length) return null
        const activeId =
          snap.activeId === sheetId ? sheets[0].id : snap.activeId
        return { ...snap, sheets, activeId }
      })
      .filter((snap): snap is SheetSnapshot => snap !== null)
  history.past = prune(history.past)
  history.future = prune(history.future)
  history.lastKey = ''
}
