import type { FormInstance } from 'antd'
import { Form } from 'antd'
import type { RefObject } from 'react'
import type { ProjectOption } from '@/api/master/project-options'
import type { ModulePageConfig } from '@/types/module-page'
import type { EditorWizardControl } from '@/views/modules/editor-wizard'
import type { EditorFormValues } from '@/views/modules/module-editor-workspace-support'
import { ModuleEditorFormSection } from './ModuleEditorFormSection'

interface Props {
  form: FormInstance<EditorFormValues>
  config: ModulePageConfig
  moduleKey: string
  auditLabel?: string
  actions: {
    canSave: boolean
    canAudit: boolean
    saving: boolean
    visible: boolean
    onCancel: () => void
    onSave: (audit: boolean) => void
  }
  editorState: {
    isEdit: boolean
    lineItemsLocked: boolean
  }
  lockedLineItemsNotice: string
  authoritativePrimaryNo?: string
  /** 正在编辑的记录 ID（新建为空），透传给需要读写附属资源的复合控件。 */
  recordId?: string
  layoutVariant?: 'default' | 'finance'
  projectOptions?: readonly ProjectOption[]
  settlementAccountOptions?: readonly {
    label: string
    value: string | number | boolean
  }[]
  wizard?: EditorWizardControl
  initialTab?: string | null
  tabFocusRef?: RefObject<((fieldKey: string) => void) | null>
  /** 顶栏已展示单据元信息时隐藏表单内独立标识条。 */
  suppressMetaStrip?: boolean
  /** 明细类交易单据采用连续单纸面容器，去掉表头与明细间的双层阴影卡片接缝。 */
  sheetLayout?: boolean
  onValuesChange: (changedValues: Record<string, unknown>) => void
}

/** 编辑器表单区：外层 Form 上下文 + 字段分区渲染。 */
export function ModuleEditorFormArea({
  form,
  config,
  moduleKey,
  auditLabel,
  actions,
  editorState,
  lockedLineItemsNotice,
  authoritativePrimaryNo,
  recordId,
  layoutVariant = 'default',
  projectOptions,
  settlementAccountOptions,
  wizard,
  initialTab,
  tabFocusRef,
  suppressMetaStrip = false,
  sheetLayout = false,
  onValuesChange,
}: Props) {
  return (
    <Form
      form={form}
      /*
       * 采用原生 AntD v6 `layout="vertical"`：12px 次要色标签落在控件正上方，
       * 彻底消除横向固定 8.5em 标签挤压长下拉框（项目名称 / 客户名称 / 供应商）与截断标签的问题，
       * 配合顶栏单据元信息与 24 栅格比例列宽保持表头紧凑且信息清晰。
       */
      layout="vertical"
      colon={false}
      className={[
        'editor-form-shell',
        layoutVariant === 'finance' ? 'editor-form-shell--finance' : '',
        sheetLayout ? 'editor-form-shell--sheet' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onValuesChange={onValuesChange}
    >
      <ModuleEditorFormSection
        config={config}
        moduleKey={moduleKey}
        projectOptions={projectOptions}
        settlementAccountOptions={settlementAccountOptions}
        auditLabel={auditLabel}
        actions={actions}
        editorState={editorState}
        lockedLineItemsNotice={lockedLineItemsNotice}
        authoritativePrimaryNo={authoritativePrimaryNo}
        recordId={recordId}
        layoutVariant={layoutVariant}
        wizard={wizard}
        initialTab={initialTab}
        tabFocusRef={tabFocusRef}
        suppressMetaStrip={suppressMetaStrip}
      />
    </Form>
  )
}
