// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { LengthPremiumRecord } from '@/api/master/length-premiums'
import { LengthPremiumPage } from './LengthPremiumPage'

const {
  listLengthPremiumsMock,
  createLengthPremiumMock,
  updateLengthPremiumMock,
  deleteLengthPremiumMock,
} = vi.hoisted(() => ({
  listLengthPremiumsMock: vi.fn(),
  createLengthPremiumMock: vi.fn(),
  updateLengthPremiumMock: vi.fn(),
  deleteLengthPremiumMock: vi.fn(),
}))

vi.mock('@/api/master/length-premiums', async (importActual) => {
  const actual =
    await importActual<typeof import('@/api/master/length-premiums')>()
  return {
    ...actual,
    listLengthPremiums: listLengthPremiumsMock,
    createLengthPremium: createLengthPremiumMock,
    updateLengthPremium: updateLengthPremiumMock,
    deleteLengthPremium: deleteLengthPremiumMock,
  }
})

const permissionsState = vi.hoisted(() => ({
  current: [
    'length-premiums:read',
    'length-premiums:create',
    'length-premiums:update',
    'length-premiums:delete',
  ] as readonly string[],
}))

vi.mock('@/hooks/usePermission', () => ({
  usePermissions: () => permissionsState.current,
}))

vi.mock('@/hooks/useDefaultPageSize', () => ({
  useDefaultPageSize: () => 10,
}))

const EXISTING: LengthPremiumRecord = {
  id: '1234567890123456789',
  lengthName: '12米',
  premium: 30,
  sortOrder: 1,
  status: 'NORMAL',
  remark: '原 yml 配置',
  // 打印规格后缀：编辑时若被前端丢掉，后端「null=保持」会把库里旧值留下而页面显示为空，
  // 因此这里刻意带值，用「只改加价」的用例锁定「后缀不丢失」。
  specSuffix: '*12',
  createdAt: '2026-01-02T03:04:05',
  updatedAt: '2026-01-03T04:05:06',
}

function pageOf(content: LengthPremiumRecord[], total = content.length) {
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

describe('定尺加价维护页', () => {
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
      'length-premiums:read',
      'length-premiums:create',
      'length-premiums:update',
      'length-premiums:delete',
    ]
    listLengthPremiumsMock.mockResolvedValue(pageOf([EXISTING]))
    createLengthPremiumMock.mockResolvedValue(EXISTING)
    updateLengthPremiumMock.mockResolvedValue(EXISTING)
    deleteLengthPremiumMock.mockResolvedValue(undefined)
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
          createElement(LengthPremiumPage),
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
    expect(overlayText(), '新增弹窗应打开').toContain('新增定尺加价')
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
    expect(overlayText(), '编辑弹窗应打开').toContain('编辑定尺加价')
  }

  it('加载列表并展示定尺、加价正负号、排序号、状态与业务口径说明', async () => {
    listLengthPremiumsMock.mockResolvedValue(
      pageOf([
        EXISTING,
        {
          ...EXISTING,
          id: '9876543210987654321',
          lengthName: '9米',
          premium: -20,
        },
      ]),
    )
    await renderPage()

    expect(listLengthPremiumsMock).toHaveBeenCalledWith(
      { status: undefined, keyword: undefined, page: 0, size: 10 },
      expect.anything(),
    )
    expect(container.textContent).toContain('12米')
    expect(container.textContent).toContain('+30')
    expect(container.textContent).toContain('-20')
    expect(container.textContent).toContain('正常')
    expect(container.textContent).toContain('原 yml 配置')
    expect(container.textContent).toContain('加价按「元/吨」计入匹配价')
    // 页脚不再重复渲染与分页总数重复的「记录数：N」，仅展示正常条数分解。
    expect(container.textContent).not.toContain('记录数：2')
    expect(container.textContent).toContain('正常数：2')
  })

  it('新增弹窗必填校验给出中文提示且必填项带可见星号', async () => {
    await renderPage()
    await openCreateDialog()

    expect(
      document.body.querySelectorAll('[role="dialog"] .ant-form-item-required')
        .length,
    ).toBeGreaterThanOrEqual(4)
    await clickButton('保存', document.body)

    expect(overlayText()).toContain('请输入定尺名称')
    expect(overlayText()).toContain('请输入加价')
    expect(overlayText()).toContain('请输入排序号')
    expect(createLengthPremiumMock).not.toHaveBeenCalled()
  })

  it('超长定尺名称即时提示 32 字符上限', async () => {
    await renderPage()
    await openCreateDialog()

    await setTextValue(overlayInput('lengthName'), 'a'.repeat(33))
    await setTextValue(overlayInput('premium'), '30')
    await setTextValue(overlayInput('sortOrder'), '2')
    await clickButton('保存', document.body)

    expect(overlayText()).toContain('定尺名称不能超过32个字符')
    expect(createLengthPremiumMock).not.toHaveBeenCalled()
  })

  it('定尺名称重复即时提示（不依赖后端 422）', async () => {
    await renderPage()
    await openCreateDialog()

    await setTextValue(overlayInput('lengthName'), ' 12米 ')
    await setTextValue(overlayInput('premium'), '30')
    await setTextValue(overlayInput('sortOrder'), '2')
    await clickButton('保存', document.body)

    expect(overlayText()).toContain(
      '定尺「12米」已存在加价规则，请改为编辑既有记录',
    )
    expect(createLengthPremiumMock).not.toHaveBeenCalled()
  })

  it('新增成功后提交 trim 过的载荷并刷新列表', async () => {
    await renderPage()
    await openCreateDialog()

    await setTextValue(overlayInput('lengthName'), ' 9米 ')
    await setTextValue(overlayInput('premium'), '30')
    await setTextValue(overlayInput('sortOrder'), '2')
    await setTextValue(overlayInput('remark'), '   ')
    await clickButton('保存', document.body)

    expect(createLengthPremiumMock).toHaveBeenCalledWith({
      lengthName: '9米',
      premium: 30,
      sortOrder: 2,
      status: 'NORMAL',
      specSuffix: '',
    })
    expect(activeDialog()).toBeNull()
    expect(listLengthPremiumsMock.mock.calls.length).toBeGreaterThan(1)
  })

  it('负加价合法：优惠定尺可保存并原样下发', async () => {
    await renderPage()
    await openCreateDialog()

    await setTextValue(overlayInput('lengthName'), '9米')
    await setTextValue(overlayInput('premium'), '-30')
    await setTextValue(overlayInput('sortOrder'), '2')
    await clickButton('保存', document.body)

    expect(createLengthPremiumMock).toHaveBeenCalledWith({
      lengthName: '9米',
      premium: -30,
      sortOrder: 2,
      status: 'NORMAL',
      specSuffix: '',
    })
  })

  it('编辑回填后按原雪花 ID 字符串提交更新（状态可改「禁用」）', async () => {
    await renderPage()
    await openEditDialog()

    expect(overlayInput('lengthName').value).toBe('12米')
    expect(overlayInput('premium').value).toBe('30')
    expect(overlayInput('sortOrder').value).toBe('1')
    expect(overlayInput('specSuffix').value).toBe('*12')
    expect(overlayInput('specSuffix').maxLength).toBe(16)

    await chooseOverlaySelectOption('status', '禁用')
    await setTextValue(overlayInput('premium'), '-15')
    await clickButton('保存', document.body)

    expect(updateLengthPremiumMock).toHaveBeenCalledWith(
      '1234567890123456789',
      {
        lengthName: '12米',
        premium: -15,
        sortOrder: 1,
        status: 'DISABLED',
        remark: '原 yml 配置',
        specSuffix: '*12',
      },
    )
    expect(createLengthPremiumMock).not.toHaveBeenCalled()
  })

  it('清空打印规格后缀时显式回传空串', async () => {
    await renderPage()
    await openEditDialog()

    await setTextValue(overlayInput('specSuffix'), '')
    await clickButton('保存', document.body)

    expect(updateLengthPremiumMock).toHaveBeenCalledWith(
      '1234567890123456789',
      expect.objectContaining({ specSuffix: '' }),
    )
  })

  it('列表展示打印规格后缀，空值显示统一破折号占位符', async () => {
    listLengthPremiumsMock.mockResolvedValue(
      pageOf([
        EXISTING,
        {
          ...EXISTING,
          id: '9876543210987654321',
          lengthName: '9米',
          premium: 0,
          specSuffix: null,
        },
      ]),
    )
    await renderPage()

    expect(container.textContent).toContain('打印规格后缀')
    expect(container.textContent).toContain('*12')
    const cells = [...container.querySelectorAll('td')].map(
      (cell) => cell.textContent?.trim() ?? '',
    )
    expect(cells).toContain('—')
  })

  it('编辑自身不会误报定尺名称重复', async () => {
    await renderPage()
    await openEditDialog()

    await clickButton('保存', document.body)

    expect(overlayText()).not.toContain('已存在加价规则')
    expect(updateLengthPremiumMock).toHaveBeenCalledTimes(1)
  })

  it('支持行内快捷禁用/启用切换', async () => {
    await renderPage()

    await clickButton('禁用')
    await clickButton('确定', document.body)

    expect(updateLengthPremiumMock).toHaveBeenCalledWith(
      '1234567890123456789',
      expect.objectContaining({ status: 'DISABLED', specSuffix: '*12' }),
    )
  })

  it('删除有二次确认，取消不发请求，确认后按 ID 删除', async () => {
    await renderPage()

    await clickButton('删除')

    const confirmText = document.body.textContent ?? ''
    expect(confirmText).toContain('确定删除定尺加价「12米」吗？')
    await clickButton('取消', document.body)
    expect(deleteLengthPremiumMock).not.toHaveBeenCalled()

    await clickButton('删除')
    await clickButton('确定', document.body)
    expect(deleteLengthPremiumMock).toHaveBeenCalledWith('1234567890123456789')
  })

  it('按状态筛选选定后立即自动查询（无需再点搜索）', async () => {
    await renderPage()
    listLengthPremiumsMock.mockClear()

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

    expect(listLengthPremiumsMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DISABLED', page: 0 }),
      expect.anything(),
    )
  })

  it('无写权限时隐藏新增、编辑、禁用与删除按钮及操作列（RBAC 写守卫）', async () => {
    permissionsState.current = ['length-premiums:read']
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
    listLengthPremiumsMock.mockResolvedValue(pageOf([EXISTING], 25))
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

    expect(listLengthPremiumsMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, size: 10 }),
      expect.anything(),
    )
  })

  it('加载失败时给出错误提示与重试入口', async () => {
    listLengthPremiumsMock.mockRejectedValue(new Error('定尺加价加载失败'))
    await renderPage()

    expect(container.textContent).toContain('定尺加价加载失败')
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
    expect(keywordInput?.getAttribute('aria-label')).toBe('搜索定尺名称或备注')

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
      'lengthName',
      'premium',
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
      '新增定尺加价',
    )
    expect(document.querySelector('.ant-modal-close')).toBeTruthy()

    await pressEscapeOnModal()

    expect(activeDialog()).toBeNull()
    expect(createLengthPremiumMock).not.toHaveBeenCalled()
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

      await setTextValue(overlayInput('lengthName'), '10米')
      await setTextValue(overlayInput('premium'), '20')
      await setTextValue(overlayInput('sortOrder'), '2')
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

      expect(createLengthPremiumMock).toHaveBeenCalledTimes(1)
      expect(activeDialog()).toBeNull()

      await openCreateDialog()
      await pressEscapeOnModal()

      expect(confirmSpy).not.toHaveBeenCalled()
      expect(activeDialog()).toBeNull()
    } finally {
      bindAntdAppApi(null)
    }
  })

  it('表格使用 small + bordered、加价与排序号右对齐 tabular-nums，空态渲染共享 EmptyState', async () => {
    await renderPage()
    expect(container.querySelector('.ant-table-small')).toBeTruthy()
    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()
    expect(
      container.querySelectorAll('th.tabular-nums').length,
    ).toBeGreaterThanOrEqual(3)

    listLengthPremiumsMock.mockResolvedValue(pageOf([]))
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
    expect(container.textContent).toContain('暂无可维护的定尺加价')
  })
})
