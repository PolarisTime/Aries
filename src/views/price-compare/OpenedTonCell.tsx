import { CheckCircleFilled, CheckOutlined } from '@ant-design/icons'
import { Button, Flex, InputNumber, Popover, Slider, Tooltip } from 'antd'
import { type ComponentRef, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TranslateFn } from '@/i18n/types'
import { message } from '@/utils/antd-app'
import {
  buildOpenedTonPresets,
  formatTonValue,
  normalizeOpenedTon,
  OPENED_TON_EPSILON,
  OPENED_TON_QUICK_STEPS,
  remainingTonOf,
  resolveRowOpenStatus,
} from './core'
import { TON_BUBBLE_CLASS } from './TonCell'
import type { PriceRow } from './types'

export interface OpenedTonCellProps {
  row: PriceRow
  rowId: string
  /** 仅整单只读（他人签出编辑锁 / 协作只读席位）时禁用；规格数量锁与行锁不禁用已开货标记。 */
  disabled: boolean
  readOnlyReason?: string
  onOpenedTonChange: (value: number | undefined) => void
}

/** 已开货单元格的可访问名：列名 + 当前行商品文案。 */
function openedCellLabel(t: TranslateFn, row: PriceRow): string {
  return t('priceCompare.sheet.a11y.cell', {
    column: t('priceCompare.sheet.columns.opened'),
    row:
      [row.category, row.material, row.spec, row.length]
        .filter(Boolean)
        .join(' ') || t('priceCompare.sheet.a11y.emptyRow'),
  })
}

/** 单元格主文案 + 悬停说明（未开 / 部分已开 / 已开完共用唯一口径）。 */
function resolveCellPresentation(row: PriceRow, t: TranslateFn) {
  const status = resolveRowOpenStatus(row)
  const opened = normalizeOpenedTon(row.openedTon)
  const remaining = remainingTonOf(row)
  const hasTon =
    row.ton !== undefined && Number.isFinite(row.ton) && row.ton > 0
  const tonText = hasTon ? formatTonValue(row.ton as number) : ''
  const openedText = opened !== undefined ? formatTonValue(opened) : '0'
  const remainingText = remaining !== undefined ? formatTonValue(remaining) : ''

  if (status === 'full') {
    const overOpened =
      hasTon &&
      opened !== undefined &&
      opened > (row.ton as number) + OPENED_TON_EPSILON
    const overAmount =
      overOpened && opened !== undefined
        ? formatTonValue(opened - (row.ton as number))
        : ''
    return {
      status,
      overOpened,
      percent: 100 as number | null,
      text: overOpened
        ? t('priceCompare.sheet.opened.overOpenedValue', { opened: openedText })
        : t('priceCompare.sheet.opened.full'),
      tooltip: overOpened
        ? t('priceCompare.sheet.opened.tooltipOverOpened', {
            ton: tonText,
            opened: openedText,
            over: overAmount,
          })
        : t('priceCompare.sheet.opened.tooltipFull', {
            ton: tonText,
            opened: openedText,
          }),
    }
  }

  if (status === 'partial' && opened !== undefined) {
    // 报单吨位缺失时不展示假的 50% 进度条（避免误导用户以为恰好开了一半）
    const percent =
      hasTon && row.ton
        ? Math.min(100, Math.max(4, Math.round((opened / row.ton) * 100)))
        : null
    return {
      status,
      overOpened: false,
      percent,
      text: t('priceCompare.sheet.opened.partialValue', { opened: openedText }),
      tooltip: hasTon
        ? t('priceCompare.sheet.opened.tooltipPartial', {
            ton: tonText,
            opened: openedText,
            remaining: remainingText,
          })
        : t('priceCompare.sheet.opened.tooltipPartialNoTon', {
            opened: openedText,
          }),
    }
  }

  return {
    status,
    overOpened: false,
    percent: null as number | null,
    text: t('priceCompare.sheet.opened.unopened'),
    tooltip: t('priceCompare.sheet.opened.tooltipUnopened'),
  }
}

/** 根据报单吨位决定滑动条步进：大吨位按 1 吨步进，小吨位按 0.5 / 0.1 吨步进。 */
function sliderStepOf(ton: number): number {
  if (ton >= 10) return 1
  if (ton >= 2) return 0.5
  return 0.1
}

/** 弹层内已开货选择器：一键全开/补齐剩余 / 标为未开 / 滑动条 / 快捷预设 / 累加步进 / 精确输入。 */
function OpenedTonPopoverContent({
  row,
  draft,
  onDraftChange,
  onCommitAndClose,
  onCancel,
}: {
  row: PriceRow
  draft: number | null
  onDraftChange: (value: number | null) => void
  onCommitAndClose: (value: number | undefined) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const inputRef = useRef<ComponentRef<typeof InputNumber>>(null)
  const hasTon =
    row.ton !== undefined && Number.isFinite(row.ton) && row.ton > 0
  const plannedTon = hasTon ? (row.ton as number) : undefined
  const rowStatus = resolveRowOpenStatus(row)
  const committedOpened = normalizeOpenedTon(row.openedTon)
  const committedRemaining = remainingTonOf(row)
  const previewOpened =
    draft !== null && Number.isFinite(draft) && draft > 0 ? draft : 0
  const previewOver =
    plannedTon !== undefined && previewOpened > plannedTon + OPENED_TON_EPSILON
      ? previewOpened - plannedTon
      : 0
  const previewRemaining =
    plannedTon !== undefined ? Math.max(0, plannedTon - previewOpened) : null
  const presets = buildOpenedTonPresets(plannedTon)
  const hasCommittedOpened = committedOpened !== undefined
  const isOverOpened =
    rowStatus === 'full' &&
    plannedTon !== undefined &&
    committedOpened !== undefined &&
    committedOpened > plannedTon + OPENED_TON_EPSILON
  // 已开完（含超开）均禁用「全部已开」按钮：防止超开状态下误点把已开吨位反向改小
  const isAlreadyFull = rowStatus === 'full'
  const isPartialWithRemaining =
    rowStatus === 'partial' &&
    plannedTon !== undefined &&
    committedRemaining !== undefined &&
    committedRemaining > OPENED_TON_EPSILON

  /** 弹层打开后自动聚焦并全选精确吨位输入框，方便键盘直接覆盖输入与回车提交。 */
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      const handle = inputRef.current
      if (!handle) return
      handle.focus?.({ cursor: 'all' })
      const nativeEl = handle.nativeElement
      const inputEl =
        nativeEl instanceof HTMLInputElement
          ? nativeEl
          : (nativeEl?.querySelector?.('input') ?? null)
      if (inputEl) {
        if (document.activeElement !== inputEl) {
          inputEl.focus()
        }
        inputEl.select()
      }
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [])

  const normalizedDraft =
    draft !== null && Number.isFinite(draft) && draft >= 0
      ? normalizeOpenedTon(draft)
      : undefined
  const hasPendingDraftChange =
    draft !== null &&
    Number.isFinite(draft) &&
    draft >= 0 &&
    normalizedDraft !== committedOpened
  const applyButtonLabel = hasPendingDraftChange
    ? t('priceCompare.sheet.opened.applyButtonWithValue', {
        value:
          normalizedDraft !== undefined ? formatTonValue(normalizedDraft) : '0',
      })
    : t('priceCompare.sheet.opened.applyButton')

  const handleApplyDraft = () => {
    if (draft !== null && (!Number.isFinite(draft) || draft < 0)) {
      message.warning(t('priceCompare.sheet.opened.tonNonNegative'))
      return
    }
    onCommitAndClose(normalizeOpenedTon(draft ?? undefined))
  }

  const handleQuickAdd = (step: number) => {
    const base =
      draft !== null && Number.isFinite(draft) && draft > 0 ? draft : 0
    const next = Number((base + step).toFixed(8))
    onDraftChange(next)
  }

  const markAllLabel =
    plannedTon === undefined
      ? t('priceCompare.sheet.opened.full')
      : isPartialWithRemaining
        ? t('priceCompare.sheet.opened.fillRemainingButton', {
            remaining: formatTonValue(committedRemaining),
          })
        : t('priceCompare.sheet.opened.markAllButton', {
            ton: formatTonValue(plannedTon),
          })
  const markAllTooltip =
    plannedTon === undefined
      ? t('priceCompare.sheet.opened.markAllNoTonTooltip')
      : isOverOpened
        ? t('priceCompare.sheet.opened.alreadyOverOpenedTooltip')
        : isAlreadyFull
          ? t('priceCompare.sheet.opened.alreadyFullTooltip')
          : isPartialWithRemaining
            ? t('priceCompare.sheet.opened.fillRemainingTooltip', {
                remaining: formatTonValue(committedRemaining),
                ton: formatTonValue(plannedTon),
              })
            : undefined
  const markAllButtonType =
    plannedTon !== undefined && rowStatus !== 'full' ? 'primary' : 'default'
  const markAllButton = (
    <Button
      size="small"
      type={markAllButtonType}
      icon={<CheckOutlined />}
      disabled={plannedTon === undefined || isAlreadyFull}
      onClick={() => {
        if (plannedTon !== undefined && !isAlreadyFull) {
          onCommitAndClose(plannedTon)
        }
      }}
    >
      {markAllLabel}
    </Button>
  )

  return (
    <Flex
      vertical
      gap={10}
      className="price-compare-opened-popover-body"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onCancel()
        }
      }}
    >
      <div className="price-compare-opened-popover-summary">
        {plannedTon !== undefined
          ? previewOver > 0
            ? t('priceCompare.sheet.opened.popoverSummaryOverOpened', {
                ton: formatTonValue(plannedTon),
                opened: formatTonValue(previewOpened),
                over: formatTonValue(previewOver),
              })
            : t('priceCompare.sheet.opened.popoverSummaryWithTon', {
                ton: formatTonValue(plannedTon),
                opened: formatTonValue(previewOpened),
                remaining: formatTonValue(previewRemaining ?? 0),
              })
          : t('priceCompare.sheet.opened.popoverSummaryNoTon', {
              opened: formatTonValue(previewOpened),
            })}
      </div>

      <Flex gap={6} wrap="wrap">
        {markAllTooltip ? (
          <Tooltip title={markAllTooltip}>
            <span>{markAllButton}</span>
          </Tooltip>
        ) : (
          markAllButton
        )}
        <Button
          size="small"
          disabled={!hasCommittedOpened && previewOpened <= 0}
          onClick={() => onCommitAndClose(undefined)}
        >
          {t('priceCompare.sheet.opened.clearButton')}
        </Button>
      </Flex>

      {plannedTon !== undefined ? (
        <div className="price-compare-opened-slider-wrap">
          <Slider
            min={0}
            max={plannedTon}
            step={sliderStepOf(plannedTon)}
            value={Math.min(plannedTon, previewOpened)}
            tooltip={{
              formatter: (value) =>
                value === undefined ? '' : formatTonValue(value),
            }}
            onChange={(value) => onDraftChange(value)}
          />
        </div>
      ) : null}

      {presets.length > 0 ? (
        <Flex align="center" gap={6} wrap="wrap">
          <span className="price-compare-opened-popover-label">
            {t('priceCompare.sheet.opened.quickPickLabel')}
          </span>
          {presets.map((preset) => (
            <Button
              key={preset}
              size="small"
              type={
                Math.abs(previewOpened - preset) <= OPENED_TON_EPSILON
                  ? 'primary'
                  : 'default'
              }
              onClick={() => onDraftChange(preset)}
            >
              {formatTonValue(preset)}
            </Button>
          ))}
        </Flex>
      ) : null}

      <Flex align="center" gap={6} wrap="wrap">
        <span className="price-compare-opened-popover-label">
          {t('priceCompare.sheet.opened.quickAddLabel')}
        </span>
        {OPENED_TON_QUICK_STEPS.map((step) => (
          <Button key={step} size="small" onClick={() => handleQuickAdd(step)}>
            +{step}
          </Button>
        ))}
      </Flex>

      <Flex align="center" gap={6}>
        <span className="price-compare-opened-popover-label">
          {t('priceCompare.sheet.opened.customInputLabel')}
        </span>
        <InputNumber
          ref={inputRef}
          size="small"
          min={0}
          step={1}
          value={draft}
          placeholder={t('priceCompare.sheet.opened.customInputPlaceholder')}
          aria-label={t('priceCompare.sheet.opened.customInputLabel')}
          className="price-compare-opened-input"
          onChange={(value) =>
            onDraftChange(typeof value === 'number' ? value : null)
          }
          onPressEnter={handleApplyDraft}
        />
        <Button size="small" type="primary" onClick={handleApplyDraft}>
          {applyButtonLabel}
        </Button>
      </Flex>
    </Flex>
  )
}

/**
 * 报单比价「已开货」单元格：紧凑状态芯片 + 点击弹出选择已开多少吨的浮层。
 *
 * <p>不受「锁定规格和数量」与行锁限制：业务员定稿报单后仍需持续标记实际开货进度；
 * 仅在他人签出编辑锁或协作只读席位时禁用并明确展示只读原因。</p>
 */
export function OpenedTonCell({
  row,
  rowId,
  disabled,
  readOnlyReason,
  onOpenedTonChange,
}: OpenedTonCellProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<number | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const presentation = resolveCellPresentation(row, t)

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled && nextOpen) return
    if (nextOpen) {
      setDraft(normalizeOpenedTon(row.openedTon) ?? null)
    }
    setOpen(nextOpen)
  }

  const handleCancel = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  /** 弹层展开期间按 Escape 直接取消关闭（不提交草稿），即使焦点尚在触发器或浮层其它控件上。 */
  useEffect(() => {
    if (!open) return undefined
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    window.addEventListener('keydown', onWindowKeyDown)
    return () => window.removeEventListener('keydown', onWindowKeyDown)
  }, [open])

  const handleCommitAndClose = (nextValue: number | undefined) => {
    const normalizedNext = normalizeOpenedTon(nextValue)
    const normalizedCurrent = normalizeOpenedTon(row.openedTon)
    setOpen(false)
    triggerRef.current?.focus()
    if (normalizedNext === normalizedCurrent) return
    onOpenedTonChange(normalizedNext)
  }

  const tooltipTitle =
    disabled && readOnlyReason ? readOnlyReason : presentation.tooltip

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      data-opened={rowId}
      data-open-status={presentation.status}
      data-over-opened={presentation.overOpened ? 'true' : undefined}
      aria-label={`${openedCellLabel(t, row)}：${presentation.text}`}
      aria-expanded={open}
      disabled={disabled}
      title={tooltipTitle}
      className={`price-compare-opened-trigger is-${presentation.status}${presentation.overOpened ? ' is-over-opened' : ''}`}
    >
      <span className="price-compare-opened-trigger-main">
        {presentation.status === 'full' ? (
          <CheckCircleFilled
            aria-hidden="true"
            className="price-compare-opened-icon"
          />
        ) : null}
        <span className="price-compare-opened-text">{presentation.text}</span>
      </span>
      {presentation.status === 'partial' && presentation.percent !== null ? (
        <span aria-hidden="true" className="price-compare-opened-bar">
          <span
            className="price-compare-opened-bar-fill"
            style={{ width: `${presentation.percent}%` }}
          />
        </span>
      ) : null}
    </button>
  )

  if (disabled) {
    return (
      <div className="price-compare-opened-cell">
        <Tooltip classNames={{ root: TON_BUBBLE_CLASS }} title={tooltipTitle}>
          <span
            className="price-compare-opened-disabled-wrap"
            title={tooltipTitle}
          >
            {trigger}
          </span>
        </Tooltip>
      </div>
    )
  }

  return (
    <div className="price-compare-opened-cell">
      <Popover
        trigger="click"
        placement="bottomLeft"
        open={open}
        destroyOnHidden
        onOpenChange={handleOpenChange}
        title={t('priceCompare.sheet.opened.popoverTitle')}
        classNames={{ root: 'price-compare-opened-popover' }}
        content={
          open ? (
            <OpenedTonPopoverContent
              row={row}
              draft={draft}
              onDraftChange={setDraft}
              onCommitAndClose={handleCommitAndClose}
              onCancel={handleCancel}
            />
          ) : null
        }
      >
        <Tooltip
          classNames={{ root: TON_BUBBLE_CLASS }}
          title={open ? undefined : tooltipTitle}
        >
          {trigger}
        </Tooltip>
      </Popover>
    </div>
  )
}
