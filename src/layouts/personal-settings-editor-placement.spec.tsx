// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { usePersonalSettings } from '@/layouts/usePersonalSettings'
import {
  DEFAULT_EDITOR_ACTION_PLACEMENT,
  useUiSettingsStore,
} from '@/stores/uiSettingsStore'
import type { ModulePageConfig } from '@/types/module-page'
import { resolveEditorPresentation } from '@/views/modules/components/module-editor-workspace-presentation'

describe('个人设置 · 单据动作按钮位置与编辑器展示单一来源', () => {
  let container: HTMLDivElement
  let root: Root
  let api: ReturnType<typeof usePersonalSettings> | null = null

  beforeEach(() => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    useUiSettingsStore.getState().clearSettings()
    localStorage.clear()
    api = null
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    useUiSettingsStore.getState().clearSettings()
    localStorage.clear()
  })

  const render = () => {
    function Harness() {
      api = usePersonalSettings({
        defaultFontSize: 14,
        defaultLayoutMode: 'top',
      })
      return null
    }
    act(() => root.render(createElement(Harness)))
  }

  const current = () => api as unknown as ReturnType<typeof usePersonalSettings>

  it('无已保存偏好时默认为 bottom，且修改其它设置后保存仍保持 bottom', () => {
    expect(DEFAULT_EDITOR_ACTION_PLACEMENT).toBe('bottom')
    render()

    expect(current().editorActionPlacement).toBe('bottom')
    expect(current().appliedEditorActionPlacement).toBe('bottom')

    // 仅调整字号并保存：不得把未触碰的单据按钮位置静默写回 top
    act(() => current().setFontSize(16))
    act(() => current().save())

    expect(useUiSettingsStore.getState().settings?.editorActionPlacement).toBe(
      'bottom',
    )
    const presentation = resolveEditorPresentation(
      {
        key: 'sales-order',
        itemColumns: [{ dataIndex: 'name' }],
      } as unknown as ModulePageConfig,
      'sales-order',
      {
        actionPlacement:
          useUiSettingsStore.getState().settings?.editorActionPlacement,
      },
    )
    expect(presentation.overlayFooterVisible).toBe(true)
  })

  it('显式切换为 top 后保存生效，重挂载后仍保留 top，重置恢复为 bottom', () => {
    render()

    act(() => current().setEditorActionPlacement('top'))
    act(() => current().save())
    expect(useUiSettingsStore.getState().settings?.editorActionPlacement).toBe(
      'top',
    )

    // 模拟刷新/重新加载：显式保存的 top 必须被保留
    act(() => root.unmount())
    root = createRoot(container)
    render()
    expect(current().editorActionPlacement).toBe('top')
    expect(current().appliedEditorActionPlacement).toBe('top')

    // 恢复默认回到 bottom
    act(() => current().reset())
    expect(current().editorActionPlacement).toBe('bottom')
    act(() => current().save())
    expect(useUiSettingsStore.getState().settings?.editorActionPlacement).toBe(
      'bottom',
    )
  })
})
