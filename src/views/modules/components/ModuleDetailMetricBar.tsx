import { Card, Flex, Progress, Statistic, Tag, Typography, theme } from 'antd'
import type { CSSProperties, ReactNode } from 'react'
import type {
  ModuleDetailMetric,
  ModuleDetailMetricStat,
  ModuleDetailMetricStats,
} from '@/types/module-page'
import '@/styles/module-detail.css'

export interface ModuleDetailMetricBarProps {
  /** 指标卡。数值由调用方算好传入，本组件不做字段识别与单位换算。 */
  metrics: ModuleDetailMetric[]
  /**
   * 宽屏下的卡片列数（缺省 4）。
   * 调用方指标张数少于 4 时显式声明，避免 2 张卡右侧留空轨道。
   */
  columns?: 2 | 3 | 4
}

/**
 * 指标卡的颜色口径（**唯一出口**），全部取 `theme.useToken()`，暗色主题自动联动。
 * 主值与胶囊文字统一走 `<X>Text`（已在 `antd-theme.ts` 锁定 ≥4.5:1 WCAG AA）。
 */
function resolveToneStyle(
  tone: ModuleDetailMetric['tone'],
  tokens: ReturnType<typeof theme.useToken>['token'],
): {
  label: string
  value: string
  secondary: string
  bar: string
  track: string
} {
  const base = {
    label: tokens.colorTextSecondary,
    value: tokens.colorText,
    secondary: tokens.colorTextSecondary,
    bar: tokens.colorPrimary,
    track: tokens.colorFillSecondary,
  }
  if (tone === 'warning') {
    return {
      ...base,
      value: tokens.colorWarningText,
      bar: tokens.colorWarning,
    }
  }
  if (tone === 'success') {
    return { ...base, bar: tokens.colorSuccess }
  }
  return base
}

/** 状态胶囊的颜色口径（与 tone 同源，文字保证 WCAG AA ≥4.5:1）。 */
function resolveCapsuleStyle(
  capsuleTone: NonNullable<ModuleDetailMetric['capsule']>['tone'],
  tokens: ReturnType<typeof theme.useToken>['token'],
): CSSProperties {
  if (capsuleTone === 'success') {
    return {
      color: tokens.colorSuccessText,
      background: tokens.colorSuccessBgHover,
      borderColor: tokens.colorSuccessBorder,
    }
  }
  if (capsuleTone === 'warning') {
    return {
      color: tokens.colorWarningText,
      background: tokens.colorWarningBgHover,
      borderColor: tokens.colorWarningBorder,
    }
  }
  return {
    color: tokens.colorPrimaryActive,
    background: tokens.colorPrimaryBgHover,
    borderColor: tokens.colorPrimaryBorder,
  }
}

function renderStat(
  stat: ModuleDetailMetricStat | undefined,
  side: 'start' | 'end',
) {
  if (!stat || (stat.label == null && stat.value == null)) return null
  return (
    <span
      className={`module-detail-metric__stat module-detail-metric__stat--${side}`}
    >
      {stat.label == null ? null : (
        <span className="module-detail-metric__stat-label">{stat.label}：</span>
      )}
      {stat.value == null ? null : (
        <span className="module-detail-metric__stat-value tabular-nums">
          {stat.value}
        </span>
      )}
    </span>
  )
}

function renderStats(stats: ModuleDetailMetricStats | undefined): ReactNode {
  if (!stats) return null
  const left = renderStat(stats.left, 'start')
  const right = renderStat(stats.right, 'end')
  if (left === null && right === null) return null
  return (
    <Flex
      align="baseline"
      wrap
      gap="4px 8px"
      className="module-detail-metric__stats"
    >
      {left}
      {right}
    </Flex>
  )
}

/**
 * 详情指标卡：原生 AntD v6 `Card` + `Statistic` + `Tag` + `Progress` 组成的统一白底指标带。
 */
export function ModuleDetailMetricBar({
  metrics,
  columns,
}: ModuleDetailMetricBarProps) {
  const { token } = theme.useToken()

  if (metrics.length === 0) return null

  return (
    <div
      className={`module-detail-metrics${
        columns ? ` module-detail-metrics--cols-${columns}` : ''
      }`}
    >
      {metrics.map((metric) => {
        const tone = resolveToneStyle(metric.tone, token)
        const capsuleStyle = metric.capsule
          ? resolveCapsuleStyle(metric.capsule.tone, token)
          : null
        const hasIcon = metric.icon !== undefined && metric.icon !== null
        const hasHeadExtra = capsuleStyle !== null || hasIcon
        const hasSecondaryValue = metric.subValue != null || metric.hint != null

        return (
          <Card
            key={metric.key}
            size="small"
            variant="outlined"
            role="article"
            aria-label={metric.label}
            className={`module-detail-metric${metric.tone && metric.tone !== 'default' ? ` module-detail-metric--${metric.tone}` : ''}`}
            styles={{
              body: {
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                height: '100%',
                padding: 14,
              },
            }}
          >
            <Flex
              align="center"
              justify="space-between"
              gap={8}
              className="module-detail-metric__head"
            >
              <Typography.Text
                ellipsis={{ tooltip: metric.label }}
                className="module-detail-metric__label"
                style={{ color: tone.label }}
                title={metric.label}
              >
                {metric.label}
              </Typography.Text>
              {hasHeadExtra ? (
                <Flex
                  align="center"
                  gap={4}
                  flex="none"
                  className="module-detail-metric__head-extra"
                >
                  {capsuleStyle && metric.capsule ? (
                    <Tag
                      variant="outlined"
                      className="module-detail-metric__capsule"
                      style={capsuleStyle}
                    >
                      {metric.capsule.text}
                    </Tag>
                  ) : null}
                  {hasIcon ? (
                    <span
                      aria-hidden
                      className="module-detail-metric__icon"
                      style={{
                        color: tone.label,
                        background: token.colorFillQuaternary,
                      }}
                    >
                      {metric.icon}
                    </span>
                  ) : null}
                </Flex>
              ) : null}
            </Flex>

            <Statistic
              className="module-detail-metric__statistic"
              classNames={{ content: 'module-detail-metric__value-row' }}
              styles={{
                content: {
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 4,
                  minWidth: 0,
                  lineHeight: 1.3,
                },
                suffix: {
                  display: 'inline-flex',
                  flex: '1 1 auto',
                  alignItems: 'baseline',
                  gap: 4,
                  minWidth: 0,
                  marginInlineStart: 0,
                  overflow: 'hidden',
                },
              }}
              value={0}
              formatter={() => (
                <span
                  className="module-detail-metric__value tabular-nums"
                  style={{ color: tone.value }}
                >
                  {metric.value}
                </span>
              )}
              suffix={
                hasSecondaryValue ? (
                  <>
                    {metric.subValue != null ? (
                      <span
                        className="module-detail-metric__sub"
                        style={{ color: tone.secondary }}
                      >
                        {metric.subValue}
                      </span>
                    ) : null}
                    {metric.hint != null ? (
                      <span
                        className="module-detail-metric__hint"
                        title={
                          typeof metric.hint === 'string'
                            ? metric.hint
                            : undefined
                        }
                        style={{ color: tone.secondary }}
                      >
                        {metric.hint}
                      </span>
                    ) : null}
                  </>
                ) : undefined
              }
            />

            {typeof metric.percent === 'number' ? (
              <Progress
                className="module-detail-metric__progress"
                percent={metric.percent}
                size={['100%', 6]}
                showInfo={false}
                strokeColor={tone.bar}
                railColor={tone.track}
                aria-label={metric.label}
              />
            ) : (
              <span className="module-detail-metric__rule" aria-hidden />
            )}

            {renderStats(metric.stats)}
          </Card>
        )
      })}
    </div>
  )
}
