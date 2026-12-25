import { describe, expect, it } from 'vitest'
import type { ModuleRecord } from '@/types/module-page'
import {
  operationLogModuleOptions,
  resolveOperationLogActionOptions,
} from './operation-log-options'
import { buildOperationLogOverview } from './operation-log-rules'

describe('operation-log-rules', () => {
  it('空行集合返回零计数', () => {
    const overview = buildOperationLogOverview([])
    expect(overview).toHaveLength(3)
    expect(overview.every((item) => item.value === '0')).toBe(true)
  })

  it('统计总数、成功数与失败数', () => {
    const rows = [
      { resultStatus: 'SUCCESS' },
      { resultStatus: 'SUCCESS' },
      { resultStatus: 'FAILED' },
      {},
    ] as unknown as ModuleRecord[]
    const overview = buildOperationLogOverview(rows)
    expect(overview[0].value).toBe('4')
    expect(overview[1].value).toBe('2')
    expect(overview[2].value).toBe('1')
  })

  it('包含后端最新标准化的中文模块与动作筛选项', () => {
    const moduleValues = operationLogModuleOptions.flatMap((group) =>
      group.options.map((option) => option.value),
    )
    expect(moduleValues).toEqual(
      expect.arrayContaining([
        '报单比价',
        '比价项目配置',
        '供应商价格表',
        '钢材行情同步',
        '商品资料导入',
        '用户账号',
      ]),
    )

    expect(
      resolveOperationLogActionOptions({ moduleName: '供应商价格表' }).map(
        (item) => item.value,
      ),
    ).toContain('保存报价')
    expect(
      resolveOperationLogActionOptions({ moduleName: '报单比价' }).map(
        (item) => item.value,
      ),
    ).toEqual(
      expect.arrayContaining([
        '新增商品行',
        '编辑商品行',
        '删除商品行',
        '调整行序',
      ]),
    )
    expect(
      resolveOperationLogActionOptions({ moduleName: '钢材行情同步' }).map(
        (item) => item.value,
      ),
    ).toContain('手动同步')
  })
})
