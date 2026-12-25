import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import type { FormListFieldData, TableColumnsType } from 'antd'
import {
  Button,
  Col,
  Empty,
  Form,
  Input,
  Popconfirm,
  Row,
  Select,
  Table,
} from 'antd'
import type { ReactNode } from 'react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { SETTLEMENT_TYPE, STATUS } from '@/constants/status-constants'
import { useColumnResizing } from '@/hooks/useColumnResizing'
import { useColumnSettingsSupport } from '@/hooks/useColumnSettingsSupport'
import { sumColumnWidths } from '@/views/modules/components/business-grid-table-utils'
import { createEmptySettlementAccount } from '@/views/system/company-settings-view-utils'

/**
 * 编辑区的扁平分段：小标题 + `1px` 分割线（复用骨架 B 的 `.surface-panel__section-title`），
 * 替代原先 `Card → Collapse` 的折叠套框。`action` 渲染在小标题行最右端。
 */
function CompanySettingsSection({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="company-settings-section">
      <div className="surface-panel__section-title">
        <h2 className="company-settings-section__heading">{title}</h2>
        {action}
      </div>
      <div className="company-settings-section__body">{children}</div>
    </section>
  )
}

/**
 * 基础资料分段：单行 3 列（`span={8}`），不再出现「2 + 1 缺角」。
 */
export function SubjectProfileFields() {
  const { t } = useTranslation()
  return (
    <CompanySettingsSection title={t('system.companySubject.sectionTitle')}>
      <Row gutter={[16, 0]}>
        <Col span={8}>
          <Form.Item
            name="companyName"
            label={t('system.companySubject.companyName')}
            rules={[
              {
                required: true,
                whitespace: true,
                message: t('system.companySubject.companyNamePlaceholder'),
              },
            ]}
          >
            <Input
              allowClear
              placeholder={t('system.companySubject.companyNamePlaceholder')}
            />
          </Form.Item>
        </Col>
        <Col span={8}>
          <Form.Item
            name="taxNo"
            label={t('system.companySubject.taxNo')}
            rules={[
              {
                required: true,
                whitespace: true,
                message: t('system.companySubject.taxNoPlaceholder'),
              },
            ]}
          >
            <Input
              allowClear
              placeholder={t('system.companySubject.taxNoPlaceholder')}
            />
          </Form.Item>
        </Col>
        <Col span={8}>
          <Form.Item
            name="status"
            label={t('system.companySubject.status')}
            rules={[
              {
                required: true,
                message: t('system.companySubject.status'),
              },
            ]}
          >
            <Select
              options={[
                {
                  label: t('system.companySubject.statusNormal'),
                  value: STATUS.NORMAL,
                },
                {
                  label: t('system.companySubject.statusDisabled'),
                  value: STATUS.DISABLED,
                },
              ]}
            />
          </Form.Item>
        </Col>
      </Row>
    </CompanySettingsSection>
  )
}

/**
 * 结算银行账户分段：分段标题行最右端固定「+ 新增银行」，空态与非空态按钮位置不再跳动。
 */
export function SettlementAccountsTable({
  onChange,
}: {
  onChange: () => void
}) {
  const { t } = useTranslation()
  // remove 来自 Form.List 回调作用域，通过 ref 转发给组件体定义的列 render
  const removeFieldRef = useRef<((name: number) => void) | null>(null)
  const columns: TableColumnsType<FormListFieldData> = [
    {
      title: t('system.company.accountName'),
      dataIndex: 'accountName',
      width: 150,
      render: (_, field) => (
        <>
          <Form.Item name={[field.name, 'id']} hidden>
            <Input />
          </Form.Item>
          <Form.Item
            name={[field.name, 'accountName']}
            className="company-settings-table-form-item"
          >
            <Input
              allowClear
              placeholder={t('system.company.accountNamePlaceholder')}
            />
          </Form.Item>
        </>
      ),
    },
    {
      title: t('system.company.usageType'),
      dataIndex: 'usageType',
      width: 110,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'usageType']}
          className="company-settings-table-form-item"
        >
          <Select
            options={[
              {
                label: t('system.company.usageGeneral'),
                value: SETTLEMENT_TYPE.GENERAL,
              },
              {
                label: t('system.company.usageReceive'),
                value: SETTLEMENT_TYPE.RECEIPT,
              },
              {
                label: t('system.company.usagePay'),
                value: SETTLEMENT_TYPE.PAYMENT,
              },
            ]}
          />
        </Form.Item>
      ),
    },
    {
      title: t('system.company.bankName'),
      dataIndex: 'bankName',
      width: 180,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'bankName']}
          className="company-settings-table-form-item"
        >
          <Input
            allowClear
            placeholder={t('system.company.bankNamePlaceholder')}
          />
        </Form.Item>
      ),
    },
    {
      title: t('system.company.bankAccount'),
      dataIndex: 'bankAccount',
      width: 190,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'bankAccount']}
          className="company-settings-table-form-item"
        >
          <Input
            allowClear
            placeholder={t('system.company.bankAccountPlaceholder')}
          />
        </Form.Item>
      ),
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      width: 100,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'status']}
          className="company-settings-table-form-item"
        >
          <Select
            options={[
              {
                label: t('system.company.statusNormal'),
                value: STATUS.NORMAL,
              },
              {
                label: t('system.company.statusDisabled'),
                value: STATUS.DISABLED,
              },
            ]}
          />
        </Form.Item>
      ),
    },
    {
      title: t('common.remark'),
      dataIndex: 'remark',
      width: 180,
      render: (_, field) => (
        <Form.Item
          name={[field.name, 'remark']}
          className="company-settings-table-form-item"
        >
          <Input
            allowClear
            placeholder={t('system.company.remarkPlaceholder')}
          />
        </Form.Item>
      ),
    },
    {
      title: t('common.operation'),
      key: 'action',
      width: 72,
      align: 'center',
      fixed: 'right',
      render: (_, field) => (
        <Popconfirm
          title={t('priceCompare.sheet.contextMenu.removeRowTitle')}
          okText={t('common.confirm')}
          cancelText={t('common.cancel')}
          okButtonProps={{ danger: true }}
          onConfirm={() => {
            removeFieldRef.current?.(field.name)
            onChange()
          }}
        >
          <Button
            danger
            type="text"
            size="small"
            icon={<DeleteOutlined />}
            aria-label={t('common.delete')}
          />
        </Popconfirm>
      ),
    },
  ]
  const {
    columnSizes,
    handleColumnResizePreview,
    handleColumnResizeCommit,
    handleColumnResizeReset,
  } = useColumnSettingsSupport(
    'company:settlement-accounts',
    undefined,
    columns.length,
  )
  // 操作列固定右侧，不参与列宽拖拽
  const { columns: resizableColumns, components } =
    useColumnResizing<FormListFieldData>({
      columns,
      columnSizes,
      onResizePreview: handleColumnResizePreview,
      onResizeCommit: handleColumnResizeCommit,
      onResizeReset: handleColumnResizeReset,
      isResizable: (column) => column.key !== 'action',
    })
  const tableScrollX = sumColumnWidths(
    resizableColumns.map((column) => column.width),
  )

  return (
    <Form.List name="settlementAccounts">
      {(fields, { add, remove }) => {
        removeFieldRef.current = remove
        return (
          <CompanySettingsSection
            title={t('system.company.settlementBanks')}
            action={
              <Button
                icon={<PlusOutlined />}
                onClick={() => {
                  add(createEmptySettlementAccount())
                  onChange()
                }}
              >
                {t('system.company.addBank')}
              </Button>
            }
          >
            <div className="company-settings-bank-section">
              <Table
                bordered
                size="small"
                rowKey="key"
                columns={resizableColumns}
                components={components}
                dataSource={fields}
                pagination={false}
                scroll={{ x: tableScrollX }}
                locale={{
                  emptyText: (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={t('system.company.noSettlementAccounts')}
                    />
                  ),
                }}
              />
            </div>
          </CompanySettingsSection>
        )
      }}
    </Form.List>
  )
}

/**
 * 补充说明分段。
 */
export function CompanyRemarkField() {
  const { t } = useTranslation()
  return (
    <CompanySettingsSection title={t('system.company.supplementNote')}>
      <Form.Item name="remark" className="mb-0">
        <Input.TextArea
          allowClear
          rows={4}
          placeholder={t('system.company.subjectRemarkPlaceholder')}
        />
      </Form.Item>
    </CompanySettingsSection>
  )
}
