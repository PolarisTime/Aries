import { describe, expect, it } from 'vitest'
import type { ProjectOption } from '@/api/master/project-options'
import { getCustomerProjectOptions } from '@/module-system/core/module-option-resolvers'
import type { ModuleFilterDefinition } from '@/types/module-page'
import { resolveFilterOptions } from './module-filter-options'

const PROJECT_A: ProjectOption = {
  id: '9001',
  value: '9001',
  label: '项目甲',
  customerId: '1001',
  projectCode: 'P001',
  projectName: '项目甲',
  allowedBrands: [],
  allowedMaterials: [],
}

const PROJECT_B: ProjectOption = {
  id: '9002',
  value: '9002',
  label: '项目乙',
  customerId: '1002',
  projectCode: 'P002',
  projectName: '项目乙',
  allowedBrands: [],
  allowedMaterials: [],
}

const PROJECT_FIELD: ModuleFilterDefinition = {
  key: 'projectId',
  label: '项目名称',
  type: 'select',
  options: getCustomerProjectOptions,
}

describe('resolveFilterOptions —— 项目名称筛选下拉', () => {
  it('未选择客户时展示全部启用工程名称', () => {
    const resolved = resolveFilterOptions(PROJECT_FIELD, {}, [
      PROJECT_A,
      PROJECT_B,
    ])
    expect(resolved).toEqual([
      { label: '项目甲', value: '9001' },
      { label: '项目乙', value: '9002' },
    ])
  })

  it('选定客户后按客户过滤工程名称', () => {
    const resolved = resolveFilterOptions(
      PROJECT_FIELD,
      { customerId: '1001' },
      [PROJECT_A, PROJECT_B],
    )
    expect(resolved).toEqual([{ label: '项目甲', value: '9001' }])
  })
})
