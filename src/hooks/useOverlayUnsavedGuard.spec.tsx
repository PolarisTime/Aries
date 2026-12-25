// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { EditorSessionScopeProvider } from '@/layouts/editor-session/EditorSessionGuard'
import { editorSessionStore } from '@/layouts/editor-session/editor-session-store'

const { modalConfirmMock, modalInfoMock } = vi.hoisted(() => ({
  modalConfirmMock: vi.fn(),
  modalInfoMock: vi.fn(),
}))

vi.mock('@/utils/antd-app', () => ({
  modal: {
    confirm: modalConfirmMock,
    info: modalInfoMock,
  },
}))

import { useOverlayUnsavedGuard } from './useOverlayUnsavedGuard'

describe('useOverlayUnsavedGuard（C20）', () => {
  let container: HTMLDivElement
  let root: Root
  let latest: ReturnType<typeof useOverlayUnsavedGuard> | undefined

  function Probe(props: {
    open: boolean
    dirty: boolean
    saving: boolean
    onClose: () => void
  }) {
    const guard = useOverlayUnsavedGuard({
      open: props.open,
      dirty: props.dirty,
      saving: props.saving,
      moduleKey: 'sales-contract',
      mode: 'create',
      onClose: props.onClose,
    })
    latest = guard
    return props.open
      ? createElement('span', { id: guard.sentinelId, hidden: true })
      : null
  }

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    editorSessionStore.clearAll()
    modalConfirmMock.mockReset()
    modalInfoMock.mockReset()
    latest = undefined
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    editorSessionStore.clearAll()
  })

  it('无 EditorSessionScopeProvider 时：未改动直接关闭，有改动弹 confirm，保存中弹 info', () => {
    const onClose = vi.fn()
    act(() => {
      root.render(
        createElement(Probe, {
          open: true,
          dirty: false,
          saving: false,
          onClose,
        }),
      )
    })

    act(() => latest?.handleRequestClose())
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(modalConfirmMock).not.toHaveBeenCalled()

    onClose.mockClear()
    act(() => {
      root.render(
        createElement(Probe, {
          open: true,
          dirty: true,
          saving: false,
          onClose,
        }),
      )
    })
    act(() => latest?.handleRequestClose())
    expect(onClose).not.toHaveBeenCalled()
    expect(modalConfirmMock).toHaveBeenCalledTimes(1)

    const confirmOpts = modalConfirmMock.mock.calls[0][0] as {
      onOk?: () => void
    }
    act(() => confirmOpts.onOk?.())
    expect(onClose).toHaveBeenCalledTimes(1)

    onClose.mockClear()
    act(() => {
      root.render(
        createElement(Probe, {
          open: true,
          dirty: true,
          saving: true,
          onClose,
        }),
      )
    })
    act(() => latest?.handleRequestClose())
    expect(modalInfoMock).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('有 EditorSessionScopeProvider 时同步脏态，且外部 open=false 关闭时立即清理会话', () => {
    const onClose = vi.fn()
    act(() => {
      root.render(
        <EditorSessionScopeProvider tabId="tab-overlay">
          <Probe open dirty saving={false} onClose={onClose} />
        </EditorSessionScopeProvider>,
      )
    })

    expect(editorSessionStore.getSession('tab-overlay')?.status).toBe('dirty')
    expect(editorSessionStore.anyDirty()).toBe(true)

    act(() => {
      root.render(
        <EditorSessionScopeProvider tabId="tab-overlay">
          <Probe open={false} dirty={false} saving={false} onClose={onClose} />
        </EditorSessionScopeProvider>,
      )
    })

    expect(editorSessionStore.getSession('tab-overlay')).toBeNull()
    expect(editorSessionStore.anyDirty()).toBe(false)
  })
})
