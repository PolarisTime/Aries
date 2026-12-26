import i18next from 'i18next'
import { DOCUMENT_STATUS_REGISTRY } from '@/constants/document-status'
import { STATUS } from '@/constants/status-constants'
import type {
  ModuleActionDefinition,
  ModuleFilterDefinition,
  ModuleFormFieldOption,
  ModuleStatusMeta,
} from '@/types/module-page'

/**
 * 基础资料页的**实时多语言**配置构建器（唯一来源）。
 *
 * <p>旧实现把 `statusMap`、`actionSet`、`masterStatusFilter`、`enabledStatusOptions` 冻结为
 * 模块顶层常量，语言切换时 7 个主数据页面的状态标签、按钮文案与筛选标签全部锁死在首次加载的语种。
 * 由各主数据 `create*PageConfig()` 按当前 `i18next` 语种现算，切换中/英文立即生效。</p>
 */

export function buildMasterStatusMap(): Record<string, ModuleStatusMeta> {
  return Object.fromEntries(
    Object.entries(DOCUMENT_STATUS_REGISTRY).map(([status, meta]) => [
      status,
      { text: i18next.t(meta.i18nKey), color: meta.color },
    ]),
  )
}

export function buildMasterActionSet(): ModuleActionDefinition[] {
  return [
    {
      key: 'create',
      label: i18next.t('modules.actions.create'),
      type: 'primary',
    },
    {
      key: 'export',
      label: i18next.t('modules.actions.export'),
      type: 'default',
    },
  ]
}

export function buildEnabledStatusOptions(): ModuleFormFieldOption[] {
  return [
    {
      label: i18next.t('modules.status.normal'),
      value: STATUS.NORMAL,
    },
    {
      label: i18next.t('modules.status.disabled'),
      value: STATUS.DISABLED,
    },
  ]
}

export function buildMasterStatusFilter(row?: number): ModuleFilterDefinition {
  return {
    key: 'status',
    label: i18next.t('modules.filter.status'),
    type: 'select',
    options: buildEnabledStatusOptions(),
    ...(row !== undefined ? { row } : {}),
  }
}
