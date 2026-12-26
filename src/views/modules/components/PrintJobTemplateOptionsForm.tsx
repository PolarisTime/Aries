import type { FormInstance } from 'antd'
import {
  Checkbox,
  Empty,
  Flex,
  Form,
  InputNumber,
  Segmented,
  Select,
  Typography,
} from 'antd'
import type { SegmentedOptions } from 'antd/es/segmented'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PrintTemplateRecord } from '@/shared/schemas'
import type { PrintJobOptionsSpec } from '@/utils/print-job-layout'
import {
  isValidSplitPieceCount,
  type PrintItemGroupingMode,
  type PrintJobFormValues,
  resolvePrintItemGrouping,
} from '@/views/modules/components/print-job-modal-state'

interface Props {
  form: FormInstance<PrintJobFormValues>
  /** 该模块可用的打印选项（由 `print-job-layout` 的模块布局决定）。 */
  options: PrintJobOptionsSpec
  templates: PrintTemplateRecord[]
  templateOptions: Array<{ label: ReactNode; value: string }>
}

/** 在 <Form> 内部通过上下文监听明细方式，避免首次挂载时 form 尚未初始化导致 useWatch 漏订阅。 */
function SplitPieceCountField({ options }: { options: PrintJobOptionsSpec }) {
  const { t } = useTranslation()
  const itemGroupingModeFromForm = Form.useWatch<
    PrintItemGroupingMode | undefined
  >('itemGroupingMode')
  const { splitPrintEnabled } = resolvePrintItemGrouping(
    itemGroupingModeFromForm,
    options,
  )

  if (!splitPrintEnabled) {
    return null
  }

  return (
    <Flex align="center" gap="small">
      <Typography.Text className="whitespace-nowrap">
        {t('modules.print.splitPieceCountLabel')}
      </Typography.Text>
      <Form.Item
        name="splitPieceCount"
        noStyle
        rules={[
          {
            validator: (_rule, value) =>
              isValidSplitPieceCount(value)
                ? Promise.resolve()
                : Promise.reject(
                    new Error(t('modules.print.splitPieceCountPlaceholder')),
                  ),
          },
        ]}
      >
        <InputNumber
          min={1}
          precision={0}
          placeholder={t('modules.print.splitPieceCountPlaceholder')}
          style={{ width: 120 }}
        />
      </Form.Item>
    </Flex>
  )
}

/** 打印作业弹窗的模板选择与打印选项参数区。 */
export function PrintJobTemplateOptionsForm({
  form,
  options,
  templates,
  templateOptions,
}: Props) {
  const { t } = useTranslation()
  const { defaultMode } = resolvePrintItemGrouping(undefined, options)
  const showGroupingControl = options.merge || options.split

  const groupingOptions = useMemo<
    SegmentedOptions<PrintItemGroupingMode>
  >(() => {
    const items: SegmentedOptions<PrintItemGroupingMode> = []
    if (options.merge) {
      items.push({
        value: 'merge',
        label: t('modules.print.mergeEquivalentItems'),
        tooltip: t('modules.print.mergeEquivalentItemsHint'),
      })
    }
    items.push({
      value: 'detail',
      label: t('modules.print.detailLineItems'),
    })
    if (options.split) {
      items.push({
        value: 'split',
        label: t('modules.print.enableSplitPrint'),
      })
    }
    return items
  }, [options.merge, options.split, t])

  return (
    <Form
      component={false}
      form={form}
      initialValues={{
        itemGroupingMode: defaultMode,
        printOptions: [],
      }}
      preserve={false}
    >
      <Flex align="center" gap="middle" wrap="wrap">
        <Typography.Text strong className="whitespace-nowrap">
          {t('modules.print.selectTemplate')}
        </Typography.Text>
        {templates.length ? (
          <Form.Item name="templateId" noStyle>
            <Select
              options={templateOptions}
              style={{ width: 220 }}
              variant="outlined"
            />
          </Form.Item>
        ) : (
          <Empty
            description={t('modules.print.noTemplate')}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        )}
        <Typography.Text strong className="whitespace-nowrap">
          {t('modules.print.printOptions')}
        </Typography.Text>
        <Form.Item name="printOptions" noStyle>
          <Checkbox.Group className="flex flex-wrap items-center gap-x-6 gap-y-1">
            {options.hideUnitPrice ? (
              <Checkbox value="hideUnitPrice">
                {t('modules.print.hideUnitPrice')}
              </Checkbox>
            ) : null}
            {options.hideRemark ? (
              <Checkbox value="hideRemark">
                {t('modules.print.hideRemark')}
              </Checkbox>
            ) : null}
            {options.brandOverride ? (
              <Checkbox value="enableBrandOverride">
                {t('modules.print.enableBrandOverride')}
              </Checkbox>
            ) : null}
            {options.itemSelection ? (
              <Checkbox value="enableItemSelection">
                {t('modules.print.enableItemSelection')}
              </Checkbox>
            ) : null}
          </Checkbox.Group>
        </Form.Item>
        {showGroupingControl ? (
          <Form.Item name="itemGroupingMode" noStyle>
            <Segmented<PrintItemGroupingMode>
              aria-label={t('modules.print.itemGroupingModeLabel')}
              size="small"
              options={groupingOptions}
            />
          </Form.Item>
        ) : null}
        <SplitPieceCountField options={options} />
      </Flex>
    </Form>
  )
}
