import { InputNumber, Modal, Segmented, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatWeight } from '@/utils/formatters'
import type { PickupListRow } from './pickup-list-draft'
import {
  computePartsByPartCount,
  isValidSplitPieceCount,
} from './pickup-list-draft'

type SplitMode = 'byPiece' | 'byPart'

interface Props {
  /** 待拆分行(undefined 表示未打开)。 */
  row: PickupListRow | undefined
  open: boolean
  onConfirm: (pieceCountOrQuantities: number | number[]) => void
  onClose: () => void
}

/** 计算按每份件数拆分后的份数预览(逐份取 N 件, 余数独立成末份)。 */
function previewParts(total: number, pieceCount: number): number[] {
  if (!isValidSplitPieceCount(total, pieceCount)) return []
  const parts: number[] = []
  let remaining = total
  while (remaining > pieceCount) {
    parts.push(pieceCount)
    remaining -= pieceCount
  }
  if (remaining > 0) {
    parts.push(remaining)
  }
  return parts
}

/** 拆分预览: 展示各份件数与折算吨位(位置即份次), 无稳定业务 id 用下标作 key。 */
function SplitPreview({
  parts,
  totalWeightTon,
  pieceWeightTon,
}: {
  parts: number[]
  totalWeightTon: number
  pieceWeightTon: number
}) {
  const { t } = useTranslation()
  const totalQty = parts.reduce((sum, q) => sum + q, 0)
  return (
    <div className="purchase-pickup-list-split-preview">
      <Typography.Text type="secondary">
        {t('modules.purchasePickupList.splitPreview')}
      </Typography.Text>
      <div className="purchase-pickup-list-split-parts">
        {parts.map((quantity, partIndex) => {
          // 份次在前端无稳定业务 id: 用「份次序号+件数」构造确定性 key, 避免下标隐式复用。
          const partKey = `pickup-part-${quantity}-at-${partIndex}`
          const partWeight =
            totalQty > 0 ? (totalWeightTon * quantity) / totalQty : 0
          return (
            <span key={partKey} className="purchase-pickup-list-split-part">
              {t('modules.purchasePickupList.splitPartShortWithWeight', {
                index: partIndex + 1,
                quantity,
                weight: formatWeight(partWeight),
              })}
            </span>
          )
        })}
      </div>
      <Typography.Text type="secondary">
        {t('modules.purchasePickupList.splitPartTotal', {
          count: parts.length,
          pieceWeight: formatWeight(pieceWeightTon),
        })}
      </Typography.Text>
    </div>
  )
}

/**
 * 拆分数量弹窗: 支持「按每份件数」与「按份数均分」两种模式，实时预览各份件数与折算吨位，
 * 基于当前行配货件数一次拆到位、件数守恒。仅用于本次查看与分组, 不写回采购订单。
 */
export function PickupSplitModal({ row, open, onConfirm, onClose }: Props) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<{
    row: PickupListRow
    open: boolean
    mode: SplitMode
    pieceCount: number | null
    partCount: number | null
  } | null>(null)

  if (!row) {
    return null
  }

  const total = row.quantity
  const defaultPieceCount = Math.max(1, Math.floor(total / 2))
  const defaultPartCount = Math.min(2, total)
  // 只有"同一行 + 同一开合状态"的草稿才有效，否则用本次的默认值
  const activeDraft =
    draft && draft.row === row && draft.open === open ? draft : null
  const mode: SplitMode = activeDraft?.mode ?? 'byPiece'
  const pieceCount = activeDraft
    ? activeDraft.pieceCount
    : open
      ? defaultPieceCount
      : null
  const partCount = activeDraft
    ? activeDraft.partCount
    : open
      ? defaultPartCount
      : null

  const parts =
    mode === 'byPiece'
      ? pieceCount === null
        ? []
        : previewParts(total, pieceCount)
      : partCount === null
        ? []
        : computePartsByPartCount(total, partCount)

  const valid =
    mode === 'byPiece'
      ? pieceCount !== null && isValidSplitPieceCount(total, pieceCount)
      : parts.length >= 2

  const handleSubmit = () => {
    if (!valid) return
    if (mode === 'byPiece' && pieceCount !== null) {
      onConfirm(pieceCount)
    } else if (mode === 'byPart' && parts.length >= 2) {
      onConfirm(parts)
    }
  }

  return (
    <Modal
      centered
      title={t('modules.purchasePickupList.splitTitle')}
      open={open}
      destroyOnHidden
      okText={t('modules.purchasePickupList.splitConfirm')}
      cancelText={t('common.cancel')}
      okButtonProps={{ disabled: !valid }}
      onOk={handleSubmit}
      onCancel={onClose}
    >
      <div className="purchase-pickup-list-split-form">
        <Segmented<SplitMode>
          block
          value={mode}
          options={[
            {
              value: 'byPiece',
              label: t('modules.purchasePickupList.splitModeByPiece'),
            },
            {
              value: 'byPart',
              label: t('modules.purchasePickupList.splitModeByPart'),
            },
          ]}
          onChange={(nextMode) =>
            setDraft({
              row,
              open,
              mode: nextMode,
              pieceCount: pieceCount ?? defaultPieceCount,
              partCount: partCount ?? defaultPartCount,
            })
          }
        />
        <div className="purchase-pickup-list-split-field">
          <Typography.Text>
            {mode === 'byPiece'
              ? t('modules.purchasePickupList.splitPieceCountLabel')
              : t('modules.purchasePickupList.splitPartCountLabel')}
          </Typography.Text>
          {mode === 'byPiece' ? (
            <InputNumber
              aria-label={t('modules.purchasePickupList.splitPieceCountLabel')}
              autoFocus
              className="purchase-pickup-list-split-piece-count tabular-nums"
              controls={false}
              min={1}
              precision={0}
              placeholder={t(
                'modules.purchasePickupList.splitPieceCountPlaceholder',
              )}
              value={pieceCount}
              onChange={(value) =>
                setDraft({
                  row,
                  open,
                  mode,
                  pieceCount: value,
                  partCount: partCount ?? defaultPartCount,
                })
              }
              onPressEnter={handleSubmit}
            />
          ) : (
            <InputNumber
              aria-label={t('modules.purchasePickupList.splitPartCountLabel')}
              autoFocus
              className="purchase-pickup-list-split-piece-count tabular-nums"
              controls={false}
              min={2}
              max={Math.max(2, total)}
              precision={0}
              placeholder={t(
                'modules.purchasePickupList.splitPartCountPlaceholder',
              )}
              value={partCount}
              onChange={(value) =>
                setDraft({
                  row,
                  open,
                  mode,
                  pieceCount: pieceCount ?? defaultPieceCount,
                  partCount: value,
                })
              }
              onPressEnter={handleSubmit}
            />
          )}
        </div>
        <Typography.Text type="secondary">
          {t('modules.purchasePickupList.splitTotal', { total })}
        </Typography.Text>
        {valid ? (
          <SplitPreview
            parts={parts}
            totalWeightTon={row.weightTon}
            pieceWeightTon={row.item.pieceWeightTon}
          />
        ) : (
          <Typography.Text type="warning">
            {mode === 'byPiece'
              ? t('modules.purchasePickupList.splitInvalid', {
                  max: Math.max(1, total - 1),
                })
              : t('modules.purchasePickupList.splitPartCountInvalid', {
                  max: Math.max(2, total),
                })}
          </Typography.Text>
        )}
      </div>
    </Modal>
  )
}
