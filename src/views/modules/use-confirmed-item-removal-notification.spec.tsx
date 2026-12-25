// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { confirmMock, notificationInfoMock, notificationDestroyMock } =
  vi.hoisted(() => ({
    confirmMock: vi.fn(),
    notificationInfoMock: vi.fn(),
    notificationDestroyMock: vi.fn(),
  }))

vi.mock('@/utils/antd-app', () => ({
  modal: { confirm: confirmMock },
  notification: {
    info: notificationInfoMock,
    destroy: notificationDestroyMock,
  },
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { useConfirmedItemRemoval } from './use-confirmed-item-removal'

describe('useConfirmedItemRemoval notification v6 API', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    confirmMock.mockReset()
    notificationInfoMock.mockReset()
    notificationDestroyMock.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('使用 AntD v6 title/actions 参数而非废弃的 message/btn', () => {
    const onConfirmDelete = vi.fn()
    const onRestore = vi.fn()
    let triggerRemove: (() => void) | undefined

    function Probe() {
      triggerRemove = useConfirmedItemRemoval({
        items: [{ id: 'row-1', name: '钢材' }],
        selectedItemIds: ['row-1'],
        onConfirmDelete,
        onRestore,
      })
      return null
    }

    act(() => {
      root.render(createElement(Probe))
    })

    act(() => {
      triggerRemove?.()
    })

    expect(confirmMock).toHaveBeenCalledTimes(1)
    act(() => {
      confirmMock.mock.calls[0][0].onOk()
    })

    expect(onConfirmDelete).toHaveBeenCalledTimes(1)
    expect(notificationInfoMock).toHaveBeenCalledTimes(1)
    const callArg = notificationInfoMock.mock.calls[0][0] as Record<
      string,
      unknown
    >
    expect(callArg.title).toBe('modules.itemsSection.removedToast')
    expect(callArg.actions).toBeTruthy()
    expect('message' in callArg).toBe(false)
    expect('btn' in callArg).toBe(false)
  })
})
