// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { RoleResponse, UserAccountResponse } from '@/shared/schemas'
import { useAuthStore } from '@/stores/authStore'

/**
 * 系统设置 →「用户账号」「角色管理」两页的 UI/交互契约守卫。
 *
 * <p>守住的是那些**容易被后人改回去**的契约，而不是像素级 DOM：</p>
 * <ul>
 *   <li>骨架 B：`.surface-panel` + 单行工具栏（左筛选 / 右刷新 + 主按钮）；</li>
 *   <li>行内操作收敛为文字链接 + 「更多 ▾」，不再是一排异形图标按钮；</li>
 *   <li>行级 loading：只让正在变更的那一行转圈，**不得跨行**；</li>
 *   <li>页面内不渲染可见 h1~h4（`AppProPage` 已提供视觉隐藏的无障碍 h1）；</li>
 *   <li>弹层底栏固定「取消在左、主按钮在右」；</li>
 *   <li>角色弹层「基本信息」内容区收窄，任意页签下都能校验并保存。</li>
 * </ul>
 *
 * <p><b>查询方式</b>：一律按可访问名 / 可见文案 / `role` 定位，不写 `data-testid`，
 * 也不绑深层 DOM 路径；文案全部取自 `i18n.t(...)`，改文案或切语言都不会让用例假红。</p>
 */

const api = vi.hoisted(() => ({
  listRoles: vi.fn(),
  getRole: vi.fn(),
  getUserRoles: vi.fn(),
  listPermissions: vi.fn(),
  modalConfirm: vi.fn(),
}))

vi.mock('@/api/system/roles', () => ({
  listRoles: api.listRoles,
  getRole: api.getRole,
  createRole: vi.fn(),
  updateRole: vi.fn(),
  updateRolePermissions: vi.fn(),
  updateRoleStatus: vi.fn(),
  deleteRole: vi.fn(),
}))

vi.mock('@/api/system/user-roles', () => ({
  getUserRoles: api.getUserRoles,
  updateUserRoles: vi.fn(),
}))

vi.mock('@/api/system/permissions', () => ({
  listPermissions: api.listPermissions,
}))

vi.mock('@/utils/antd-app', () => ({
  message: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
  modal: { confirm: api.modalConfirm },
}))

import { ModalFooterActions } from './modal-footer-actions'
import { RoleEditorOverlay } from './RoleEditorOverlay'
import { RolePermissionOverlay } from './RolePermissionOverlay'
import { RoleTableCard } from './RoleTableCard'
import { UserAccountEditorModal } from './UserAccountEditorModal'
import { UserAccountTableCard } from './UserAccountTableCard'
import { UserRoleAssignmentModal } from './UserRoleAssignmentModal'

/** 取 zh-CN 文案：断言一律走 i18n 取值，不硬编码中文串。 */
const t = (key: string, options?: Record<string, unknown>) =>
  options ? i18n.t(key, options) : i18n.t(key)

const makeUser = (
  overrides: Partial<UserAccountResponse> = {},
): UserAccountResponse =>
  ({
    id: 'u1',
    loginName: 'admin',
    userName: '管理员',
    mobile: '13800000000',
    status: 'NORMAL',
    lastLoginDate: null,
    ...overrides,
  }) as unknown as UserAccountResponse

const ROLE = {
  id: 'r1',
  code: 'SALES',
  name: '业务员',
  description: null,
  status: 'NORMAL',
  builtin: true,
  permissionCount: 3,
  userCount: 1,
} as unknown as RoleResponse

const CATALOG = [
  {
    code: 'sales-orders:read',
    resource: 'sales-orders',
    action: 'read',
    field: null,
    description: null,
  },
]

/* ─────────────────────────── 语义查询工具 ─────────────────────────── */

const normalize = (value: string | null | undefined) =>
  (value ?? '').replace(/\s+/g, '').trim()

/** 文档内全部按钮的可见文案（按文档顺序）。 */
const buttonNames = (): string[] =>
  Array.from(document.querySelectorAll('button'))
    .map((node) => normalize(node.textContent))
    .filter(Boolean)

/** 按可见文案取按钮（antd 会在 CJK 之间插空格，故统一去空白后比较）。 */
const buttonByText = (text: string): HTMLButtonElement | null => {
  const target = normalize(text)
  return (
    Array.from(document.querySelectorAll('button')).find(
      (node) => normalize(node.textContent) === target,
    ) ?? null
  )
}

/** 按可访问名取元素。 */
const byAriaLabel = (label: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[aria-label="${label}"]`)

/** 按 `role` 取元素（tab / menuitem / menu 等）。 */
const byRole = (role: string): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>(`[role="${role}"]`))

/**
 * 按可见 label 文案取表单控件：antd `Form.Item` 会渲染 `label[for=id]`，
 * 因此可以做到「按标签名取控件」而不依赖输入框在 DOM 里的位置。
 */
const fieldByLabel = (label: string): HTMLInputElement | null => {
  const target = normalize(label)
  for (const node of document.querySelectorAll('label[for]')) {
    if (normalize(node.textContent) !== target) continue
    const id = node.getAttribute('for')
    const field =
      id === null
        ? null
        : document.querySelector<HTMLInputElement>(`[id="${id}"]`)
    if (field) return field
  }
  return null
}

/** 真实输入：React 受控组件必须走原生 setter + input 事件。 */
const typeInto = async (field: HTMLInputElement, value: string) => {
  await act(async () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )
    descriptor?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
  })
}

const click = async (node: HTMLElement | null) => {
  if (!node) throw new Error('待点击元素不存在')
  await act(async () => {
    node.click()
    await Promise.resolve()
  })
}

describe('用户账号 / 角色管理 两页 UI 与交互契约', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (!window.matchMedia) {
      window.matchMedia = (query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    }
    // 表格行内按钮按权限码显隐：这里给全量权限，聚焦「渲染与交互」本身。
    useAuthStore.setState({
      user: { id: 'me', loginName: 'admin', permissions: ['*'] },
    })
    api.listRoles.mockResolvedValue({
      content: [{ id: 'r1', code: 'SALES', name: '业务员' }],
      totalElements: 1,
    })
    api.getRole.mockResolvedValue({
      ...ROLE,
      permissions: ['sales-orders:read'],
    })
    api.getUserRoles.mockResolvedValue(['r1'])
    api.listPermissions.mockResolvedValue(CATALOG)
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    queryClient.clear()
    vi.clearAllMocks()
  })

  const render = async (node: ReactElement) => {
    act(() => {
      root.render(
        createElement(QueryClientProvider, { client: queryClient }, node),
      )
    })
    await flush()
  }

  const flush = async () => {
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
    }
  }

  const renderUserTable = (options: {
    users: UserAccountResponse[]
    mutatingId?: string | null
  }) =>
    render(
      createElement(UserAccountTableCard, {
        users: options.users,
        loading: false,
        refreshing: false,
        keywordInput: '',
        status: undefined,
        page: 1,
        pageSize: 20,
        total: options.users.length,
        mutatingId: options.mutatingId ?? null,
        onKeywordInputChange: () => {},
        onKeywordSearch: () => {},
        onStatusChange: () => {},
        onPageChange: () => {},
        onRefresh: () => {},
        onCreate: () => {},
        onEdit: () => {},
        onReset: () => {},
        onRoles: () => {},
        onToggleStatus: () => {},
        onDelete: () => {},
      }),
    )

  const renderRoleTable = (roles: RoleResponse[]) =>
    render(
      createElement(RoleTableCard, {
        roles,
        loading: false,
        refreshing: false,
        keywordInput: '',
        status: undefined,
        page: 1,
        pageSize: 20,
        total: roles.length,
        mutatingId: null,
        onKeywordInputChange: () => {},
        onKeywordSearch: () => {},
        onStatusChange: () => {},
        onPageChange: () => {},
        onRefresh: () => {},
        onCreate: () => {},
        onEdit: () => {},
        onClone: () => {},
        onPermissions: () => {},
        onToggleStatus: () => {},
        onDelete: () => {},
      }),
    )

  // ─────────────────────── 骨架 B 与行内操作收敛 ───────────────────────

  it('用户账号页：白卡单面板 + 单行工具栏（右刷新/主按钮）+ 行内三枚文字链接', async () => {
    await renderUserTable({ users: [makeUser()] })

    // 骨架 B：白卡 + 工具栏 + 主按钮在 `__actions` 内（该类自带 margin-inline-start:auto）
    const panel = container.querySelector('.surface-panel')
    expect(panel).toBeTruthy()
    expect(panel?.querySelector('.surface-toolbar')).toBeTruthy()
    const actions = panel?.querySelector('.surface-toolbar__actions')
    expect(actions).toBeTruthy()
    expect(normalize(actions?.textContent)).toBe(
      normalize(`${t('common.refresh')}${t('system.userAccount.newUser')}`),
    )

    // 行内操作：编辑 / 分配角色 / 更多（不再是一排图标按钮）
    expect(buttonByText(t('common.edit'))).toBeTruthy()
    expect(buttonByText(t('system.userAccount.assignRoles'))).toBeTruthy()
    expect(byAriaLabel(`${t('common.more')}: admin`)).toBeTruthy()
  })

  it('用户账号页：页面内不渲染可见大标题（只有 AppProPage 的隐藏 h1）', async () => {
    await renderUserTable({ users: [makeUser()] })
    expect(container.querySelector('h1, h2, h3, h4')).toBeNull()
    expect(
      container.querySelector('.surface-panel h1, .surface-panel h2'),
    ).toBeNull()
  })

  it('用户账号页：行级 loading 只转当前行，不跨行', async () => {
    await renderUserTable({
      users: [
        makeUser({ id: 'u1', loginName: 'admin' }),
        makeUser({ id: 'u2', loginName: 'buyer' }),
      ],
      mutatingId: 'u1',
    })

    const busy = byAriaLabel(`${t('common.more')}: admin`)
    const idle = byAriaLabel(`${t('common.more')}: buyer`)
    expect(busy?.className).toContain('ant-btn-loading')
    expect(idle?.className).not.toContain('ant-btn-loading')
  })

  it('用户账号页：「更多 ▾」是带 aria-haspopup 的菜单触发器，可访问名区分到行', async () => {
    await renderUserTable({ users: [makeUser()] })
    const trigger = byAriaLabel(`${t('common.more')}: admin`)
    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu')

    // 点开菜单：低代码操作（重置密码 / 停用 / 删除）都收在里面
    await click(trigger)
    await flush()
    const menuItems = byRole('menuitem').map((node) =>
      normalize(node.textContent),
    )
    expect(menuItems).toEqual(
      expect.arrayContaining([
        t('system.userAccount.resetPassword'),
        t('system.userAccount.disable'),
        t('common.delete'),
      ]),
    )
  })

  it('角色管理页：行内「配置权限 · 编辑 · 更多 ▾」，内置角色的删除项禁用', async () => {
    await renderRoleTable([ROLE])

    expect(buttonByText(t('system.role.configurePermissions'))).toBeTruthy()
    expect(buttonByText(t('common.edit'))).toBeTruthy()
    const statusTag = container.querySelector('.ant-tag-green')
    expect(statusTag?.textContent).toBe(t('system.role.statusNormal'))
    const trigger = byAriaLabel(`${t('common.more')}: ${ROLE.name}`)
    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu')

    await click(trigger)
    await flush()
    const deleteItem = byRole('menuitem').find(
      (node) => normalize(node.textContent) === normalize(t('common.delete')),
    )
    expect(deleteItem, '内置角色仍需展示「删除」项，但必须置灰').toBeTruthy()
    expect(deleteItem?.getAttribute('aria-disabled')).toBe('true')
  })

  // ───────────────────── 一级列表页：2026-12-09 重构契约 ─────────────────────

  it('用户账号页：表格白卡整屏承载 + 概览细带 + 状态平铺筛选 + 首列身份双行', async () => {
    await renderUserTable({ users: [makeUser()] })

    /*
     * `.user-role-table-panel` 不只是个样式钩子：它把高度逐级传给
     * `.ant-table-wrapper > .ant-spin > .ant-spin-container`，最后让分页器吃
     * `margin-top: auto` 锚定在白卡底部。少了它，数据只有 1~2 条时分页器会悬在
     * 首行下方十几像素处、下面留一大片空白（改造前的原始 bug）。
     */
    expect(container.querySelector('.user-role-table-panel')).toBeTruthy()

    // 搜索：不再是带右侧方框分隔按钮的 `Input.Search`
    expect(container.querySelector('.ant-input-search')).toBeNull()
    // 状态筛选：3 态平铺 `Segmented`（比下拉少一次点击），且首项是「全部」
    const segmented = container.querySelector('.ant-segmented')
    expect(segmented).toBeTruthy()
    expect(normalize(segmented?.textContent)).toContain(
      normalize(t('system.userAccount.filterAll')),
    )

    // 概览细带：未筛选 + 当前页含全部数据 → 给精确的正常/禁用拆分
    const strip = container.querySelector('.user-role-summary-strip')
    expect(strip).toBeTruthy()
    expect(normalize(strip?.textContent)).toBe(
      normalize(
        [
          t('common.total', { count: 1 }),
          t('system.userAccount.statusNormal'),
          '1',
          t('system.userAccount.statusDisabled'),
          '0',
        ].join(''),
      ),
    )

    // 首列：首字头像 + 姓名主行 + 登录名副行（不再是两列等重的白字）
    expect(
      container.querySelector('.user-role-identity__avatar')?.textContent,
    ).toBe('管')
    expect(
      normalize(
        container.querySelector('.user-role-identity__primary')?.textContent,
      ),
    ).toBe(normalize(makeUser().userName))
    expect(
      normalize(
        container.querySelector('.user-role-identity__secondary')?.textContent,
      ),
    ).toBe('admin')
  })

  it('用户账号页：数据跨页或已筛选时，概览细带退化为「当前展示 N 条」而不编造分类数', async () => {
    // total(50) > 当前页行数(1)：接口不返回全局分类计数，只能诚实降级
    await render(
      createElement(UserAccountTableCard, {
        users: [makeUser()],
        loading: false,
        refreshing: false,
        keywordInput: '',
        status: 'NORMAL',
        page: 1,
        pageSize: 20,
        total: 50,
        mutatingId: null,
        onKeywordInputChange: () => {},
        onKeywordSearch: () => {},
        onStatusChange: () => {},
        onPageChange: () => {},
        onRefresh: () => {},
        onCreate: () => {},
        onEdit: () => {},
        onReset: () => {},
        onRoles: () => {},
        onToggleStatus: () => {},
        onDelete: () => {},
      }),
    )
    const strip = container.querySelector('.user-role-summary-strip')
    expect(normalize(strip?.textContent)).toContain(
      normalize(t('system.userAccount.summaryCurrentView', { count: 1 })),
    )
  })

  it('角色管理页：超级管理员的权限数显示「全部 (*)」，普通角色仍显示数字', async () => {
    const superAdmin = {
      ...ROLE,
      id: 'r0',
      code: 'SUPER_ADMIN',
      name: '超级管理员',
      builtin: true,
      permissionCount: 1,
    } as RoleResponse
    await renderRoleTable([superAdmin, ROLE])

    /*
     * 通配角色后端只存了一条 `*`，`permissionCount` 因此是 1 —— 直接渲染数字 1
     * 会让管理员以为超级管理员只有一项权限。这是信息错误，不是样式问题，
     * 所以必须有这条断言兜住。
     */
    const wildcard = container.querySelector(
      '.user-role-count-capsule--wildcard',
    )
    expect(wildcard?.textContent).toBe(t('system.role.permissionTotalAll'))
    // 普通角色（SALES，3 项）不受影响
    const caps = Array.from(
      container.querySelectorAll('.user-role-count-capsule'),
    ).map((node) => normalize(node.textContent))
    expect(caps).toContain('3')
  })

  it('角色管理页：首列合并为「徽标 + 名称主行 + 编码/内置副行」', async () => {
    await renderRoleTable([ROLE])
    expect(container.querySelector('.user-role-badge--builtin')).toBeTruthy()
    // 主行是角色名称（人认得的那个），编码退到副行
    expect(
      normalize(
        container.querySelector('.user-role-identity__primary')?.textContent,
      ),
    ).toBe(normalize(ROLE.name))
    const secondary = normalize(
      container.querySelector('.user-role-identity__secondary')?.textContent,
    )
    expect(secondary).toContain('SALES')
    expect(secondary).toContain(normalize(t('system.role.builtin')))
    /*
     * 编码与名称并成一列后是 6 列（身份 / 描述 / 状态 / 权限数 / 用户数 / 操作），
     * 改造前是 7 列、总宽 1220 —— 1280px 屏幕（含侧边栏）会被顶出横向滚动条。
     * 这条断言就是防止有人把「编码」重新拆回独立列。
     */
    expect(
      container.querySelectorAll('.ant-table-thead th').length,
      '编码不应再拆回独立列',
    ).toBe(6)
  })

  // ─────────────────────── 弹层：结构与底栏顺序 ───────────────────────

  it('用户账号弹层：基本信息 + 角色卡片网格 + 折叠有效权限预览，底栏取消在左', async () => {
    await render(
      createElement(UserAccountEditorModal, {
        open: true,
        user: null,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    /*
     * 两段各有一个二级标题，且文案**不重复**：改造前 `UserAccountEditorModal` 渲染
     * 「角色分配」、`UserRoleSelectionSection` 又渲染 `<label>所属角色</label>`，两层同义
     * 标题叠着。现在第二段只保留「所属角色」（兼作卡片区的可访问名），第一段仍是
     * 「基本信息」—— 标题大纲连续、不再断层，也不会出现两个同义标题。
     */
    const headings = Array.from(document.querySelectorAll('h2')).map((node) =>
      normalize(node.textContent),
    )
    expect(headings).toEqual([
      t('system.userAccount.wizardStepBasic'),
      t('system.userAccount.rolesLabel'),
    ])

    // 有效权限预览默认折叠（点开才拉角色详情）
    expect(normalize(document.body.textContent)).toContain(
      t('system.userAccount.effectivePermissions'),
    )

    /*
     * 角色选择已从「干瘪的多选下拉」升级为可点选的卡片网格：
     * 根节点是 `role="group"` + 所属角色文案，每张卡是 `<label>` 包原生 checkbox
     * —— 整卡可点且键盘完全可达，不用 `onClick` 挂在 div 上。
     */
    const roleGroup = document.querySelector<HTMLElement>(
      `[role="group"][aria-label="${t('system.userAccount.rolesLabel')}"]`,
    )
    expect(roleGroup, '角色选择区需提供 role=group 可访问名').toBeTruthy()
    const cards = roleGroup?.querySelectorAll('.user-role-card')
    expect(cards?.length).toBe(1)
    expect(normalize(cards?.[0]?.textContent)).toContain(normalize(ROLE.name))
    expect(normalize(cards?.[0]?.textContent)).toContain(ROLE.code)
    expect(
      cards?.[0]?.querySelector('input[type="checkbox"]'),
      '每张角色卡必须内置原生 checkbox（键盘可达）',
    ).toBeTruthy()

    const footer = buttonNames()
    expect(footer.slice(-2)).toEqual([t('common.cancel'), t('common.save')])
  })

  it('角色沉浸页：单屏双白卡（基本信息 + 权限配置），三列栅格不再留右半屏空白', async () => {
    await render(
      createElement(RoleEditorOverlay, {
        open: true,
        role: null,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    /*
     * 改造前是「居中 Modal + 双 Tab」：切到基本信息时左边只放 3 个输入框、
     * 右侧 ~680px 全是空白，而且改编码/名称与配权限被页签割裂、无法同屏对照。
     * 现在改为 WorkspaceOverlay 沉浸页 + 单屏双白卡。
     */
    expect(byRole('tab').length, '双 Tab 结构已取消').toBe(0)
    expect(document.querySelector('.workspace-overlay')).toBeTruthy()
    const surface = document.querySelector('.module-detail-surface--plan-b')
    expect(surface, '沉浸页必须复用方案 B 画布').toBeTruthy()
    // 身份卡 + 基本信息卡 + 权限配置卡
    expect(surface?.querySelectorAll('.module-detail-card').length).toBe(3)

    /*
     * 方案 B 会隐藏外层 `.workspace-overlay-header`（连同它的 ×），
     * 因此卡片顶栏的 × 是页面上**唯一**可见的关闭入口，必须有。
     */
    expect(
      document.querySelector('.module-detail-header__close'),
      '方案 B 下顶栏 × 是唯一可见关闭入口',
    ).toBeTruthy()

    // 基本信息改成三列横排栅格，窄栏类不再出现
    expect(document.querySelector('.role-basic-form-grid')).toBeTruthy()
    expect(document.querySelector('.role-form-basic-section')).toBeNull()
    // 两段内容同屏：模板条 + 三栏矩阵就在基本信息下方
    expect(document.querySelector('.role-template-strip')).toBeTruthy()
    expect(document.querySelector('.perm-matrix-shell')).toBeTruthy()
    expect(normalize(document.body.textContent)).toContain(
      t('system.role.wizardStepBasic'),
    )
    expect(normalize(document.body.textContent)).toContain(
      t('system.role.wizardStepPermissions'),
    )

    expect(buttonNames().slice(-2)).toEqual([
      t('common.cancel'),
      t('common.save'),
    ])
  })

  it('角色沉浸页：单屏下点保存会校验基本信息，补齐后一次提交成功', async () => {
    const onSave = vi.fn()
    await render(
      createElement(RoleEditorOverlay, {
        open: true,
        role: null,
        saving: false,
        onSave,
        onClose: () => {},
      }),
    )

    const codeField = fieldByLabel(t('system.role.code'))
    const nameField = fieldByLabel(t('system.role.name'))
    expect(codeField, '基本信息表单必须与权限矩阵同屏挂载').toBeTruthy()
    expect(nameField).toBeTruthy()

    // 必填未填：点保存不得提交
    await click(buttonByText(t('common.save')))
    await flush()
    expect(onSave).not.toHaveBeenCalled()

    await typeInto(codeField as HTMLInputElement, 'TEST_ROLE')
    await typeInto(nameField as HTMLInputElement, '测试角色')
    await click(buttonByText(t('common.save')))
    await flush()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]?.[0]?.payload?.code).toBe('TEST_ROLE')
  })

  it('独立「配置权限」弹窗：顶部有共享模板条，底栏取消在左', async () => {
    await render(
      createElement(RolePermissionOverlay, {
        role: ROLE,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    // 模板条是可按下的一组按钮（aria-pressed），与编辑弹层同一套组件
    const chips = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'),
    )
    expect(chips.length).toBeGreaterThan(0)
    expect(
      chips.every((node) => node.getAttribute('aria-pressed') !== null),
    ).toBe(true)
    expect(buttonNames().slice(-2)).toEqual([
      t('common.cancel'),
      t('common.save'),
    ])
  })

  it('独立「配置权限」弹窗：套用模板后保留可关闭的结果摘要提示', async () => {
    await render(
      createElement(RolePermissionOverlay, {
        role: ROLE,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    const firstChip = document.querySelector<HTMLButtonElement>(
      'button[aria-pressed]',
    )
    expect(firstChip).toBeTruthy()
    await click(firstChip)
    await flush()

    await click(buttonByText(t('system.role.templateApply')))
    await flush()

    const notice = document.querySelector('.role-template-notice')
    expect(notice).toBeTruthy()
    expect(notice?.textContent).toContain('已套用')
    expect(notice?.textContent).toContain('保留')
  })

  it('角色沉浸页：来源权限加载失败时禁止保存、不误报保存失败且点重试可恢复', async () => {
    api.getRole.mockRejectedValueOnce(new Error('boom'))
    await render(
      createElement(RoleEditorOverlay, {
        open: true,
        role: ROLE,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    /*
     * 权限来源没加载出来时 `saveRole` 仍会调 `updateRolePermissions`，
     * 把「没加载出来」当成「用户清空了」就会把角色已有授权覆盖成空 ——
     * 因此这里宁可禁用保存。
     */
    const saveButton = buttonByText(t('common.save'))
    expect(saveButton).toBeTruthy()
    expect(saveButton?.disabled).toBe(true)

    // 权限卡直接给出错误提示，而不是永远转骨架屏，且不再误报「保存权限失败」
    const bodyText = normalize(document.body.textContent)
    expect(bodyText).toContain(t('system.role.loadFailed'))
    expect(bodyText).not.toContain(t('system.role.permissionsSaveFailed'))

    const retryButton = buttonByText(t('common.retry'))
    expect(retryButton).toBeTruthy()
    api.getRole.mockResolvedValueOnce({
      ...ROLE,
      permissions: ['sales-orders:read'],
    })
    await click(retryButton)
    await flush()

    expect(buttonByText(t('common.save'))?.disabled).toBe(false)
    expect(document.querySelector('.perm-matrix-shell')).toBeTruthy()
  })

  it('独立「配置权限」页：加载失败时不误报保存失败且提供重试恢复', async () => {
    api.getRole.mockRejectedValueOnce(new Error('network error'))
    await render(
      createElement(RolePermissionOverlay, {
        role: ROLE,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    const bodyText = normalize(document.body.textContent)
    expect(bodyText).toContain(t('system.role.loadFailed'))
    expect(bodyText).not.toContain(t('system.role.permissionsSaveFailed'))
    expect(buttonByText(t('common.save'))?.disabled).toBe(true)

    const retryButton = buttonByText(t('common.retry'))
    expect(retryButton).toBeTruthy()
    api.getRole.mockResolvedValueOnce({
      ...ROLE,
      permissions: ['sales-orders:read'],
    })
    await click(retryButton)
    await flush()

    expect(buttonByText(t('common.save'))?.disabled).toBe(false)
    expect(document.querySelector('.perm-matrix-shell')).toBeTruthy()
  })

  it('用户账号与角色管理表格均带 bordered，编辑用户弹窗使用 centered', async () => {
    await renderUserTable({ users: [makeUser()] })
    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()

    await renderRoleTable([ROLE])
    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()

    await render(
      createElement(UserAccountEditorModal, {
        open: true,
        user: null,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )
    expect(document.querySelector('.ant-modal-centered')).toBeTruthy()
  })

  it('分配角色弹窗：存在未保存改动时关闭触发二次确认，无改动或改回原值直接关闭', async () => {
    const onClose = vi.fn()
    await render(
      createElement(UserRoleAssignmentModal, {
        user: makeUser(),
        onSaved: () => {},
        onClose,
      }),
    )

    expect(document.querySelector('.ant-modal-centered')).toBeTruthy()

    // 未做任何改动：点取消直接关闭，不弹确认
    await click(buttonByText(t('common.cancel')))
    await flush()
    expect(api.modalConfirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)

    onClose.mockClear()

    // 取消勾选 r1 → 产生未保存改动
    const roleCheckbox = document.querySelector<HTMLInputElement>(
      '.user-role-card input[type="checkbox"]',
    )
    expect(roleCheckbox).toBeTruthy()
    await click(roleCheckbox)
    await flush()

    // 点取消 → 触发未保存修改确认框，未立即关闭
    await click(buttonByText(t('common.cancel')))
    await flush()
    expect(onClose).not.toHaveBeenCalled()
    expect(api.modalConfirm).toHaveBeenCalledTimes(1)
    expect(api.modalConfirm.mock.calls[0]?.[0]).toMatchObject({
      title: t('common.unsavedChangesTitle'),
      okText: t('common.discardChanges'),
    })

    // 确认放弃后关闭
    act(() => {
      api.modalConfirm.mock.calls[0]?.[0]?.onOk?.()
    })
    expect(onClose).toHaveBeenCalledTimes(1)

    // 再次勾回原值 r1 → 不再视为脏数据
    onClose.mockClear()
    api.modalConfirm.mockClear()
    await click(roleCheckbox)
    await flush()
    await click(buttonByText(t('common.cancel')))
    await flush()
    expect(api.modalConfirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('CSS 契约：user-role-page.css 使用 AntD v6 .ant-collapse-body 且弹层 body 可滚动，oplog-summary 不裁剪', () => {
    const userRoleCss = readFileSync(
      resolve(process.cwd(), 'src/views/system/user-role-page.css'),
      'utf8',
    )
    expect(userRoleCss).not.toContain('.ant-collapse-content-box')
    expect(userRoleCss).toContain(
      '.user-role-selection__preview .ant-collapse-body',
    )
    expect(userRoleCss).toMatch(
      /\.user-role-modal \.ant-modal-body\s*\{[^}]*max-height:\s*min\(70dvh,\s*640px\)/,
    )
    expect(userRoleCss).toMatch(
      /\.user-role-modal \.ant-modal-body\s*\{[^}]*overflow-y:\s*auto/,
    )

    const opLogCss = readFileSync(
      resolve(process.cwd(), 'src/views/system/operation-log-page.css'),
      'utf8',
    )
    expect(opLogCss).toMatch(
      /\.oplog-summary\s*\{[^}]*min-height:\s*96px;[^}]*height:\s*auto;/,
    )
    expect(opLogCss).not.toMatch(/\.oplog-summary\s*\{[^}]*overflow:\s*hidden/)
  })

  it('弹层底栏：取消在左、主按钮在右，且主按钮文案可覆盖', async () => {
    await render(
      createElement(ModalFooterActions, {
        saving: false,
        submitLabel: t('common.confirm'),
        onSubmit: () => {},
        onClose: () => {},
      }),
    )
    expect(buttonNames()).toEqual([t('common.cancel'), t('common.confirm')])
  })
})
