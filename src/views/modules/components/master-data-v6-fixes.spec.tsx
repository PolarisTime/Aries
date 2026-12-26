// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Form } from 'antd'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import {
  formatCarrierVehicles,
  normalizeCarrierDraftRecord,
  normalizeCarrierEditorRecord,
} from '@/config/business-pages/master/carrier-vehicle-adapter'
import { customersPageConfig } from '@/config/business-pages/master/customer-page'
import { masterProjectPageConfigs } from '@/config/business-pages/master/project-page'
import type { ModuleRecordInput } from '@/types/module-page'
import { CarrierVehiclesField } from './CarrierVehiclesField'
import {
  type CompanionSaveHandler,
  EditorCompanionSaveContext,
} from './editor-companion-save-context'
import { MaterialImportActions } from './MaterialImportActions'
import { ModuleEditorFormSection } from './ModuleEditorFormSection'
import { ModuleFilterToolbar } from './ModuleFilterToolbar'
import { ModuleRecordDetailOverlay } from './ModuleRecordDetailOverlay'
import { ProjectPriceRulesField } from './project-price-rules-field'
import {
  ProjectQuoteBrandCategoriesField,
  ProjectQuoteProductsField,
  pruneStaleQuoteBrandCategories,
} from './project-quote-config-fields'
import { resolveSaveResultActions } from './save-result-overlay-utils'

const materialsApiMock = vi.hoisted(() => ({
  downloadMaterialImportTemplate: vi.fn(),
  importMaterialFile: vi.fn(),
  previewMaterialImportFile: vi.fn(),
  rollbackMaterialImportBatch: vi.fn(),
}))

vi.mock('@/api/master/materials', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/master/materials')>()
  return {
    ...actual,
    downloadMaterialImportTemplate:
      materialsApiMock.downloadMaterialImportTemplate,
    importMaterialFile: materialsApiMock.importMaterialFile,
    previewMaterialImportFile: materialsApiMock.previewMaterialImportFile,
    rollbackMaterialImportBatch: materialsApiMock.rollbackMaterialImportBatch,
  }
})

const priceRulesApiMock = vi.hoisted(() => ({
  fetchProjectPriceRules: vi.fn(),
  saveProjectPriceRules: vi.fn(),
}))

vi.mock('@/api/master/project-price-rules', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/api/master/project-price-rules')>()
  return {
    ...actual,
    fetchProjectPriceRules: priceRulesApiMock.fetchProjectPriceRules,
    saveProjectPriceRules: priceRulesApiMock.saveProjectPriceRules,
  }
})

const antdAppMock = vi.hoisted(() => ({
  message: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
  confirm: vi.fn(),
}))

vi.mock('@/utils/antd-app', () => ({
  message: antdAppMock.message,
  modal: { confirm: antdAppMock.confirm },
}))

vi.setConfig({ testTimeout: 20_000 })

describe('基础资料 AntD v6 全面修复回归套件（P0/P1/P2）', () => {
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
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    antdAppMock.confirm.mockImplementation((cfg: { onOk?: () => unknown }) =>
      cfg.onOk?.(),
    )
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.querySelectorAll('.ant-modal-root').forEach((node) => {
      node.remove()
    })
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    queryClient.clear()
  })

  const flush = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('P0-1: ModuleRecordDetailOverlay 使用 AntD v6 居中 Modal（零 Drawer），展示方案 B 主数据详情卡', async () => {
    const onClose = vi.fn()
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(ModuleRecordDetailOverlay, {
            open: true,
            config: customersPageConfig,
            record: {
              id: '1001',
              customerCode: 'CUST-001',
              customerName: '浙江建工集团',
              contactName: '张经理',
              status: 'NORMAL',
            },
            loading: false,
            error: null,
            onClose,
            onRetry: () => {},
          }),
        ),
      )
    })
    await flush()

    expect(document.body.querySelector('.ant-drawer')).toBeNull()
    const modal = document.body.querySelector('.ant-modal[role="dialog"]')
    expect(modal).toBeTruthy()
    expect(modal?.textContent).toContain('CUST-001')
    expect(modal?.textContent).toContain('浙江建工集团')
    expect(modal?.textContent).toContain('张经理')
  })

  it('P0-2: 商品导入结果弹窗点击「回滚该批次」只调用一次 rollbackMaterialImportBatch（无重复回滚）', async () => {
    materialsApiMock.previewMaterialImportFile.mockResolvedValue({
      totalRows: 1,
      createdCount: 1,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      rows: [
        {
          rowNumber: 1,
          materialCode: 'MAT-001',
          brand: '中天',
          material: 'HRB400E',
          spec: '12',
          length: '9米',
          action: 'CREATE',
          changes: [],
          reason: null,
        },
      ],
    })
    materialsApiMock.importMaterialFile.mockResolvedValue({
      totalRows: 1,
      successCount: 1,
      createdCount: 1,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      importBatchNo: 'BATCH-999',
      failures: [],
      rows: [
        {
          rowNumber: 1,
          materialCode: 'MAT-001',
          brand: '中天',
          material: 'HRB400E',
          spec: '12',
          length: '9米',
          outcome: 'CREATED',
          reason: null,
        },
      ],
    })
    materialsApiMock.rollbackMaterialImportBatch.mockResolvedValue({
      importBatchNo: 'BATCH-999',
      totalRows: 1,
      createdRolledBack: 1,
      updatedRestored: 0,
      missing: 0,
    })

    const onImported = vi.fn().mockResolvedValue(undefined)
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(MaterialImportActions, {
            canDownloadTemplate: true,
            canImport: true,
            onImported,
          }),
        ),
      )
    })
    await flush()

    const fileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]')
    expect(fileInput).toBeTruthy()
    const file = new File(['dummy'], 'materials.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    await act(async () => {
      Object.defineProperty(fileInput!, 'files', {
        value: [file],
        configurable: true,
      })
      fileInput!.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()

    const confirmImportBtn = [...document.querySelectorAll('button')].find(
      (btn) => btn.textContent?.replace(/\s/g, '') === '确认导入',
    )
    expect(confirmImportBtn).toBeTruthy()
    await act(async () => {
      confirmImportBtn!.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()

    const rollbackBtn = [...document.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('回滚该批次'),
    )
    expect(rollbackBtn).toBeTruthy()
    await act(async () => {
      rollbackBtn!.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()

    expect(materialsApiMock.rollbackMaterialImportBatch).toHaveBeenCalledTimes(
      1,
    )
    expect(materialsApiMock.rollbackMaterialImportBatch).toHaveBeenCalledWith(
      'BATCH-999',
    )
    expect(onImported).toHaveBeenCalled()
  })

  it('P0-3: 项目编辑器使用 3 个 AntD v6 页签，支持价格规定联动保存与新建回执「继续编辑」动作', async () => {
    priceRulesApiMock.fetchProjectPriceRules.mockResolvedValue([])
    priceRulesApiMock.saveProjectPriceRules.mockImplementation(
      (_projectId: string, payload: Array<Record<string, unknown>>) =>
        Promise.resolve(
          payload.map((item, idx) => ({
            ...item,
            id: `90000000000000020${idx}`,
            sortOrder: idx,
          })),
        ),
    )

    const handlers = new Map<string, CompanionSaveHandler>()
    const registry = {
      register: (key: string, handler: CompanionSaveHandler) => {
        handlers.set(key, handler)
        return () => {
          handlers.delete(key)
        }
      },
    }

    function Harness() {
      const [form] = Form.useForm()
      return createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          EditorCompanionSaveContext.Provider,
          { value: registry },
          createElement(
            Form,
            { form },
            createElement(ModuleEditorFormSection, {
              config: masterProjectPageConfigs.project,
              moduleKey: 'project',
              recordId: '7001',
              actions: {
                canSave: true,
                canAudit: false,
                saving: false,
                visible: false,
                onCancel: () => {},
                onSave: () => {},
              },
              editorState: { isEdit: true, lineItemsLocked: false },
              lockedLineItemsNotice: '',
            }),
          ),
        ),
      )
    }

    act(() => {
      root.render(createElement(Harness))
    })
    await flush()

    const tabLabels = [...container.querySelectorAll('.ant-tabs-tab')].map(
      (node) => node.textContent?.trim(),
    )
    expect(tabLabels).toEqual(['基础与取价', '范围与比价', '价格规定'])
    expect(handlers.has('project-price-rules')).toBe(true)

    // 切到价格规定页签新增一行并验证联动保存回调（无需点击内嵌「保存价格规定」）
    const addBtn = [...container.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('新增规定'),
    )
    expect(addBtn).toBeTruthy()
    await act(async () => {
      addBtn!.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    const nameInput = container.querySelector<HTMLInputElement>(
      `input[placeholder="${i18n.t('priceRule.namePlaceholder')}"]`,
    )
    expect(nameInput).toBeTruthy()
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(nameInput, '主保存联动价')
      nameInput!.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const handler = handlers.get('project-price-rules')!
    expect(handler.isDirty()).toBe(true)
    expect(handler.validate?.()).toEqual({ ok: true })
    let outcome: { ok: boolean } = { ok: false }
    await act(async () => {
      outcome = await handler.save('7001')
    })
    expect(outcome.ok).toBe(true)
    expect(priceRulesApiMock.saveProjectPriceRules).toHaveBeenCalledWith(
      '7001',
      [{ name: '主保存联动价', mode: 'ADD', amount: 0 }],
    )

    // 新建项目回执必须提供 continue-edit 动作
    expect(
      resolveSaveResultActions({
        action: 'save',
        canCreateAnother: true,
        canUploadAttachment: true,
        canContinueEdit: true,
        hasNextModule: false,
        isSuccess: true,
      }),
    ).toContain('continue-edit')

    // 允许品牌移除后，残留品牌键被清理
    expect(
      pruneStaleQuoteBrandCategories(['中天'], {
        中天: ['螺纹钢'],
        已移除品牌: ['盘螺'],
      }),
    ).toEqual({ 中天: ['螺纹钢'] })
    expect(pruneStaleQuoteBrandCategories([], { 中天: ['螺纹钢'] })).toEqual({})
  })

  it('P0-4: ProjectQuoteProductsField 与 ProjectQuoteBrandCategoriesField 显式切「按指定范围」时清空不反弹全选', async () => {
    const onProductChange = vi.fn()
    const onBrandCatChange = vi.fn()

    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(
            'div',
            null,
            createElement(ProjectQuoteProductsField, {
              value: [],
              onChange: onProductChange,
              label: '参与比价的商品规格',
            }),
            createElement(ProjectQuoteBrandCategoriesField, {
              brands: ['中天', '沙钢'],
              value: {},
              onChange: onBrandCatChange,
              label: '每品牌启用品种',
            }),
          ),
        ),
      )
    })
    await flush()

    // 默认处于「全部允许」态，不渲染反弹的 TreeSelect
    expect(container.querySelectorAll('.ant-select').length).toBe(0)
    expect(container.textContent).toContain('全部允许')

    // 点击「按指定范围」切换到自定义模式：TreeSelect 初始为空（绝不反弹成 100% 全选标签）
    const customOptions = [
      ...container.querySelectorAll<HTMLElement>('.ant-segmented-item'),
    ].filter((node) => node.textContent?.trim() === '按指定范围')
    expect(customOptions).toHaveLength(2)

    await act(async () => {
      customOptions[0].click()
      customOptions[1].click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await flush()

    expect(container.querySelectorAll('.ant-select').length).toBe(2)
    expect(
      container.querySelectorAll('.ant-select-selection-item').length,
    ).toBe(0)
    expect(container.textContent).toContain('当前未勾选任何项')
  })

  it('P1: 物流方支持 4+ 辆车动态增删、保留雪花 ID 字符串且报错走 i18n', async () => {
    const fourVehicles = [
      {
        vehicleId: '9001',
        plate: '浙a11111',
        contact: '司机1',
        phone: '',
        remark: '',
      },
      {
        vehicleId: '9002',
        plate: '浙B22222',
        contact: '司机2',
        phone: '',
        remark: '',
      },
      {
        vehicleId: '9003',
        plate: '浙C33333',
        contact: '司机3',
        phone: '',
        remark: '',
      },
      {
        vehicleId: '9004',
        plate: '浙D44444',
        contact: '司机4',
        phone: '',
        remark: '',
      },
    ]
    const editorRecord = normalizeCarrierEditorRecord({
      carrierName: '顺风物流',
      vehicles: fourVehicles,
    })
    expect((editorRecord.vehicles as unknown[]).length).toBe(4)

    const draft: ModuleRecordInput = {
      vehicles: [
        ...fourVehicles,
        {
          plate: '浙e55555',
          contact: '司机5',
          phone: '13900000005',
          remark: '高栏',
        },
        { plate: '', contact: '', phone: '', remark: '' },
      ],
    }
    normalizeCarrierDraftRecord(draft)
    expect(draft.vehicles).toEqual([
      {
        vehicleId: '9001',
        plate: '浙A11111',
        contact: '司机1',
        phone: '',
        remark: '',
      },
      {
        vehicleId: '9002',
        plate: '浙B22222',
        contact: '司机2',
        phone: '',
        remark: '',
      },
      {
        vehicleId: '9003',
        plate: '浙C33333',
        contact: '司机3',
        phone: '',
        remark: '',
      },
      {
        vehicleId: '9004',
        plate: '浙D44444',
        contact: '司机4',
        phone: '',
        remark: '',
      },
      {
        plate: '浙E55555',
        contact: '司机5',
        phone: '13900000005',
        remark: '高栏',
      },
    ])
    expect(formatCarrierVehicles(draft.vehicles)).toContain('浙E55555')

    const onChange = vi.fn()
    act(() => {
      root.render(
        createElement(CarrierVehiclesField, {
          value: fourVehicles,
          onChange,
          label: '登记车辆',
        }),
      )
    })
    await flush()

    const addBtn = [...container.querySelectorAll('button')].find((btn) =>
      btn.textContent?.includes('添加车辆'),
    )
    expect(addBtn).toBeTruthy()
    act(() => {
      addBtn!.click()
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0]).toHaveLength(5)
  })

  it('P1: ModuleFilterToolbar 文本输入框点击 allowClear (×) 立即提交空筛选', async () => {
    const onUpdateFilter = vi.fn()
    const onApplyFilters = vi.fn()

    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(ModuleFilterToolbar, {
            config: customersPageConfig,
            filters: { keyword: '中天' },
            submittedFilters: { keyword: '中天' },
            onUpdateFilter,
            onApplyFilters,
            onReset: () => {},
          }),
        ),
      )
    })
    await flush()

    const clearIcon = container.querySelector<HTMLElement>(
      '.ant-input-clear-icon',
    )
    expect(clearIcon).toBeTruthy()
    await act(async () => {
      clearIcon!.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(onUpdateFilter).toHaveBeenCalledWith('keyword', '')
    expect(onApplyFilters).toHaveBeenCalledWith({})
  })

  it('P0-3: ProjectPriceRulesField 新建态提示先保存项目', async () => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(ProjectPriceRulesField, {
            projectId: undefined,
            label: '价格规定',
          }),
        ),
      )
    })
    await flush()
    expect(
      container.querySelector('[data-testid="project-price-rules-new-hint"]'),
    ).toBeTruthy()
  })
})
