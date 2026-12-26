import { LeftOutlined, RightOutlined } from '@ant-design/icons'
import {
  Alert,
  Button,
  Col,
  Divider,
  Flex,
  Form,
  Input,
  Row,
  Space,
  Steps,
  Tabs,
  Typography,
} from 'antd'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProjectOption } from '@/api/master/project-options'
import { isEditorFieldDisabledForModule } from '@/module-system/adapter/module-adapter-editor'
import {
  groupFieldsByRow,
  moveDocumentNoFieldsToSectionEnd,
} from '@/module-system/presentation/module-field-layout'
import type {
  ModuleFormFieldDefinition,
  ModulePageConfig,
} from '@/types/module-page'
import {
  type EditorWizardControl,
  getModuleFormFieldSpan,
  packWizardFieldRows,
  partitionEditorDocumentHeaderFields,
  resolveVisibleModuleFormFields,
  resolveWizardStepTransition,
  scrollContainerToTop,
  shouldRenderWizardSectionDivider,
} from '@/views/modules/editor-wizard'
import { EditorDocumentMetaStrip } from './EditorDocumentMetaStrip'
import { EditorFooterActions } from './EditorFooterActions'
import { FormFieldRenderer } from './FormFieldRenderer'
import { isMasterDataModuleKey } from './save-result-overlay-utils'

interface FormSectionActions {
  canSave: boolean
  canAudit: boolean
  saving: boolean
  visible: boolean
  onCancel: () => void
  onSave: (audit: boolean) => void
}

interface Props {
  config: ModulePageConfig
  moduleKey: string
  auditLabel?: string
  actions: FormSectionActions
  editorState: {
    isEdit: boolean
    lineItemsLocked: boolean
  }
  lockedLineItemsNotice: string
  authoritativePrimaryNo?: string
  /** 正在编辑的记录 ID（新建为空）。复合控件读写附属资源（如项目价格规定）时需要它。 */
  recordId?: string
  layoutVariant?: 'default' | 'finance'
  projectOptions?: readonly ProjectOption[]
  settlementAccountOptions?: readonly {
    label: string
    value: string | number | boolean
  }[]
  /**
   * 外部托管向导状态（由 `ModuleEditorOverlay` 传入，把进度与上/下一步收口到弹层固定底栏）。
   * 未传时组件保留非受控回退，独立渲染与既有单测不受影响。
   */
  wizard?: EditorWizardControl
  /** 项目资料等分组页签编辑器的初始页签（如新建项目后一键跳转「价格规定」页签）。 */
  initialTab?: string | null
  /** 校验定位回调挂载点：出错字段落在其它页签时自动切换页签并聚焦。 */
  tabFocusRef?: RefObject<((fieldKey: string) => void) | null>
  /**
   * 顶部单据元信息已由外层 `WorkspaceOverlay` 标题栏统一承载时传 true，
   * 避免在表单体内重复渲染独立的灰底标识条。
   */
  suppressMetaStrip?: boolean
}

const EMPTY_PROJECT_OPTIONS: readonly ProjectOption[] = []
const EMPTY_SETTLEMENT_ACCOUNT_OPTIONS: readonly {
  label: string
  value: string | number | boolean
}[] = []

type FieldSectionGroup = {
  section?: string
  fields: ModuleFormFieldDefinition[]
}

/** 按声明顺序分区；section 相同且相邻的字段归为一组，未声明则平铺（不渲染区块标题）。 */
function groupFieldsBySection(
  fields: ModuleFormFieldDefinition[],
): FieldSectionGroup[] {
  const groups: FieldSectionGroup[] = []
  for (const field of fields) {
    const last = groups.at(-1)
    if (last && last.section === field.section) {
      last.fields.push(field)
    } else {
      groups.push({ section: field.section, fields: [field] })
    }
  }
  return groups
}

/**
 * 项目资料编辑器的 3 个 AntD v6 分组页签（消除 26+ 字段的无尽滚动墙）：
 * - `basic`：基础与取价（基本信息 + 取价规则）
 * - `quote`：范围与比价（范围与校验 + 比价配置）
 * - `price-rules`：价格规定（独立清单编辑器，与主保存无缝联动）
 */
const PROJECT_PRICE_RULE_KEYS = new Set(['priceRules'])
const PROJECT_QUOTE_TAB_KEYS = new Set([
  'allowedBrands',
  'allowedBrandSeverity',
  'allowedMaterials',
  'allowedMaterialSeverity',
  'quoteBrandCategories',
  'quoteProducts',
  'quoteLengthPremium',
  'quoteHrb400eFallback',
])

type ProjectEditorTabKey = 'basic' | 'quote' | 'price-rules'

function resolveProjectFieldTab(fieldKey: string): ProjectEditorTabKey {
  if (PROJECT_PRICE_RULE_KEYS.has(fieldKey)) return 'price-rules'
  if (PROJECT_QUOTE_TAB_KEYS.has(fieldKey)) return 'quote'
  return 'basic'
}

function normalizeProjectTabKey(
  candidate: string | null | undefined,
): ProjectEditorTabKey {
  if (
    candidate === 'basic' ||
    candidate === 'quote' ||
    candidate === 'price-rules'
  ) {
    return candidate
  }
  return 'basic'
}

function EditorFormSectionHeader({
  isWizard,
  isMasterData,
  title,
  actions,
  auditLabel,
}: {
  isWizard: boolean
  isMasterData: boolean
  title?: string
  actions: FormSectionActions
  auditLabel?: string
}) {
  const { t } = useTranslation()
  /*
   * 外层 WorkspaceOverlay 标题栏已标明「新建/编辑 + 单据名 + 状态」：
   * 无顶栏操作按钮且无显式区块标题时（全部交易单据平铺表头与向导模式），不再重复渲染冗余的「单据信息」标题行。
   */
  if (!actions.visible && (isWizard || !title)) {
    return null
  }
  const fallbackTitle = isMasterData
    ? t('modules.detailCards.masterInfoTitle')
    : t('modules.editorForm.documentInfo')
  return (
    <div className="editor-form-head">
      {isWizard ? null : (
        <div className="editor-form-title-block">
          <Typography.Title level={5} className="m-0">
            {title || fallbackTitle}
          </Typography.Title>
        </div>
      )}
      {actions.visible ? (
        <div className="editor-form-actions">
          <EditorFooterActions
            canSave={actions.canSave}
            canAudit={actions.canAudit}
            auditLabel={auditLabel}
            saving={actions.saving}
            onCancel={actions.onCancel}
            onSave={actions.onSave}
          />
        </div>
      ) : null}
    </div>
  )
}

function WizardInlineNavigation({
  currentStep,
  totalSteps,
  onStepChange,
}: {
  currentStep: number
  totalSteps: number
  onStepChange: (nextStep: number) => void
}) {
  const { t } = useTranslation()
  const isLastStep = currentStep === totalSteps - 1
  return (
    <Flex
      align="center"
      className="editor-form-wizard-nav"
      gap={12}
      justify="space-between"
    >
      <Typography.Text type="secondary">
        {t('modules.editorForm.wizard.progress', {
          current: currentStep + 1,
          total: totalSteps,
        })}
      </Typography.Text>
      <Space size={8}>
        <Button
          disabled={currentStep === 0}
          icon={<LeftOutlined />}
          onClick={() => onStepChange(currentStep - 1)}
        >
          {t('modules.editorForm.wizard.previous')}
        </Button>
        {isLastStep ? null : (
          <Button
            icon={<RightOutlined />}
            iconPlacement="end"
            onClick={() => onStepChange(currentStep + 1)}
            type="primary"
          >
            {t('modules.editorForm.wizard.next')}
          </Button>
        )}
      </Space>
    </Flex>
  )
}

export function ModuleEditorFormSection({
  config,
  moduleKey,
  auditLabel,
  actions,
  editorState,
  lockedLineItemsNotice,
  authoritativePrimaryNo,
  recordId,
  layoutVariant = 'default',
  projectOptions = EMPTY_PROJECT_OPTIONS,
  settlementAccountOptions = EMPTY_SETTLEMENT_ACCOUNT_OPTIONS,
  wizard,
  initialTab,
  tabFocusRef,
  suppressMetaStrip = false,
}: Props) {
  const { t } = useTranslation()
  const form = Form.useFormInstance()
  const formValues = Form.useWatch([], form) || {}
  const rootAnchorRef = useRef<HTMLDivElement | null>(null)
  const visibleFields = resolveVisibleModuleFormFields({
    config,
    moduleKey,
    isEdit: editorState.isEdit,
    formValues,
  })
  const { metaFields, hiddenDerivedFields, footerRemarkField, bodyFields } =
    partitionEditorDocumentHeaderFields({
      config,
      moduleKey,
      visibleFields,
    })
  const steps = config.formSteps ?? []
  const isWizard = steps.length > 0
  const isMasterData = isMasterDataModuleKey(moduleKey)
  const useProjectTabs = moduleKey === 'project' && !isWizard
  const [uncontrolledStep, setUncontrolledStep] = useState(0)
  const [activeProjectTab, setActiveProjectTab] = useState<ProjectEditorTabKey>(
    () => normalizeProjectTabKey(initialTab),
  )

  // 当项目编辑器校验出错字段落在非当前页签时，自动切换到该页签并聚焦。
  useEffect(() => {
    if (!tabFocusRef) {
      return
    }
    if (!useProjectTabs) {
      tabFocusRef.current = null
      return
    }
    tabFocusRef.current = (fieldKey: string) => {
      const targetTab = resolveProjectFieldTab(fieldKey)
      setActiveProjectTab(targetTab)
      scrollContainerToTop(
        rootAnchorRef.current?.closest<HTMLElement>(
          '.workspace-overlay-body',
        ) ?? null,
      )
      form.focusField(fieldKey)
    }
    return () => {
      tabFocusRef.current = null
    }
  }, [form, tabFocusRef, useProjectTabs])

  const rawStep = wizard ? wizard.currentStep : uncontrolledStep
  const currentStep = isWizard
    ? Math.max(0, Math.min(rawStep, steps.length - 1))
    : 0
  const stepFields = isWizard
    ? bodyFields.filter((field) => field.formStep === currentStep + 1)
    : bodyFields

  const requestStepChange = async (rawNextStep: number) => {
    if (!isWizard) {
      return
    }
    if (wizard) {
      wizard.onStepChange(Math.max(0, Math.min(rawNextStep, steps.length - 1)))
      return
    }
    const outcome = await resolveWizardStepTransition({
      config,
      moduleKey,
      isEdit: editorState.isEdit,
      currentStep,
      rawNextStep,
      form,
    })
    if (outcome.kind === 'move') {
      setUncontrolledStep(outcome.stepIndex)
      scrollContainerToTop(
        rootAnchorRef.current?.closest<HTMLElement>(
          '.workspace-overlay-body',
        ) ?? null,
      )
    }
  }

  const hiddenStoreFields = [
    ...metaFields,
    ...hiddenDerivedFields,
    ...(footerRemarkField ? [footerRemarkField] : []),
  ]

  if (!bodyFields.length && !hiddenStoreFields.length) {
    return null
  }

  // 主数据等未拆离标识条的表单仍保持「业务对象在前、单号在段末」；交易单据的单号已上浮到顶部标识条。
  const documentNoKeys = [
    config.primaryNoKey,
    config.parentImport?.parentFieldKey,
    ...(config.sourceNoKeys ?? []),
  ].filter((key): key is string => Boolean(key))
  const orderedStepFields = moveDocumentNoFieldsToSectionEnd(
    stepFields,
    documentNoKeys,
  )
  const formFieldGroups = groupFieldsBySection(orderedStepFields)
  const firstSectionTitle =
    !isWizard && !useProjectTabs && !config.itemColumns?.length
      ? formFieldGroups[0]?.section
      : undefined

  const renderFieldGroups = (
    groups: FieldSectionGroup[],
    options: { skipFirstDivider?: boolean; hideSingleDivider?: boolean } = {},
  ) =>
    groups.map((group, groupIndex) => {
      const showDivider =
        !(groupIndex === 0 && options.skipFirstDivider) &&
        !(options.hideSingleDivider && groups.length === 1) &&
        shouldRenderWizardSectionDivider({
          isWizard,
          steps,
          currentStep,
          groups,
          section: group.section,
        })
      return (
        <section
          /* 未分区时不能用数组下标做 key：字段增删会让 React 错配 DOM 状态 */
          key={
            group.section ?? group.fields.map((field) => field.key).join('|')
          }
          className="editor-form-section"
        >
          {showDivider ? (
            <Divider
              className="master-section-divider"
              plain
              titlePlacement="start"
            >
              {group.section}
            </Divider>
          ) : null}
          {(isWizard
            ? packWizardFieldRows(group.fields, layoutVariant)
            : groupFieldsByRow(group.fields)
          ).map((fieldRow) => (
            <Row
              key={fieldRow.map((field) => field.key).join('-')}
              /* AntD v6 纵向表单紧凑栅格：横向 16px、纵向 12px，确保多行表头紧凑且明细表首屏可见。 */
              gutter={[16, 12]}
              className="editor-form-row"
            >
              {fieldRow.map((field: ModuleFormFieldDefinition) => (
                <Col
                  key={field.key}
                  span={getModuleFormFieldSpan(field, layoutVariant)}
                >
                  <FormFieldRenderer
                    field={field}
                    moduleKey={moduleKey}
                    recordId={recordId}
                    projectOptions={projectOptions}
                    settlementAccountOptions={settlementAccountOptions}
                    disabled={isEditorFieldDisabledForModule(
                      moduleKey,
                      field.key,
                      Boolean(
                        field.disabled || field.disabledWhen?.(formValues),
                      ),
                      actions.canSave && !actions.saving,
                      editorState.lineItemsLocked,
                      config.primaryNoKey,
                      config.parentImport?.parentFieldKey,
                      formValues,
                      authoritativePrimaryNo,
                    )}
                  />
                </Col>
              ))}
            </Row>
          ))}
        </section>
      )
    })

  return (
    <div ref={rootAnchorRef}>
      {lockedLineItemsNotice ? (
        <Alert
          type="warning"
          showIcon
          title={lockedLineItemsNotice}
          className="mb-12"
        />
      ) : null}
      {!suppressMetaStrip && metaFields.length > 0 ? (
        <EditorDocumentMetaStrip
          fields={metaFields}
          primaryNoKey={config.primaryNoKey}
          sourceNoKeys={config.sourceNoKeys}
          parentImport={config.parentImport}
          formValues={formValues}
        />
      ) : null}
      {useProjectTabs ? (
        <>
          {actions.visible ? (
            <EditorFormSectionHeader
              isWizard={false}
              isMasterData={isMasterData}
              actions={actions}
              auditLabel={auditLabel}
            />
          ) : null}
          <Tabs
            className="project-editor-tabs"
            activeKey={activeProjectTab}
            onChange={(key) => {
              setActiveProjectTab(normalizeProjectTabKey(key))
              scrollContainerToTop(
                rootAnchorRef.current?.closest<HTMLElement>(
                  '.workspace-overlay-body',
                ) ?? null,
              )
            }}
            items={[
              {
                key: 'basic',
                label: t('modules.pages.project.tabBasicPricing', {
                  defaultValue: '基础与取价',
                }),
                // forceRender 保证所有页签内的 Form.Item 与子编辑器始终挂载，任意页签点保存均可完整校验与提交。
                forceRender: true,
                children: renderFieldGroups(
                  groupFieldsBySection(
                    orderedStepFields.filter(
                      (field) => resolveProjectFieldTab(field.key) === 'basic',
                    ),
                  ),
                ),
              },
              {
                key: 'quote',
                label: t('modules.pages.project.tabScopeQuote', {
                  defaultValue: '范围与比价',
                }),
                forceRender: true,
                children: renderFieldGroups(
                  groupFieldsBySection(
                    orderedStepFields.filter(
                      (field) => resolveProjectFieldTab(field.key) === 'quote',
                    ),
                  ),
                ),
              },
              {
                key: 'price-rules',
                label: t('priceRule.title'),
                forceRender: true,
                children: renderFieldGroups(
                  groupFieldsBySection(
                    orderedStepFields.filter(
                      (field) =>
                        resolveProjectFieldTab(field.key) === 'price-rules',
                    ),
                  ),
                  { hideSingleDivider: true },
                ),
              },
            ]}
          />
        </>
      ) : (
        <>
          <EditorFormSectionHeader
            isWizard={isWizard}
            isMasterData={isMasterData}
            title={firstSectionTitle}
            actions={actions}
            auditLabel={auditLabel}
          />
          {isWizard ? (
            <Steps
              className="editor-form-wizard-steps"
              current={currentStep}
              items={steps.map((step) => ({
                title: step.title,
                ...(step.subTitle ? { subTitle: step.subTitle } : {}),
              }))}
              onChange={(next) => {
                void requestStepChange(next)
              }}
              type="navigation"
            />
          ) : null}
          {renderFieldGroups(formFieldGroups, {
            skipFirstDivider: Boolean(firstSectionTitle),
          })}
          {isWizard && !wizard?.hideInlineNav ? (
            <WizardInlineNavigation
              currentStep={currentStep}
              totalSteps={steps.length}
              onStepChange={(nextStep) => {
                void requestStepChange(nextStep)
              }}
            />
          ) : null}
        </>
      )}
      {/* 保留已拆离至顶栏/底栏汇总/底部备注的字段在 Form store 内的注册与 preserve 语义（放于末尾避免干扰首字段选择器）。 */}
      {hiddenStoreFields.map((field) => (
        <Form.Item
          key={field.key}
          name={field.key}
          preserve={field.preserve}
          hidden
        >
          <Input />
        </Form.Item>
      ))}
    </div>
  )
}
