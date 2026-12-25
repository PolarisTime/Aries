// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { fetchCustomerOptions } from '@/api/master/customer-options'
import {
  fetchAllEnabledProjectOptions,
  fetchProjectOptions,
} from '@/api/master/project-options'
import {
  deleteSalesContract,
  listSalesContracts,
  updateSalesContractStatus,
} from '@/api/sales/sales-contracts'
import { bindAntdAppApi } from '@/utils/antd-app'
import { SalesContractPage } from './SalesContractPage'

interface AttachmentModalProps {
  open: boolean
  moduleKey: string
  recordId: string
  onClose: () => void
}

/** 附件弹层在页面里始终挂载，这里只记录最近一次收到的 props 用于断言目标合同。 */
const attachmentModalSpy = vi.hoisted(() => ({
  latest: null as AttachmentModalProps | null,
}))

vi.mock('@/views/modules/components/ModuleAttachmentModal', () => ({
  ModuleAttachmentModal: (props: AttachmentModalProps) => {
    attachmentModalSpy.latest = props
    return null
  },
}))

vi.mock('@/api/sales/sales-contracts', () => ({
  listSalesContracts: vi.fn(),
  getSalesContract: vi.fn(),
  createSalesContract: vi.fn(),
  updateSalesContract: vi.fn(),
  deleteSalesContract: vi.fn(),
  updateSalesContractStatus: vi.fn(),
  fetchSalesOrderContractCheck: vi.fn(),
}))
vi.mock('@/api/master/customer-options', () => ({
  fetchCustomerOptions: vi.fn(),
}))
vi.mock('@/api/master/project-options', () => ({
  fetchProjectOptions: vi.fn(),
  fetchAllEnabledProjectOptions: vi.fn(),
}))
vi.mock('@/api/system/runtime-config', () => ({
  getRuntimeConfig: vi.fn(() =>
    Promise.resolve({ ui: { defaultPageSize: 10 } }),
  ),
}))

const contractRows = [
  {
    id: '9000000000000000001',
    contractNo: 'HT-001',
    name: '年度销售合同',
    customerId: '1001',
    customerName: '客户甲',
    projectId: '2001',
    projectName: '项目一',
    signDate: '2026-01-01',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    totalAmount: 1000,
    totalTonnage: 100,
    status: 'DRAFT',
    remark: '',
    version: '1',
  },
  {
    id: '9000000000000000002',
    contractNo: 'HT-002',
    name: '框架合同',
    customerId: '1001',
    customerName: '客户甲',
    projectId: '2001',
    projectName: '项目一',
    signDate: '2026-01-01',
    startDate: '2026-01-01',
    endDate: '2026-06-30',
    totalAmount: 500,
    totalTonnage: 50,
    status: 'CONTRACT_REVIEWED',
    remark: '',
    version: '2',
  },
  {
    id: '9000000000000000003',
    contractNo: 'HT-003',
    name: '签发合同',
    customerId: '1001',
    customerName: '客户甲',
    projectId: '2001',
    projectName: '项目一',
    signDate: '2026-01-01',
    startDate: '2026-01-01',
    endDate: '2026-06-30',
    totalAmount: 300,
    totalTonnage: 30,
    status: 'CONTRACT_ISSUED',
    remark: '',
    version: '1',
  },
  {
    id: '9000000000000000004',
    contractNo: 'HT-004',
    name: '归档合同',
    customerId: '1001',
    customerName: '客户甲',
    projectId: '2001',
    projectName: '项目一',
    signDate: '2026-01-01',
    startDate: '2026-01-01',
    endDate: '2026-06-30',
    totalAmount: 200,
    totalTonnage: 20,
    status: 'ARCHIVED',
    remark: '',
    version: '1',
  },
  {
    id: '9000000000000000005',
    contractNo: 'HT-005',
    name: '作废合同',
    customerId: '1001',
    customerName: '客户甲',
    projectId: '2001',
    projectName: '项目一',
    signDate: '2026-01-01',
    startDate: '2026-01-01',
    endDate: '2026-06-30',
    totalAmount: 100,
    totalTonnage: 10,
    status: 'VOIDED',
    remark: '',
    version: '1',
  },
]

vi.setConfig({ testTimeout: 20_000 })

describe('SalesContractPage 销售合同页', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    attachmentModalSpy.latest = null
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
    bindAntdAppApi({
      modal: {
        confirm: (config: { onOk?: () => unknown }) => {
          void config.onOk?.()
        },
      },
      message: {},
    } as unknown as Parameters<typeof bindAntdAppApi>[0])
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.mocked(listSalesContracts).mockResolvedValue({
      content: contractRows as never,
      totalElements: 5,
      totalPages: 1,
      currentPage: 0,
      pageSize: 10,
      hasMore: false,
    })
    vi.mocked(fetchCustomerOptions).mockResolvedValue([])
    vi.mocked(fetchProjectOptions).mockResolvedValue([])
    vi.mocked(fetchAllEnabledProjectOptions).mockResolvedValue([])
    vi.mocked(updateSalesContractStatus).mockResolvedValue(
      contractRows[0] as never,
    )
    vi.mocked(deleteSalesContract).mockResolvedValue(undefined)
  })

  afterEach(async () => {
    // 先冲刷挂起的异步更新, 再卸载, 避免卸载后 React 仍触发更新(window 已销毁)
    await act(async () => {
      await Promise.resolve()
    })
    act(() => root.unmount())
    container.remove()
    await queryClient.cancelQueries()
    queryClient.clear()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const flushAsync = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const renderPage = () => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(SalesContractPage),
        ),
      )
    })
  }

  const clickButton = async (label: string) => {
    const target = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.replace(/\s/g, '') === label,
    )
    expect(target, `按钮 ${label} 应存在`).toBeTruthy()
    await act(async () => {
      target!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const selectRow = async (index: number) => {
    const rows = container.querySelectorAll('.ant-table-row')
    await act(async () => {
      rows[index]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  const toolbarLabels = () =>
    [...container.querySelectorAll('button')].map((button) =>
      button.textContent?.replace(/\s/g, ''),
    )

  it('渲染合同列表与五种状态', async () => {
    renderPage()
    await flushAsync()

    expect(container.textContent).toContain('HT-001')
    expect(container.textContent).toContain('年度销售合同')
    expect(container.textContent).toContain('客户甲')
    // 展示层必须看到中文：状态 code 一律经 getStatusText 转成 i18n 文案
    for (const status of ['草稿', '审核', '签发', '归档', '作废']) {
      expect(container.textContent).toContain(status)
    }
  })

  it('选中草稿后可审核，调用状态接口', async () => {
    renderPage()
    await flushAsync()

    await selectRow(0)
    await clickButton('审核')

    expect(updateSalesContractStatus).toHaveBeenCalledWith(
      '9000000000000000001',
      'CONTRACT_REVIEWED',
    )
  })

  it('选中审核记录只显示签发与作废', async () => {
    renderPage()
    await flushAsync()

    await selectRow(1)
    const labels = toolbarLabels()
    expect(labels).toContain('签发')
    expect(labels).toContain('作废')
    expect(labels).not.toContain('审核')
    expect(labels).not.toContain('回草稿')
  })

  it('选中签发记录只显示归档，不提供作废', async () => {
    renderPage()
    await flushAsync()

    await selectRow(2)
    const labels = toolbarLabels()
    expect(labels).toContain('归档')
    expect(labels).not.toContain('作废')
  })

  it('选中归档记录可作废', async () => {
    renderPage()
    await flushAsync()

    await selectRow(3)
    const labels = toolbarLabels()
    expect(labels).toContain('作废')

    await clickButton('作废')
    expect(updateSalesContractStatus).toHaveBeenCalledWith(
      '9000000000000000004',
      'VOIDED',
    )
  })

  it('作废记录为只读，无状态动作', async () => {
    renderPage()
    await flushAsync()

    await selectRow(4)
    const labels = toolbarLabels()
    expect(labels).not.toContain('审核')
    expect(labels).not.toContain('签发')
    expect(labels).not.toContain('归档')
    expect(labels).not.toContain('作废')
    expect(labels).not.toContain('编辑')
  })

  it('附件弹层默认关闭且不带目标合同', async () => {
    renderPage()
    await flushAsync()

    expect(attachmentModalSpy.latest).toMatchObject({
      open: false,
      moduleKey: 'sales-contract',
      recordId: '',
    })
  })

  it('未选中记录时不提供附件入口', async () => {
    renderPage()
    await flushAsync()

    expect(toolbarLabels()).not.toContain('附件')
  })

  it('选中归档合同后可打开附件弹层并绑定该合同', async () => {
    renderPage()
    await flushAsync()

    // 归档合同不可编辑，但附件仍应可管理: 入口只看单条选中, 不受状态机只读约束。
    await selectRow(3)
    expect(toolbarLabels()).toContain('附件')

    await clickButton('附件')

    expect(attachmentModalSpy.latest).toMatchObject({
      open: true,
      moduleKey: 'sales-contract',
      recordId: '9000000000000000004',
    })
  })

  it('关闭附件弹层后清空目标合同', async () => {
    renderPage()
    await flushAsync()

    await selectRow(0)
    await clickButton('附件')
    expect(attachmentModalSpy.latest?.recordId).toBe('9000000000000000001')

    await act(async () => {
      attachmentModalSpy.latest?.onClose()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(attachmentModalSpy.latest).toMatchObject({
      open: false,
      recordId: '',
    })
  })

  it('未选客户时销售合同筛选区默认加载全部启用工程名称', async () => {
    vi.mocked(fetchAllEnabledProjectOptions).mockResolvedValue([
      {
        id: '3001',
        value: '3001',
        label: '云潮筝鸣府',
        customerId: '1001',
        projectCode: 'XM001',
        projectName: '云潮筝鸣府',
        allowedBrands: [],
        allowedMaterials: [],
      },
    ])

    renderPage()
    await flushAsync()

    expect(fetchAllEnabledProjectOptions).toHaveBeenCalled()
    expect(fetchProjectOptions).not.toHaveBeenCalled()
  })

  it('表格统一使用紧凑密度 small、数值列 tabular-nums 与短横线 - 空值占位', async () => {
    vi.mocked(listSalesContracts).mockResolvedValue({
      content: [
        {
          ...contractRows[0],
          customerName: '',
          projectName: '',
          remark: '',
        },
      ] as never,
      totalElements: 1,
      totalPages: 1,
      currentPage: 0,
      pageSize: 10,
      hasMore: false,
    })

    renderPage()
    await flushAsync()

    expect(container.querySelector('.ant-table-small')).toBeTruthy()
    expect(container.querySelector('.ant-table-bordered')).toBeTruthy()
    expect(
      container.querySelectorAll('tbody td.tabular-nums').length,
    ).toBeGreaterThanOrEqual(5)
    const cells = [...container.querySelectorAll('tbody td')]
    expect(cells.every((cell) => cell.textContent?.trim() !== '--')).toBe(true)
    const dashCells = cells.filter((cell) => cell.textContent?.trim() === '-')
    expect(dashCells.length).toBeGreaterThanOrEqual(3)
  })

  it('单选模式点击另一行直接切换选中，不会因多选导致工具栏动作全空；作废确认带 danger', async () => {
    const confirmSpy = vi.fn((config: { onOk?: () => unknown }) => {
      void config.onOk?.()
    })
    bindAntdAppApi({
      modal: { confirm: confirmSpy },
      message: {},
    } as unknown as Parameters<typeof bindAntdAppApi>[0])

    renderPage()
    await flushAsync()

    expect(
      container.querySelectorAll(
        '.ant-table-selection-column input[type="radio"]',
      ).length,
    ).toBe(5)

    await selectRow(0)
    expect(toolbarLabels()).toContain('审核')
    await selectRow(1)
    expect(toolbarLabels()).toContain('签发')
    expect(toolbarLabels()).toContain('作废')

    await clickButton('作废')
    expect(confirmSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        okButtonProps: { danger: true },
      }),
    )
  })
})
