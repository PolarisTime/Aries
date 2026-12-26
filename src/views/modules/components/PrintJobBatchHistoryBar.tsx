import { CheckCircleFilled } from '@ant-design/icons'
import { Flex, Tag, Typography, theme } from 'antd'
import { useTranslation } from 'react-i18next'
import type { PrintBatchHistoryEntry } from '@/views/modules/components/print-job-modal-state'

interface Props {
  entries: PrintBatchHistoryEntry[]
}

/** 本次打印作业已出单的批次留痕条，仅在至少完成一次实际打印/导出后展示。 */
export function PrintJobBatchHistoryBar({ entries }: Props) {
  const { t } = useTranslation()
  const { token } = theme.useToken()

  if (!entries.length) {
    return null
  }

  return (
    <Flex
      vertical
      gap={token.marginXS}
      style={{
        background: token.colorFillQuaternary,
        borderRadius: token.borderRadiusSM,
        paddingBlock: token.paddingXS,
        paddingInline: token.paddingSM,
      }}
    >
      <Flex align="center" justify="space-between" gap="small" wrap="wrap">
        <Flex align="center" gap={token.marginXS}>
          <CheckCircleFilled style={{ color: token.colorSuccess }} />
          <Typography.Text strong>
            {t('modules.print.batchHistoryTitle')}
          </Typography.Text>
        </Flex>
        <Typography.Text type="secondary">
          {t('modules.print.batchHistoryHint')}
        </Typography.Text>
      </Flex>
      <Flex gap="small" wrap="wrap">
        {entries.map((entry) => (
          <Tag
            key={entry.batchIndex}
            className="m-0 tabular-nums"
            color="processing"
          >
            {t('modules.print.batchHistoryItem', {
              index: entry.batchIndex,
              items: entry.itemCount,
              quantity: entry.totalQuantity,
            })}
            {entry.totalWeight ? ` · ${entry.totalWeight}` : ''}
            {entry.totalAmount ? ` · ¥${entry.totalAmount}` : ''}
          </Tag>
        ))}
      </Flex>
    </Flex>
  )
}
