import type { FormInstance } from 'antd'
import { Checkbox, Empty, Flex, Form, Select, Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { PrintTemplateRecord } from '@/shared/schemas'
import type { PrintJobOptionsSpec } from '@/utils/print-job-layout'
import type { PrintJobFormValues } from '@/views/modules/components/print-job-modal-state'

interface Props {
  form: FormInstance<PrintJobFormValues>
  /** 该模块可用的打印选项（由 `print-job-layout` 的模块布局决定）。 */
  options: PrintJobOptionsSpec
  templates: PrintTemplateRecord[]
  templateOptions: Array<{ label: ReactNode; value: string }>
}

/**
 * 打印作业弹窗顶部配置栏：只保留「打印模板」与直接控制纸面内容的版面开关
 * （不打印单价 / 不打印单据备注），其余与明细表强联动的控制归位到明细表工具栏。
 */
export function PrintJobTemplateOptionsForm({
  form,
  options,
  templates,
  templateOptions,
}: Props) {
  const { t } = useTranslation()
  const hasPageOptions = options.hideUnitPrice || options.hideRemark

  return (
    <Form
      component={false}
      form={form}
      initialValues={{
        printOptions: [],
      }}
      preserve={false}
    >
      <Flex align="center" justify="space-between" gap="middle" wrap="wrap">
        <Flex align="center" gap="middle" wrap="wrap">
          <Typography.Text strong className="whitespace-nowrap">
            {t('modules.print.selectTemplate')}
          </Typography.Text>
          {templates.length ? (
            <Form.Item name="templateId" noStyle>
              <Select
                options={templateOptions}
                style={{ width: 240 }}
                variant="outlined"
              />
            </Form.Item>
          ) : (
            <Empty
              description={t('modules.print.noTemplate')}
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          )}
        </Flex>
        {hasPageOptions ? (
          <Flex align="center" gap="middle" wrap="wrap">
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
              </Checkbox.Group>
            </Form.Item>
          </Flex>
        ) : null}
      </Flex>
    </Form>
  )
}
