// @vitest-environment jsdom

import { Form } from 'antd'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import type { PrintTemplateRecord } from '@/shared/schemas'
import { PrintTemplateContentCard } from './PrintTemplateContentCard'
import { PrintTemplatePreviewModal } from './PrintTemplatePreviewModal'
import { PrintTemplateTableCard } from './PrintTemplateTableCard'
import type { PrintTemplateEditorFormValues } from './print-template-editor-utils'

const FILE_PDF_TEMPLATE: PrintTemplateRecord = {
  id: 'tpl-file',
  billType: 'purchase-order',
  templateName: '文件托管采购单',
  templateCode: 'PO_FILE_PDF',
  templateType: 'PDF_FORM',
  engine: 'PDF_FORM',
  syncMode: 'FILE',
  sourceRef: 'templates/po.json',
  status: 'ACTIVE',
  templateHtml: '{"page":"A4"}',
  versionNo: 1,
} as unknown as PrintTemplateRecord

const MANUAL_PDF_TEMPLATE: PrintTemplateRecord = {
  id: 'tpl-manual',
  billType: 'purchase-order',
  templateName: '手动维护采购单',
  templateCode: 'PO_MANUAL_PDF',
  templateType: 'PDF_FORM',
  engine: 'PDF_FORM',
  syncMode: 'MANUAL',
  status: 'ACTIVE',
  templateHtml: '{"page":"A5"}',
  versionNo: 2,
} as unknown as PrintTemplateRecord

const normalize = (value: string | null | undefined) =>
  (value ?? '').replace(/\s+/g, '').trim()

describe('PrintTemplateTableCard / ContentCard / PreviewModal 契约', () => {
  let container: HTMLDivElement
  let root: Root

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
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  const flush = async () => {
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
    }
  }

  const renderCard = async (
    overrides: Partial<Parameters<typeof PrintTemplateTableCard>[0]> = {},
  ) => {
    act(() => {
      root.render(
        createElement(PrintTemplateTableCard, {
          selectedBillType: 'purchase-order',
          activeTemplateId: FILE_PDF_TEMPLATE.id,
          templates: [FILE_PDF_TEMPLATE, MANUAL_PDF_TEMPLATE],
          loading: false,
          refreshing: false,
          uploadPending: false,
          onBillTypeChange: vi.fn(),
          onRefresh: vi.fn(),
          onCreate: vi.fn(),
          onPreview: vi.fn(),
          onEdit: vi.fn(),
          onCopy: vi.fn(),
          onUploadJson: vi.fn(),
          onDelete: vi.fn(),
          onActiveChange: vi.fn(),
          ...overrides,
        }),
      )
    })
    await flush()
  }

  it('FILE 模板的禁用编辑与禁用上传 JSON 均用 span 包裹且统一使用 small 尺寸', async () => {
    await renderCard({ activeTemplateId: FILE_PDF_TEMPLATE.id })

    const actions = container.querySelector('.print-template-detail-actions')
    expect(actions).toBeTruthy()
    const buttons = Array.from(
      actions?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    )
    expect(buttons.length).toBeGreaterThanOrEqual(4)
    for (const button of buttons) {
      expect(button.className).toContain('ant-btn-sm')
    }

    const editButton = buttons.find(
      (btn) => normalize(btn.textContent) === normalize(i18n.t('common.edit')),
    )
    const uploadButton = buttons.find(
      (btn) =>
        normalize(btn.textContent) ===
        normalize(i18n.t('system.printTemplate.uploadJson')),
    )
    expect(editButton?.disabled).toBe(true)
    expect(uploadButton?.disabled).toBe(true)
    // 禁用按钮需由 span 包裹以承载 Tooltip 悬浮事件
    expect(editButton?.parentElement?.tagName).toBe('SPAN')
    expect(uploadButton?.parentElement?.tagName).toBe('SPAN')
  })

  it('MANUAL PDF_FORM 模板的上传 JSON 按钮同样使用 small 尺寸，且更多菜单不重复出现上传 JSON', async () => {
    await renderCard({ activeTemplateId: MANUAL_PDF_TEMPLATE.id })

    const actions = container.querySelector('.print-template-detail-actions')
    const buttons = Array.from(
      actions?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    )
    const uploadButton = buttons.find(
      (btn) =>
        normalize(btn.textContent) ===
        normalize(i18n.t('system.printTemplate.uploadJson')),
    )
    expect(uploadButton).toBeTruthy()
    expect(uploadButton?.disabled).toBe(false)
    expect(uploadButton?.className).toContain('ant-btn-sm')

    const moreTrigger = actions?.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t('common.more')}"]`,
    )
    expect(moreTrigger).toBeTruthy()
    act(() => {
      moreTrigger?.click()
    })
    await flush()

    const menuItems = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).map((node) => normalize(node.textContent))
    expect(menuItems).toContain(normalize(i18n.t('system.printTemplate.copy')))
    expect(menuItems).toContain(normalize(i18n.t('common.delete')))
    expect(menuItems).not.toContain(
      normalize(i18n.t('system.printTemplate.uploadJson')),
    )
  })

  it('搜索过滤掉当前选中模板时，右侧详情同步切到匹配模板或空态', async () => {
    await renderCard({ activeTemplateId: FILE_PDF_TEMPLATE.id })

    const detailTitle = () =>
      container.querySelector('.print-template-detail-title')?.textContent
    expect(detailTitle()).toBe(FILE_PDF_TEMPLATE.templateName)

    const searchInput = container.querySelector<HTMLInputElement>(
      '#print-template-search',
    )
    expect(searchInput).toBeTruthy()

    const typeSearch = async (value: string) => {
      act(() => {
        Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value',
        )?.set?.call(searchInput, value)
        searchInput?.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await flush()
    }

    await typeSearch('手动维护')
    expect(detailTitle()).toBe(MANUAL_PDF_TEMPLATE.templateName)

    await typeSearch('不存在的模板关键词')
    expect(detailTitle()).toBeUndefined()
    expect(
      container.querySelector('.print-template-detail-pane .ant-empty'),
    ).toBeTruthy()
  })

  it('PrintTemplateContentCard 与 PrintTemplatePreviewModal 使用 --app-font-size-xs 而非固定 text-xs', async () => {
    function ContentHarness() {
      const [form] = Form.useForm<PrintTemplateEditorFormValues>()
      return (
        <Form form={form}>
          <PrintTemplateContentCard
            form={form}
            templateHtmlId="tpl-html-input"
            t={(key: string) => i18n.t(key)}
          />
        </Form>
      )
    }

    act(() => {
      root.render(createElement(ContentHarness))
    })
    await flush()

    const textarea = container.querySelector<HTMLTextAreaElement>(
      'textarea#tpl-html-input',
    )
    expect(textarea).toBeTruthy()
    expect(textarea?.className).not.toContain('text-xs')
    expect(textarea?.style.fontSize).toBe('var(--app-font-size-xs)')

    act(() => {
      root.render(
        createElement(PrintTemplatePreviewModal, {
          open: true,
          template: MANUAL_PDF_TEMPLATE,
          onClose: vi.fn(),
        }),
      )
    })
    await flush()

    const pre = document.querySelector<HTMLPreElement>('.ant-modal pre')
    expect(pre).toBeTruthy()
    expect(pre?.className).not.toContain('text-xs')
    expect(pre?.style.fontSize).toBe('var(--app-font-size-xs)')
  })
})
