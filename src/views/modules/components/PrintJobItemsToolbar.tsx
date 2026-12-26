import { ScissorOutlined, SwapOutlined, UndoOutlined } from '@ant-design/icons'
import {
  Button,
  Checkbox,
  Flex,
  InputNumber,
  Popover,
  Segmented,
  Space,
  Tag,
  Typography,
} from 'antd'
import type { SegmentedOptions } from 'antd/es/segmented'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PrintJobOptionsSpec } from '@/utils/print-job-layout'
import type { QuickBatchStrategy } from '@/views/modules/components/print-item-split'

type MergeModeValue = 'merge' | 'detail'

interface Props {
  batchCount: number
  batchSplitEnabled?: boolean
  batchTotalQuantity: number
  brandOverrideEnabled: boolean
  hasPrintedProgress: boolean
  mergeEquivalentItems: boolean
  onApplyQuickBatch: (strategy: QuickBatchStrategy) => void
  onChangeMergeEquivalentItems: (merge: boolean) => void
  onFillRemainingBatch: () => void
  onResetBatchProgress: () => void
  onToggleBatchSplit?: () => void
  onToggleBrandOverride: () => void
  options: PrintJobOptionsSpec
  remainingTotalQuantity: number
  selectedCount: number
  totalCount: number
}

/**
 * 打印作业明细表工具栏：把所有改变下方明细表形态的操作（同款合并/逐行明细、
 * 勾选启用分批按件打印、替换打印品牌）集中在表格正上方，默认整单简洁展示，按需勾选开启分批。
 */
export function PrintJobItemsToolbar({
  batchCount,
  batchSplitEnabled = false,
  batchTotalQuantity,
  brandOverrideEnabled,
  hasPrintedProgress,
  mergeEquivalentItems,
  onApplyQuickBatch,
  onChangeMergeEquivalentItems,
  onFillRemainingBatch,
  onResetBatchProgress,
  onToggleBatchSplit,
  onToggleBrandOverride,
  options,
  remainingTotalQuantity,
  selectedCount,
  totalCount,
}: Props) {
  const { t } = useTranslation()
  const [quickSplitOpen, setQuickSplitOpen] = useState(false)
  const [maxPiecesInput, setMaxPiecesInput] = useState<number | null>(5)

  const mergeOptions = useMemo<SegmentedOptions<MergeModeValue>>(
    () => [
      {
        value: 'merge',
        label: t('modules.print.mergeEquivalentItems'),
        tooltip: t('modules.print.mergeEquivalentItemsHint'),
      },
      {
        value: 'detail',
        label: t('modules.print.detailLineItems'),
      },
    ],
    [t],
  )

  const statusText =
    options.split && batchSplitEnabled
      ? t('modules.print.batchSelectionSummary', {
          selected: selectedCount,
          total: totalCount,
          quantity: batchTotalQuantity,
        })
      : options.itemSelection
        ? t('modules.print.selectedItemsOfTotal', {
            selected: selectedCount,
            total: totalCount,
          })
        : t('modules.print.totalItemsCount', { count: totalCount })

  const handleApplyCap = () => {
    const cap =
      typeof maxPiecesInput === 'number' &&
      Number.isInteger(maxPiecesInput) &&
      maxPiecesInput >= 1
        ? maxPiecesInput
        : 5
    onApplyQuickBatch({ type: 'cap', maxPieces: cap })
    setQuickSplitOpen(false)
  }

  const handleApplyHalf = () => {
    onApplyQuickBatch({ type: 'half' })
    setQuickSplitOpen(false)
  }

  const quickSplitContent = (
    <Flex vertical gap="small" style={{ width: 256 }}>
      <Typography.Text type="secondary">
        {t('modules.print.quickSplitDescription')}
      </Typography.Text>
      <Flex align="center" gap="small">
        <Typography.Text className="whitespace-nowrap">
          {t('modules.print.quickSplitMaxLabel')}
        </Typography.Text>
        <InputNumber
          min={1}
          precision={0}
          size="small"
          style={{ width: 96 }}
          value={maxPiecesInput}
          onChange={(value) =>
            setMaxPiecesInput(typeof value === 'number' ? value : null)
          }
        />
        <Typography.Text type="secondary">
          {t('modules.print.pieceUnit')}
        </Typography.Text>
      </Flex>
      <Flex justify="space-between" align="center" gap="small">
        <Button size="small" onClick={handleApplyHalf}>
          {t('modules.print.quickSplitHalf')}
        </Button>
        <Button size="small" type="primary" onClick={handleApplyCap}>
          {t('modules.print.quickSplitApply')}
        </Button>
      </Flex>
    </Flex>
  )

  return (
    <Flex justify="space-between" align="center" gap="small" wrap="wrap">
      <Flex align="center" gap="small" wrap="wrap">
        <Typography.Text type="secondary" className="tabular-nums">
          {statusText}
        </Typography.Text>
        {options.split && batchSplitEnabled && hasPrintedProgress ? (
          <Space size="small" wrap>
            <Tag
              className="m-0 tabular-nums"
              color={remainingTotalQuantity > 0 ? 'processing' : 'success'}
            >
              {remainingTotalQuantity > 0
                ? t('modules.print.nextBatchTag', { index: batchCount + 1 })
                : t('modules.print.allBatchesCompletedTag', {
                    count: batchCount,
                  })}
            </Tag>
            {remainingTotalQuantity > 0 ? (
              <Button size="small" type="link" onClick={onFillRemainingBatch}>
                {t('modules.print.fillRemainingBatch')}
              </Button>
            ) : null}
            <Button
              icon={<UndoOutlined />}
              size="small"
              type="link"
              onClick={onResetBatchProgress}
            >
              {t('modules.print.resetBatchProgress')}
            </Button>
          </Space>
        ) : null}
      </Flex>

      <Flex align="center" gap="small" wrap="wrap">
        {options.merge ? (
          <Segmented<MergeModeValue>
            aria-label={t('modules.print.itemGroupingModeLabel')}
            options={mergeOptions}
            size="small"
            value={mergeEquivalentItems ? 'merge' : 'detail'}
            onChange={(nextMode) =>
              onChangeMergeEquivalentItems(nextMode === 'merge')
            }
          />
        ) : null}
        {options.split ? (
          <Checkbox
            checked={batchSplitEnabled}
            onChange={() => onToggleBatchSplit?.()}
          >
            {t('modules.print.enableBatchSplit')}
          </Checkbox>
        ) : null}
        {options.split && batchSplitEnabled ? (
          <Popover
            content={quickSplitContent}
            destroyOnHidden
            open={quickSplitOpen}
            placement="bottomRight"
            title={t('modules.print.quickSplitTitle')}
            trigger="click"
            onOpenChange={setQuickSplitOpen}
          >
            <Button
              disabled={selectedCount === 0}
              icon={<ScissorOutlined />}
              size="small"
            >
              {t('modules.print.quickSplitButton')}
            </Button>
          </Popover>
        ) : null}
        {options.brandOverride ? (
          <Button
            icon={<SwapOutlined />}
            size="small"
            type={brandOverrideEnabled ? 'primary' : 'default'}
            onClick={onToggleBrandOverride}
          >
            {t('modules.print.enableBrandOverride')}
          </Button>
        ) : null}
      </Flex>
    </Flex>
  )
}
