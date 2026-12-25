// @vitest-environment jsdom

import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const useMasterOptionsSpy = vi.hoisted(() => vi.fn(() => ({ projects: [] })))

vi.mock('antd', () => {
  const Form = Object.assign(
    ({ children }: { children?: ReactNode }) =>
      createElement('form', null, children),
    {
      Item: ({ children }: { children?: ReactNode }) =>
        createElement('div', null, children),
    },
  )
  const Radio = {
    Group: ({
      options = [],
      onChange,
    }: {
      options?: Array<{ label: string; value: string }>
      onChange?: (event: { target: { value: string } }) => void
    }) =>
      createElement(
        'div',
        null,
        options.map((option) =>
          createElement(
            'button',
            {
              key: option.value,
              type: 'button',
              onClick: () => onChange?.({ target: { value: option.value } }),
            },
            option.label,
          ),
        ),
      ),
  }
  const Popover = ({
    content,
    children,
  }: {
    content?: ReactNode
    children?: ReactNode
  }) => createElement('div', { className: 'mock-popover' }, children, content)

  return {
    /* 透传 props：折叠按钮的 className / aria-expanded 要能被断言到 */
    Button: ({
      children,
      ...rest
    }: { children?: ReactNode } & Record<string, unknown>) =>
      createElement('button', { type: 'button', ...rest }, children),
    Form,
    Input: () => createElement('input'),
    Popover,
    Radio,
    Select: () => createElement('select'),
  }
})

vi.mock('@ant-design/icons', () => ({
  CloseCircleFilled: () => createElement('span'),
  DownOutlined: () => createElement('span'),
  SearchOutlined: () => createElement('span'),
  UpOutlined: () => createElement('span'),
}))

vi.mock('@/hooks/useMasterOptions', () => ({
  resolveMasterOptionRequirements: () => ({}),
  useMasterOptions: useMasterOptionsSpy,
}))

vi.mock('@/module-system/presentation/module-action-icons', () => ({
  resolveModuleActionIcon: () => null,
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/views/modules/components/ModuleFilterField', () => ({
  ModuleFilterField: () => null,
}))

import type { ModulePageConfig } from '@/types/module-page'
import { ModuleFilterToolbar } from '@/views/modules/components/ModuleFilterToolbar'

describe('ModuleFilterToolbar', () => {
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

  it('从分段筛选面板单选事件中提取关联筛选值后再提交', () => {
    const onApplyFilters = vi.fn()
    const config = {
      filters: [
        {
          key: 'referencedBy',
          label: '下游引用',
          type: 'segmented',
          options: [
            { label: '被物流单引用', value: 'freight-bill' },
            { label: '未被引用', value: 'none' },
          ],
        },
      ],
      quickFilters: [],
    } as unknown as ModulePageConfig

    act(() => {
      root.render(
        createElement(ModuleFilterToolbar, {
          config,
          filters: {},
          submittedFilters: {},
          onUpdateFilter: vi.fn(),
          onApplyFilters,
          onReset: vi.fn(),
        }),
      )
    })

    const referencedButton = Array.from(
      container.querySelectorAll('button'),
    ).find((button) => button.textContent === '被物流单引用')

    act(() => referencedButton?.click())

    expect(onApplyFilters).toHaveBeenLastCalledWith({
      referencedBy: 'freight-bill',
    })
  })

  it('从快捷筛选面板单选事件中匹配预设', () => {
    const onApplyFilters = vi.fn()
    const config = {
      filters: [],
      quickFilters: [
        {
          key: 'pending',
          label: '待处理',
          values: { pendingOnly: 'true' },
        },
      ],
    } as unknown as ModulePageConfig

    act(() => {
      root.render(
        createElement(ModuleFilterToolbar, {
          config,
          filters: {},
          submittedFilters: {},
          onUpdateFilter: vi.fn(),
          onApplyFilters,
          onReset: vi.fn(),
        }),
      )
    })

    const pendingButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === '待处理',
    )

    act(() => pendingButton?.click())

    expect(onApplyFilters).toHaveBeenLastCalledWith({ pendingOnly: 'true' })
  })

  it('chip 按钮声明标签与当前筛选值的可访问名称，并支持一键清除当前筛选', () => {
    const onUpdateFilter = vi.fn()
    const onApplyFilters = vi.fn()
    const config = {
      filters: [
        {
          key: 'referencedBy',
          label: '下游引用',
          type: 'segmented',
          options: [
            { label: '被物流单引用', value: 'freight-bill' },
            { label: '未被引用', value: 'none' },
          ],
        },
      ],
      quickFilters: [],
    } as unknown as ModulePageConfig

    act(() => {
      root.render(
        createElement(ModuleFilterToolbar, {
          config,
          filters: { referencedBy: 'freight-bill' },
          submittedFilters: { referencedBy: 'freight-bill' },
          onUpdateFilter,
          onApplyFilters,
          onReset: vi.fn(),
        }),
      )
    })

    const chip = Array.from(container.querySelectorAll('button')).find(
      (button) => button.className.includes('module-filter-chip'),
    )
    expect(chip?.getAttribute('aria-label')).toBe('下游引用: 被物流单引用')
    expect(chip?.getAttribute('aria-haspopup')).toBe('listbox')

    const clearBtn = container.querySelector<HTMLButtonElement>(
      '.module-filter-clear-btn',
    )
    expect(clearBtn).not.toBeNull()
    expect(clearBtn?.getAttribute('aria-label')).toBe(
      'modules.filter.clearField',
    )
    expect(clearBtn?.style.width).toBe('24px')
    expect(clearBtn?.style.height).toBe('24px')
    expect(clearBtn?.style.fontSize).toBe('var(--app-font-size-xs)')

    act(() => clearBtn?.click())
    expect(onUpdateFilter).toHaveBeenCalledWith('referencedBy', undefined)
    expect(onApplyFilters).toHaveBeenCalledWith({})
  })

  /*
   * 折叠：首行最多 4 列（FILTER_VISIBLE_LIMIT = 4），超出部分收进同排「展开」按钮，
   * 折叠态自动使用 `.module-filter-grid--four-inline` 防止按钮另起一行占用列表高度。
   */
  it('超过 4 列时首行折叠到 4 列并单行放展开按钮, 展开后全部渲染', () => {
    // hideKeywordFilter：默认会额外渲染「关键词」条件，会干扰 4 / 6 的边界计数
    const config = {
      filters: Array.from({ length: 6 }, (_, index) => ({
        key: `field${index}`,
        label: `条件${index}`,
        type: 'input',
      })),
      quickFilters: [],
      hideKeywordFilter: true,
    } as unknown as ModulePageConfig

    act(() => {
      root.render(
        createElement(ModuleFilterToolbar, {
          config,
          filters: {},
          submittedFilters: {},
          onUpdateFilter: vi.fn(),
          onApplyFilters: vi.fn(),
          onReset: vi.fn(),
        }),
      )
    })

    const fields = () => container.querySelectorAll('.module-filter-field')
    expect(fields().length).toBe(4)
    expect(
      container
        .querySelector('.module-filter-grid')
        ?.className.includes('module-filter-grid--four-inline'),
    ).toBe(true)

    const toggle = Array.from(container.querySelectorAll('button')).find(
      (button) => button.className.includes('module-filter-toggle-button'),
    )
    expect(toggle?.textContent).toBe('modules.filter.expandMore')
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')

    act(() => toggle?.click())

    expect(fields().length).toBe(6)
    expect(toggle?.getAttribute('aria-expanded')).toBe('true')
    expect(toggle?.textContent).toBe('common.collapse')
    expect(
      container
        .querySelector('.module-filter-grid')
        ?.className.includes('module-filter-grid--four-inline'),
    ).toBe(false)
  })

  it('日期区间默认占 2 列避免截断，首行满 4 列时余下条件收进展开按钮', () => {
    const config = {
      filters: [
        { key: 'keyword', label: '单据编号', type: 'input', row: 1 },
        {
          key: 'status',
          label: '状态',
          type: 'segmented',
          row: 1,
          options: [{ label: '草稿', value: 'DRAFT' }],
        },
        { key: 'deliveryDate', label: '送货日期', type: 'dateRange', row: 1 },
        {
          key: 'customerId',
          label: '客户',
          type: 'select',
          row: 2,
          options: [],
        },
        {
          key: 'projectId',
          label: '项目',
          type: 'select',
          row: 2,
          options: [],
        },
      ],
      quickFilters: [],
    } as unknown as ModulePageConfig

    act(() => {
      root.render(
        createElement(ModuleFilterToolbar, {
          config,
          filters: {},
          submittedFilters: {},
          showResetButton: false,
          onUpdateFilter: vi.fn(),
          onApplyFilters: vi.fn(),
          onReset: vi.fn(),
        }),
      )
    })

    // 首行：单据编号(1) + 状态(1) + 送货日期(2) = 4 列
    expect(container.querySelectorAll('.module-filter-field').length).toBe(3)
    const rangeField = container.querySelector<HTMLElement>(
      '.module-filter-field-range',
    )
    expect(rangeField?.style.gridColumn).toBe('span 2')
    expect(
      container.querySelector('.module-filter-toggle-button'),
    ).not.toBeNull()
    expect(
      container
        .querySelector('.module-filter-grid')
        ?.className.includes('module-filter-grid--four-inline'),
    ).toBe(true)
  })

  /* 单行字段（≤4 列）不渲染展开按钮：否则会为它额外撑出一行空白 */
  it('条件数未超限（≤ 4 列）时不渲染展开按钮', () => {
    const config = {
      filters: Array.from({ length: 4 }, (_, index) => ({
        key: `field${index}`,
        label: `条件${index}`,
        type: 'input',
      })),
      quickFilters: [],
      hideKeywordFilter: true,
    } as unknown as ModulePageConfig

    act(() => {
      root.render(
        createElement(ModuleFilterToolbar, {
          config,
          filters: {},
          submittedFilters: {},
          onUpdateFilter: vi.fn(),
          onApplyFilters: vi.fn(),
          onReset: vi.fn(),
        }),
      )
    })

    expect(container.querySelector('.module-filter-toggle-button')).toBeNull()
    expect(container.querySelectorAll('.module-filter-field').length).toBe(4)
    expect(useMasterOptionsSpy).toHaveBeenCalledWith(
      expect.anything(),
      true,
      undefined,
      { loadAllProjectsWithoutCustomer: true },
    )
  })

  /*
   * 业务列表页把「重置」移到工具行右侧（与已选择/清除/刷新同组）：筛选区若还留一份，
   * 同一动作就有两个入口，且它会被 margin-left:auto 顶到整行最右端、左边一大片空白。
   * 选单器这类没有工具行的场景保持默认渲染。
   */
  it('showResetButton=false 时筛选区不再渲染重置, 缺省仍渲染', () => {
    const config = {
      filters: [],
      quickFilters: [],
    } as unknown as ModulePageConfig

    const hasResetButton = (showResetButton?: boolean) => {
      act(() => {
        root.render(
          createElement(ModuleFilterToolbar, {
            config,
            filters: {},
            submittedFilters: {},
            onUpdateFilter: vi.fn(),
            onApplyFilters: vi.fn(),
            onReset: vi.fn(),
            ...(showResetButton === undefined ? {} : { showResetButton }),
          }),
        )
      })
      return Array.from(container.querySelectorAll('button')).some(
        (button) => button.textContent === 'common.reset',
      )
    }

    expect(hasResetButton()).toBe(true)
    expect(hasResetButton(false)).toBe(false)
  })

  /*
   * 下拉筛选曾经是「chip 按钮 → Popover → 里面再放一个 Select」，
   * 点一次开弹层、再点一次才出选项（用户："这个套中套的下拉框移除"）。
   * 契约：select 类型只渲染内联控件，不再出现 chip 按钮/弹层。
   */
  it('下拉筛选直接内联渲染，不再包 chip 弹层', () => {
    const config = {
      filters: [
        {
          key: 'customerId',
          label: '客户名称',
          type: 'select',
          options: [{ label: 'E2E-FIXTURE客户', value: 'c2' }],
        },
      ],
      quickFilters: [],
    } as unknown as ModulePageConfig

    act(() => {
      root.render(
        createElement(ModuleFilterToolbar, {
          config,
          filters: {},
          submittedFilters: {},
          onUpdateFilter: vi.fn(),
          onApplyFilters: vi.fn(),
          onReset: vi.fn(),
        }),
      )
    })

    // 本 spec 把 ModuleFilterField 整体 mock 成 null，能断言的只有「不再出现 chip 按钮」；
    // 内联 Select 的真实渲染由 ModuleFilterField.spec.tsx 覆盖。
    expect(container.querySelectorAll('.module-filter-chip').length).toBe(0)
  })
})
