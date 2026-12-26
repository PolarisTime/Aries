import { useQuery } from '@tanstack/react-query'
import i18next from 'i18next'
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useReducer,
  useRef,
} from 'react'
import { fetchGeneratedMasterDataCode } from '@/api/master/master-data-codes'
import {
  fetchSettlementCompanyOptions,
  getCompanySettingProfile,
} from '@/api/system/company-settings'
import { QUERY_KEYS } from '@/constants/query-keys'
import type { StatusChangeActionKind } from '@/module-system/adapter/module-adapter-actions'
import {
  applyFormFieldDefaultDraftValues,
  applyModuleDefaultEditorDraft,
  buildDefaultEditorLineItem,
} from '@/module-system/adapter/module-adapter-editor'
import { getBehaviorValue } from '@/module-system/behavior/module-behavior-registry'
import { shouldAutoFillSettlementCompanyOnCreate } from '@/module-system/behavior/module-page-behaviors'
import type { ModuleKey } from '@/module-system/core/module-key'
import type {
  ModuleLineItem,
  ModulePageConfig,
  ModuleParentImportSource,
} from '@/types/module-page'
import type { PersistedModuleEditorDraftFor } from '@/types/module-record'
import { message } from '@/utils/antd-app'
import type { CompanionSaveHandler } from '@/views/modules/components/editor-companion-save-context'
import { pruneStaleQuoteBrandCategories } from '@/views/modules/components/project-quote-config-fields'
import {
  type DocumentChargeItemDraft,
  sumChargeItemAmount,
  toEditorFormState,
} from '@/views/modules/module-editor-draft-adapter'
import {
  normalizeLineItemsForEditor,
  normalizeRecordForEditor,
} from '@/views/modules/module-editor-record-normalization'
import {
  type EditorAuditTarget,
  type EditorFormValues,
  type FormChangedValues,
  getAuthoritativePrimaryNo,
  getCurrentOperatorName,
  invalidateSubmissionIntent,
  type SubmissionState,
  syncEditorFormValues,
  type WorkspaceFormApi,
} from '@/views/modules/module-editor-workspace-support'
import { useEditorSubmissionController } from '@/views/modules/use-editor-submission-controller'
import { useParentImportController } from '@/views/modules/use-parent-import-controller'
import { useProjectScopeItemHint } from '@/views/modules/use-project-scope-item-hint'

interface EditorWorkspaceState {
  items: ModuleLineItem[]
  expenseItems: DocumentChargeItemDraft[]
  authoritativePrimaryNo: string
}

interface Props<Key extends ModuleKey> {
  open: boolean
  config: ModulePageConfig
  record: PersistedModuleEditorDraftFor<Key> | null
  initialParentImportSource: ModuleParentImportSource | null
  initialEditorValues?: Record<string, unknown> | null
  moduleKey: Key
  editorAuditActionKind: StatusChangeActionKind | null
  editorAuditTarget: EditorAuditTarget | null
  form: WorkspaceFormApi
  companionSaveHandlersRef?: RefObject<Map<string, CompanionSaveHandler>>
  onClose: () => void
  onDirty: () => void
  onSaved: () => void
  onValidationFieldError?: (fieldKey: string) => void
}

async function resolveDefaultSettlementCompany() {
  const currentProfile = await getCompanySettingProfile().catch(() => null)
  const currentId = currentProfile?.id?.trim()
  if (currentProfile?.companyName && currentId) {
    return {
      settlementCompanyId: currentId,
      settlementCompanyName: currentProfile.companyName,
    }
  }

  const options = await fetchSettlementCompanyOptions()
  const firstOption = options[0]
  if (!firstOption) {
    return {}
  }
  return {
    settlementCompanyId: firstOption.value,
    settlementCompanyName: firstOption.companyName,
  }
}

function applyDefaultSettlementCompany(
  moduleKey: string,
  form: WorkspaceFormApi,
  isActive: () => boolean,
) {
  if (!shouldAutoFillSettlementCompanyOnCreate(moduleKey)) {
    return
  }

  void resolveDefaultSettlementCompany()
    .then((defaults) => {
      if (!isActive() || !defaults.settlementCompanyId) {
        return
      }
      const currentValues = form.getFieldsValue(true)
      if (currentValues.settlementCompanyId) {
        return
      }
      form.setFieldsValue(defaults)
    })
    .catch(() => {
      // 结算主体默认值不是创建草稿的硬依赖，保留必填校验兜底。
    })
}

function editorWorkspaceReducer(
  state: EditorWorkspaceState,
  patch: Partial<EditorWorkspaceState>,
): EditorWorkspaceState {
  return { ...state, ...patch }
}

export function useModuleEditorWorkspace<Key extends ModuleKey>({
  open,
  config,
  record,
  initialParentImportSource,
  initialEditorValues,
  moduleKey,
  editorAuditActionKind,
  editorAuditTarget,
  form,
  companionSaveHandlersRef,
  onClose,
  onDirty,
  onSaved,
  onValidationFieldError,
}: Props<Key>) {
  const submissionRef = useRef<SubmissionState>({
    action: null,
    idempotencyKey: null,
    inFlight: false,
    sessionKey: null,
  })
  const autoImportedParentRef = useRef('')
  const [workspaceState, dispatchWorkspaceState] = useReducer(
    editorWorkspaceReducer,
    {
      items: [],
      expenseItems: [],
      authoritativePrimaryNo: '',
    },
  )
  const { items, expenseItems, authoritativePrimaryNo } = workspaceState
  const isEdit = !!record
  const editorSessionKey = `${moduleKey}:${String(record?.id || 'new')}:${String(open)}`
  const {
    clearSaveResult,
    handleSave,
    reloadAfterConflict,
    saveResult,
    saving,
  } = useEditorSubmissionController({
    session: {
      moduleKey,
      config,
      record,
      isEdit,
      editorAuditActionKind,
      editorAuditTarget,
    },
    form,
    workspace: {
      items,
      expenseItems,
      authoritativePrimaryNo,
      submissionRef,
      companionSaveHandlersRef,
    },
    callbacks: { onClose, onSaved, onValidationFieldError },
  })
  const {
    closeParentSelector,
    handleImportParentRecord,
    openParentSelector,
    parentImporting,
    parentSelectorDisplayFieldKey,
    parentSelectorFilters,
    parentSelectorModuleKey,
    parentSelectorOpen,
  } = useParentImportController({
    session: { editorSessionKey, moduleKey, config },
    form,
    workspace: {
      items,
      replaceItems: (nextItems) => dispatchWorkspaceState({ items: nextItems }),
      invalidateSubmission: () =>
        invalidateSubmissionIntent(submissionRef.current),
      onDirty,
    },
  })

  // 明细行的项目允许范围即时提示：改写发生时读当前单据（与导入路径同源）。
  const resolveScopeCurrentRecord = useCallback(
    () => form.getFieldsValue(true),
    [form],
  )
  const hintItemScopes = useProjectScopeItemHint({
    moduleKey,
    resolveCurrentRecord: resolveScopeCurrentRecord,
  })

  const shouldGeneratePrimaryNo =
    open &&
    !isEdit &&
    !!config.primaryNoKey &&
    !!config.showGeneratedPrimaryNoOnCreate
  const generatedPrimaryNoQuery = useQuery({
    queryKey: QUERY_KEYS.masterDataCode(moduleKey),
    queryFn: ({ signal }) => fetchGeneratedMasterDataCode(moduleKey, signal),
    enabled: shouldGeneratePrimaryNo,
    staleTime: 0,
    gcTime: 0,
  })
  const appliedGeneratedPrimaryNoRef = useRef<{
    sessionKey: string
    value: string
  }>({ sessionKey: '', value: '' })
  /**
   * 初始化账本：记录「已经按哪个会话 key 完成过初始化」。
   *
   * <p>会话 key 由实体身份驱动（`moduleKey:实体 id:open`，见 {@link editorSessionKey}）。
   * 同一个 key 的 effect 重入**必须直接 no-op**：一旦再跑一遍
   * `form.resetFields()` + 默认值，用户已经改好的值就被覆盖。重入的真实来源有三类——
   * StrictMode 双调用、React 19 `Activity` 隐藏后恢复（隐藏销毁子树 effect，恢复重跑 setup）、
   * 父级重渲染导致 `config`/`record` 换身份。所以「挂载即初始化」不是 Activity 的副作用，
   * 它本身就是丢用户输入的 bug。</p>
   */
  const initializedEditorKeyRef = useRef<string | null>(null)

  useEffect(() => {
    const submission = submissionRef.current
    if (submission.sessionKey !== editorSessionKey) {
      invalidateSubmissionIntent(submission)
      submission.sessionKey = editorSessionKey
    }
    if (!open) {
      return
    }

    let active = true
    const sessionKey = editorSessionKey

    if (initializedEditorKeyRef.current !== sessionKey) {
      initializedEditorKeyRef.current = sessionKey

      if (record) {
        const editorFormState = toEditorFormState(record)
        const nextAuthoritativePrimaryNo = getAuthoritativePrimaryNo(
          moduleKey,
          config.primaryNoKey,
          record,
        )
        // 新会话的起点：先清掉上一会话可能残留在同一 form 实例里的字段，再灌入实体值。
        // 同 key 重入到不了这里，所以「重入」永远不会触发这次重置。
        form.resetFields()
        form.setFieldsValue(
          normalizeRecordForEditor(config, editorFormState.values),
        )
        dispatchWorkspaceState({
          items: normalizeLineItemsForEditor(editorFormState.items),
          expenseItems: editorFormState.chargeItems,
          authoritativePrimaryNo: nextAuthoritativePrimaryNo,
        })
      } else {
        form.resetFields()
        const defaultDraft: EditorFormValues = {}
        applyFormFieldDefaultDraftValues(defaultDraft, config.formFields)
        applyModuleDefaultEditorDraft(
          moduleKey,
          defaultDraft,
          getCurrentOperatorName(),
        )
        form.setFieldsValue({ ...defaultDraft, ...(initialEditorValues || {}) })
        applyDefaultSettlementCompany(moduleKey, form, () => active)
        /*
         * 新建单据不再自动补一条空明细行：空行看上去像"已有一行但没填"，而它其实只是一条
         * 待填提示。现在表格直接展示 antd 的空态，要录入就点「新增明细」。
         */
        dispatchWorkspaceState({
          items: [],
          expenseItems: [],
          authoritativePrimaryNo: '',
        })
      }
    }

    return () => {
      active = false
    }
  }, [
    config,
    editorSessionKey,
    form,
    moduleKey,
    open,
    record,
    initialEditorValues,
  ])

  /**
   * 会话结束清理（cleanup 侧）：`open` 由 true 收回 false 表示这次编辑会话真的结束了
   * （关闭弹层 / 提交成功），此时才复位表单、工作区与初始化账本 —— 于是下一次打开
   * **即使是同一条单据**也必须重新按实体数据初始化，不残留上一会话的用户输入（「提交成功后必须被清」）。
   *
   * <p>为什么重置不放在初始化 effect 的 setup 里：Activity 隐藏、StrictMode 重入都会重跑那个
   * setup，在那里重置会把用户草稿清空；本 effect 只在 open 真的收回到 false 时动作，
   * 隐藏/重入时 `open` 仍为 true，不会误清。用 `wasOpenRef` 而不是直接判 `!open`，是为了让
   * 「挂载时就处于关闭态」不产生多余的重置与重渲染。</p>
   */
  const wasOpenRef = useRef(false)
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true
      return
    }
    if (!wasOpenRef.current) {
      return
    }
    wasOpenRef.current = false
    initializedEditorKeyRef.current = null
    autoImportedParentRef.current = ''
    appliedGeneratedPrimaryNoRef.current = { sessionKey: '', value: '' }
    form.resetFields()
    dispatchWorkspaceState({
      items: [],
      expenseItems: [],
      authoritativePrimaryNo: '',
    })
  }, [form, open])

  const generatedPrimaryNo = generatedPrimaryNoQuery.data
  const generatedPrimaryNoKey = config.primaryNoKey
  useEffect(() => {
    if (
      !open ||
      isEdit ||
      !generatedPrimaryNoKey ||
      !generatedPrimaryNo ||
      !config.showGeneratedPrimaryNoOnCreate
    ) {
      return
    }
    const applied = appliedGeneratedPrimaryNoRef.current
    const currentValue = form.getFieldsValue(true)[generatedPrimaryNoKey]
    const matchesApplied =
      applied.sessionKey === editorSessionKey && currentValue === applied.value
    if (currentValue && !matchesApplied) {
      return
    }
    if (currentValue === generatedPrimaryNo) {
      return
    }
    appliedGeneratedPrimaryNoRef.current = {
      sessionKey: editorSessionKey,
      value: generatedPrimaryNo,
    }
    form.setFieldsValue({ [generatedPrimaryNoKey]: generatedPrimaryNo })
  }, [
    config.showGeneratedPrimaryNoOnCreate,
    editorSessionKey,
    form,
    generatedPrimaryNo,
    generatedPrimaryNoKey,
    isEdit,
    open,
  ])

  useEffect(() => {
    if (!generatedPrimaryNoQuery.isError) {
      return
    }
    message.error(
      i18next.t('modules.editorWorkspace.masterDataCodeGenerationFailed'),
    )
  }, [generatedPrimaryNoQuery.isError])

  useEffect(() => {
    if (
      !open ||
      record ||
      !initialParentImportSource ||
      initialParentImportSource.parentModuleKey !==
        config.parentImport?.parentModuleKey
    ) {
      return
    }

    const importKey = `${initialParentImportSource.parentModuleKey}:${initialParentImportSource.parentRecordId}`
    if (autoImportedParentRef.current === importKey) {
      return
    }

    autoImportedParentRef.current = importKey
    void handleImportParentRecord([
      { id: initialParentImportSource.parentRecordId },
    ])
  }, [
    config.parentImport?.parentModuleKey,
    handleImportParentRecord,
    initialParentImportSource,
    open,
    record,
  ])

  const handleFormValuesChange = (changedValues: FormChangedValues) => {
    if (!open || !Object.keys(changedValues).length) {
      return
    }
    invalidateSubmissionIntent(submissionRef.current)
    onDirty()
    const changedKeys = new Set(Object.keys(changedValues))
    if (config.parentImport?.resolveParentSelector) {
      closeParentSelector()
    }
    const effectiveChangedValues = { ...changedValues }
    if (moduleKey === 'project' && changedKeys.has('allowedBrands')) {
      const currentValues = form.getFieldsValue(true)
      const cleanedBrandCategories = pruneStaleQuoteBrandCategories(
        changedValues.allowedBrands,
        currentValues.quoteBrandCategories,
      )
      effectiveChangedValues.quoteBrandCategories = cleanedBrandCategories
      form.setFieldsValue({ quoteBrandCategories: cleanedBrandCategories })
    }
    const clearEditorFields = getBehaviorValue(
      moduleKey,
      'clearEditorFieldsOnFieldChange',
    )
    for (const changedKey of changedKeys) {
      for (const fieldKey of clearEditorFields?.[changedKey] || []) {
        effectiveChangedValues[fieldKey] = ''
      }
    }
    const shouldClearLineItems = (
      getBehaviorValue(moduleKey, 'clearLineItemsOnFieldChange') || []
    ).some((fieldKey) => changedKeys.has(fieldKey))
    const nextItems = shouldClearLineItems ? [] : items
    if (shouldClearLineItems && items.length) {
      dispatchWorkspaceState({ items: [], expenseItems: [] })
    }
    if (changedKeys.has('projectId')) {
      // 项目允许清单是整单级的：换项目后既有明细必须按新项目重判，
      // 否则切项目后品牌/材质越界要等到下一次明细改写（甚至保存 422）才提示。
      hintItemScopes(nextItems, nextItems, { reevaluateAll: true })
    }
    syncEditorFormValues({
      config,
      form,
      moduleKey,
      items: nextItems,
      changedValues: effectiveChangedValues,
      // 行项目随字段联动清空时费用通道同步清空，本次重算按 0 计。
      chargeTotal: shouldClearLineItems ? 0 : sumChargeItemAmount(expenseItems),
    })
  }

  const addItem = () => {
    const nextItems = [
      ...items,
      buildDefaultEditorLineItem(undefined, moduleKey),
    ]
    // 新增行同样过一遍范围提示：空白行的品牌/材质为空，规则本身不判定，不会产生噪音提示。
    hintItemScopes(items, nextItems)
    invalidateSubmissionIntent(submissionRef.current)
    onDirty()
    dispatchWorkspaceState({ items: nextItems })
    if (open && config.itemColumns?.length) {
      syncEditorFormValues({
        config,
        form,
        moduleKey,
        items: nextItems,
        chargeTotal: sumChargeItemAmount(expenseItems),
      })
    }
  }

  const updateExpenseItems: Dispatch<
    SetStateAction<DocumentChargeItemDraft[]>
  > = (nextExpenseItems) => {
    const resolved =
      typeof nextExpenseItems === 'function'
        ? nextExpenseItems(expenseItems)
        : nextExpenseItems
    if (resolved === expenseItems) {
      return
    }
    invalidateSubmissionIntent(submissionRef.current)
    onDirty()
    dispatchWorkspaceState({ expenseItems: resolved })
    // 费用行增删改同步叠加进 totalAmount（货物 + 费用），与行项目联动保持同一口径。
    if (open && config.itemColumns?.length) {
      syncEditorFormValues({
        config,
        form,
        moduleKey,
        items,
        chargeTotal: sumChargeItemAmount(resolved),
      })
    }
  }

  const updateItems: Dispatch<SetStateAction<ModuleLineItem[]>> = (
    nextItems,
  ) => {
    const resolvedItems =
      typeof nextItems === 'function' ? nextItems(items) : nextItems
    if (resolvedItems === items) {
      return
    }
    // 明细列的所有手工写入（品牌输入、材质选择、复制本行…）都从这里过，
    // 因此只需在这一个写入点做项目范围即时提示；上游导入走 replaceItems，不会重复弹消息。
    hintItemScopes(items, resolvedItems)
    invalidateSubmissionIntent(submissionRef.current)
    onDirty()
    dispatchWorkspaceState({ items: resolvedItems })
    if (open && config.itemColumns?.length) {
      syncEditorFormValues({
        config,
        form,
        moduleKey,
        items: resolvedItems,
        chargeTotal: sumChargeItemAmount(expenseItems),
      })
    }
  }

  return {
    addItem,
    authoritativePrimaryNo,
    expenseItems,
    updateExpenseItems,
    clearSaveResult,
    closeParentSelector,
    handleFormValuesChange,
    handleImportParentRecord,
    handleSave,
    isEdit,
    items,
    openParentSelector,
    parentImporting,
    parentSelectorDisplayFieldKey,
    parentSelectorFilters,
    parentSelectorModuleKey,
    parentSelectorOpen,
    reloadAfterConflict,
    saveResult,
    saving,
    setItems: updateItems,
  }
}
