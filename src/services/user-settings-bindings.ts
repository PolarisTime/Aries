/**
 * 用户设置同步的业务接线（docs/client-state-sync.md §6）。
 *
 * <p>引擎（`user-settings-sync.ts`）只认 section 名与 JSON，不认识 ui / 供应商报价 / 常用下拉。
 * 「哪个 store 对应哪个分片、远端值怎么落到本地」全部收在这里，避免同一件事在引擎与
 * 各 store 之间各写一遍。</p>
 *
 * <p><b>页签（`layoutTabs`）不接入云端同步</b>：标签/当前页是单浏览器窗口的导航态，
 * 同一账号开两个标签页或两台设备并行操作时同步 `layoutTabs` 会持续触发 LWW 409 冲突；
 * 它仅由 `layoutTabsStore.ts` 按账号隔离持久化在本地 `localStorage`。</p>
 *
 * <p>防回环：远端值落地的过程中会触发 store 订阅，如果不加标记就会立刻再
 * `patchUserSection` 一次，把「接收」变成「回写」。所有 apply 都用 {@link applyingRemote}
 * 包住。</p>
 */

import i18next from 'i18next'
import { applyRemoteSelectUsageSection } from '@/services/select-usage-store'
import {
  patchUserSection,
  readSection,
  subscribeUserSection,
} from '@/services/user-settings-sync'
import {
  normalizePersonalSettings,
  type PersonalSettings,
  useUiSettingsStore,
} from '@/stores/uiSettingsStore'
import { SELECT_USAGE_SECTION } from '@/utils/select-usage-model'
import { applyRemoteSupplierQuoteSection } from '@/views/price-compare/supplier-quote-view-prefs'

/** 与 `src/i18n/index.ts` 的存储键一致（那里未导出常量，避免服务层依赖 i18n 初始化副作用）。 */
const LOCALE_STORAGE_KEY = 'leo-locale'

/** 同步分片名（与后端 / 文档 §4.3 对齐，不要改名）。 */
const UI_SECTION = 'ui'
const SUPPLIER_QUOTE_SECTION = 'supplierQuote'

/** `ui` 分片：个人设置 + 语言 + 引导已看。 */
export interface UiSettingsSectionValue extends PersonalSettings {
  locale?: string
  toursSeen?: string[]
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 归一化语言标识：只同步 i18n 真正支持的两套，其它值忽略。 */
function normalizeLocale(value: unknown): 'zh-CN' | 'en-US' | null {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  if (raw.toLowerCase().startsWith('zh')) return 'zh-CN'
  if (raw.toLowerCase().startsWith('en')) return 'en-US'
  return null
}

function currentLocale(): string | undefined {
  const language = String(i18next.language ?? '')
  return normalizeLocale(language) ?? undefined
}

/** 读本地已知的 toursSeen：本分片自己维护，patch 时原样带上，避免被整体覆盖掉。 */
function readToursSeen(): string[] {
  const current = readSection<UiSettingsSectionValue>(UI_SECTION)
  return Array.isArray(current?.toursSeen)
    ? current.toursSeen.filter(
        (entry): entry is string =>
          typeof entry === 'string' && entry.length > 0,
      )
    : []
}

/** 由个人设置 store 组装 `ui` 分片值（locale / toursSeen 一并带上）。 */
export function buildUiSettingsSectionValue(
  settings: PersonalSettings | null | undefined,
): UiSettingsSectionValue {
  return {
    ...(settings ?? {}),
    ...(currentLocale() ? { locale: currentLocale() } : {}),
    toursSeen: readToursSeen(),
  }
}

/** 远端 `ui` 分片落地：写回 store，并切换语言（含本地语言存储）。 */
export function applyUiSettingsSection(value: unknown): void {
  if (!isPlainObject(value)) return
  const normalized = normalizePersonalSettings(value)
  useUiSettingsStore.getState().setSettings(normalized ?? {})

  const locale = normalizeLocale(value.locale)
  if (!locale) return
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // 存储不可用：语言仍在本次会话内生效
  }
  if (i18next.language !== locale) {
    void i18next.changeLanguage(locale)
  }
}

let installed = false
let applyingRemote = false
const teardowns: Array<() => void> = []

function trackTeardown(teardown: (() => void) | undefined): void {
  if (typeof teardown === 'function') teardowns.push(teardown)
}

const handleLanguageChanged = () => {
  if (applyingRemote) return
  patchUserSection(
    UI_SECTION,
    buildUiSettingsSectionValue(useUiSettingsStore.getState().settings),
  )
}

/** 把云端同步分片（ui / supplierQuote / selectUsage）接到同步引擎上（幂等，应用启动时装一次）。 */
export function installUserSettingsBindings(): void {
  if (installed) return
  installed = true

  // ── ui：本地 store 变更 → 分片；远端分片 → store ──
  trackTeardown(
    useUiSettingsStore.subscribe((state, previous) => {
      if (state.settings === previous.settings || applyingRemote) return
      patchUserSection(UI_SECTION, buildUiSettingsSectionValue(state.settings))
    }),
  )
  trackTeardown(
    subscribeUserSection(UI_SECTION, (value) => {
      applyingRemote = true
      try {
        applyUiSettingsSection(value)
      } finally {
        applyingRemote = false
      }
    }),
  )
  i18next.on('languageChanged', handleLanguageChanged)
  trackTeardown(() => i18next.off('languageChanged', handleLanguageChanged))

  // ── supplierQuote：远端分片落地到本地键（页面下次挂载即读到） ──
  trackTeardown(
    subscribeUserSection(SUPPLIER_QUOTE_SECTION, (value) => {
      applyRemoteSupplierQuoteSection(value)
    }),
  )

  // ── selectUsage：远端或跨标签页的个人下拉常用记录落地到内存缓存 ──
  trackTeardown(
    subscribeUserSection(SELECT_USAGE_SECTION, (value) => {
      applyRemoteSelectUsageSection(value)
    }),
  )
}

/** 仅供测试：卸载接线与订阅（生产代码不要调用）。 */
export function resetUserSettingsBindingsForTests(): void {
  installed = false
  applyingRemote = false
  while (teardowns.length > 0) {
    teardowns.pop()?.()
  }
}
