// @vitest-environment jsdom

import { Form } from 'antd'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { ProjectOpeningBalanceRecord } from '@/api/finance/project-opening-balances'
import { ProjectOpeningBalanceEditorOverlay } from './ProjectOpeningBalanceEditorOverlay'
import { ProjectOpeningBalanceTable } from './ProjectOpeningBalanceTable'
import type { ProjectOpeningBalanceFormValues } from './project-opening-balance-model'

const createOpeningBalanceMock = vi.hoisted(() => vi.fn())
const updateOpeningBalanceMock = vi.hoisted(() => vi.fn())

vi.mock('@/api/finance/project-opening-balances', async (importActual) => {
  const actual =
    await importActual<
      typeof import('@/api/finance/project-opening-balances')
    >()
  return {
    ...actual,
    createProjectOpeningBalance: createOpeningBalanceMock,
    updateProjectOpeningBalance: updateOpeningBalanceMock,
  }
})

const lockedAllocatedRecord: ProjectOpeningBalanceRecord = {
  id: '9001',
  balanceNo: 'OB-2026-0001',
  projectId: '101',
  projectName: '项目甲',
  projectCode: 'XM-01',
  customerId: '201',
  customerName: '客户甲',
  settlementCompanyId: '10',
  settlementCompanyName: '主体A',
  balanceType: 'RECEIVABLE',
  cutoffDate: '2025-12-31',
  openingAmount: 10000,
  settledAmount: 3000,
  remainingAmount: 7000,
  status: 'CONFIRMED',
  legacyDocNo: 'DOC-1',
  confirmedAt: '2026-01-01T10:00:00',
  confirmedByName: '管理员',
  remark: '测试期初',
  version: 1,
} as unknown as ProjectOpeningBalanceRecord

function EditorHost({
  open,
  canConfirm,
  onSaved,
}: {
  open: boolean
  canConfirm: boolean
  onSaved: () => Promise<void>
}) {
  const [form] = Form.useForm<ProjectOpeningBalanceFormValues>()
  return createElement(ProjectOpeningBalanceEditorOverlay, {
    open,
    editingRecord: null,
    form,
    projectOptions: [
      {
        id: '101',
        value: '101',
        label: '项目甲',
        customerId: '201',
        projectCode: 'XM-01',
        projectName: '项目甲',
        settlementCompanyName: '主体A',
        allowedBrands: [],
        allowedMaterials: [],
      },
    ],
    customerNameById: new Map([['201', '客户甲']]),
    projectsLoading: false,
    canConfirm,
    onClose: vi.fn(),
    onSaved,
  })
}

vi.setConfig({ testTimeout: 20_000 })

describe('ProjectOpeningBalanceTable 与 ProjectOpeningBalanceEditorOverlay 修复回归', () => {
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
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    createOpeningBalanceMock.mockResolvedValue(lockedAllocatedRecord)
    updateOpeningBalanceMock.mockResolvedValue(lockedAllocatedRecord)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('分页渲染在 .module-table-shell 外侧，表格带 bordered/tabular-nums，禁用解锁按钮用 span 包裹', () => {
    act(() => {
      root.render(
        createElement(ProjectOpeningBalanceTable, {
          records: [lockedAllocatedRecord],
          total: 25,
          page: 1,
          pageSize: 20,
          loading: false,
          hasError: false,
          errorMessage: '',
          mutatingId: null,
          capabilities: {
            canCreate: true,
            canUpdate: true,
            canDelete: true,
            canConfirm: true,
          },
          onPageChange: vi.fn(),
          onRetry: vi.fn(),
          onEdit: vi.fn(),
          onConfirm: vi.fn(),
          onUnlock: vi.fn(),
          onDelete: vi.fn(),
        }),
      )
    })

    const shell = container.querySelector('.module-table-shell')
    const pagination = container.querySelector('.module-table-pagination')
    expect(shell).toBeTruthy()
    expect(pagination).toBeTruthy()
    expect(shell?.contains(pagination)).toBe(false)
    expect(shell?.querySelector('.ant-table-pagination')).toBeNull()
    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()
    expect(
      container.querySelectorAll('th.tabular-nums').length,
    ).toBeGreaterThanOrEqual(5)

    // 禁用态反确认解锁按钮必须包在 span 内，确保 Tooltip 可承接指针事件
    const unlockBtn = [...container.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('反确认解锁'),
    )
    expect(unlockBtn?.disabled).toBe(true)
    expect(unlockBtn?.parentElement?.tagName).toBe('SPAN')
  })

  it('空数据时渲染共享 EmptyState', () => {
    act(() => {
      root.render(
        createElement(ProjectOpeningBalanceTable, {
          records: [],
          total: 0,
          page: 1,
          pageSize: 20,
          loading: false,
          hasError: false,
          errorMessage: '',
          mutatingId: null,
          capabilities: {
            canCreate: true,
            canUpdate: true,
            canDelete: true,
            canConfirm: true,
          },
          onPageChange: vi.fn(),
          onRetry: vi.fn(),
          onEdit: vi.fn(),
          onConfirm: vi.fn(),
          onUnlock: vi.fn(),
          onDelete: vi.fn(),
        }),
      )
    })

    expect(
      container.querySelector('[data-testid="empty-state-no-data"]'),
    ).toBeTruthy()
  })

  it('无确认权限时「保存草稿」按钮升级为 primary 主操作', () => {
    act(() => {
      root.render(
        createElement(EditorHost, {
          open: true,
          canConfirm: false,
          onSaved: vi.fn().mockResolvedValue(undefined),
        }),
      )
    })

    const draftBtn = [...container.querySelectorAll('button')].find(
      (btn) => btn.textContent?.replace(/\s/g, '') === '保存草稿',
    )
    expect(draftBtn).toBeTruthy()
    expect(draftBtn?.classList.contains('ant-btn-primary')).toBe(true)
  })
})
