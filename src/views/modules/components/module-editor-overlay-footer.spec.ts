import { describe, expect, it } from 'vitest'
import type { ModulePageConfig } from '@/types/module-page'
import {
  resolveEditorPresentation,
  resolveEditorShowsOverlayFooter,
  usesFormDialogOverlay,
} from './module-editor-workspace-presentation'

/**
 * 「取消 / 保存 / 保存并审核」的落点与主数据对话框契约。
 *
 * <p>默认统一收敛到弹层常驻 footer（`bottom`），确保长单据滚动与切换页签时保存入口不漂移、
 * 不滚出视野；主数据无明细表单统一应用 `.workspace-overlay-panel--form-dialog`。</p>
 */
const configWithItems = {
  key: 'sales-order',
  itemColumns: [{ dataIndex: 'name' }],
}
const configWithoutItems = { key: 'customer', formFields: [] }
const configMasterWizard = {
  key: 'project',
  formSteps: [{ title: '基本信息' }, { title: '取价与价格规定' }],
  formFields: [],
}

describe('resolveEditorShowsOverlayFooter', () => {
  it('默认统一由弹层常驻 footer 承载（交易单据 / 财务单据 / 主数据）', () => {
    expect(resolveEditorShowsOverlayFooter('sales-order')).toBe(true)
    expect(resolveEditorShowsOverlayFooter('purchase-order')).toBe(true)
    expect(resolveEditorShowsOverlayFooter('receipt')).toBe(true)
    expect(resolveEditorShowsOverlayFooter('payment')).toBe(true)
    expect(resolveEditorShowsOverlayFooter('customer')).toBe(true)
    expect(
      resolveEditorShowsOverlayFooter(
        'project',
        configMasterWizard as unknown as ModulePageConfig,
      ),
    ).toBe(true)
  })

  it('显式偏好 top 时仅非财务/非向导模块退回顶部/明细工具栏', () => {
    expect(
      resolveEditorShowsOverlayFooter(
        'sales-order',
        configWithItems as unknown as ModulePageConfig,
        { actionPlacement: 'top' },
      ),
    ).toBe(false)
    expect(
      resolveEditorShowsOverlayFooter(
        'customer',
        configWithoutItems as unknown as ModulePageConfig,
        { actionPlacement: 'top' },
      ),
    ).toBe(false)
    expect(
      resolveEditorShowsOverlayFooter('receipt', undefined, {
        actionPlacement: 'top',
      }),
    ).toBe(true)
    expect(
      resolveEditorShowsOverlayFooter(
        'project',
        configMasterWizard as unknown as ModulePageConfig,
        { actionPlacement: 'top' },
      ),
    ).toBe(true)
  })
})

/**
 * 「不出现两条保存按钮」是必须守住的不变量：footer 与明细工具栏/表单顶栏互斥。
 */
describe('resolveEditorPresentation 与 footer / 对话框形态', () => {
  it('有明细区（默认）：动作常驻 footer，表单顶栏不出按钮，全宽工作区弹层', () => {
    const presentation = resolveEditorPresentation(
      configWithItems as unknown as ModulePageConfig,
      'sales-order',
    )
    expect(presentation.formActionsVisible).toBe(false)
    expect(presentation.overlayFooterVisible).toBe(true)
    expect(presentation.overlayClassName).toBeUndefined()
  })

  it('无明细主数据（默认）：动作常驻 footer，且应用居中表单对话框样式', () => {
    for (const moduleKey of [
      'project',
      'material',
      'customer',
      'supplier',
      'carrier',
      'warehouse',
    ]) {
      const presentation = resolveEditorPresentation(
        { key: moduleKey, formFields: [] } as unknown as ModulePageConfig,
        moduleKey,
      )
      expect(presentation.formActionsVisible).toBe(false)
      expect(presentation.overlayFooterVisible).toBe(true)
      expect(presentation.overlayClassName).toBe(
        'workspace-overlay-panel--form-dialog',
      )
      expect(usesFormDialogOverlay(moduleKey, { itemColumns: [] })).toBe(true)
    }
  })

  it('默认与显式选「底部」结果完全一致', () => {
    const asBottom = resolveEditorPresentation(
      configWithItems as unknown as ModulePageConfig,
      'sales-order',
      { actionPlacement: 'bottom' },
    )
    const asDefault = resolveEditorPresentation(
      configWithItems as unknown as ModulePageConfig,
      'sales-order',
    )
    expect(asBottom).toEqual(asDefault)
  })

  it('用户显式选「顶部」：无明细非向导回表单顶栏，有明细回明细工具栏，互斥不重复', () => {
    const salesTop = resolveEditorPresentation(
      configWithItems as unknown as ModulePageConfig,
      'sales-order',
      { actionPlacement: 'top' },
    )
    expect(salesTop.overlayFooterVisible).toBe(false)
    expect(salesTop.formActionsVisible).toBe(false)

    const customerTop = resolveEditorPresentation(
      configWithoutItems as unknown as ModulePageConfig,
      'customer',
      { actionPlacement: 'top' },
    )
    expect(customerTop.overlayFooterVisible).toBe(false)
    expect(customerTop.formActionsVisible).toBe(true)
  })

  it('财务布局：表单区不出按钮，footer 出按钮，保持财务对话框类名', () => {
    const presentation = resolveEditorPresentation(
      {
        key: 'receipt',
        itemColumns: [{ dataIndex: 'name' }],
      } as unknown as ModulePageConfig,
      'receipt',
    )
    expect(presentation.financeLayout).toBe(true)
    expect(presentation.formActionsVisible).toBe(false)
    expect(presentation.overlayFooterVisible).toBe(true)
    expect(presentation.wizardFooterVisible).toBe(false)
    expect(presentation.overlayClassName).toBe(
      'workspace-overlay-panel--finance-editor',
    )
  })

  it('启用 formSteps 的无明细主数据模块：统一收口到固定向导底栏并应用表单对话框样式', () => {
    const presentation = resolveEditorPresentation(
      configMasterWizard as unknown as ModulePageConfig,
      'project',
      { actionPlacement: 'top' },
    )
    expect(presentation.financeLayout).toBe(false)
    expect(presentation.formActionsVisible).toBe(false)
    expect(presentation.overlayFooterVisible).toBe(true)
    expect(presentation.wizardFooterVisible).toBe(true)
    expect(presentation.overlayClassName).toBe(
      'workspace-overlay-panel--form-dialog',
    )
  })
})
