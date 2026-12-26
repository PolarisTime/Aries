import { DEFAULT_EDITOR_ACTION_PLACEMENT } from '@/stores/uiSettingsStore'
import type { ModulePageConfig } from '@/types/module-page'

/**
 * ModuleEditorWorkspace 的纯派生计算。
 *
 * <p>抽出原因：编辑器外壳里散落着「客户 id 取值」「财务单据布局开关」「是否自动
 * 插入空明细行」「会话 recordId 透传」四类判断，内联后本组件的控制流复杂度
 * 越过 react-doctor 阈值 (no-high-complexity-react-function)。它们都不依赖
 * React，只是把 props/配置映射成渲染与 hook 入参，因此集中成纯函数。</p>
 */

const FINANCE_DOCUMENT_MODULES = new Set(['receipt', 'payment'])

/** 支持未选客户直接搜项目并自动反带客户的销售类单据。 */
const DIRECT_PROJECT_SEARCH_MODULES = new Set([
  'sales-order',
  'sales-outbound',
  'sales-return',
  'customer-statement',
])

/** 无明细行的主数据表单模块：收拢为居中表单对话框（1040px 上限），避免 5~9 个字段横跨整屏。 */
const FORM_DIALOG_MASTER_MODULES = new Set([
  'project',
  'material',
  'material-categories',
  'customer',
  'supplier',
  'carrier',
  'warehouse',
  'company-setting',
])

/** 收付款单使用财务版布局(整页脚注 + 隐藏明细区页脚按钮)。 */
export function isFinanceDocumentModule(moduleKey: string) {
  return FINANCE_DOCUMENT_MODULES.has(moduleKey)
}

/** 销售类单据允许未选客户直接搜索全部启用项目，选中后自动反带客户与结算主体。 */
export function supportsDirectProjectSearch(moduleKey: string) {
  return DIRECT_PROJECT_SEARCH_MODULES.has(moduleKey)
}

/** 是否应用居中表单对话框样式（`.workspace-overlay-panel--form-dialog`）。 */
export function usesFormDialogOverlay(
  moduleKey: string,
  config?: Pick<ModulePageConfig, 'itemColumns'>,
) {
  return (
    !isFinanceDocumentModule(moduleKey) &&
    !config?.itemColumns?.length &&
    FORM_DIALOG_MASTER_MODULES.has(moduleKey)
  )
}

/**
 * 客户下拉的当前客户 id：useWatch 的值是 unknown，只有非空字符串才算选中客户。
 */
export function resolveEditorCustomerId(watchedCustomerId: unknown) {
  return typeof watchedCustomerId === 'string' && watchedCustomerId
    ? watchedCustomerId
    : undefined
}

/** 只有已落库的草稿才把 recordId 带进编辑会话, 新建会话不带。 */
export function resolveEditorSessionIds(
  record: { id?: unknown } | null | undefined,
) {
  return record?.id ? { recordId: String(record.id) } : {}
}

export interface EditorPresentation {
  /** 财务版布局: 弹层类名 / 表单区操作 / 布局变体三处的同一开关。 */
  financeLayout: boolean
  formActionsVisible: boolean
  /**
   * 保存组是否渲染到弹层 footer 槽（与之互斥地渲染在明细工具栏或表单顶栏）。
   * 与 {@link resolveEditorShowsOverlayFooter} 同源，在此一并给出，
   * 避免调用方为同一判据再加一次计算。
   */
  overlayFooterVisible: boolean
  /**
   * 启用 `formSteps` 且无明细区的模块（项目资料、物流商、收付款单）：
   * 统一由弹层固定 footer 承载「步骤进度 + 上一步 / 下一步 + 取消 / 保存」，
   * 消除表单顶栏与向导底部两排按钮分裂及双主按钮冲突。
   */
  wizardFooterVisible: boolean
  layoutVariant: 'finance' | 'default'
  overlayClassName: string | undefined
}

export interface EditorPresentationOptions {
  /**
   * 个人设置里的「单据动作按钮位置」。
   *
   * <p>`bottom`（默认）= 弹层 footer 槽右下角常驻，长表单滚动或切换页签时永不滚出视野；
   * `top` = 用户显式切换回明细列表工具栏或表单顶栏。
   * 由 `useUiSettingsStore` 的 `editorActionPlacement` 提供，属于**用户偏好**，
   * 因此不写进各模块的页面配置。</p>
   */
  actionPlacement?: 'top' | 'bottom'
}

function usesWizardOverlayFooter(
  config?: Pick<ModulePageConfig, 'formSteps' | 'itemColumns'>,
) {
  return Boolean(config?.formSteps?.length) && !config?.itemColumns?.length
}

/** 财务版布局、主数据对话框与固定底栏在 JSX 上的投影: 集中一次判断, 避免同一条件散成多个三元。 */
export function resolveEditorPresentation(
  config: ModulePageConfig,
  moduleKey: string,
  options: EditorPresentationOptions = {},
): EditorPresentation {
  const financeLayout = isFinanceDocumentModule(moduleKey)
  const wizardFooterVisible = usesWizardOverlayFooter(config)
  const overlayFooterVisible = resolveEditorShowsOverlayFooter(
    moduleKey,
    config,
    options,
  )
  const overlayClassName = financeLayout
    ? 'workspace-overlay-panel--finance-editor'
    : usesFormDialogOverlay(moduleKey, config)
      ? 'workspace-overlay-panel--form-dialog'
      : undefined
  return {
    financeLayout,
    overlayClassName,
    /*
     * 默认统一由弹层常驻 footer 承载取消/保存/保存并审核，保证所有编辑器保存入口位置一致；
     * 仅当用户显式将偏好切回 `top` 且模块既非财务/向导也没有明细区时，才回退到表单标题右侧。
     */
    formActionsVisible:
      !financeLayout &&
      !wizardFooterVisible &&
      !config.itemColumns?.length &&
      !overlayFooterVisible,
    overlayFooterVisible,
    wizardFooterVisible,
    layoutVariant: financeLayout ? 'finance' : 'default',
  }
}

/**
 * 取消 / 保存 / 保存并审核是否渲染到 `WorkspaceOverlay` 的 footer 槽 —— **唯一来源**。
 *
 * <p>口径：</p>
 * - 财务单据（收付款单）与启用 `formSteps` 的无明细模块始终由 footer 常驻承载；
 * - 其余模块默认同样走常驻 footer（`actionPlacement` 缺省 `'bottom'`），避免保存按钮在不同
 *   模块间跳位或在长单据滚动时滚出视野；
 * - 仅当调用方显式传入 `actionPlacement: 'top'` 时，非财务/非向导模块才退回顶部/明细工具栏。
 */
export function resolveEditorShowsOverlayFooter(
  moduleKey: string,
  config?: Pick<ModulePageConfig, 'formSteps' | 'itemColumns'>,
  options?: EditorPresentationOptions,
) {
  if (isFinanceDocumentModule(moduleKey) || usesWizardOverlayFooter(config)) {
    return true
  }
  return (
    (options?.actionPlacement ?? DEFAULT_EDITOR_ACTION_PLACEMENT) === 'bottom'
  )
}
