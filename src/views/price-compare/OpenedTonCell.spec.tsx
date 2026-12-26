// @vitest-environment jsdom

import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { OpenedTonCell, type OpenedTonCellProps } from './OpenedTonCell'
import type { PriceRow } from './types'

const baseRow: PriceRow = {
  id: 'r1',
  category: '螺纹钢',
  material: 'HRB400E',
  spec: 18,
  length: '9米',
  ton: 30,
}

describe('OpenedTonCell 已开货单元格与选择浮层', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    if (!window.matchMedia) {
      window.matchMedia = (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })
    }
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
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
    document.querySelectorAll('.ant-tooltip, .ant-popover').forEach((node) => {
      node.remove()
    })
    vi.clearAllMocks()
  })

  const renderCell = (overrides: Partial<OpenedTonCellProps> = {}) => {
    const merged: OpenedTonCellProps = {
      row: baseRow,
      rowId: 'r1',
      disabled: false,
      readOnlyReason: undefined,
      onOpenedTonChange: vi.fn(),
      ...overrides,
    }
    act(() => {
      root.render(createElement(OpenedTonCell, merged))
    })
    return merged
  }

  const triggerButton = () =>
    container.querySelector<HTMLButtonElement>('button[data-opened="r1"]')

  const findPopoverButton = (label: string) =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.price-compare-opened-popover button',
      ),
    ).find((button) => button.textContent?.replace(/\s+/g, '') === label)

  it('按未开 / 部分已开 / 已开完 / 超开四种状态正确渲染触发芯片与进度条', () => {
    renderCell({ row: { ...baseRow, openedTon: undefined } })
    expect(triggerButton()?.getAttribute('data-open-status')).toBe('unopened')
    expect(triggerButton()?.textContent?.trim()).toBe('未开')
    expect(container.querySelector('.price-compare-opened-bar')).toBeNull()

    renderCell({ row: { ...baseRow, ton: 30, openedTon: 12 } })
    expect(triggerButton()?.getAttribute('data-open-status')).toBe('partial')
    expect(triggerButton()?.textContent?.trim()).toBe('已开 12')
    const barFill = container.querySelector<HTMLElement>(
      '.price-compare-opened-bar-fill',
    )
    expect(barFill?.style.width).toBe('40%')

    renderCell({ row: { ...baseRow, ton: 30, openedTon: 30 } })
    expect(triggerButton()?.getAttribute('data-open-status')).toBe('full')
    expect(triggerButton()?.textContent?.trim()).toBe('已开完')
    expect(container.querySelector('.price-compare-opened-icon')).not.toBeNull()

    renderCell({ row: { ...baseRow, ton: 30, openedTon: 35 } })
    expect(triggerButton()?.getAttribute('data-open-status')).toBe('full')
    expect(triggerButton()?.getAttribute('data-over-opened')).toBe('true')
    expect(triggerButton()?.textContent?.trim()).toBe('超开 35')
    expect(triggerButton()?.getAttribute('title')).toContain('已超开 5 吨')
  })

  it('未填报单吨位时部分已开不渲染假的 50% 进度条', () => {
    renderCell({ row: { ...baseRow, ton: undefined, openedTon: 12 } })
    expect(triggerButton()?.getAttribute('data-open-status')).toBe('partial')
    expect(triggerButton()?.textContent?.trim()).toBe('已开 12')
    expect(container.querySelector('.price-compare-opened-bar')).toBeNull()
  })

  it('点击后可一键「全部已开」并关闭弹层', () => {
    const props = renderCell({ row: { ...baseRow, ton: 30 } })
    act(() => {
      triggerButton()?.click()
    })
    const markAll = findPopoverButton('全部已开(30)')
    expect(markAll).toBeDefined()
    act(() => {
      markAll?.click()
    })
    expect(props.onOpenedTonChange).toHaveBeenCalledWith(30)
  })

  it('支持快捷选择预设吨位、累加步进与精确提交（预设与累加统一更新草稿再点确定）', () => {
    const props = renderCell({ row: { ...baseRow, ton: 40 } })
    act(() => {
      triggerButton()?.click()
    })
    // 40 吨的 50% 预设应为 20，点击先写入草稿，再点确定提交（与 +5/+10 交互一致）
    const halfPreset = findPopoverButton('20')
    expect(halfPreset).toBeDefined()
    act(() => {
      halfPreset?.click()
    })
    expect(props.onOpenedTonChange).not.toHaveBeenCalled()
    act(() => {
      findPopoverButton('确定(20)')?.click()
    })
    expect(props.onOpenedTonChange).toHaveBeenCalledWith(20)

    // 再次打开，用 +5 / +10 累加后点击确定提交
    const props2 = renderCell({
      row: { ...baseRow, ton: 40, openedTon: 10 },
    })
    act(() => {
      triggerButton()?.click()
    })
    act(() => {
      findPopoverButton('+5')?.click()
    })
    act(() => {
      findPopoverButton('+10')?.click()
    })
    // 草稿与已提交值不同时，确定按钮显式展示待提交数值
    const confirmWithDraft = findPopoverButton('确定(25)')
    expect(confirmWithDraft).toBeDefined()
    act(() => {
      confirmWithDraft?.click()
    })
    expect(props2.onOpenedTonChange).toHaveBeenCalledWith(25)
    expect(document.activeElement).toBe(triggerButton())
  })

  it('打开浮层后自动聚焦精确输入，按 Escape 取消关闭且不提交草稿', async () => {
    const props = renderCell({ row: { ...baseRow, ton: 40, openedTon: 10 } })
    act(() => {
      triggerButton()?.click()
    })
    await act(async () => {
      await new Promise((resolve) => window.requestAnimationFrame(resolve))
    })
    const input = document.querySelector<HTMLInputElement>(
      '.price-compare-opened-popover .price-compare-opened-input input',
    )
    expect(input).not.toBeNull()
    expect(document.activeElement).toBe(input)

    expect(triggerButton()?.getAttribute('aria-expanded')).toBe('true')
    // 修改草稿后按 Escape：直接关闭浮层、还原触发器焦点且不提交草稿
    act(() => {
      findPopoverButton('+5')?.click()
    })
    expect(findPopoverButton('确定(15)')).toBeDefined()
    act(() => {
      input?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
    })
    expect(props.onOpenedTonChange).not.toHaveBeenCalled()
    expect(triggerButton()?.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(triggerButton())
  })

  it('部分已开时显示「+补齐剩余」，已开完与超开时均禁用一键全开按钮（超开不反向缩减）', () => {
    // 1. 部分已开（报单 30，已开 12，剩 18）：展示主按钮「+补齐剩余 (18)」并一键补齐到 30
    const partialProps = renderCell({
      row: { ...baseRow, ton: 30, openedTon: 12 },
    })
    act(() => {
      triggerButton()?.click()
    })
    const fillRemainingBtn = findPopoverButton('+补齐剩余(18)')
    expect(fillRemainingBtn).toBeDefined()
    expect(fillRemainingBtn?.className).toContain('ant-btn-primary')
    act(() => {
      fillRemainingBtn?.click()
    })
    expect(partialProps.onOpenedTonChange).toHaveBeenCalledWith(30)
    expect(document.activeElement).toBe(triggerButton())

    // 2. 已全部开完（openedTon === ton）：一键全开降级为默认态且禁用
    renderCell({ row: { ...baseRow, ton: 30, openedTon: 30 } })
    act(() => {
      triggerButton()?.click()
    })
    const fullBtn = findPopoverButton('全部已开(30)')
    expect(fullBtn).toBeDefined()
    expect(fullBtn?.disabled).toBe(true)
    expect(fullBtn?.className).not.toContain('ant-btn-primary')
  })

  it('超开状态禁用「全部已开」不反向缩减，且弹层摘要显式标注超开吨位', () => {
    const overProps = renderCell({
      row: { ...baseRow, ton: 30, openedTon: 35 },
    })
    act(() => {
      triggerButton()?.click()
    })
    const overBtn = findPopoverButton('全部已开(30)')
    expect(overBtn).toBeDefined()
    expect(overBtn?.disabled).toBe(true)
    const summaryText = document.querySelector(
      '.price-compare-opened-popover-summary',
    )?.textContent
    expect(summaryText).toContain('超开 5 吨')
    expect(overProps.onOpenedTonChange).not.toHaveBeenCalled()
  })

  it('已开行支持一键「标为未开」清零', () => {
    const props = renderCell({ row: { ...baseRow, ton: 30, openedTon: 15 } })
    act(() => {
      triggerButton()?.click()
    })
    const clearBtn = findPopoverButton('标为未开')
    expect(clearBtn?.disabled).toBe(false)
    act(() => {
      clearBtn?.click()
    })
    expect(props.onOpenedTonChange).toHaveBeenCalledWith(undefined)
  })

  it('尚未填报单吨位时禁用一键全开，但仍可通过累加/快捷预设输入已开吨位', () => {
    const props = renderCell({
      row: { ...baseRow, ton: undefined, openedTon: undefined },
    })
    act(() => {
      triggerButton()?.click()
    })
    const markAll = findPopoverButton('已开完')
    expect(markAll?.disabled).toBe(true)
    const preset10 = findPopoverButton('10')
    expect(preset10).toBeDefined()
    act(() => {
      preset10?.click()
    })
    act(() => {
      findPopoverButton('确定(10)')?.click()
    })
    expect(props.onOpenedTonChange).toHaveBeenCalledWith(10)
  })

  it('整单只读时禁用按钮并保留只读提示，点击不弹出浮层', () => {
    renderCell({ disabled: true, readOnlyReason: '他人正在编辑' })
    const btn = triggerButton()
    expect(btn?.disabled).toBe(true)
    expect(btn?.getAttribute('title')).toBe('他人正在编辑')
    act(() => {
      btn?.click()
    })
    expect(
      document.querySelector('.price-compare-opened-popover-body'),
    ).toBeNull()
  })
})
