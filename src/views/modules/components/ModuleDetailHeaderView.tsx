import {
  ArrowLeftOutlined,
  CloseOutlined,
  CopyOutlined,
} from '@ant-design/icons'
import { Button, Divider, Flex, Tag, Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * 只读详情面顶栏的**纯展示**部分（原生 AntD v6 两层式页头）。
 *
 * <p>第一层（主身份与动作）：返回箭头 + `Typography.Title` + 可复制等宽主单号 + 状态 `Tag` |
 * 右侧业务动作按钮 + 竖分隔线 + 关闭按钮。</p>
 * <p>第二层（副信息带，仅在存在来源单号或关联对象时渲染）：来源单据 `Tag`（含复制）+
 * 关联项目 / 说明文本，彻底消除旧版把 6 个异构元素硬塞同一行导致的截断与拥挤。</p>
 *
 * <p>保持全部导出接口与外部复用方（销售合同详情、角色编辑/权限弹层）100% 兼容。</p>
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
  /** 来源单据 chip；`null` 时不渲染。 */
  source?: ModuleDetailHeaderSource | null
  /** 关联对象文案（如「关联项目：海宁市潮圣…」）；`null` 时不渲染。 */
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
  const showSource = Boolean(source && !compact)
  const showSubRow = showSource || Boolean(meta)

  return (
    <header
      className={`module-detail-header${compact ? ' module-detail-header--compact' : ''}`}
    >
      <Flex
        align="center"
        justify="space-between"
        gap={12}
        wrap={compact}
        className="module-detail-header__top"
      >
        <Flex
          align="center"
          gap={8}
          wrap={compact}
          className="module-detail-header__main"
        >
          {onBack ? (
            <Button
              type="text"
              size="small"
              className="module-detail-header__back"
              aria-label={t('common.back')}
              title={t('common.back')}
              icon={<ArrowLeftOutlined />}
              onClick={onBack}
            />
          ) : null}
          <Typography.Title
            level={compact ? 5 : 4}
            className="module-detail-header__title"
          >
            {title}
          </Typography.Title>
          {primaryNo ? (
            <Typography.Text
              type="secondary"
              copyable={{
                text: primaryNo,
                tooltips: [
                  t('hooks.recordActions.copyDocNo'),
                  t('modules.detailCards.sourceNoCopied'),
                ],
              }}
              className="module-detail-header__no tabular-nums"
              title={primaryNo}
            >
              {primaryNo}
            </Typography.Text>
          ) : null}
          {status ? (
            <span className="module-detail-header__status">{status}</span>
          ) : null}
        </Flex>
        {hasActions ? (
          <Flex
            align="center"
            gap={8}
            className="module-detail-header__actions"
          >
            {hasBusinessActions ? actions : null}
            {onClose ? (
              <>
                {hasBusinessActions ? (
                  <Divider
                    orientation="vertical"
                    className="module-detail-header__divider"
                  />
                ) : null}
                <Button
                  type="text"
                  size="small"
                  className="module-detail-header__close"
                  aria-label={t('modules.workspace.closeAria')}
                  aria-keyshortcuts="Escape"
                  title={t('modules.workspace.closeAria')}
                  icon={<CloseOutlined />}
                  onClick={onClose}
                />
              </>
            ) : null}
          </Flex>
        ) : null}
      </Flex>

      {showSubRow ? (
        <Flex align="center" gap={8} wrap className="module-detail-header__sub">
          {showSource && source ? (
            <Tag variant="outlined" className="module-detail-header__source">
              <span
                className="module-detail-header__source-chip"
                title={`${source.typeLabel} ${source.sourceNo}`}
              >
                <Typography.Text
                  type="secondary"
                  className="module-detail-header__source-type"
                >
                  {source.typeLabel}
                </Typography.Text>
                <span className="module-detail-header__source-no tabular-nums">
                  {source.sourceNo}
                </span>
              </span>
              <Button
                type="text"
                size="small"
                className="module-detail-header__source-copy"
                aria-label={t('modules.detailCards.copySourceNo')}
                title={t('modules.detailCards.copySourceNo')}
                icon={<CopyOutlined />}
                onClick={source.onCopy}
              />
            </Tag>
          ) : null}
          {showSource && meta ? (
            <Divider
              orientation="vertical"
              className="module-detail-header__divider"
            />
          ) : null}
          {meta ? (
            <Typography.Text
              type="secondary"
              ellipsis={{ tooltip: meta }}
              className="module-detail-header__meta"
              title={meta}
            >
              {meta}
            </Typography.Text>
          ) : null}
        </Flex>
      ) : null}
    </header>
  )
}
