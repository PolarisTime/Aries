import {
  ArrowLeftOutlined,
  CloseOutlined,
  CopyOutlined,
} from '@ant-design/icons'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * 只读详情面顶栏的**纯展示**部分。
 *
 * <p>抽出来的原因：顶栏的取值口径（模块名 + 标题后缀、`getPrimaryNo`、`statusMap`、
 * 关联对象 / 来源单据、动作按钮）是「模块详情」专有的，但**顶栏长什么样**是所有详情面
 * 共享的视觉契约。销售合同详情是独立实现（不走 `ModulePageConfig`），没有 `ModulePageConfig`
 * 可以喂给 {@link ModuleDetailHeader}，如果它自己再手写一遍顶栏，就会出现第二套顶栏 DOM/CSS
 * ——两处一旦分叉，改一处只会让其中一个详情面的顶栏变形。</p>
 *
 * <p>因此这里只接收**已经算好的值**（标题文案、单号、状态节点、关联对象文案、动作节点），
 * 不做任何取值判断、不发请求、不弹 toast：副作用（剪贴板、消息提示、单据链弹层）留在
 * `ModuleDetailHeader` 适配层与调用方。</p>
 *
 * <p>DOM 与类名与抽取前**逐字节一致**（`.module-detail-header*` 全套），因此
 * `styles/module-detail.css` 不需要任何改动。</p>
 */
export interface ModuleDetailHeaderSource {
  /** chip 内的类型文案（如「采购订单号」）。 */
  typeLabel: string
  /** 来源单号（纯文本）。 */
  sourceNo: string
  /** 复制来源单号；由调用方实现剪贴板与提示，本组件只负责触发。 */
  onCopy: () => void
}

export interface ModuleDetailHeaderViewProps {
  /** 行展开的窄容器：标题降一级、单号与状态允许换行，且不渲染动作按钮区。 */
  compact?: boolean
  /** 返回动作（详情覆盖层里就是「关闭详情、回到列表」）。不传时不渲染返回箭头。 */
  onBack?: () => void
  /** 标题文案（模块详情是「模块名 + 详情」，销售合同是「销售合同详情」）。 */
  title: ReactNode
  /** 主单号；空字符串 / undefined 时不渲染。 */
  primaryNo?: string
  /** 状态节点（已渲染好的 Tag / 小圆点标签）；不传时不渲染状态位。 */
  status?: ReactNode
  /** 来源单据 chip；`null` 时连带分隔线一起不渲染。 */
  source?: ModuleDetailHeaderSource | null
  /** 关联对象文案（如「关联项目：海宁市潮圣…」）；`null` 时连带分隔线一起不渲染。 */
  meta?: string | null
  /** 业务动作按钮组（单据链 / 声明式按钮 / 自定义插槽）；**不含**关闭按钮。 */
  actions?: ReactNode
  /** 关闭动作；不传时不渲染右上角 ×。 */
  onClose?: () => void
}

export function ModuleDetailHeaderView({
  compact = false,
  onBack,
  title,
  primaryNo,
  status,
  source = null,
  meta = null,
  actions,
  onClose,
}: ModuleDetailHeaderViewProps) {
  const { t } = useTranslation()
  const hasBusinessActions =
    actions !== undefined &&
    actions !== null &&
    actions !== false &&
    (!Array.isArray(actions) || actions.some(Boolean))
  const hasActions = hasBusinessActions || onClose !== undefined

  return (
    <header
      className={`module-detail-header${compact ? ' module-detail-header--compact' : ''}`}
    >
      <div className="module-detail-header__main">
        {onBack ? (
          <button
            type="button"
            className="module-detail-header__back"
            aria-label={t('common.back')}
            title={t('common.back')}
            onClick={onBack}
          >
            <ArrowLeftOutlined aria-hidden />
          </button>
        ) : null}
        <h2 className="module-detail-header__title">{title}</h2>
        {primaryNo ? (
          <span className="module-detail-header__no" title={primaryNo}>
            {primaryNo}
          </span>
        ) : null}
        {status ? (
          <span className="module-detail-header__status">{status}</span>
        ) : null}
        {source && !compact ? (
          <>
            <span className="module-detail-header__divider" aria-hidden />
            <span className="module-detail-header__source">
              <span
                className="module-detail-header__source-chip"
                title={`${source.typeLabel} ${source.sourceNo}`}
              >
                <span className="module-detail-header__source-type">
                  {source.typeLabel}
                </span>
                <span className="module-detail-header__source-no">
                  {source.sourceNo}
                </span>
              </span>
              <button
                type="button"
                className="module-detail-header__source-copy"
                aria-label={t('modules.detailCards.copySourceNo')}
                title={t('modules.detailCards.copySourceNo')}
                onClick={source.onCopy}
              >
                <CopyOutlined aria-hidden />
              </button>
            </span>
          </>
        ) : null}
        {meta ? (
          <>
            <span className="module-detail-header__divider" aria-hidden />
            <span className="module-detail-header__meta" title={meta}>
              {meta}
            </span>
          </>
        ) : null}
      </div>
      {hasActions ? (
        <div className="module-detail-header__actions">
          {hasBusinessActions ? actions : null}
          {onClose ? (
            <>
              {hasBusinessActions ? (
                <span className="module-detail-header__divider" aria-hidden />
              ) : null}
              <button
                type="button"
                className="module-detail-header__close"
                aria-label={t('modules.workspace.closeAria')}
                aria-keyshortcuts="Escape"
                title={t('modules.workspace.closeAria')}
                onClick={onClose}
              >
                <CloseOutlined aria-hidden />
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </header>
  )
}
