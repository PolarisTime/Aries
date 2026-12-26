import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Col, Form, Input, Row, Skeleton, Tag } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listPermissions } from '@/api/system/permissions'
import { getRole } from '@/api/system/roles'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useOverlayUnsavedGuard } from '@/hooks/useOverlayUnsavedGuard'
import type { RoleFormValues, RoleResponse } from '@/shared/schemas'
import {
  focusFirstInvalidField,
  readAntdFormValidationErrorFields,
} from '@/utils/form-control-a11y'
import { ModuleDetailHeaderView } from '@/views/modules/components/ModuleDetailHeaderView'
import { WorkspaceOverlay } from '@/views/modules/components/WorkspaceOverlay'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
import { RolePermissionMatrixEditor } from '@/views/system/RolePermissionMatrixEditor'
import {
  buildRoleEditorInitialValues,
  buildRoleEditorSubmit,
  type RoleEditorSubmit,
  resolveRoleEditorSourceId,
  resolveRoleEditorTitleKey,
} from '@/views/system/role-editor-model'
import { hasWildcardPermission } from '@/views/system/role-permission-utils'
import { RoleTemplateBar } from '@/views/system/role-template-bar'
import '@/styles/module-detail.css'

export type { RoleEditorSubmit }

interface Props {
  open: boolean
  /** 编辑目标；为 null 表示新建。 */
  role: RoleResponse | null
  /** 克隆源：存在时以该角色的信息与权限作为初值，保存为新建角色。 */
  cloneFrom?: RoleResponse | null
  saving: boolean
  onSave: (submit: RoleEditorSubmit) => void
  onClose: () => void
}

/**
 * 角色的新建 / 编辑 / 克隆**沉浸式二级页**（方案 B：浅灰画布 + 轻描边白卡）。
 *
 * <p><b>为什么不再是双 Tab 弹层</b>：改造前这里是 `width="min(1280px, …)"` 的双 Tab 弹层，
 * 切到「基本信息」页签时左边只放 3 个输入框（内容区还被压到 560px），右边 ~680px 全是空白；
 * 而「改编码/名称」与「配权限」被页签割裂，上下文无法同时对照。现在改为单屏**三张白卡**：</p>
 *
 * <ol>
 *   <li>**卡片 1 顶栏身份卡**：返回 ← + 标题 + 等宽角色编码 + 「内置」/「克隆自 X」标签 +
 *       右上 ×（方案 B 会隐藏 `WorkspaceOverlay` 外层标题栏，这颗 × 是**唯一**可见关闭入口）；</li>
 *   <li>**卡片 2 基本信息**：分段标题「基本信息」+ `.role-basic-form-grid` 三列栅格
 *       （编码 / 名称 / 描述）；内置角色的编码禁用并在分段标题右侧提示
 *       「内置角色的编码不可修改」；</li>
 *   <li>**卡片 3 权限配置**：快捷模板条（`.role-template-strip`）+ 三栏权限矩阵。</li>
 * </ol>
 *
 * <p><b>不变量</b>：卡片 1 与最外层 `.module-detail-surface--plan-b` 常驻，只有卡片 3 内部
 * 在「骨架屏 / 加载失败 / 就绪」三态之间切换 —— 权限异步加载时页面标题栏不会闪烁跳动。</p>
 *
 * <p><b>底栏常驻</b>：`WorkspaceOverlay` 的 `footer` 槽放 `ModalFooterActions`，
 * 不滚动也能随时提交，且天然延续「取消在左、保存在右」的既有契约。来源权限未就绪时
 * 「保存」保持禁用：`saveRole` 总会整份覆盖写入权限，把「没加载出来」当成「用户清空了」
 * 会直接清空该角色的授权。</p>
 *
 * <p><b>调用方约定</b>：通过 `key` 在每次打开时重挂载本组件，保证表单初值与权限选择重置。</p>
 */
export function RoleEditorOverlay({
  open,
  role,
  cloneFrom = null,
  saving,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const [form] = Form.useForm<RoleFormValues>()
  /** 用户改过的权限集合；`null` = 没动过，沿用来源角色已有权限。 */
  const [editedPermissions, setEditedPermissions] = useState<string[] | null>(
    null,
  )

  const cloning = Boolean(cloneFrom)
  const builtin = !cloning && Boolean(role?.builtin)
  const sourceId = resolveRoleEditorSourceId(role, cloneFrom)
  const sessionKey = open
    ? `${cloning ? 'clone' : 'edit'}:${sourceId || 'new'}`
    : ''
  const [dirtySessionKey, setDirtySessionKey] = useState('')
  const formDirty = open && dirtySessionKey === sessionKey

  const dirty = formDirty || editedPermissions !== null
  const { sentinelId, handleRequestClose } = useOverlayUnsavedGuard({
    open,
    dirty,
    saving,
    moduleKey: 'role',
    mode: role && !cloning ? 'edit' : 'create',
    recordId: role?.id,
    onClose,
  })
  const initialValues = buildRoleEditorInitialValues({
    cloning,
    role,
    cloneFrom,
    t,
  })
  const title = t(resolveRoleEditorTitleKey(cloning, Boolean(role)))

  const roleQuery = useQuery({
    queryKey: QUERY_KEYS.role(sourceId),
    queryFn: ({ signal }) => getRole(sourceId, signal),
    enabled: open && Boolean(sourceId),
  })

  const sourcePermissions = roleQuery.data?.permissions
  const effectivePermissions = editedPermissions ?? sourcePermissions ?? []
  const wildcard = hasWildcardPermission(sourcePermissions ?? [])
  /*
   * 来源权限未就绪前**禁止保存**：`saveRole` 总会调 `updateRolePermissions`，
   * 一旦把「没加载出来」当成「用户清空了」，保存就会把角色已有权限覆盖成空。
   * 查询失败同样不放行（权限卡给出错误提示），宁可让用户重开也不能静默丢授权。
   */
  const permissionsReady = !sourceId || roleQuery.data !== undefined

  const submit = async () => {
    try {
      const values = await form.validateFields()
      onSave(
        buildRoleEditorSubmit({
          cloning,
          roleId: role?.id,
          builtin,
          values,
          permissionsTouched: editedPermissions !== null,
          selectedPermissions: effectivePermissions,
          rolePermissions: sourcePermissions,
        }),
      )
    } catch (error) {
      /*
       * 校验失败时聚焦首个非法字段：单屏不再有页签，直接 `focusField` 就能把用户的
       * 视线带到出错的那一列，不必像双 Tab 时代那样先「切回基本信息页签」。
       * 同时避免未处理的 Promise rejection。
       */
      const errorFields = readAntdFormValidationErrorFields(error)
      if (!errorFields) return
      focusFirstInvalidField(form, errorFields)
    }
  }

  /*
   * 顶栏身份区的「编码」：编辑/克隆取自来源角色，新建时为空（用户正在表单里输入）。
   * 副标题口径与列表页一致 —— 等宽、次要色，不与标题抢视觉权重。
   */
  const identityCode = (cloning ? cloneFrom?.code : role?.code) ?? ''
  const identityDescription = role?.description ?? cloneFrom?.description ?? ''

  return (
    <WorkspaceOverlay
      open={open}
      title={title}
      onClose={handleRequestClose}
      footer={
        <ModalFooterActions
          saving={saving}
          submitDisabled={!permissionsReady}
          onSubmit={() => {
            void submit()
          }}
          onClose={handleRequestClose}
        />
      }
    >
      {open ? <span id={sentinelId} hidden aria-hidden="true" /> : null}
      <div className="module-detail-surface module-detail-surface--plan-b role-overlay-surface">
        {/*
          ── 卡片 1：顶栏身份卡（**常驻**，不随权限加载状态切换）──────────
          方案 B 会隐藏 `WorkspaceOverlay` 外层标题栏（连同它的 ×），因此这一张卡的顶栏
          是页面上唯一可见的关闭入口；权限异步加载时它也不得重排或消失。
        */}
        <div className="module-detail-card role-overlay-header-card">
          <ModuleDetailHeaderView
            onBack={handleRequestClose}
            title={title}
            primaryNo={identityCode || undefined}
            /*
             * 「内置 / 克隆自」是**属性标记**，不是状态；放进 `status` 槽会被
             * `module-detail.css` 的 `.ant-tag::before` 画上状态圆点，看起来像在报健康度。
             * 改由 `actions` 槽承载（它在关闭按钮左侧，语义上是「附加标记」）。
             */
            actions={
              cloning ? (
                <Tag color="purple">
                  {t('system.role.cloneFrom', {
                    code: cloneFrom?.code ?? '--',
                  })}
                </Tag>
              ) : builtin ? (
                <Tag color="blue">{t('system.role.builtin')}</Tag>
              ) : null
            }
            meta={identityDescription || null}
            /* 方案 B 隐藏了外层标题栏，这颗 × 是唯一可见的关闭入口，不能省。 */
            onClose={handleRequestClose}
          />
        </div>

        {/* ── 卡片 2：基本信息（三列紧凑栅格）──────────────────────────── */}
        <div className="module-detail-card">
          <div className="role-overlay-section-head">
            <h2 className="module-detail-info__title">
              {t('system.role.wizardStepBasic')}
            </h2>
            {builtin ? (
              <span className="role-overlay-section-head__meta">
                {t('system.role.builtinCodeReadonly')}
              </span>
            ) : null}
          </div>
          {/*
            表单始终挂载（不再有 `forceRender` 与跨页签切换的顾虑）：
            `validateFields` 在任何时刻都能拿到值，保存不会被页签状态影响。
          */}
          <Form
            form={form}
            layout="vertical"
            initialValues={initialValues}
            onValuesChange={() => setDirtySessionKey(sessionKey)}
          >
            <Row gutter={[16, 12]} className="role-basic-form-grid">
              <Col xs={24} md={12} lg={7}>
                <Form.Item
                  name="code"
                  label={t('system.role.code')}
                  tooltip={
                    builtin ? t('system.role.builtinCodeReadonly') : undefined
                  }
                  rules={[
                    { required: true, whitespace: true },
                    { max: 64 },
                    { pattern: /^[a-zA-Z0-9_-]+$/ },
                  ]}
                  style={{ marginBottom: 0 }}
                >
                  <Input
                    maxLength={64}
                    disabled={builtin}
                    placeholder={t('system.role.codePlaceholder')}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12} lg={7}>
                <Form.Item
                  name="name"
                  label={t('system.role.name')}
                  rules={[{ required: true, whitespace: true }, { max: 128 }]}
                  style={{ marginBottom: 0 }}
                >
                  <Input
                    maxLength={128}
                    placeholder={t('system.role.namePlaceholder')}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} lg={10}>
                <Form.Item
                  name="description"
                  label={t('system.role.descriptionLabel')}
                  rules={[{ max: 255 }]}
                  style={{ marginBottom: 0 }}
                >
                  <Input.TextArea
                    maxLength={255}
                    autoSize={{ minRows: 1, maxRows: 2 }}
                    placeholder={t('system.role.descriptionPlaceholder')}
                  />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </div>

        {/* ── 权限配置卡：模板条 + 三栏矩阵，内部三态切换 ──────────────── */}
        <div className="module-detail-card role-permission-card">
          <div className="role-overlay-section-head">
            <h2 className="module-detail-info__title">
              {t('system.role.wizardStepPermissions')}
            </h2>
            <span className="role-overlay-section-head__meta">
              {wildcard
                ? t('system.role.permissionTotalAll')
                : t('system.role.permissionSelectedCount', {
                    count: effectivePermissions.length,
                  })}
            </span>
          </div>
          <div className="role-permission-card__body">
            <RolePermissionSection
              permissionsReady={permissionsReady}
              failed={roleQuery.isError}
              error={roleQuery.error}
              retrying={roleQuery.isFetching}
              onRetry={() => {
                void roleQuery.refetch()
              }}
              selected={effectivePermissions}
              wildcard={wildcard}
              onChange={setEditedPermissions}
            />
          </div>
        </div>
      </div>
    </WorkspaceOverlay>
  )
}

/**
 * 权限配置卡的内容区：共享的「模板选择条 + 差异提示」+ 业务域矩阵编辑器。
 *
 * <p>来源角色的权限还没加载完时先占位，避免用空权限渲染出「这个角色没有任何权限」的假象
 * —— 用户可能直接保存把原权限覆盖成空。加载失败时明确报错，而不是永远转骨架屏。</p>
 *
 * <p>这与独立的 {@link RolePermissionOverlay} 是**同一套**子组件组合：
 * 两处看到的结构、分组、动作列、模板影响面必须一致，否则「配置权限」页与编辑页
 * 会对同一份数据给出不同印象。</p>
 */
function RolePermissionSection({
  permissionsReady,
  failed,
  error,
  retrying,
  onRetry,
  selected,
  wildcard,
  onChange,
}: {
  permissionsReady: boolean
  failed: boolean
  error: unknown
  retrying: boolean
  onRetry: () => void
  selected: string[]
  wildcard: boolean
  onChange: (next: string[]) => void
}) {
  const { t } = useTranslation()
  const catalogQuery = useQuery({
    queryKey: QUERY_KEYS.permissions,
    queryFn: ({ signal }) => listPermissions(signal),
  })

  if (!permissionsReady) {
    return failed ? (
      <Alert
        type="error"
        showIcon
        title={t('system.role.loadFailed')}
        description={
          error instanceof Error && error.message.trim()
            ? error.message.trim()
            : t('result.error.subTitle')
        }
        action={
          <Button
            size="small"
            loading={retrying}
            onClick={() => {
              onRetry()
              if (catalogQuery.isError) {
                void catalogQuery.refetch()
              }
            }}
          >
            {t('common.retry')}
          </Button>
        }
      />
    ) : (
      <Skeleton active paragraph={{ rows: 8 }} />
    )
  }

  return (
    <>
      <RoleTemplateBar
        selected={selected}
        onApply={onChange}
        disabled={wildcard}
      />
      <RolePermissionMatrixEditor
        permissions={catalogQuery.data ?? []}
        selected={selected}
        onChange={onChange}
        loading={catalogQuery.isLoading}
        wildcard={wildcard}
      />
    </>
  )
}
