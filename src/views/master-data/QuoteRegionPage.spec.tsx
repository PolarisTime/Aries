// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { QuoteRegionRecord } from '@/api/master/quote-regions'
import { QuoteRegionPage } from './QuoteRegionPage'

const {
  listQuoteRegionsMock,
  createQuoteRegionMock,
  updateQuoteRegionMock,
  deleteQuoteRegionMock,
} = vi.hoisted(() => ({
  listQuoteRegionsMock: vi.fn(),
  createQuoteRegionMock: vi.fn(),
  updateQuoteRegionMock: vi.fn(),
  deleteQuoteRegionMock: vi.fn(),
}))

vi.mock('@/api/master/quote-regions', async (importActual) => {
  const actual =
    await importActual<typeof import('@/api/master/quote-regions')>()
  return {
    ...actual,
    listQuoteRegions: listQuoteRegionsMock,
    createQuoteRegion: createQuoteRegionMock,
    updateQuoteRegion: updateQuoteRegionMock,
    deleteQuoteRegion: deleteQuoteRegionMock,
  }
})

const permissionsState = vi.hoisted(() => ({
  current: [
    'quote-regions:read',
    'quote-regions:create',
    'quote-regions:update',
    'quote-regions:delete',
  ] as readonly string[],
}))

vi.mock('@/hooks/usePermission', () => ({
  usePermissions: () => permissionsState.current,
}))

vi.mock('@/hooks/useDefaultPageSize', () => ({
  useDefaultPageSize: () => 10,
}))

const EXISTING: QuoteRegionRecord = {
  id: '1234567890123456789',
  regionName: '杭州',
  slug: 'hangzhou',
  sortOrder: 1,
  status: 'NORMAL',
  remark: '原 yml 配置',
  createdAt: '2026-01-02T03:04:05',
  updatedAt: '2026-01-03T04:05:06',
}

function pageOf(content: QuoteRegionRecord[], total = content.length) {
  return {
    content,
    totalElements: total,
    totalPages: Math.max(1, Math.ceil(total / 10)),
    currentPage: 0,
    pageSize: 10,
    hasMore: false,
  }
}

/**
 * 本文件全是 jsdom + antd 渲染用例（每个 300~700ms）。整仓 296 个测试文件并行时
 * CPU 争用会把单个用例推到默认 5s 之上，超时后首屏没渲染出来，后续断言会连锁失败
 * 并伪装成功能缺陷。这里给足余量，不改变任何断言。
 */
vi.setConfig({ testTimeout: 20_000 })

describe('取价地区维护页', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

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
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    permissionsState.current = [
      'quote-regions:read',
      'quote-regions:create',
      'quote-regions:update',
      'quote-regions:delete',
    ]
    listQuoteRegionsMock.mockResolvedValue(pageOf([EXISTING]))
    createQuoteRegionMock.mockResolvedValue(EXISTING)
    updateQuoteRegionMock.mockResolvedValue(EXISTING)
    deleteQuoteRegionMock.mockResolvedValue(undefined)
  })

  afterEach(async () => {
    act(() => root.unmount())
    container.remove()
    document.querySelectorAll('.ant-select-dropdown').forEach((node) => {
      node.remove()
    })
    document.querySelectorAll('.ant-popover').forEach((node) => {
      node.remove()
    })
    document.querySelectorAll('.ant-modal-root').forEach((node) => {
      node.remove()
    })
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    await queryClient.cancelQueries()
    queryClient.clear()
  })

  const flushAsync = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const renderPage = async () => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(QuoteRegionPage),
        ),
      )
    })
    await flushAsync()
  }

  const clickButton = async (label: string, scope: ParentNode = container) => {
    const target = [...scope.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === label,
    )
    expect(target, `按钮 ${label} 应存在`).toBeTruthy()
    await act(async () => {
      target!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()
  }

  const setTextValue = async (
    input: HTMLInputElement | HTMLTextAreaElement,
    value: string,
  ) => {
    const prototype =
      input instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
    await act(async () => {
      input.focus()
      descriptor?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const activeDialog = () =>
    document.body.querySelector<HTMLElement>(
      '.ant-modal[role="dialog"]:not(.ant-zoom-leave)',
    )

  const overlayInput = (fieldName: string) => {
    const dialog = activeDialog()
    const input = dialog?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `input#${fieldName}, textarea#${fieldName}`,
    )
    expect(input, `字段 ${fieldName} 的控件应存在`).toBeTruthy()
    return input as HTMLInputElement | HTMLTextAreaElement
  }

  const chooseOverlaySelectOption = async (
    fieldName: string,
    optionLabel: string,
  ) => {
    const control = overlayInput(fieldName)
    const selectRoot = control.closest<HTMLElement>('.ant-select')
    expect(selectRoot, `字段 ${fieldName} 应是下拉控件`).toBeTruthy()
    await act(async () => {
      selectRoot!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const option = [
      ...document.querySelectorAll<HTMLElement>('.ant-select-item-option'),
    ].find((node) => node.textContent?.trim() === optionLabel)
    expect(option, `下拉选项「${optionLabel}」应渲染`).toBeTruthy()
    await act(async () => {
      option!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()
  }

  const overlayText = () => activeDialog()?.textContent ?? ''

  const pressEscapeOnModal = async () => {
    const target =
      document.body.querySelector<HTMLElement>('.ant-modal-wrap') ??
      activeDialog() ??
      document
    await act(async () => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()
  }

  const openCreateDialog = async () => {
    await clickButton('新增')
    expect(overlayText(), '新增弹窗应打开').toContain('新增取价地区')
  }

  const openEditDialog = async () => {
    const editButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === '编辑',
    )
    expect(editButton, '行内编辑按钮应存在').toBeTruthy()
    await act(async () => {
      editButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()
    expect(overlayText(), '编辑弹窗应打开').toContain('编辑取价地区')
  }

  const fillRequiredFields = async (
    overrides: { regionName?: string; slug?: string } = {},
  ) => {
    await setTextValue(
      overlayInput('regionName'),
      overrides.regionName ?? '宁波',
    )
    await setTextValue(overlayInput('slug'), overrides.slug ?? 'ningbo')
    await setTextValue(overlayInput('sortOrder'), '2')
  }

  it('加载列表并展示城市、子域名、排序号、状态与业务口径说明', async () => {
    await renderPage()

    expect(listQuoteRegionsMock).toHaveBeenCalledWith(
      { status: undefined, keyword: undefined, page: 0, size: 10 },
      expect.anything(),
    )
    expect(container.textContent).toContain('杭州')
    expect(container.textContent).toContain('hangzhou')
    expect(container.textContent).toContain('正常')
    expect(container.textContent).toContain('原 yml 配置')
    expect(container.textContent).toContain('子域名会直接拼进抓取主机名')
    expect(container.textContent).not.toContain('记录数：1')
    expect(container.textContent).toContain('正常数：1')
  })

  it('新增弹窗必填校验给出中文提示且必填项带可见星号', async () => {
    await renderPage()
    await openCreateDialog()

    expect(
      document.body.querySelectorAll('[role="dialog"] .ant-form-item-required')
        .length,
    ).toBeGreaterThanOrEqual(4)
    await clickButton('保存', document.body)

    expect(overlayText()).toContain('请输入城市名称')
    expect(overlayText()).toContain('请输入子域名')
    expect(overlayText()).toContain('请输入排序号')
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('非法子域名即时提示字符集要求（不会静默折叠大小写）', async () => {
    await renderPage()
    await openCreateDialog()

    await fillRequiredFields({ regionName: '杭州', slug: 'Hangzhou' })
    await clickButton('保存', document.body)

    expect(overlayText()).toContain('子域名只能包含小写字母、数字与连字符')
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('超长城市名称即时提示 32 字符上限', async () => {
    await renderPage()
    await openCreateDialog()

    await fillRequiredFields({ regionName: 'a'.repeat(33) })
    await clickButton('保存', document.body)

    expect(overlayText()).toContain('城市名称不能超过32个字符')
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('城市名重复即时提示（不依赖后端 422）', async () => {
    await renderPage()
    await openCreateDialog()

    await fillRequiredFields({ regionName: '杭州' })
    await clickButton('保存', document.body)

    expect(overlayText()).toContain(
      '城市「杭州」已存在取价地区，请改为编辑既有记录',
    )
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('子域名重复即时提示（不依赖后端 422）', async () => {
    await renderPage()
    await openCreateDialog()

    await fillRequiredFields({ slug: 'hangzhou', regionName: '宁波' })
    await clickButton('保存', document.body)

    expect(overlayText()).toContain(
      '子域名「hangzhou」已被其他城市占用，请改为编辑既有记录',
    )
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('新增成功后提交 trim 过的载荷并同时失效列表与 runtime-config 缓存', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    await renderPage()
    await openCreateDialog()

    await setTextValue(overlayInput('regionName'), ' 宁波 ')
    await setTextValue(overlayInput('slug'), ' ningbo ')
    await setTextValue(overlayInput('sortOrder'), '2')
    await setTextValue(overlayInput('remark'), '   ')
    await clickButton('保存', document.body)

    expect(createQuoteRegionMock).toHaveBeenCalledWith({
      regionName: '宁波',
      slug: 'ningbo',
      sortOrder: 2,
      status: 'NORMAL',
    })
    expect(activeDialog()).toBeNull()
    expect(listQuoteRegionsMock.mock.calls.length).toBeGreaterThan(1)
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['runtime-config'],
    })
  })

  it('排序号留空时不可保存（后端 @NotNull，弹窗内即时提示）', async () => {
    await renderPage()
    await openCreateDialog()

    await setTextValue(overlayInput('regionName'), '宁波')
    await setTextValue(overlayInput('slug'), 'ningbo')
    await clickButton('保存', document.body)

    expect(overlayText()).toContain('请输入排序号')
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('编辑回填后按原雪花 ID 字符串提交更新（状态可改「禁用」）', async () => {
    await renderPage()
    await openEditDialog()

    expect(overlayInput('regionName').value).toBe('杭州')
    expect(overlayInput('slug').value).toBe('hangzhou')
    expect(overlayInput('sortOrder').value).toBe('1')

    await chooseOverlaySelectOption('status', '禁用')
    await setTextValue(overlayInput('sortOrder'), '3')
    await clickButton('保存', document.body)

    expect(updateQuoteRegionMock).toHaveBeenCalledWith('1234567890123456789', {
      regionName: '杭州',
      slug: 'hangzhou',
      sortOrder: 3,
      status: 'DISABLED',
      remark: '原 yml 配置',
    })
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('编辑自身不会误报城市名/子域名重复', async () => {
    await renderPage()
    await openEditDialog()

    await clickButton('保存', document.body)

    expect(overlayText()).not.toContain('已存在取价地区')
    expect(updateQuoteRegionMock).toHaveBeenCalledTimes(1)
  })

  it('支持行内快捷禁用/启用切换', async () => {
    await renderPage()

    await clickButton('禁用')
    await clickButton('确定', document.body)

    expect(updateQuoteRegionMock).toHaveBeenCalledWith(
      '1234567890123456789',
      expect.objectContaining({ status: 'DISABLED', slug: 'hangzhou' }),
    )
  })

  it('删除有二次确认，取消不发请求，确认后按 ID 删除', async () => {
    await renderPage()

    await clickButton('删除')

    const confirmText = document.body.textContent ?? ''
    expect(confirmText).toContain('确定删除取价地区「杭州」吗？')
    await clickButton('取消', document.body)
    expect(deleteQuoteRegionMock).not.toHaveBeenCalled()

    await clickButton('删除')
    await clickButton('确定', document.body)
    expect(deleteQuoteRegionMock).toHaveBeenCalledWith('1234567890123456789')
  })

  it('按状态筛选选定后立即自动查询（无需再点搜索）', async () => {
    await renderPage()
    listQuoteRegionsMock.mockClear()

    const statusFilter = container.querySelector<HTMLElement>(
      '.module-grid-filter-region .ant-select',
    )
    expect(statusFilter, '状态筛选下拉应存在').toBeTruthy()
    await act(async () => {
      statusFilter!.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const option = [
      ...document.querySelectorAll<HTMLElement>('.ant-select-item-option'),
    ].find((node) => node.textContent?.trim() === '禁用')
    expect(option, '状态选项「禁用」应存在').toBeTruthy()
    await act(async () => {
      option!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()

    expect(listQuoteRegionsMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DISABLED', page: 0 }),
      expect.anything(),
    )
  })

  it('无写权限时隐藏新增、编辑、禁用与删除按钮及操作列（RBAC 写守卫）', async () => {
    permissionsState.current = ['quote-regions:read']
    await renderPage()

    const buttonLabels = [...container.querySelectorAll('button')].map(
      (button) => button.textContent?.replace(/\s/g, '') ?? '',
    )
    expect(buttonLabels).not.toContain('新增')
    expect(buttonLabels).not.toContain('编辑')
    expect(buttonLabels).not.toContain('禁用')
    expect(buttonLabels).not.toContain('删除')
    expect(
      [...container.querySelectorAll('th')].some(
        (th) => th.textContent?.trim() === '操作',
      ),
    ).toBe(false)
  })

  it('翻页时把 UI 页码换算成 0 基 page 参数', async () => {
    listQuoteRegionsMock.mockResolvedValue(pageOf([EXISTING], 25))
    await renderPage()

    const secondPage = container.querySelector<HTMLElement>(
      '.ant-pagination-item-2',
    )
    expect(secondPage, '第二页按钮应存在').toBeTruthy()
    const secondPageTrigger =
      secondPage!.querySelector<HTMLElement>('a, button') ?? secondPage!
    await act(async () => {
      secondPageTrigger.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()

    expect(listQuoteRegionsMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, size: 10 }),
      expect.anything(),
    )
  })

  it('加载失败时给出错误提示与重试入口', async () => {
    listQuoteRegionsMock.mockRejectedValue(new Error('取价地区加载失败'))
    await renderPage()

    expect(container.textContent).toContain('取价地区加载失败')
    expect(
      [...container.querySelectorAll('button')].some(
        (button) => button.textContent?.replace(/\s/g, '') === '重试',
      ),
    ).toBe(true)
  })

  it('筛选控件有可访问名，刷新按钮有 aria-label（WCAG 4.1.2）', async () => {
    await renderPage()

    const keywordInput = container.querySelector<HTMLInputElement>(
      '.module-grid-filter-region input',
    )
    expect(keywordInput?.getAttribute('aria-label')).toBe(
      '搜索城市名称、子域名或备注',
    )

    const statusCombobox = container.querySelector<HTMLInputElement>(
      '.module-grid-filter-region .ant-select input',
    )
    expect(statusCombobox?.getAttribute('aria-label')).toBe('状态')

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.module-table-refresh-button',
    )
    expect(refreshButton?.getAttribute('aria-label')).toBe('刷新')
  })

  it('弹窗字段有可访问名（label 关联控件）', async () => {
    await renderPage()
    await openCreateDialog()

    for (const field of [
      'regionName',
      'slug',
      'sortOrder',
      'status',
      'remark',
    ]) {
      const control = overlayInput(field)
      const formItem = control.closest('.ant-form-item')
      const label = formItem?.querySelector('label')
      expect(
        label?.getAttribute('for'),
        `字段 ${field} 的 label 应关联控件`,
      ).toBe(field)
      expect(
        label?.textContent?.trim(),
        `字段 ${field} 应有可访问名`,
      ).toBeTruthy()
    }
  })

  it('弹窗是带可访问名的 AntD v6 Modal 对话框，Escape 可关闭（ARIA APG）', async () => {
    await renderPage()
    await openCreateDialog()

    const dialog = activeDialog()
    expect(dialog, '弹窗应有 role="dialog"').toBeTruthy()
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(document.body.querySelector('.ant-drawer')).toBeNull()

    const labelledBy = dialog?.getAttribute('aria-labelledby')
    expect(labelledBy, '对话框应由标题提供可访问名').toBeTruthy()
    expect(dialog?.querySelector(`[id="${labelledBy}"]`)?.textContent).toBe(
      '新增取价地区',
    )
    expect(document.querySelector('.ant-modal-close')).toBeTruthy()

    await pressEscapeOnModal()

    expect(activeDialog()).toBeNull()
    expect(createQuoteRegionMock).not.toHaveBeenCalled()
  })

  it('新增保存后再次打开新增并按 Escape 直接关闭，不误报未保存修改；支持 Ctrl+S 保存', async () => {
    const { bindAntdAppApi } = await import('@/utils/antd-app')
    const confirmSpy = vi.fn()
    bindAntdAppApi({
      modal: { confirm: confirmSpy },
      message: {},
    } as unknown as Parameters<typeof bindAntdAppApi>[0])

    try {
      await renderPage()
      await openCreateDialog()

      await fillRequiredFields({ regionName: '温州', slug: 'wenzhou' })
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 's',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          }),
        )
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      await flushAsync()

      expect(createQuoteRegionMock).toHaveBeenCalledTimes(1)
      expect(activeDialog()).toBeNull()

      await openCreateDialog()
      await pressEscapeOnModal()

      expect(confirmSpy).not.toHaveBeenCalled()
      expect(activeDialog()).toBeNull()
    } finally {
      bindAntdAppApi(null)
    }
  })

  it('表格使用 small + bordered、排序号右对齐 tabular-nums，空态渲染共享 EmptyState', async () => {
    await renderPage()
    expect(container.querySelector('.ant-table-small')).toBeTruthy()
    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()
    expect(
      container.querySelectorAll('th.tabular-nums').length,
    ).toBeGreaterThanOrEqual(2)

    listQuoteRegionsMock.mockResolvedValue(pageOf([]))
    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.module-table-refresh-button',
    )
    await act(async () => {
      refreshButton?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flushAsync()
    expect(
      container.querySelector('[data-testid="empty-state-no-data"]'),
    ).toBeTruthy()
    expect(container.textContent).toContain('暂无可维护的取价地区')
  })
})
