import { ReloadOutlined, SaveOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useTranslation } from 'react-i18next'
import { AppProPage } from '@/components/AppProPage'

interface CompanySettingsHeaderActionsProps {
  canSave: boolean
  loading: boolean
  saving: boolean
  onRefresh: () => void
  onSave: () => void
}

/**
 * 公司设置页头右侧动作组：刷新 + 保存。
 *
 * <p>阶段二重构后不再挂在页面右上角的孤立 extra 条上，而是渲染在右侧编辑区的固定页头
 * 最右端，与当前主体的名称、状态、未保存提示处于同一视觉行，避免「操作与编辑区脱节」。</p>
 */
export function CompanySettingsHeaderActions({
  canSave,
  loading,
  saving,
  onRefresh,
  onSave,
}: CompanySettingsHeaderActionsProps) {
  const { t } = useTranslation()
  return (
    <div className="company-settings-header-actions">
      <Button loading={loading} icon={<ReloadOutlined />} onClick={onRefresh}>
        {t('common.refresh')}
      </Button>
      {canSave ? (
        <Button
          type="primary"
          loading={saving}
          icon={<SaveOutlined />}
          onClick={onSave}
        >
          {t('common.save')}
        </Button>
      ) : null}
    </div>
  )
}

interface CompanySettingsPageShellProps {
  children?: React.ReactNode
}

/**
 * 公司设置页骨架（骨架 B）：浅灰画布 `.settings-standard-page` + 单块白底 `.surface-panel`。
 *
 * <p>页面标题只保留 `AppProPage` 视觉隐藏的无障碍 `h1`，页面内不再渲染可见大标题。</p>
 */
export function CompanySettingsPageShell({
  children,
}: CompanySettingsPageShellProps) {
  const { t } = useTranslation()
  return (
    <AppProPage
      title={t('system.companyHeader.title')}
      description={t('system.companyHeader.description')}
    >
      <div className="page-stack settings-standard-page">
        <div className="surface-panel company-settings-surface">{children}</div>
      </div>
    </AppProPage>
  )
}
