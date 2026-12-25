// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useModuleQueryRefresh } from '@/hooks/useModuleQueryRefresh'

/**
 * `useModuleQueryRefresh` 的「模块连带刷新」守卫。
 *
 * <p>机制（唯一失效出口，见 `src/hooks/useModuleQueryRefresh.ts`）：状态变更后失效
 * ① 本模块 `businessGrid(moduleKey)`；② `parentSelectorListBase`；
 * ③ `getModulePageBehavior(moduleKey).relatedRefreshModuleKeys` 里每个模块的 `businessGrid`。</p>
 *
 * <p><b>为什么必须测行为而不只是测配置</b>：`relatedRefreshModuleKeys` 是「声明」，
 * 真正决定刷不刷新的是这个 hook 是否会把它翻译成 `QUERY_KEYS.businessGrid(...)`。
 * 历史上出现过「配置登记了、机制没消费」这类假绿，所以这里直接断言实际发出的失效 key。</p>
 */
describe('useModuleQueryRefresh 的模块连带刷新', () => {
  let root: Root
  let container: HTMLDivElement
  let queryClient: QueryClient
  let latest: ReturnType<typeof useModuleQueryRefresh> | undefined

  function Probe({ moduleKey }: { moduleKey: string }) {
    latest = useModuleQueryRefresh(moduleKey)
    return null
  }

  beforeEach(() => {
    // 与仓库内其它 createRoot 用例同一约定：显式开启 React act 环境，避免噪声日志。
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    latest = undefined
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
  })

  /** 渲染 hook 并用 spy 记录一次 `refreshModuleQueries()` 实际失效的 query key。 */
  async function invalidatedKeys(moduleKey: string): Promise<unknown[]> {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(Probe, { moduleKey }),
        ),
      )
    })
    if (!latest) throw new Error('hook 未渲染')

    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    await act(async () => {
      await latest?.refreshModuleQueries()
    })

    return spy.mock.calls.map(
      (call) =>
        (call[0] as { queryKey?: unknown } | undefined)?.queryKey ?? call[0],
    )
  }

  /** 从失效 key 里挑出 `businessGrid(<moduleKey>)` 的模块名（去重、排序）。 */
  function businessGridModules(keys: unknown[]): string[] {
    return keys
      .filter((key): key is readonly unknown[] => Array.isArray(key))
      .filter((key) => key[0] === 'business-grid')
      .map((key) => String(key[1]))
      .toSorted()
  }

  it('收款单审核/反审会连带失效采购退货列表（反向失效，P1-4）', async () => {
    const keys = await invalidatedKeys('receipt')

    // 本模块 + 反向依赖的采购退货，且**不得**顺手带上 payment 等无关模块。
    expect(businessGridModules(keys)).toEqual(['purchase-return', 'receipt'])
    // 选择器列表与业务网格同一批失效，缺了会让「选单器」里残留旧数据。
    expect(keys).toContainEqual(QUERY_KEYS.parentSelectorListBase)
  })

  it('采购退货审核/反审仍连带失效来源入库、来源订单与收款单（正向方向未被破坏）', async () => {
    const keys = await invalidatedKeys('purchase-return')

    expect(businessGridModules(keys)).toEqual([
      'purchase-inbound',
      'purchase-order',
      'purchase-return',
      'receipt',
    ])
  })

  it('未登记 relatedRefreshModuleKeys 的模块只失效自身与选择器列表', async () => {
    // 选 `operation-log`：既不在 `MASTER_OPTION_QUERY_BY_MODULE`（不会触发主数据重取），
    // 也没有 page behavior（`getModulePageBehavior` 返回 undefined），是纯粹的最小对照组。
    const keys = await invalidatedKeys('operation-log')

    expect(businessGridModules(keys)).toEqual(['operation-log'])
    expect(keys).toContainEqual(
      QUERY_KEYS.printRecordItemsBase('operation-log'),
    )
  })

  it('商品主数据变更失效物料选项、材质、比价品种与品牌缓存（C15）', async () => {
    const keys = await invalidatedKeys('material')

    expect(keys).toContainEqual(QUERY_KEYS.masterOptions.material)
    expect(keys).toContainEqual(QUERY_KEYS.masterOptions.materialGrades)
    expect(keys).toContainEqual(QUERY_KEYS.priceCompare.varieties)
    expect(keys).toContainEqual(QUERY_KEYS.priceCompare.materialBrands)
  })

  it('项目资料变更失效项目选项、简称、客户项目及比价项目配置缓存（C15）', async () => {
    const keys = await invalidatedKeys('project')

    expect(keys).toContainEqual(QUERY_KEYS.masterOptions.projectBase)
    expect(keys).toContainEqual(QUERY_KEYS.masterOptions.projectAbbreviations)
    expect(keys).toContainEqual(QUERY_KEYS.masterOptions.customerProjectsBase)
    expect(keys).toContainEqual(QUERY_KEYS.priceCompare.projects)
    expect(keys).toContainEqual(QUERY_KEYS.priceCompare.projectQuoteConfigBase)
    expect(keys).toContainEqual(
      QUERY_KEYS.priceCompare.projectEffectiveBrandsBase,
    )
  })

  it('销售订单与采购入库变更连带失效打印明细、库存、财务与工作台缓存（C15/C16）', async () => {
    const salesKeys = await invalidatedKeys('sales-order')
    expect(salesKeys).toContainEqual(
      QUERY_KEYS.printRecordItemsBase('sales-order'),
    )
    expect(salesKeys).toContainEqual(QUERY_KEYS.dashboardWorkspace)
    expect(salesKeys).toContainEqual(QUERY_KEYS.financeOverviewBase)

    const inboundKeys = await invalidatedKeys('purchase-inbound')
    expect(inboundKeys).toContainEqual(QUERY_KEYS.inventoryBase)
    expect(inboundKeys).toContainEqual(
      QUERY_KEYS.printRecordItemsBase('purchase-inbound'),
    )
    expect(inboundKeys).toContainEqual(
      QUERY_KEYS.printRecordItemsBase('purchase-order'),
    )

    const poKeys = await invalidatedKeys('purchase-order')
    expect(poKeys).toContainEqual(QUERY_KEYS.priceCompare.purchaseOrderTonnages)
  })
})
