import { describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
}))

vi.mock('@/api/core/client', () => client)

import {
  addSupplierPriceColumn,
  fetchLowestBrandQuotes,
  fetchQuotedSuppliers,
  fetchSpecRows,
  fetchSupplierPriceGrid,
  normalizeSupplierPriceLength,
  saveSupplierPriceColumnItems,
} from './supplier-price-lists'

/** 后端分页上限：`size 必须在1到200之间`，超过直接 422。 */
const BACKEND_MAX_PAGE_SIZE = 200

const materialRow = (spec: number | string, overrides = {}) => ({
  category: '螺纹钢',
  material: 'HRB400',
  spec,
  length: '9米',
  ...overrides,
})

describe('fetchSpecRows：规格行分页', () => {
  it('按后端允许的页大小翻页（不超过 200，超过会 422 导致整表为空）', async () => {
    client.apiGet.mockReset()
    client.apiGet.mockResolvedValueOnce({ content: [materialRow(12)] })

    await fetchSpecRows()

    expect(client.apiGet).toHaveBeenCalledTimes(1)
    // 报价表的行来自商品资料：只取启用商品，禁用商品不再出现在报价表里
    expect(client.apiGet.mock.calls[0][2]?.params).toMatchObject({
      status: 'NORMAL',
    })
    const params = client.apiGet.mock.calls[0][2]?.params as {
      page: number
      size: number
    }
    expect(params.page).toBe(0)
    expect(params.size).toBeLessThanOrEqual(BACKEND_MAX_PAGE_SIZE)
  })

  it('满页时继续翻页，直到某页不足一页为止', async () => {
    client.apiGet.mockReset()
    const fullPage = Array.from({ length: BACKEND_MAX_PAGE_SIZE }, (_, index) =>
      materialRow(10 + index),
    )
    client.apiGet
      .mockResolvedValueOnce({ content: fullPage })
      .mockResolvedValueOnce({ content: [materialRow(40)] })

    const rows = await fetchSpecRows()

    expect(client.apiGet).toHaveBeenCalledTimes(2)
    expect(rows.length).toBe(BACKEND_MAX_PAGE_SIZE + 1)
    expect(client.apiGet.mock.calls[1][2]?.params).toMatchObject({
      page: 1,
      size: BACKEND_MAX_PAGE_SIZE,
    })
  })

  it('过滤掉没有有效规格的行（spec 必须是正整数）', async () => {
    client.apiGet.mockReset()
    client.apiGet.mockResolvedValueOnce({
      content: [
        materialRow(12),
        materialRow(''),
        materialRow(0),
        materialRow(-3),
        materialRow('14'),
      ],
    })

    const rows = await fetchSpecRows()

    expect(rows.map((row) => row.spec)).toEqual([12, 14])
  })

  it('分页参数非法时不要把空结果当成"没有规格"：错误向上抛给调用方提示', async () => {
    client.apiGet.mockReset()
    client.apiGet.mockRejectedValueOnce(new Error('size 必须在1到200之间'))

    await expect(fetchSpecRows()).rejects.toThrow('size 必须在1到200之间')
  })
})

describe('写操作必须带幂等键（后端类级 @IdempotencyRequired）', () => {
  const headerOf = (config: unknown) =>
    (config as { headers?: Record<string, string> } | undefined)?.headers?.[
      'X-Idempotency-Key'
    ]

  it('建列（POST）带幂等键', async () => {
    client.apiPost.mockReset().mockResolvedValue({
      listId: '1',
      supplierId: '2',
      version: 0,
    })
    await addSupplierPriceColumn({
      brandName: '中天',
      supplierId: '2',
      quotedOn: '2026-10-28',
    })
    expect(headerOf(client.apiPost.mock.calls[0]?.[3])).toBeTruthy()
  })

  it('保存某列（PUT）带幂等键', async () => {
    client.apiPut.mockReset().mockResolvedValue({
      listId: '1',
      supplierId: '2',
      version: 1,
    })
    await saveSupplierPriceColumnItems('1', 0, [])
    expect(headerOf(client.apiPut.mock.calls[0]?.[3])).toBeTruthy()
  })
})

describe('fetchQuotedSuppliers：已有报价供应商清单', () => {
  it('保留 19 位雪花 ID 字符串精度并过滤无效/零条目记录', async () => {
    client.apiGet.mockReset().mockResolvedValueOnce([
      { supplierId: '1900000000000000123', quotedItemCount: 12 },
      { supplierId: '1900000000000000456', quotedItemCount: '3' },
      { supplierId: '1900000000000000789', quotedItemCount: 0 },
      { supplierId: '   ', quotedItemCount: 5 },
    ])
    const controller = new AbortController()

    const result = await fetchQuotedSuppliers(controller.signal, {
      suppressGlobalErrorToast: true,
    })

    expect(client.apiGet.mock.calls[0]?.[0]).toBe(
      '/supplier-price-lists/quoted-suppliers',
    )
    expect(client.apiGet.mock.calls[0]?.[2]).toEqual({
      signal: controller.signal,
      suppressGlobalErrorToast: true,
    })
    expect(result).toEqual([
      { supplierId: '1900000000000000123', quotedItemCount: 12 },
      { supplierId: '1900000000000000456', quotedItemCount: 3 },
    ])
  })
})

describe('fetchLowestBrandQuotes：并列最低价、状态与盘螺定尺归一', () => {
  it('解析 tiedSuppliers / priceStatus / remark，保持雪花 ID 字符串，排除 <= 0 并归一盘螺空定尺', async () => {
    client.apiGet.mockReset().mockResolvedValueOnce([
      {
        brandName: '中天',
        category: '盘螺',
        material: 'HRB400E',
        spec: 8,
        length: '',
        price: 3420,
        priceListId: '1900000000000001001',
        supplierId: '1900000000000002001',
        supplierName: '供应商甲',
        supplierShortName: '甲供',
        updatedAt: '2026-12-25T10:00:00',
        priceStatus: 'BUNDLED',
        remark: '需搭12米',
        tiedSuppliers: [
          {
            supplierId: '1900000000000002001',
            supplierName: '供应商甲',
            shortName: '甲供',
            priceListId: '1900000000000001001',
            updatedAt: '2026-12-25T10:00:00',
            priceStatus: 'BUNDLED',
            remark: '需搭12米',
          },
          {
            supplierId: '1900000000000002002',
            supplierName: '供应商乙',
            shortName: null,
            priceListId: '1900000000000001002',
            updatedAt: '2026-12-25T09:00:00',
            priceStatus: 'NORMAL',
            remark: null,
          },
        ],
      },
      {
        brandName: '中天',
        category: '直条',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
        price: 0,
        priceListId: '1900000000000001003',
        supplierId: '1900000000000002003',
        supplierName: '零价供应商',
      },
    ])

    const quotes = await fetchLowestBrandQuotes()

    expect(quotes).toEqual([
      {
        brandName: '中天',
        category: '盘螺',
        material: 'HRB400E',
        spec: 8,
        length: '-',
        price: 3420,
        priceListId: '1900000000000001001',
        supplierId: '1900000000000002001',
        supplierName: '供应商甲',
        supplierShortName: '甲供',
        updatedAt: '2026-12-25T10:00:00',
        priceStatus: 'BUNDLED',
        remark: '需搭12米',
        tiedSuppliers: [
          {
            supplierId: '1900000000000002001',
            supplierName: '供应商甲',
            shortName: '甲供',
            priceListId: '1900000000000001001',
            updatedAt: '2026-12-25T10:00:00',
            priceStatus: 'BUNDLED',
            remark: '需搭12米',
          },
          {
            supplierId: '1900000000000002002',
            supplierName: '供应商乙',
            shortName: null,
            priceListId: '1900000000000001002',
            updatedAt: '2026-12-25T09:00:00',
            priceStatus: 'NORMAL',
            remark: null,
          },
        ],
      },
    ])
  })
})

describe('盘螺定尺归一："" / null / "-" 统一为 "-"', () => {
  it('normalizeSupplierPriceLength 仅把盘螺空定尺归一为 "-"，保留直条定尺', () => {
    expect(normalizeSupplierPriceLength('盘螺', '')).toBe('-')
    expect(normalizeSupplierPriceLength('盘螺', null)).toBe('-')
    expect(normalizeSupplierPriceLength('盘螺', '   ')).toBe('-')
    expect(normalizeSupplierPriceLength('盘螺', '-')).toBe('-')
    expect(normalizeSupplierPriceLength('直条', '9米')).toBe('9米')
    expect(normalizeSupplierPriceLength('直条', '')).toBe('')
  })

  it('fetchSpecRows / fetchSupplierPriceGrid / saveSupplierPriceColumnItems 均统一盘螺定尺为 "-"', async () => {
    client.apiGet.mockReset().mockResolvedValueOnce({
      content: [
        {
          brand: '中天',
          category: '盘螺',
          material: 'HRB400E',
          spec: 8,
          length: null,
        },
      ],
    })
    const specs = await fetchSpecRows()
    expect(specs[0]?.length).toBe('-')

    client.apiGet.mockReset().mockResolvedValueOnce({
      brandName: '中天',
      columns: [{ listId: 'l1', supplierId: 's1', version: 1 }],
      rows: [
        {
          category: '盘螺',
          material: 'HRB400E',
          spec: 8,
          length: '',
          prices: { l1: 3420 },
          priceStatuses: {},
          remarks: {},
        },
      ],
    })
    const grid = await fetchSupplierPriceGrid('中天')
    expect(grid.rows[0]?.length).toBe('-')
    expect(grid.rows[0]?.prices).toEqual({ l1: 3420 })

    client.apiPut.mockReset().mockResolvedValue({
      listId: 'l1',
      supplierId: 's1',
      version: 2,
    })
    await saveSupplierPriceColumnItems('l1', 1, [
      {
        category: '盘螺',
        material: 'HRB400E',
        spec: 8,
        length: '',
        price: 3420,
      },
    ])
    expect(client.apiPut.mock.calls[0]?.[2]).toEqual({
      expectedVersion: 1,
      items: [
        {
          category: '盘螺',
          material: 'HRB400E',
          spec: 8,
          length: '-',
          price: 3420,
        },
      ],
    })
  })
})
