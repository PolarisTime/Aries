import { useEffect, useState } from 'react'
import { contextMenuActionKeysByGroup } from '@/layouts/context-menu-actions'
import {
  type ContextMenuSettings,
  DEFAULT_EDITOR_ACTION_PLACEMENT,
  DEFAULT_SELECT_RECENT_ENABLED,
  DEFAULT_UI_DENSITY,
  type EditorActionPlacement,
  isSelectRecentEnabled,
  type PersonalSettings,
  resolveUiDensity,
  type ThemeMode,
  type UiDensity,
  useUiSettingsStore,
} from '@/stores/uiSettingsStore'

export type LayoutMode = NonNullable<PersonalSettings['layoutMode']>

interface UsePersonalSettingsOptions {
  defaultFontSize?: number
  defaultLayoutMode?: LayoutMode
  fontSizeCssVar?: string
}

export function getPersonalControlHeights(
  fontSize: number,
  density: UiDensity = DEFAULT_UI_DENSITY,
) {
  const base = {
    controlHeight: Math.max(28, fontSize + 18),
    controlHeightSM: Math.max(24, fontSize + 10),
    controlHeightLG: Math.max(40, fontSize + 26),
  }
  if (density === 'compact') {
    return {
      controlHeight: Math.max(24, base.controlHeight - 4),
      controlHeightSM: Math.max(24, base.controlHeightSM),
      controlHeightLG: Math.max(36, base.controlHeightLG - 4),
    }
  }
  return base
}

/** 右键菜单偏好的"已生效"形态：只记被隐藏的动作 key，缺省空数组 = 全显示。 */
export interface AppliedContextMenuSettings {
  hiddenActionKeys: string[]
}

export const DEFAULT_CONTEXT_MENU_SETTINGS: AppliedContextMenuSettings = {
  hiddenActionKeys: [],
}

function normalizeContextMenu(
  settings: ContextMenuSettings | undefined,
): AppliedContextMenuSettings {
  return {
    hiddenActionKeys: [...(settings?.hiddenActionKeys ?? [])],
  }
}

function normalizeEditorActionPlacement(
  value: EditorActionPlacement | undefined,
): EditorActionPlacement {
  return value === 'top' || value === 'bottom'
    ? value
    : DEFAULT_EDITOR_ACTION_PLACEMENT
}

function normalizePersonalSettings(
  settings: PersonalSettings | null | undefined,
  defaultFontSize: number,
  defaultLayoutMode: LayoutMode,
) {
  return {
    density: resolveUiDensity(settings),
    editorActionPlacement: normalizeEditorActionPlacement(
      settings?.editorActionPlacement,
    ),
    selectRecentEnabled: isSelectRecentEnabled(settings),
    fontSize: settings?.fontSize || defaultFontSize,
    layoutMode:
      settings?.layoutMode === 'top' || settings?.layoutMode === 'sider'
        ? settings.layoutMode
        : defaultLayoutMode,
    themeMode:
      settings?.themeMode === 'light' ||
      settings?.themeMode === 'dark' ||
      settings?.themeMode === 'system'
        ? settings.themeMode
        : ('system' as ThemeMode),
    contextMenu: normalizeContextMenu(settings?.contextMenu),
  }
}

export function applyPersonalFontSize(
  fontSize: number,
  cssVarName = '--app-font-size',
  density: UiDensity = DEFAULT_UI_DENSITY,
) {
  if (typeof document === 'undefined') {
    return
  }
  const { controlHeight, controlHeightSM, controlHeightLG } =
    getPersonalControlHeights(fontSize, density)
  document.documentElement.style.setProperty(cssVarName, `${fontSize}px`)
  document.documentElement.style.setProperty(
    '--app-control-height',
    `${controlHeight}px`,
  )
  document.documentElement.style.setProperty(
    '--app-control-height-sm',
    `${controlHeightSM}px`,
  )
  document.documentElement.style.setProperty(
    '--app-control-height-lg',
    `${controlHeightLG}px`,
  )
  document.documentElement.dataset.density = density
}

export function usePersonalSettings(options: UsePersonalSettingsOptions = {}) {
  const defaultFontSize = options.defaultFontSize ?? 14
  const defaultLayoutMode = options.defaultLayoutMode ?? 'top'
  const fontSizeCssVar = options.fontSizeCssVar ?? '--app-font-size'
  const storedSettings = useUiSettingsStore((state) => state.settings)
  const persistSettings = useUiSettingsStore((state) => state.setSettings)
  const initialSettings = normalizePersonalSettings(
    storedSettings,
    defaultFontSize,
    defaultLayoutMode,
  )
  const [visible, setVisible] = useState(false)
  const [fontSize, setFontSize] = useState(initialSettings.fontSize)
  const [appliedFontSize, setAppliedFontSize] = useState(
    initialSettings.fontSize,
  )
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(
    initialSettings.layoutMode,
  )
  const [appliedLayoutMode, setAppliedLayoutMode] = useState<LayoutMode>(
    initialSettings.layoutMode,
  )
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    initialSettings.themeMode,
  )
  const [appliedThemeMode, setAppliedThemeMode] = useState<ThemeMode>(
    initialSettings.themeMode,
  )
  const [density, setDensity] = useState<UiDensity>(initialSettings.density)
  const [appliedDensity, setAppliedDensity] = useState<UiDensity>(
    initialSettings.density,
  )
  const [editorActionPlacement, setEditorActionPlacement] =
    useState<EditorActionPlacement>(initialSettings.editorActionPlacement)
  const [appliedEditorActionPlacement, setAppliedEditorActionPlacement] =
    useState<EditorActionPlacement>(initialSettings.editorActionPlacement)
  const [selectRecentEnabled, setSelectRecentEnabled] = useState(
    initialSettings.selectRecentEnabled,
  )
  const [appliedSelectRecentEnabled, setAppliedSelectRecentEnabled] = useState(
    initialSettings.selectRecentEnabled,
  )
  const [contextMenu, setContextMenu] = useState<AppliedContextMenuSettings>(
    initialSettings.contextMenu,
  )
  const [appliedContextMenu, setAppliedContextMenu] =
    useState<AppliedContextMenuSettings>(initialSettings.contextMenu)

  /** 单项开关：把 key 加入/移出隐藏集合。 */
  const toggleContextMenuAction = (actionKey: string, visible: boolean) => {
    setContextMenu((previous) => {
      const hidden = new Set(previous.hiddenActionKeys)
      if (visible) {
        hidden.delete(actionKey)
      } else {
        hidden.add(actionKey)
      }
      return { hiddenActionKeys: [...hidden] }
    })
  }

  /** 整组开关（设置页每组的「全选」）：一次性加入/移出该组全部 key。 */
  const setContextMenuGroupVisible = (
    group: 'row' | 'bulk',
    visible: boolean,
  ) => {
    setContextMenu((previous) => {
      const hidden = new Set(previous.hiddenActionKeys)
      for (const key of contextMenuActionKeysByGroup(group)) {
        if (visible) {
          hidden.delete(key)
        } else {
          hidden.add(key)
        }
      }
      return { hiddenActionKeys: [...hidden] }
    })
  }

  const applySettings = (settings: PersonalSettings | null | undefined) => {
    const normalized = normalizePersonalSettings(
      settings,
      defaultFontSize,
      defaultLayoutMode,
    )
    setFontSize(normalized.fontSize)
    setAppliedFontSize(normalized.fontSize)
    setLayoutMode(normalized.layoutMode)
    setAppliedLayoutMode(normalized.layoutMode)
    setThemeMode(normalized.themeMode)
    setAppliedThemeMode(normalized.themeMode)
    setDensity(normalized.density)
    setAppliedDensity(normalized.density)
    setEditorActionPlacement(normalized.editorActionPlacement)
    setAppliedEditorActionPlacement(normalized.editorActionPlacement)
    setSelectRecentEnabled(normalized.selectRecentEnabled)
    setAppliedSelectRecentEnabled(normalized.selectRecentEnabled)
    setContextMenu(normalized.contextMenu)
    setAppliedContextMenu(normalized.contextMenu)
  }

  const load = () => {
    applySettings(useUiSettingsStore.getState().settings)
  }

  useEffect(() => {
    applyPersonalFontSize(appliedFontSize, fontSizeCssVar, appliedDensity)
  }, [appliedFontSize, fontSizeCssVar, appliedDensity])

  const open = () => {
    setVisible(true)
  }

  const close = () => {
    setFontSize(appliedFontSize)
    setLayoutMode(appliedLayoutMode)
    setThemeMode(appliedThemeMode)
    setDensity(appliedDensity)
    setEditorActionPlacement(appliedEditorActionPlacement)
    setSelectRecentEnabled(appliedSelectRecentEnabled)
    setContextMenu(appliedContextMenu)
    setVisible(false)
  }

  const reset = () => {
    setFontSize(defaultFontSize)
    setLayoutMode(defaultLayoutMode)
    setThemeMode('system')
    setDensity(DEFAULT_UI_DENSITY)
    setEditorActionPlacement(DEFAULT_EDITOR_ACTION_PLACEMENT)
    setSelectRecentEnabled(DEFAULT_SELECT_RECENT_ENABLED)
    setContextMenu(DEFAULT_CONTEXT_MENU_SETTINGS)
  }

  const save = () => {
    setAppliedFontSize(fontSize)
    setAppliedLayoutMode(layoutMode)
    setAppliedThemeMode(themeMode)
    setAppliedDensity(density)
    setAppliedEditorActionPlacement(editorActionPlacement)
    setAppliedSelectRecentEnabled(selectRecentEnabled)
    setAppliedContextMenu(contextMenu)
    persistSettings({
      fontSize,
      layoutMode,
      themeMode,
      density,
      editorActionPlacement,
      selectRecentEnabled,
      contextMenu,
    })
    window.dispatchEvent(new CustomEvent('personal-settings-changed'))
    setVisible(false)
  }

  return {
    visible,
    fontSize,
    appliedFontSize,
    setFontSize,
    layoutMode,
    appliedLayoutMode,
    setLayoutMode,
    themeMode,
    appliedThemeMode,
    setThemeMode,
    density,
    appliedDensity,
    setDensity,
    editorActionPlacement,
    appliedEditorActionPlacement,
    setEditorActionPlacement,
    selectRecentEnabled,
    appliedSelectRecentEnabled,
    setSelectRecentEnabled,
    contextMenu,
    appliedContextMenu,
    toggleContextMenuAction,
    setContextMenuGroupVisible,
    open,
    close,
    reset,
    save,
    load,
  }
}
