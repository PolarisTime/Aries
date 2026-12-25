// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import i18n from 'i18next'
import type { ModuleFilterDefinition } from '@/types/module-page'
import { ModuleFilterField } from './ModuleFilterField'
import {
  normalizeAllOptionValue,
  SEGMENTED_ALL_VALUE,
} from './module-filter-utils'

const SELECT_FIELD: ModuleFilterDefinition = {
  key: 'customerId',
  label: '客户名称',
  type: 'select',
  options: [
    { label: '浙江申源建设有限公司', value: 'c1' },
    { label: 'E2E-FIXTURE客户', value: 'c2' },
  ],
}

let container: HTMLDivElement | null = null
let root: Root | null = null

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

async function renderField(
  props: Partial<Parameters<typeof ModuleFilterField>[0]> = {},
): Promise<{ onCommitFilter: ReturnType<typeof vi.fn> }> {
  const onCommitFilter = vi.fn()
  await act(async () => {
    root = createRoot(container as HTMLDivElement)
    root.render(
      createElement(ModuleFilterField, {
        field: SELECT_FIELD,
        filters: {},
        submittedFilters: {},
        datePresets: [],
        onUpdateFilter: vi.fn(),
        onCommitFilter,
        onCommitTextFilter: vi.fn(),
        projectOptions: [],
        ...props,
      }),
    )
    await flush()
  })
  return { onCommitFilter }
}

describe('ModuleFilterField —— 下拉筛选只有一层', () => {
  beforeEach(() => {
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
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    act(() => {
      root?.unmount()
    })
    container?.remove()
    container = null
    root = null
    vi.unstubAllGlobals()
  })

  it('控件本身就是 Select：不再套 chip 按钮与弹层', async () => {
    await renderField()

    // 一个 combobox 就是全部：这条断言挡住「chip → Popover → Select」的套中套回归
    expect(container?.querySelectorAll('[role="combobox"]').length).toBe(1)
    expect(container?.querySelector('.module-filter-chip')).toBeNull()
    expect(container?.querySelector('.mock-popover')).toBeNull()
  })

  it('未选时显示「全部」，已选时显示对应标签', async () => {
    await renderField()
    expect(container?.textContent).toContain(i18n.t('modules.filter.all'))

    // 卸载是同步的：同步 act 返回 void，不能 await
    act(() => {
      root?.unmount()
    })
    container?.remove()
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderField({ filters: { customerId: 'c2' } })
    expect(container?.textContent).toContain('E2E-FIXTURE客户')
  })

  it('「全部」哨兵值提交时归一成 undefined（唯一转换口）', () => {
    // 点击选项在 jsdom 里受 rc-virtual-list 尺寸限制，这里直接锁转换口 + 上面的渲染断言
    expect(normalizeAllOptionValue(SEGMENTED_ALL_VALUE)).toBeUndefined()
    expect(normalizeAllOptionValue('c2')).toBe('c2')
  })

  it('日期区间使用紧凑 ISO 格式与短连接符，输入框使用前缀搜索图标替代 Enter 键帽', async () => {
    await renderField({
      field: {
        key: 'deliveryDate',
        label: '送货日期',
        type: 'dateRange',
      },
      filters: { deliveryDate: ['2026-09-08', '2027-01-08'] },
    })

    const dateInputs = Array.from(
      container?.querySelectorAll<HTMLInputElement>(
        '.ant-picker-input input',
      ) ?? [],
    ).map((input) => input.value)
    expect(dateInputs).toEqual(['2026-09-08', '2027-01-08'])
    expect(
      container?.querySelector('.ant-picker-range-separator')?.textContent,
    ).toBe('–')

    act(() => {
      root?.unmount()
    })
    container?.remove()
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderField({
      field: {
        key: 'orderNo',
        label: '单据编号',
        type: 'input',
      },
      active: true,
    })
    expect(container?.querySelector('.keyboard-shortcut-hint')).toBeNull()
    expect(
      container?.querySelector('.module-filter-input-search-icon'),
    ).not.toBeNull()
    expect(
      container?.querySelector('.module-filter-control-active'),
    ).not.toBeNull()
  })

  it('未筛选「全部」时不显示清除按钮，选中具体值后才允许清除', async () => {
    await renderField()
    expect(container?.querySelector('.ant-select-clear')).toBeNull()

    act(() => {
      root?.unmount()
    })
    container?.remove()
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderField({ filters: { customerId: 'c2' } })
    expect(container?.querySelector('.ant-select-clear')).not.toBeNull()
  })

  it('文本框失焦切到重置按钮时不抢发多余搜索请求', async () => {
    const onCommitTextFilter = vi.fn()
    await renderField({
      field: {
        key: 'orderNo',
        label: '单据编号',
        type: 'input',
      },
      filters: { orderNo: 'SO-001' },
      submittedFilters: {},
      onCommitTextFilter,
    })

    const resetButton = document.createElement('button')
    resetButton.className = 'module-filter-reset-button'
    document.body.appendChild(resetButton)

    const input = container?.querySelector<HTMLInputElement>('input')
    await act(async () => {
      input?.focus()
      input?.dispatchEvent(
        new FocusEvent('focusout', {
          bubbles: true,
          relatedTarget: resetButton,
        }),
      )
      await flush()
    })
    expect(onCommitTextFilter).not.toHaveBeenCalled()

    await act(async () => {
      input?.focus()
      input?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      await flush()
    })
    expect(onCommitTextFilter).toHaveBeenCalledWith('orderNo', 'SO-001')

    resetButton.remove()
  })
})
