import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Input, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { EntityId } from '@/types/entity-id'

export interface CarrierVehicleFormRow {
  /** 仅用于前端稳定渲染的行键（提交载荷时由 adapter 剥离）。 */
  _rowKey?: string
  /** 已落库车辆的雪花 ID（保持 string，避免 19 位精度丢失）。 */
  vehicleId?: EntityId
  plate: string
  contact: string
  phone: string
  remark: string
}

interface Props {
  value?: CarrierVehicleFormRow[]
  onChange?: (next: CarrierVehicleFormRow[]) => void
  disabled?: boolean
  label: string
}

let rowSeed = 0

function nextRowKey(): string {
  rowSeed += 1
  return `carrier-vehicle-${rowSeed}`
}

function normalizeRows(
  value: readonly CarrierVehicleFormRow[] | undefined,
): CarrierVehicleFormRow[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.map((item, index) => ({
    _rowKey: item._rowKey || item.vehicleId || `row-${index}`,
    ...(item.vehicleId ? { vehicleId: String(item.vehicleId) } : {}),
    plate: item.plate ?? '',
    contact: item.contact ?? '',
    phone: item.phone ?? '',
    remark: item.remark ?? '',
  }))
}

/**
 * 物流方动态车辆列表编辑器（支持 0..N 辆车，彻底取代硬编码 3 辆车槽位）。
 *
 * <p>保留每辆已落库车辆的 `vehicleId`（雪花 ID string），编辑已有车辆原地更新而不丢失引用，
 * 删除行后提交载荷自然移除该车；车牌展示与提交均与 `carrier-vehicle-adapter` 保持同一口径。</p>
 */
export function CarrierVehiclesField({
  value,
  onChange,
  disabled,
  label,
}: Props) {
  const { t } = useTranslation()
  const rows = useMemo(() => normalizeRows(value), [value])

  const emit = (next: CarrierVehicleFormRow[]) => {
    onChange?.(next)
  }

  const patchRow = (
    index: number,
    patch: Partial<Omit<CarrierVehicleFormRow, '_rowKey' | 'vehicleId'>>,
  ) => {
    const next = rows.map((row, rowIndex) =>
      rowIndex === index ? { ...row, ...patch } : row,
    )
    emit(next)
  }

  const addRow = () => {
    emit([
      ...rows,
      {
        _rowKey: nextRowKey(),
        plate: '',
        contact: '',
        phone: '',
        remark: '',
      },
    ])
  }

  const removeRow = (index: number) => {
    emit(rows.filter((_, rowIndex) => rowIndex !== index))
  }

  const columns: ColumnsType<CarrierVehicleFormRow> = [
    {
      title: t('modules.pages.carrier.formVehiclePlate'),
      dataIndex: 'plate',
      width: 170,
      render: (_val, row, index) => (
        <Input
          aria-label={`${t('modules.pages.carrier.formVehiclePlate')} #${index + 1}`}
          disabled={disabled}
          maxLength={16}
          placeholder={t('modules.pages.carrier.vehiclePlatePlaceholder', {
            defaultValue: '如 浙A12345',
          })}
          value={row.plate}
          onChange={(event) => patchRow(index, { plate: event.target.value })}
        />
      ),
    },
    {
      title: t('modules.pages.carrier.formVehicleContact'),
      dataIndex: 'contact',
      width: 140,
      render: (_val, row, index) => (
        <Input
          aria-label={`${t('modules.pages.carrier.formVehicleContact')} #${index + 1}`}
          disabled={disabled}
          maxLength={32}
          placeholder={t('modules.pages.carrier.vehicleContactPlaceholder', {
            defaultValue: '驾驶员姓名',
          })}
          value={row.contact}
          onChange={(event) => patchRow(index, { contact: event.target.value })}
        />
      ),
    },
    {
      title: t('modules.pages.carrier.formVehiclePhone'),
      dataIndex: 'phone',
      width: 160,
      render: (_val, row, index) => (
        <Input
          aria-label={`${t('modules.pages.carrier.formVehiclePhone')} #${index + 1}`}
          disabled={disabled}
          maxLength={20}
          placeholder={t('modules.pages.carrier.vehiclePhonePlaceholder', {
            defaultValue: '联系电话',
          })}
          value={row.phone}
          onChange={(event) => patchRow(index, { phone: event.target.value })}
        />
      ),
    },
    {
      title: t('modules.pages.carrier.formVehicleRemark'),
      dataIndex: 'remark',
      render: (_val, row, index) => (
        <Input
          aria-label={`${t('modules.pages.carrier.formVehicleRemark')} #${index + 1}`}
          disabled={disabled}
          maxLength={64}
          placeholder={t('modules.pages.carrier.vehicleRemarkPlaceholder', {
            defaultValue: '车型/载重说明（可选）',
          })}
          value={row.remark}
          onChange={(event) => patchRow(index, { remark: event.target.value })}
        />
      ),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 60,
      align: 'center',
      render: (_val, _row, index) => (
        <Button
          aria-label={`${t('modules.pages.carrier.removeVehicle', { defaultValue: '移除车辆' })} #${index + 1}`}
          danger
          disabled={disabled}
          icon={<DeleteOutlined />}
          type="text"
          onClick={() => removeRow(index)}
        />
      ),
    },
  ]

  return (
    <Flex
      role="group"
      aria-label={label}
      data-testid="carrier-vehicles-field"
      gap={8}
      vertical
    >
      <Table<CarrierVehicleFormRow>
        bordered
        columns={columns}
        dataSource={rows}
        pagination={false}
        rowKey={(row, index) => row._rowKey || row.vehicleId || String(index)}
        scroll={{ x: 640 }}
        size="small"
        locale={{
          emptyText: (
            <Typography.Text type="secondary">
              {t('modules.pages.carrier.vehiclesEmpty', {
                defaultValue: '暂未登记车辆，点击下方「添加车辆」录入',
              })}
            </Typography.Text>
          ),
        }}
      />
      <Flex align="center" justify="space-between" gap={8} wrap>
        <Button
          disabled={disabled}
          icon={<PlusOutlined />}
          onClick={addRow}
          type="dashed"
        >
          {t('modules.pages.carrier.addVehicle', {
            defaultValue: '添加车辆',
          })}
        </Button>
        {rows.length > 0 ? (
          <Typography.Text type="secondary" className="text-xs">
            {t('modules.pages.carrier.vehicleCountHint', {
              count: rows.length,
              defaultValue: `已登记 ${rows.length} 辆车（支持任意数量，车牌号自动转大写）`,
            })}
          </Typography.Text>
        ) : null}
      </Flex>
    </Flex>
  )
}
