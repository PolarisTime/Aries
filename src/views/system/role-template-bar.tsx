import { Alert, Button, Tag } from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { message } from '@/utils/antd-app'
import {
  applyTemplate,
  diffTemplate,
  matchTemplate,
  PERMISSION_TEMPLATES,
  type PermissionTemplate,
} from '@/views/system/permission-templates'

/**
 * 「角色模板选择条 + 套用差异提示」。
 *
 * <p><b>为什么抽成共享子组件</b>：角色模板此前只长在新建/编辑页里，独立的
 * 「配置权限」页（`RolePermissionOverlay`）打开后是一条光秃秃的权限矩阵 ——
 * 管理员在那里想「先套个业务员模板再微调」时无处可点，只能回到编辑页绕一圈。
 * 现在两处（`RoleEditorOverlay` 的权限配置卡、`RolePermissionOverlay` 的权限卡）
 * 消费同一个组件，模板条、匹配高亮、套用影响面提示只有一份实现。</p>
 *
 * <p><b>模板只是起点</b>：套用是**并集**语义（见 {@link applyTemplate}），
 * 因此这里先算差异再让用户确认，明确告知「只增不减」。</p>
 *
 * <p><b>视觉承载</b>：4 枚模板 chip 收进浅灰微圆角的 `.role-template-strip` 承载带，
 * 并带 `.role-template-strip__label` 引导标签 —— 改造前它们直接「浮」在矩阵上方，
 * 用户看不出这是一组可点的快捷入口。</p>
 */
export interface RoleTemplateBarProps {
  /** 当前已选权限（用于模板匹配高亮与差异计算）。 */
  selected: readonly string[]
  /** 套用模板后的新权限集合（已排序去重）。 */
  onApply: (next: string[]) => void
  /** 通配角色（权限为 `*`）等场景：禁止套用。 */
  disabled?: boolean
}

export function RoleTemplateBar({
  selected,
  onApply,
  disabled = false,
}: RoleTemplateBarProps) {
  const { t, i18n } = useTranslation()
  /** 已点选但还没确认的模板：只有确认后才会真正改动权限。 */
  const [pendingCode, setPendingCode] = useState<string | null>(null)
  /** 最近一次已套用模板的差异摘要（可关闭；再次选模板时自动清除）。 */
  const [lastApplied, setLastApplied] = useState<{
    nameZh: string
    nameEn: string
    added: number
    retained: number
  } | null>(null)
  const isEnglish = (i18n.resolvedLanguage ?? i18n.language ?? 'zh-CN')
    .toLowerCase()
    .startsWith('en')

  const matchedCode = useMemo(
    () => matchTemplate(selected).template?.code ?? null,
    [selected],
  )

  const pendingTemplate = pendingCode
    ? PERMISSION_TEMPLATES.find((template) => template.code === pendingCode)
    : undefined

  const handleConfirm = (template: PermissionTemplate) => {
    // 先算差异再套用：差异决定「新增多少、保留多少」的提示文案。
    const diff = diffTemplate(template, selected)
    setPendingCode(null)
    setLastApplied({
      nameZh: template.nameZh,
      nameEn: template.nameEn,
      added: diff.added.length,
      retained: diff.retained.length,
    })
    onApply(applyTemplate(template, selected))
    // 套用是并集语义：只会增加，不会移除任何已选权限。
    void message.success(
      t('system.role.templateApplied', {
        added: diff.added.length,
        retained: diff.retained.length,
      }),
    )
  }

  return (
    <section
      aria-label={t('system.role.templateSection')}
      className="role-template-bar"
    >
      {/* 浅灰承载带：引导标签 + 横向流式排布的模板 chip */}
      <div className="role-template-strip">
        <span className="role-template-strip__label">
          {t('system.role.templateQuickLabel')}
        </span>
        <div className="role-template-picker">
          {PERMISSION_TEMPLATES.map((template) => (
            <TemplateChip
              key={template.code}
              template={template}
              active={pendingCode === template.code}
              matched={matchedCode === template.code}
              disabled={disabled}
              onPick={(code) => {
                setLastApplied(null)
                setPendingCode((current) => (current === code ? null : code))
              }}
            />
          ))}
        </div>
      </div>
      {pendingTemplate ? (
        <TemplateDiffNotice
          template={pendingTemplate}
          selected={selected}
          onCancel={() => setPendingCode(null)}
          onConfirm={() => handleConfirm(pendingTemplate)}
        />
      ) : lastApplied ? (
        <Alert
          type="success"
          showIcon
          closable={{ onClose: () => setLastApplied(null) }}
          className="role-template-notice"
          title={t('system.role.templateAppliedTitle', {
            name: isEnglish ? lastApplied.nameEn : lastApplied.nameZh,
          })}
          description={t('system.role.templateApplied', {
            added: lastApplied.added,
            retained: lastApplied.retained,
          })}
        />
      ) : null}
    </section>
  )
}

/**
 * 单个模板按钮。
 *
 * <p>用原生 `button` + `aria-pressed` 而不是 antd `Button`：这里是「一组互斥的筛选项」
 * 语义，`aria-pressed` 让读屏能念出「已按下/未按下」，而 antd Button 的 `type` 只是视觉。</p>
 */
function TemplateChip({
  template,
  active,
  matched,
  disabled,
  onPick,
}: {
  template: PermissionTemplate
  active: boolean
  matched: boolean
  disabled: boolean
  onPick: (code: string) => void
}) {
  const { i18n } = useTranslation()
  const isEnglish = (i18n.resolvedLanguage ?? i18n.language ?? 'zh-CN')
    .toLowerCase()
    .startsWith('en')

  return (
    <button
      type="button"
      aria-pressed={active || matched}
      disabled={disabled}
      onClick={() => onPick(template.code)}
      className={
        active || matched
          ? 'role-template-chip role-template-chip--active'
          : 'role-template-chip'
      }
      title={isEnglish ? template.descriptionEn : template.descriptionZh}
    >
      <span className="role-template-chip__name">
        {isEnglish ? template.nameEn : template.nameZh}
      </span>
      <Tag color={template.color} className="role-template-chip__count">
        {template.permissions.length}
      </Tag>
    </button>
  )
}

/**
 * 套用模板前的影响面提示。
 *
 * <p>套用是**并集**：只增加、不删除。把「会增加多少项、还会保留多少自定义项」先算出来
 * 给用户看，避免他以为会覆盖掉已配好的权限。</p>
 */
function TemplateDiffNotice({
  template,
  selected,
  onCancel,
  onConfirm,
}: {
  template: PermissionTemplate
  selected: readonly string[]
  onCancel: () => void
  onConfirm: () => void
}) {
  const { t, i18n } = useTranslation()
  const isEnglish = (i18n.resolvedLanguage ?? i18n.language ?? 'zh-CN')
    .toLowerCase()
    .startsWith('en')
  const diff = diffTemplate(template, selected)

  return (
    <Alert
      type="info"
      showIcon
      className="role-template-notice"
      title={t('system.role.templateNoticeTitle', {
        name: isEnglish ? template.nameEn : template.nameZh,
      })}
      description={
        <div>
          <div>
            {t('system.role.templateNoticeDiff', {
              added: diff.added.length,
              retained: diff.retained.length,
            })}
          </div>
          {template.dataScopeNoteZh ? (
            <div className="role-template-notice__note">
              {isEnglish ? template.dataScopeNoteEn : template.dataScopeNoteZh}
            </div>
          ) : null}
        </div>
      }
      action={
        <div className="role-template-notice__actions">
          <Button size="small" type="primary" onClick={onConfirm}>
            {t('system.role.templateApply')}
          </Button>
          <Button size="small" onClick={onCancel}>
            {t('system.role.templateCancel')}
          </Button>
        </div>
      }
    />
  )
}
