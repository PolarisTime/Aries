// @vitest-environment jsdom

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
  modal: { confirm: vi.fn() },
}))

import { ModalFooterActions } from './modal-footer-actions'
import { RoleEditorModal } from './RoleEditorModal'
import { RolePermissionMatrixModal } from './RolePermissionMatrixModal'
import { RoleTableCard } from './RoleTableCard'
import { UserAccountEditorModal } from './UserAccountEditorModal'
import { UserAccountTableCard } from './UserAccountTableCard'

/** 取 zh-CN 文案：断言一律走 i18n 取值，不硬编码中文串。 */
const t = (key: string, options?: Record<string, unknown>) =>
  i18n.t(key, options)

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

  // ─────────────────────── 弹层：结构与底栏顺序 ───────────────────────

  it('用户账号弹层：一屏两段（基本信息 / 角色分配）+ 折叠有效权限预览，底栏取消在左', async () => {
    await render(
      createElement(UserAccountEditorModal, {
        open: true,
        user: null,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    // 两段小标题都在同一屏里（不再分步）
    const headings = Array.from(document.querySelectorAll('h2')).map((node) =>
      normalize(node.textContent),
    )
    expect(headings).toEqual(
      expect.arrayContaining([
        t('system.userAccount.wizardStepBasic'),
        t('system.userAccount.wizardStepRoles'),
      ]),
    )
    // 有效权限预览默认折叠（点开才拉角色详情）
    expect(normalize(document.body.textContent)).toContain(
      t('system.userAccount.effectivePermissions'),
    )
    // 角色下拉已就绪
    expect(fieldByLabel(t('system.userAccount.rolesLabel'))).toBeTruthy()

    const footer = buttonNames()
    expect(footer.slice(-2)).toEqual([t('common.cancel'), t('common.save')])
  })

  it('角色弹层：双 Tab（基本信息 | 权限配置），基本信息内容区收窄成窄栏', async () => {
    await render(
      createElement(RoleEditorModal, {
        open: true,
        role: null,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    const tabs = byRole('tab').map((node) => normalize(node.textContent))
    expect(tabs).toEqual([
      t('system.role.wizardStepBasic'),
      t('system.role.wizardStepPermissions'),
    ])
    // max-width: 560px 只加在「基本信息」内容区，不是把整个弹层压窄
    expect(document.querySelector('.role-form-basic-section')).toBeTruthy()
    expect(buttonNames().slice(-2)).toEqual([
      t('common.cancel'),
      t('common.save'),
    ])
  })

  it('角色弹层：停在「权限配置」页签时点保存，仍会校验「基本信息」并成功提交', async () => {
    const onSave = vi.fn()
    await render(
      createElement(RoleEditorModal, {
        open: true,
        role: null,
        saving: false,
        onSave,
        onClose: () => {},
      }),
    )

    // 切到权限页签（此时基本信息页签不可见）
    const permissionTab =
      byRole('tab').find(
        (node) =>
          normalize(node.textContent) ===
          t('system.role.wizardStepPermissions'),
      ) ?? null
    await click(permissionTab)
    await flush()

    // 基本信息页签虽然不可见，但表单必须仍然挂载 —— 否则保存会静默失败
    const codeField = fieldByLabel(t('system.role.code'))
    const nameField = fieldByLabel(t('system.role.name'))
    expect(codeField, '基本信息表单在权限页签下也必须挂载').toBeTruthy()
    expect(nameField).toBeTruthy()

    // 必填未填：点保存不得提交
    await click(buttonByText(t('common.save')))
    await flush()
    expect(onSave).not.toHaveBeenCalled()

    // 补齐后从权限页签直接保存即可成功（不必回到基本信息页签）
    await typeInto(codeField as HTMLInputElement, 'TEST_ROLE')
    await typeInto(nameField as HTMLInputElement, '测试角色')
    await click(buttonByText(t('common.save')))
    await flush()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]?.[0]?.payload?.code).toBe('TEST_ROLE')
  })

  it('独立「配置权限」弹窗：顶部有共享模板条，底栏取消在左', async () => {
    await render(
      createElement(RolePermissionMatrixModal, {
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
      createElement(RolePermissionMatrixModal, {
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

  it('角色弹层：来源权限加载失败时禁止保存（否则会把该角色授权清空）', async () => {
    api.getRole.mockRejectedValue(new Error('boom'))
    await render(
      createElement(RoleEditorModal, {
        open: true,
        role: ROLE,
        saving: false,
        onSave: () => {},
        onClose: () => {},
      }),
    )

    const saveButton = buttonByText(t('common.save'))
    expect(saveButton).toBeTruthy()
    expect(saveButton?.disabled).toBe(true)

    // 权限页签明确报错，而不是永远转骨架屏
    const permissionTab =
      byRole('tab').find(
        (node) =>
          normalize(node.textContent) ===
          t('system.role.wizardStepPermissions'),
      ) ?? null
    await click(permissionTab)
    await flush()
    expect(normalize(document.body.textContent)).toContain(
      t('system.role.loadFailed'),
    )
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
