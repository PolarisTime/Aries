import { useQuery } from '@tanstack/react-query'
import { Alert, Form, Input, Modal, Skeleton, Tabs } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listPermissions } from '@/api/system/permissions'
import { getRole } from '@/api/system/roles'
import { QUERY_KEYS } from '@/constants/query-keys'
import type { RoleFormValues, RoleResponse } from '@/shared/schemas'
import {
  focusFirstInvalidField,
  readAntdFormValidationErrorFields,
} from '@/utils/form-control-a11y'
import { ModalFooterActions } from '@/views/system/modal-footer-actions'
import { RolePermissionMatrixEditor } from '@/views/system/RolePermissionMatrixEditor'
import { hasWildcardPermission } from '@/views/system/role-permission-utils'
import { RoleTemplateBar } from '@/views/system/role-template-bar'
import {
  buildRoleWizardInitialValues,
  buildRoleWizardSubmit,
  type RoleWizardSubmit,
  resolveRoleWizardSourceId,
  resolveRoleWizardTitleKey,
} from '@/views/system/role-wizard-model'

export type { RoleWizardSubmit }

interface Props {
  open: boolean
  /** 编辑目标；为 null 表示新建。 */
  role: RoleResponse | null
  /** 克隆源：存在时以该角色的信息与权限作为初值，保存为新建角色。 */
  cloneFrom?: RoleResponse | null
  saving: boolean
  onSave: (submit: RoleWizardSubmit) => void
  onClose: () => void
}

/** 弹层内两个页签的 key。 */
type RoleEditorTab = 'basic' | 'permissions'

/**
 * 角色的新建 / 编辑 / 克隆弹层：**双 Tab（基本信息 | 权限配置）**。
 *
 * <p><b>为什么不再走线性向导</b>：改造前必须点完第二步才能保存，而第一步只有一个宽
 * 1280px 的弹层里放 3 个输入框 —— 一整屏空白，第二步的长矩阵又把第一步的输入顶掉。
 * 换成一个弹层两个页签后：</p>
 * <ul>
 *   <li>「基本信息」内容区 `max-width: 560px`，不再被弹层的 1280px 拉成超长输入框；</li>
 *   <li>**任意页签右下角都能直接点「保存」**，改个描述不必先翻到权限页；</li>
 *   <li>页签切换不丢状态：已选权限由本组件持有，切回权限页还是原来那份。</li>
 * </ul>
 *
 * <p>调用方通过 `key` 在每次打开时重挂载本组件，保证页签与表单初值重置。</p>
 */
export function RoleWizardModal({
  open,
  role,
  cloneFrom = null,
  saving,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const [form] = Form.useForm<RoleFormValues>()
  const [activeTab, setActiveTab] = useState<RoleEditorTab>('basic')
  /** 用户改过的权限集合；`null` = 没动过，沿用来源角色已有权限。 */
  const [editedPermissions, setEditedPermissions] = useState<string[] | null>(
    null,
  )

  const cloning = Boolean(cloneFrom)
  const builtin = !cloning && Boolean(role?.builtin)
  const sourceId = resolveRoleWizardSourceId(role, cloneFrom)
  const initialValues = buildRoleWizardInitialValues({
    cloning,
    role,
    cloneFrom,
    t,
  })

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
   * 查询失败同样不放行（权限页签给出错误提示），宁可让用户重开弹层也不能静默丢授权。
   */
  const permissionsReady = !sourceId || roleQuery.data !== undefined

  const handlePermissionsChange = (next: string[]) => {
    setEditedPermissions(next)
  }

  const submit = async () => {
    try {
      const values = await form.validateFields()
      onSave(
        buildRoleWizardSubmit({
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
       * 用户可能停在「权限配置」页签直接点保存：此时校验失败若只落在不可见的
       * 基本信息页签上，看起来就是「点了没反应」——把用户带回基本信息页签，
       * 并把焦点移到第一个非法字段；同时避免未处理的 Promise rejection。
       */
      const errorFields = readAntdFormValidationErrorFields(error)
      if (!errorFields) return
      setActiveTab('basic')
      focusFirstInvalidField(form, errorFields)
    }
  }

  return (
    <Modal
      key={String(open)}
      open={open}
      title={t(resolveRoleWizardTitleKey(cloning, Boolean(role)))}
      width="min(1280px, calc(100vw - 32px))"
      footer={
        <ModalFooterActions
          saving={saving}
          submitDisabled={!permissionsReady}
          onSubmit={() => {
            void submit()
          }}
          onClose={onClose}
        />
      }
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
    >
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as RoleEditorTab)}
        items={[
          {
            key: 'basic',
            label: t('system.role.wizardStepBasic'),
            // 用户可能直接切到权限页再点保存：让基本信息表单始终挂载，validateFields 才拿得到值。
            forceRender: true,
            children: (
              <div className="role-form-basic-section">
                <Form
                  form={form}
                  layout="vertical"
                  initialValues={initialValues}
                >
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
                  >
                    <Input
                      maxLength={64}
                      disabled={builtin}
                      placeholder={t('system.role.codePlaceholder')}
                    />
                  </Form.Item>
                  <Form.Item
                    name="name"
                    label={t('system.role.name')}
                    rules={[{ required: true, whitespace: true }, { max: 128 }]}
                  >
                    <Input
                      maxLength={128}
                      placeholder={t('system.role.namePlaceholder')}
                    />
                  </Form.Item>
                  <Form.Item
                    name="description"
                    label={t('system.role.descriptionLabel')}
                    rules={[{ max: 255 }]}
                  >
                    <Input.TextArea
                      maxLength={255}
                      rows={3}
                      placeholder={t('system.role.descriptionPlaceholder')}
                    />
                  </Form.Item>
                </Form>
              </div>
            ),
          },
          {
            key: 'permissions',
            label: t('system.role.wizardStepPermissions'),
            children: (
              <RolePermissionTab
                permissionsReady={permissionsReady}
                failed={roleQuery.isError}
                selected={effectivePermissions}
                wildcard={wildcard}
                onChange={handlePermissionsChange}
              />
            ),
          },
        ]}
      />
    </Modal>
  )
}

/**
 * 权限页签：共享的「模板选择条 + 差异提示」+ 业务域矩阵编辑器。
 *
 * <p>来源角色的权限还没加载完时先占位，避免用空权限渲染出「这个角色没有任何权限」的假象
 * —— 对编辑/克隆场景尤其危险，用户可能直接保存把原权限覆盖成空。加载失败时明确报错，
 * 而不是永远转骨架屏。</p>
 */
function RolePermissionTab({
  permissionsReady,
  failed,
  selected,
  wildcard,
  onChange,
}: {
  permissionsReady: boolean
  failed: boolean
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
        description={t('system.role.permissionsSaveFailed')}
      />
    ) : (
      <Skeleton active paragraph={{ rows: 8 }} />
    )
  }

  return (
    <div className="role-permission-tab">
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
    </div>
  )
}
