import i18next from 'i18next'
import type { EntityId } from '@/types/entity-id'
import { parseOptionalEntityId } from '@/types/entity-id'
import type { ModuleRecordInput } from '@/types/module-page'

type VehicleRecord = Record<string, unknown>

export interface CarrierVehiclePayload {
  vehicleId?: EntityId
  plate: string
  contact: string
  phone: string
  remark: string
}

const VEHICLE_SLOTS = [
  {
    plate: 'vehiclePlate',
    contact: 'vehicleContact',
    phone: 'vehiclePhone',
    remark: 'vehicleRemark',
  },
  {
    plate: 'vehiclePlate2',
    contact: 'vehicleContact2',
    phone: 'vehiclePhone2',
    remark: 'vehicleRemark2',
  },
  {
    plate: 'vehiclePlate3',
    contact: 'vehicleContact3',
    phone: 'vehiclePhone3',
    remark: 'vehicleRemark3',
  },
] as const

const ALL_LEGACY_SLOT_KEYS = VEHICLE_SLOTS.flatMap((slot) =>
  Object.values(slot),
)

function text(value: unknown): string {
  return value == null ? '' : String(value).trim()
}

function normalizePlate(value: unknown): string {
  return text(value).toUpperCase()
}

function asVehicleRecord(value: unknown, index: number): VehicleRecord {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(
      i18next.t('modules.pages.carrier.errors.invalidVehicleItem', {
        index: index + 1,
        defaultValue: `第 ${index + 1} 辆车辆数据格式无效`,
      }),
    )
  }
  return value as VehicleRecord
}

function readVehicles(value: unknown): VehicleRecord[] {
  if (value === undefined || value === null) {
    return []
  }
  if (!Array.isArray(value)) {
    throw new Error(
      i18next.t('modules.pages.carrier.errors.invalidVehiclesCollection', {
        defaultValue: '车辆集合数据格式无效',
      }),
    )
  }
  return value.map(asVehicleRecord)
}

function resolveVehicleId(
  vehicle: VehicleRecord,
  index: number,
): EntityId | undefined {
  const vehicleId = parseOptionalEntityId(
    vehicle.vehicleId,
    `vehicles[${index}].vehicleId`,
  )
  const legacyId = parseOptionalEntityId(vehicle.id, `vehicles[${index}].id`)
  if (vehicleId && legacyId && vehicleId !== legacyId) {
    throw new Error(
      i18next.t('modules.pages.carrier.errors.vehicleIdConflict', {
        index: index + 1,
        defaultValue: `第 ${index + 1} 辆车辆 ID 冲突`,
      }),
    )
  }
  return vehicleId ?? legacyId
}

function toVehiclePayload(
  vehicle: VehicleRecord,
  index: number,
): CarrierVehiclePayload {
  const vehicleId = resolveVehicleId(vehicle, index)
  return {
    ...(vehicleId ? { vehicleId } : {}),
    plate: normalizePlate(vehicle.plate),
    contact: text(vehicle.contact),
    phone: text(vehicle.phone),
    remark: text(vehicle.remark),
  }
}

function hasOwn(record: ModuleRecordInput, key: string): boolean {
  return Object.hasOwn(record, key)
}

function buildSlotVehicle(
  record: ModuleRecordInput,
  existing: VehicleRecord | undefined,
  slotIndex: number,
): CarrierVehiclePayload | undefined {
  const slot = VEHICLE_SLOTS[slotIndex]
  if (!slot) {
    return undefined
  }
  const hasFlatValues = Object.values(slot).some((key) => hasOwn(record, key))
  if (!hasFlatValues) {
    return existing ? toVehiclePayload(existing, slotIndex) : undefined
  }

  const plate = normalizePlate(record[slot.plate])
  const contact = text(record[slot.contact])
  const phone = text(record[slot.phone])
  const remark = text(record[slot.remark])
  if (!plate) {
    if (contact || phone || remark) {
      throw new Error(
        i18next.t('modules.pages.carrier.errors.plateRequiredAt', {
          index: slotIndex + 1,
          defaultValue: `第 ${slotIndex + 1} 辆车的车牌不能为空`,
        }),
      )
    }
    return undefined
  }

  const vehicleId = existing ? resolveVehicleId(existing, slotIndex) : undefined
  return {
    ...(vehicleId ? { vehicleId } : {}),
    plate,
    contact,
    phone,
    remark,
  }
}

function assertUniqueVehicles(vehicles: CarrierVehiclePayload[]): void {
  const ids = new Set<EntityId>()
  const plates = new Set<string>()
  for (const vehicle of vehicles) {
    if (vehicle.vehicleId) {
      if (ids.has(vehicle.vehicleId)) {
        throw new Error(
          i18next.t('modules.pages.carrier.errors.duplicateVehicleId', {
            defaultValue: '车辆 ID 不能重复',
          }),
        )
      }
      ids.add(vehicle.vehicleId)
    }
    if (!vehicle.plate) {
      throw new Error(
        i18next.t('modules.pages.carrier.errors.plateRequired', {
          defaultValue: '车牌不能为空',
        }),
      )
    }
    if (plates.has(vehicle.plate)) {
      throw new Error(
        i18next.t('modules.pages.carrier.errors.duplicatePlate', {
          defaultValue: '同一物流方不能配置重复车牌',
        }),
      )
    }
    plates.add(vehicle.plate)
  }
}

/**
 * 详情 / 列表展示全部车辆（1..N，无 3 辆车截断）的唯一格式化出口。
 */
export function formatCarrierVehicles(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) {
    return '—'
  }
  const formatted = value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as VehicleRecord
    const plate = normalizePlate(item.plate)
    if (!plate) return []
    const contact = text(item.contact)
    const phone = text(item.phone)
    const extra = [contact, phone].filter(Boolean).join(' ')
    return [extra ? `${plate}（${extra}）` : plate]
  })
  return formatted.length > 0 ? formatted.join('、') : '—'
}

/**
 * 进入物流方编辑器前的记录归一：完整保留全部 `vehicles` 数组（1..N，不再丢弃第 4 辆起）。
 */
export function normalizeCarrierEditorRecord(
  record: ModuleRecordInput,
): ModuleRecordInput {
  if (!hasOwn(record, 'vehicles')) {
    // 兼容仅含历史扁平槽位字段的记录，折叠成动态数组供编辑器直接编辑。
    const hasLegacy = ALL_LEGACY_SLOT_KEYS.some((key) => hasOwn(record, key))
    if (!hasLegacy) {
      return { ...record, vehicles: [] }
    }
    const legacyVehicles = VEHICLE_SLOTS.flatMap((_, index) => {
      const vehicle = buildSlotVehicle(record, undefined, index)
      return vehicle ? [vehicle] : []
    })
    return { ...record, vehicles: legacyVehicles }
  }

  const vehicles = readVehicles(record.vehicles)
  const normalizedVehicles = vehicles.map(toVehiclePayload)
  assertUniqueVehicles(normalizedVehicles)
  return {
    ...record,
    vehicles: normalizedVehicles,
  }
}

/**
 * 提交前把车辆列表归一为后端 `CarrierRequest.vehicles` 契约。
 *
 * <p>优先走动态数组路径（支持 0..N 辆车，空行自动丢弃、半截行报 i18n 错误、车牌自动去空白转大写）；
 * 若调用方仍传入历史扁平字段（如既有单测夹具 `vehiclePlate`/`vehiclePlate2`/`vehiclePlate3`），
 * 保持按槽位兼容组装。</p>
 */
export function normalizeCarrierDraftRecord(record: ModuleRecordInput): void {
  const existingVehicles = readVehicles(record.vehicles)
  const hasLegacyFlatFields = ALL_LEGACY_SLOT_KEYS.some((key) =>
    hasOwn(record, key),
  )

  if (hasLegacyFlatFields) {
    const visibleVehicles = VEHICLE_SLOTS.flatMap((_, index) => {
      const vehicle = buildSlotVehicle(record, existingVehicles[index], index)
      return vehicle ? [vehicle] : []
    })
    const overflowVehicles = existingVehicles
      .slice(VEHICLE_SLOTS.length)
      .map((vehicle, index) =>
        toVehiclePayload(vehicle, index + VEHICLE_SLOTS.length),
      )
    const vehicles = [...visibleVehicles, ...overflowVehicles]
    assertUniqueVehicles(vehicles)
    record.vehicles = vehicles
    return
  }

  const normalizedVehicles: CarrierVehiclePayload[] = []
  for (let index = 0; index < existingVehicles.length; index += 1) {
    const raw = existingVehicles[index]
    const plate = normalizePlate(raw.plate)
    const contact = text(raw.contact)
    const phone = text(raw.phone)
    const remark = text(raw.remark)
    if (!plate) {
      if (contact || phone || remark) {
        throw new Error(
          i18next.t('modules.pages.carrier.errors.plateRequiredAt', {
            index: index + 1,
            defaultValue: `第 ${index + 1} 辆车的车牌不能为空`,
          }),
        )
      }
      // 整行为空：直接丢弃，不向后端提交空车记录
      continue
    }
    const vehicleId = resolveVehicleId(raw, index)
    normalizedVehicles.push({
      ...(vehicleId ? { vehicleId } : {}),
      plate,
      contact,
      phone,
      remark,
    })
  }
  assertUniqueVehicles(normalizedVehicles)
  record.vehicles = normalizedVehicles
}
