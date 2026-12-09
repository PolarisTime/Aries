import { ReloadOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useTranslation } from 'react-i18next'
import { AppProPage } from '@/components/AppProPage'
import { AppResult } from '@/components/AppResult'
import { RoleEditorOverlay } from '@/views/system/RoleEditorOverlay'
import { RolePermissionOverlay } from '@/views/system/RolePermissionOverlay'
import { RoleTableCard } from '@/views/system/RoleTableCard'
import { useRoleManagement } from '@/views/system/useRoleManagement'
import '@/views/system/user-role-page.css'

/**
 * 系统设置 → 角色管理。
 *
 * <p>骨架 B 与用户账号页完全同构：`AppProPage`（只保留视觉隐藏的无障碍 h1）+
 * `.settings-standard-page` 浅灰画布 + `.surface-panel` 白卡。页面内不渲染可见大标题，
 * 面包屑已经承担页名。</p>
 *
 * <p><b>为什么两个二级页要挂在 `.settings-standard-page` 的兄弟位置</b>：
 * `WorkspaceOverlay` 内部是 `.workspace-overlay { position: absolute; inset: 0 }`，
 * 定位基准是最近的**定位祖先**。而 `.settings-standard-page` 自己 `overflow: auto`：
 * 若把覆盖层放进它内部，用户往下滚动列表后再打开角色编辑/配置权限页，覆盖层会跟着
 * 内容的滚动量一起偏移、超出白卡的部分还会被 `overflow` 裁掉。因此这里加一层
 * 不滚动的定位壳 `.role-management-shell { position: relative; overflow: hidden }`，
 * 让列表页与两个沉浸页成为**兄弟节点**，覆盖层始终对齐内容区整块视口。</p>
 *
 * <p>列表页本身（工具栏、概览带、表格、行内操作）由 {@link RoleTableCard} 负责，
 * 本文件只做「状态 → 视图」的接线与覆盖层开关。</p>
 */
export function RoleManagementView() {
  const { t } = useTranslation()
  const model = useRoleManagement()

  return (
    <AppProPage
      className="role-management-page"
      title={t('system.role.title')}
      description={t('system.role.description')}
    >
      <div className="role-management-shell">
        <div className="page-stack settings-standard-page">
          {model.isError ? (
            <AppResult
              status="error"
              title={t('system.role.loadFailed')}
              subTitle={t('result.error.subTitle')}
              extra={
                <Button
                  type="primary"
                  icon={<ReloadOutlined />}
                  loading={model.isFetching}
                  onClick={model.refresh}
                >
                  {t('error.retry')}
                </Button>
              }
            />
          ) : (
            <RoleTableCard
              roles={model.roles}
              loading={model.isLoading}
              refreshing={model.isFetching}
              keywordInput={model.keywordInput}
              status={model.status}
              page={model.page}
              pageSize={model.pageSize}
              total={model.total}
              mutatingId={model.mutatingId}
              onKeywordInputChange={model.setKeywordInput}
              onKeywordSearch={model.applyKeyword}
              onStatusChange={model.setStatus}
              onPageChange={(nextPage, nextPageSize) => {
                if (nextPageSize !== model.pageSize) {
                  model.setPageSize(nextPageSize)
                } else {
                  model.setPage(nextPage)
                }
              }}
              onRefresh={model.refresh}
              onCreate={model.openCreate}
              onEdit={model.openEdit}
              onClone={model.openClone}
              onPermissions={model.openPermissions}
              onToggleStatus={model.toggleStatus}
              onDelete={model.handleDelete}
            />
          )}
        </div>
        {/*
          覆盖层与 `.settings-standard-page` 同级：`key` 保证每次打开重挂载，
          把「上次编辑残留的表单值 / 权限改动」清干净。
        */}
        <RoleEditorOverlay
          key={`${model.editorOpen}-${model.editingRole?.id ?? 'new'}-${model.cloneSource?.id ?? 'none'}`}
          open={model.editorOpen}
          role={model.editingRole}
          cloneFrom={model.cloneSource}
          saving={model.savePending}
          onSave={model.saveRole}
          onClose={model.closeEditor}
        />
        <RolePermissionOverlay
          key={model.permissionRole?.id ?? 'none'}
          role={model.permissionRole}
          saving={model.permissionPending}
          onSave={({ id, permissions }) => {
            model.savePermissions(id, permissions)
          }}
          onClose={model.closePermissions}
        />
      </div>
    </AppProPage>
  )
}
