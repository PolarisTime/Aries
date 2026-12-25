// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { TableActions } from './TableActions'

describe('TableActions', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('Popconfirm 分支与普通分支一致保留 danger 与 disabled 样式类', () => {
    act(() => {
      root.render(
        createElement(TableActions, {
          items: [
            {
              key: 'delete-confirm',
              label: '删除',
              danger: true,
              confirm: '确认删除？',
              onClick: vi.fn(),
            },
            {
              key: 'disabled-confirm',
              label: '作废',
              danger: true,
              disabled: true,
              confirm: '确认作废？',
              onClick: vi.fn(),
            },
            {
              key: 'delete-plain',
              label: '直接删除',
              danger: true,
              onClick: vi.fn(),
            },
          ],
        }),
      )
    })

    const buttons = Array.from(container.querySelectorAll('button'))
    expect(buttons).toHaveLength(3)
    expect(buttons[0].className).toContain('table-action-btn')
    expect(buttons[0].className).toContain('table-action-danger')
    expect(buttons[1].className).toContain('table-action-danger')
    expect(buttons[1].className).toContain('table-action-disabled')
    expect(buttons[1].disabled).toBe(true)
    expect(buttons[2].className).toContain('table-action-danger')
  })
})
