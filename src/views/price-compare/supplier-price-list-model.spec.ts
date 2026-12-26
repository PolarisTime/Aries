import { describe, expect, it } from 'vitest'
import type {
  SupplierPriceColumn,
  SupplierPriceGrid,
} from '@/api/market/supplier-price-lists'
import {
  buildBrandCatalog,
  buildColumnSavePlan,
  catalogHas,
  draftCount,
  draftEntryEquals,
  draftPrice,
  draftPriceStatus,
  isPriceOutOfStock,
  PRICE_STATUS_NORMAL,
  PRICE_STATUS_OUT_OF_STOCK,
  type QuoteRow,
  quoteRowFromKey,
  quoteRowKey,
  type ServerCell,
  serverCellsOf,
  setDraftCell,
  setDraftPrice,
  setDraftPriceStatus,
  sortSuppliersByQuoted,
} from './supplier-price-list-model'

const row = (
  category: string,
  material: string,
  spec: number,
  length: string,
): QuoteRow => ({ category, material, spec, length })

const ROW_A = row('螺纹钢', 'HRB400', 12, '9米')
const ROW_B = row('螺纹钢', 'HRB400', 14, '9米')

const column = (listId: string, supplierId = 's1'): SupplierPriceColumn => ({
  listId,
  supplierId,
  supplierName: '浙江铁都',
  quotedOn: '2026-10-23',
  updatedAt: null,
  warehouse: null,
  version: 3,
})

describe('草稿：清空必须是一个可保存的状态', () => {
  it('未改动的格子沿用服务端价格', () => {
    expect(draftPrice(undefined, quoteRowKey(ROW_A), 3280)).toBe(3280)
  })

  it('改动后的格子用草稿价', () => {
    const draft = setDraftPrice(undefined, quoteRowKey(ROW_A), 3300)
    expect(draftPrice(draft, quoteRowKey(ROW_A), 3280)).toBe(3300)
  })

  it('清空的格子渲染为空，而不是回落到服务端旧价', () => {
    // 历史缺陷：清空时删键 → 渲染又读回服务端价格，界面上看不出清空、保存也清不掉。
    const draft = setDraftPrice(undefined, quoteRowKey(ROW_A), null)
    expect(draftPrice(draft, quoteRowKey(ROW_A), 3280)).toBeNull()
    expect(quoteRowKey(ROW_A) in draft).toBe(true)
  })

  it('0 是真实价格，不能被当成空值', () => {
    const draft = setDraftPrice(undefined, quoteRowKey(ROW_A), 0)
    expect(draftPrice(draft, quoteRowKey(ROW_A), 3280)).toBe(0)
    expect(draftCount(draft)).toBe(1)
  })
})

describe('构建保存计划：整组替换 + 不丢附加字段', () => {
  const rows = [ROW_A, ROW_B]

  it('没有改动时不产生保存计划', () => {
    expect(
      buildColumnSavePlan({
        brandName: '中天',
        column: column('l1'),
        rows,
        draft: undefined,
        serverCells: new Map(),
      }),
    ).toBeNull()
  })

  it('未改动的服务端价格也要带上，否则整组替换会把它们删掉', () => {
    const serverCells = new Map<string, ServerCell>([
      [quoteRowKey(ROW_A), { price: 3280 }],
      [quoteRowKey(ROW_B), { price: 3300 }],
    ])
    const plan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows,
      draft: setDraftPrice(undefined, quoteRowKey(ROW_A), 3290),
      serverCells,
    })

    expect(plan?.items).toEqual([
      { ...ROW_A, price: 3290 },
      { ...ROW_B, price: 3300 },
    ])
  })

  it('清空的格子不出现在条目里（服务端据此删除）', () => {
    const serverCells = new Map<string, ServerCell>([
      [quoteRowKey(ROW_A), { price: 3280 }],
      [quoteRowKey(ROW_B), { price: 3300 }],
    ])
    const plan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows,
      draft: setDraftPrice(undefined, quoteRowKey(ROW_A), null),
      serverCells,
    })

    expect(plan?.items).toEqual([{ ...ROW_B, price: 3300 }])
  })

  it('商品资料里已没有的历史行：不显示，但保存载荷仍带它的价格（整列替换不得清掉）', () => {
    // 场景：商品资料停用了 螺纹钢 HRB400 40 12米，但该列仍存着它的报价。
    // 行只取自商品资料 ⇒ 表里看不到这行；保存是 PUT 整列替换 ⇒ 载荷里必须仍有它。
    const removed = row('螺纹钢', 'HRB400', 40, '12米')
    const serverCells = new Map<string, ServerCell>([
      [quoteRowKey(ROW_A), { price: 3280 }],
      [quoteRowKey(removed), { price: 3500, remark: '停产前最后一版' }],
    ])
    const plan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows: [ROW_A], // 可见行里没有 removed
      draft: setDraftPrice(undefined, quoteRowKey(ROW_A), 3290),
      serverCells,
    })

    expect(plan?.items).toEqual([
      { ...ROW_A, price: 3290 },
      { ...removed, price: 3500, remark: '停产前最后一版' },
    ])
  })

  it('历史行被显式清空时仍按「省略该行」删除（清空语义不被并集吞掉）', () => {
    const removed = row('螺纹钢', 'HRB400', 40, '12米')
    const serverCells = new Map<string, ServerCell>([
      [quoteRowKey(removed), { price: 3500 }],
    ])
    const plan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows: [ROW_A],
      draft: setDraftPrice(undefined, quoteRowKey(removed), null),
      serverCells,
    })

    expect(plan?.items).toEqual([])
  })

  it('报价状态与备注原样回传，避免被重置为 NORMAL/清空', () => {
    const serverCells = new Map<string, ServerCell>([
      [
        quoteRowKey(ROW_A),
        { price: 3280, priceStatus: 'OUT_OF_STOCK', remark: '缺货' },
      ],
    ])
    const plan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows: [ROW_A],
      draft: setDraftPrice(undefined, quoteRowKey(ROW_A), 3290),
      serverCells,
    })

    expect(plan?.items).toEqual([
      {
        ...ROW_A,
        price: 3290,
        priceStatus: 'OUT_OF_STOCK',
        remark: '缺货',
      },
    ])
  })

  it('新列有价格时先建列（column 为 null）', () => {
    const plan = buildColumnSavePlan({
      brandName: '永钢',
      column: null,
      rows: [ROW_A],
      draft: setDraftPrice(undefined, quoteRowKey(ROW_A), 3280),
      serverCells: new Map(),
    })

    expect(plan).toEqual({
      brandName: '永钢',
      column: null,
      items: [{ ...ROW_A, price: 3280 }],
    })
  })

  it('新列一个价都没填时不建空表', () => {
    expect(
      buildColumnSavePlan({
        brandName: '永钢',
        column: null,
        rows: [ROW_A],
        draft: setDraftPrice(undefined, quoteRowKey(ROW_A), null),
        serverCells: new Map(),
      }),
    ).toBeNull()
  })

  it('缺货标记保留原价并写入 OUT_OF_STOCK，恢复有货显式回传 NORMAL', () => {
    const serverCells = new Map<string, ServerCell>([
      [
        quoteRowKey(ROW_A),
        { price: 3280, priceStatus: 'NORMAL', remark: '早盘' },
      ],
    ])
    const oosDraft = setDraftPriceStatus(
      undefined,
      quoteRowKey(ROW_A),
      PRICE_STATUS_OUT_OF_STOCK,
    )
    expect(draftPrice(oosDraft, quoteRowKey(ROW_A), 3280)).toBe(3280)
    expect(draftPriceStatus(oosDraft, quoteRowKey(ROW_A), 'NORMAL')).toBe(
      'OUT_OF_STOCK',
    )
    const oosPlan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows: [ROW_A],
      draft: oosDraft,
      serverCells,
    })
    expect(oosPlan?.items).toEqual([
      {
        ...ROW_A,
        price: 3280,
        priceStatus: 'OUT_OF_STOCK',
        remark: '早盘',
      },
    ])

    const serverOos = new Map<string, ServerCell>([
      [
        quoteRowKey(ROW_A),
        { price: 3280, priceStatus: 'OUT_OF_STOCK', remark: '早盘' },
      ],
    ])
    const restoreDraft = setDraftPriceStatus(
      undefined,
      quoteRowKey(ROW_A),
      PRICE_STATUS_NORMAL,
    )
    const restorePlan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows: [ROW_A],
      draft: restoreDraft,
      serverCells: serverOos,
    })
    expect(restorePlan?.items).toEqual([
      {
        ...ROW_A,
        price: 3280,
        priceStatus: 'NORMAL',
        remark: '早盘',
      },
    ])
  })

  it('缺货格批量改价保留草稿态 OUT_OF_STOCK；直接改价并恢复 NORMAL；空格标缺货生成无价缺货条目并在新列也触发建列', () => {
    const serverCells = new Map<string, ServerCell>([
      [quoteRowKey(ROW_A), { price: 3280, priceStatus: 'NORMAL' }],
    ])
    // 先标缺货再批量调价（只写 price）：草稿态 OUT_OF_STOCK 保留
    const oosThenBulk = setDraftPrice(
      setDraftPriceStatus(undefined, quoteRowKey(ROW_A), 'OUT_OF_STOCK'),
      quoteRowKey(ROW_A),
      3300,
    )
    expect(draftPrice(oosThenBulk, quoteRowKey(ROW_A), 3280)).toBe(3300)
    expect(draftPriceStatus(oosThenBulk, quoteRowKey(ROW_A), 'NORMAL')).toBe(
      'OUT_OF_STOCK',
    )
    expect(
      draftEntryEquals(oosThenBulk[quoteRowKey(ROW_A)], {
        price: 3300,
        priceStatus: 'OUT_OF_STOCK',
      }),
    ).toBe(true)

    // 直接改价并恢复 NORMAL，同时把空格 ROW_B 标记无价缺货
    const directRestore = setDraftCell(oosThenBulk, quoteRowKey(ROW_A), {
      price: 3350,
      priceStatus: PRICE_STATUS_NORMAL,
    })
    const withBlankOos = setDraftCell(directRestore, quoteRowKey(ROW_B), {
      price: null,
      priceStatus: 'OUT_OF_STOCK',
    })
    const directPlan = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows: [ROW_A, ROW_B],
      draft: withBlankOos,
      serverCells,
    })
    expect(directPlan?.items).toEqual([
      { ...ROW_A, price: 3350, priceStatus: 'NORMAL' },
      { ...ROW_B, price: null, priceStatus: 'OUT_OF_STOCK' },
    ])

    // 新列标记无价缺货也会生成保存计划以触发建列
    const newColBlankOos = buildColumnSavePlan({
      brandName: '中天',
      column: null,
      rows: [ROW_B],
      draft: setDraftCell(undefined, quoteRowKey(ROW_B), {
        price: null,
        priceStatus: 'OUT_OF_STOCK',
      }),
      serverCells: new Map(),
    })
    expect(newColBlankOos).toEqual({
      brandName: '中天',
      column: null,
      items: [{ ...ROW_B, price: null, priceStatus: 'OUT_OF_STOCK' }],
    })

    // 取消无价缺货恢复 NORMAL 时省略该条目（从服务端删除）
    const clearedBlankOos = buildColumnSavePlan({
      brandName: '中天',
      column: column('l1'),
      rows: [ROW_A, ROW_B],
      draft: setDraftCell(undefined, quoteRowKey(ROW_B), {
        price: null,
        priceStatus: PRICE_STATUS_NORMAL,
      }),
      serverCells: new Map<string, ServerCell>([
        [quoteRowKey(ROW_A), { price: 3280, priceStatus: 'NORMAL' }],
        [quoteRowKey(ROW_B), { price: null, priceStatus: 'OUT_OF_STOCK' }],
      ]),
    })
    expect(clearedBlankOos?.items).toEqual([
      { ...ROW_A, price: 3280, priceStatus: 'NORMAL' },
    ])

    expect(isPriceOutOfStock('OUT_OF_STOCK')).toBe(true)
    expect(isPriceOutOfStock('NORMAL')).toBe(false)
    expect(isPriceOutOfStock(undefined)).toBe(false)
  })
})

describe('行集合与网格取值', () => {
  it('quoteRowFromKey 把服务端条目键解析回行，非法键丢弃，盘螺空定尺归一为 "-"', () => {
    expect(quoteRowFromKey('螺纹钢|HRB400|12|9米')).toEqual(ROW_A)
    // 盘螺的定尺是 '-'，解析后要原样保留；空定尺也统一归一为 '-'
    expect(quoteRowFromKey('盘螺|HRB400|8|-')).toEqual(
      row('盘螺', 'HRB400', 8, '-'),
    )
    expect(quoteRowFromKey('盘螺|HRB400|8|')).toEqual(
      row('盘螺', 'HRB400', 8, '-'),
    )
    expect(quoteRowFromKey('螺纹钢|HRB400|abc|9米')).toBeNull()
    expect(quoteRowFromKey('螺纹钢|HRB400|0|9米')).toBeNull()
  })

  it('serverCellsOf 只取本列有价与无价缺货条目，忽略其它供应商列', () => {
    const grid: SupplierPriceGrid = {
      brandName: '中天',
      columns: [column('l1'), column('l2', 's2')],
      rows: [
        {
          ...ROW_A,
          prices: { l1: 3280, l2: 3200 },
          priceStatuses: { l2: 'NORMAL' },
          remarks: {},
        },
        {
          ...ROW_B,
          prices: { l2: 3300 },
          priceStatuses: { l1: 'OUT_OF_STOCK' },
          remarks: {},
        },
      ],
    }

    const cells = serverCellsOf(grid, column('l1'))
    expect(cells.get(quoteRowKey(ROW_A))?.price).toBe(3280)
    expect(cells.get(quoteRowKey(ROW_B))).toEqual({
      price: null,
      priceStatus: 'OUT_OF_STOCK',
    })
  })

  it('没有列时返回空映射（新列还没有服务端价格）', () => {
    expect(serverCellsOf(undefined, null).size).toBe(0)
  })
})

describe('buildBrandCatalog：叠加供应商品牌规格白名单、盘螺定尺归一与规范类别合并', () => {
  const rows: QuoteRow[] = [
    {
      brand: '中天',
      category: '直条',
      material: 'HRB400E',
      spec: 12,
      length: '9米',
    },
    {
      brand: '中天',
      category: '直条',
      material: 'HRB400E',
      spec: 14,
      length: '9米',
    },
    {
      brand: '永钢',
      category: '直条',
      material: 'HRB400E',
      spec: 12,
      length: '9米',
    },
    {
      brand: '永钢',
      category: '直条',
      material: 'HRB400E',
      spec: 14,
      length: '9米',
    },
  ]

  it('已配置白名单的品牌收敛到允许规格，未配置品牌保留全量，且直条与螺纹钢等价匹配', () => {
    const catalog = buildBrandCatalog(rows, [
      {
        brandName: '中天',
        // 白名单存规范名「螺纹钢」，商品行是「直条」也必须命中
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
      },
    ])

    const straight = catalog.get('直条')
    expect(catalogHas(straight, '中天', 'HRB400E', 12, '9米')).toBe(true)
    expect(catalogHas(straight, '中天', 'HRB400E', 14, '9米')).toBe(false)
    // 永钢未在白名单中配置 → 保持商品资料全量
    expect(catalogHas(straight, '永钢', 'HRB400E', 12, '9米')).toBe(true)
    expect(catalogHas(straight, '永钢', 'HRB400E', 14, '9米')).toBe(true)
  })

  it('盘螺空定尺与 "-" 归一匹配；混有直条与螺纹钢时合并到同一品类组不拆两表', () => {
    const mixed: QuoteRow[] = [
      {
        brand: '中天',
        category: '盘螺',
        material: 'HRB400E',
        spec: 8,
        length: '',
      },
      {
        brand: '中天',
        category: '直条',
        material: 'HRB400E',
        spec: 12,
        length: '9米',
      },
      {
        brand: '沙钢',
        category: '螺纹钢',
        material: 'HRB400E',
        spec: 14,
        length: '9米',
      },
    ]
    const catalog = buildBrandCatalog(mixed)
    expect([...catalog.keys()].sort()).toEqual(['盘螺', '直条'])
    const coil = catalog.get('盘螺')
    expect(catalogHas(coil, '中天', 'HRB400E', 8, '-')).toBe(true)
    expect(catalogHas(coil, '中天', 'HRB400E', 8, '')).toBe(true)
    const rebar = catalog.get('直条')
    expect(catalogHas(rebar, '中天', 'HRB400E', 12, '9米')).toBe(true)
    expect(catalogHas(rebar, '沙钢', 'HRB400E', 14, '9米')).toBe(true)
  })
})

describe('sortSuppliersByQuoted：有价供应商优先且组内保序', () => {
  const list = [
    { value: 's1', label: 'A公司' },
    { value: 's2', label: 'B公司' },
    { value: 's3', label: 'C公司' },
    { value: 's4', label: 'D公司' },
  ]

  it('有价格的排前面、无价格的排后面，两组内保持原相对顺序且不改原数组', () => {
    const sorted = sortSuppliersByQuoted(list, new Set(['s4', 's2']))
    expect(sorted.map((item) => item.value)).toEqual(['s2', 's4', 's1', 's3'])
    expect(list.map((item) => item.value)).toEqual(['s1', 's2', 's3', 's4'])
  })

  it('无有价记录或全部有价时保持原始顺序', () => {
    expect(
      sortSuppliersByQuoted(list, new Set()).map((item) => item.value),
    ).toEqual(['s1', 's2', 's3', 's4'])
    expect(
      sortSuppliersByQuoted(list, new Set(['s1', 's2', 's3', 's4'])).map(
        (item) => item.value,
      ),
    ).toEqual(['s1', 's2', 's3', 's4'])
  })
})
