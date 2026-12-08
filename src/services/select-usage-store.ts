/**
 * 个人下拉常用记录（Frecency）存储与云端漫游适配层。
 *
 * <p>单一口径：读写全部经由 `user-settings-sync.ts` 的 `selectUsage` 分片完成，
 * 天然享有「按账号隔离本地镜像 + 1s 防抖合并 PUT + 离线补发 + 跨标签页 storage 同步」。
 * UI 通过 {@link subscribeSelectUsage} 与 {@link getSelectUsageVersion} 轻量订阅变化，
 * 并在打开下拉面板时自行快照分值以冻结排序。</p>
 */

import type { SmartSelectDomain } from '@/module-system/core/smart-select-domain-tag'
import {
  getSettingsUserKey,
  patchUserSection,
  readSection,
} from '@/services/user-settings-sync'
import { isSelectRecentEnabled } from '@/stores/uiSettingsStore'
import {
  buildDomainScoreMap,
  normalizeSelectUsageSection,
  recordSelectUsageInSection,
  SELECT_USAGE_SECTION,
  type SelectUsageSectionValue,
} from '@/utils/select-usage-model'

type UsageListener = () => void

let cachedUserKey: string | null = null
let cachedSection: SelectUsageSectionValue | null = null
const listeners = new Set<UsageListener>()

function notifyListeners(): void {
  for (const listener of listeners) {
    listener()
  }
}

/**
 * 读取当前登录账号的 `selectUsage` 快照。
 *
 * <p>每次比对 `getSettingsUserKey()`：切换账号/登出后自动从新账号的同步镜像重读，
 * 避免上一账号的内存缓存串到新账号里。</p>
 */
function readCurrentSection(): SelectUsageSectionValue {
  const userKey = getSettingsUserKey()
  if (cachedSection && cachedUserKey === userKey) {
    return cachedSection
  }
  cachedUserKey = userKey
  cachedSection = normalizeSelectUsageSection(
    readSection<SelectUsageSectionValue>(SELECT_USAGE_SECTION),
  )
  return cachedSection
}

/**
 * 读取当前登录账号的 `selectUsage` 不可变快照（供 `useSyncExternalStore` 订阅）。
 *
 * <p>同一账号在未发生写入或远端同步时恒返回同一对象引用，满足 React 并发渲染契约。</p>
 */
export function getSelectUsageSnapshot(): SelectUsageSectionValue {
  return readCurrentSection()
}

/** 订阅常用记录变更（本地选中、远端拉取落地或其它标签页更新）。 */
export function subscribeSelectUsage(listener: UsageListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 获取指定实体域在 `now` 时刻的「选项值 → 有效 Frecency 分」映射。 */
export function getDomainUsageScores(
  domain: SmartSelectDomain,
  now: number = Date.now(),
): ReadonlyMap<string, number> {
  return buildDomainScoreMap(readCurrentSection(), domain, now)
}

/**
 * 记录用户主动选中某实体：先更新本地镜像与内存缓存（下次打开立即可见），
 * 再交给同步引擎防抖漫游至服务端。
 */
export function recordSelectUsage(
  domain: SmartSelectDomain,
  value: unknown,
  now: number = Date.now(),
): void {
  if (!isSelectRecentEnabled()) return
  const current = readCurrentSection()
  const next = recordSelectUsageInSection(current, domain, value, now)
  if (!next) return

  cachedUserKey = getSettingsUserKey()
  cachedSection = next
  patchUserSection(SELECT_USAGE_SECTION, next)
  notifyListeners()
}

/**
 * 远端或其它标签页同步的 `selectUsage` 分片落地：只刷新内存缓存并通知订阅方，
 * **绝不回写 `patchUserSection`**（防回环）。
 */
export function applyRemoteSelectUsageSection(value: unknown): void {
  cachedUserKey = getSettingsUserKey()
  cachedSection = normalizeSelectUsageSection(value)
  notifyListeners()
}

/** 仅供测试：清空内存缓存。 */
export function resetSelectUsageStoreForTests(): void {
  cachedUserKey = null
  cachedSection = null
}
