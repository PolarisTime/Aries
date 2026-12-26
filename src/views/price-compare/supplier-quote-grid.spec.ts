import { describe, expect, it } from 'vitest'
import type { QuoteRow } from './supplier-price-list-model'
import {
  buildBasePriceFillPlan,
  detectPriceOutlier,
  groupSpecRows,
  isQuoteStale,
  lengthRank,
  parseClipboardGrid,
  roundPrice,
  rowKeyOfCell,
  templateLengthsOf,
  templateSpecsOf,
} from './supplier-quote-grid'

const row = (spec: number, length: string, material = 'HRB400E'): QuoteRow => ({
  category: '螺纹钢',
  material,
  spec,
  length,
})

describe('Excel 剪贴板解析', () => {
  it('按行/制表符切分，并去掉末尾空行', () => {
    expect(parseClipboardGrid('3280\t3290\n3300\t3310\n')).toEqual([
      ['3280', '3290'],
      ['3300', '3310'],
    ])
  })

  it('兼容 CRLF 与单元格内空格', () => {
    expect(parseClipboardGrid(' 3280 \r\n 3290 \r\n')).toEqual([
      ['3280'],
      ['3290'],
    ])
  })

  it('空文本不产生矩阵', () => {
    expect(parseClipboardGrid('   ')).toEqual([])
  })
})

describe('定尺排序：主数据 sortOrder 优先，无定尺排最后', () => {
  it('主数据缺失时按名称里的米数排序，而不是按字符串', () => {
    expect(lengthRank('9米')).toBeLessThan(lengthRank('12米'))
    expect(lengthRank('12米')).toBeLessThan(lengthRank(''))
    expect(lengthRank('')).toBeLessThan(lengthRank('-'))
  })

  it('主数据 sortOrder 优先于名称里的米数', () => {
    // 业务把 12米 排在 9米 前面（sortOrder 1 < 2）时，列顺序必须跟着主数据走。
    const sortOrderOf = { '12米': 1, '9米': 2 }
    expect(lengthRank('12米', sortOrderOf)).toBeLessThan(
      lengthRank('9米', sortOrderOf),
    )
    expect(lengthRank('12米', sortOrderOf)).toBe(1)
  })

  it('主数据里没有的定尺回退按名称抽数字，且排在主数据定尺之后、无定尺之前', () => {
    const sortOrderOf = { '9米': 1, '12米': 2 }
    // 10米 不在主数据里：先排在**主数据定尺之后**（sortOrder 是业务给定的展示顺序），
    // 数字顺序只在同一档（都没有 sortOrder）内部生效。
    expect(lengthRank('10米', sortOrderOf)).toBeGreaterThan(
      lengthRank('12米', sortOrderOf),
    )
    // 但仍按名称里的数字排在另一个未登记定尺之前。
    expect(lengthRank('10米', sortOrderOf)).toBeLessThan(
      lengthRank('11米', sortOrderOf),
    )
    // 无论主数据怎么给，''/'-' 都排在最后。
    expect(lengthRank('', sortOrderOf)).toBeGreaterThan(
      lengthRank('10米', sortOrderOf),
    )
    expect(lengthRank('-', sortOrderOf)).toBeGreaterThan(
      lengthRank('', sortOrderOf),
    )
  })
})

describe('规格行合并：一个规格一行，定尺进格子', () => {
  it('同一规格的 9米/12米 合并成一行、内含两个定尺', () => {
    const grouped = groupSpecRows([
      row(12, '12米'),
      row(12, '9米'),
      row(14, '9米'),
    ])
    expect(grouped).toHaveLength(2)
    expect(grouped[0]).toEqual({
      category: '螺纹钢',
      material: 'HRB400E',
      spec: 12,
      lengths: ['9米', '12米'],
    })
    expect(grouped[1]?.lengths).toEqual(['9米'])
  })

  it('按类别/材质/规格排序，规格是数值序（不是 "10" < "9"）', () => {
    const grouped = groupSpecRows([
      row(12, '9米'),
      row(9, '9米'),
      row(10, '9米'),
    ])
    expect(grouped.map((item) => item.spec)).toEqual([9, 10, 12])
  })

  it('规格行 + 定尺生成完整条目键', () => {
    expect(
      rowKeyOfCell(
        { category: '螺纹钢', material: 'HRB400E', spec: 12, lengths: [] },
        '9米',
      ),
    ).toBe('螺纹钢|HRB400E|12|9米')
  })
})

describe('金额精度', () => {
  it('金额四舍五入到分：整数原样，多余小数只留两位', () => {
    expect(roundPrice(3280)).toBe(3280)
    expect(roundPrice(3350.5)).toBe(3350.5)
    expect(roundPrice(3350.555)).toBe(3350.56)
    expect(roundPrice(3350.004)).toBe(3350)
  })
})

describe('行分组：盘螺一组、螺纹按材质分组、组内规格升序', () => {
  const rows = [
    { category: '直条', material: 'HPB300', spec: 32, length: '9米' },
    { category: '直条', material: 'HRB400E', spec: 12, length: '9米' },
    { category: '直条', material: 'HRB400', spec: 12, length: '9米' },
    { category: '盘螺', material: 'HRB400E', spec: 8, length: '' },
    { category: '盘螺', material: 'HRB400', spec: 12, length: '' },
    { category: '盘螺', material: 'HRB400', spec: 6, length: '' },
    { category: '直条', material: 'HRB400', spec: 14, length: '9米' },
  ]

  it('顺序 = 盘螺 → 直条 HRB400 → 直条 HRB400E → 其它材质；组内按规格数值升序', () => {
    const grouped = groupSpecRows(rows)
    expect(
      grouped.map((item) => `${item.category}/${item.material}/${item.spec}`),
    ).toEqual([
      // 盘螺一组，组内先 HRB400 再 HRB400E，规格按数值
      '盘螺/HRB400/6',
      '盘螺/HRB400/12',
      '盘螺/HRB400E/8',
      // 螺纹（直条）按材质分成两组
      '直条/HRB400/12',
      '直条/HRB400/14',
      '直条/HRB400E/12',
      // 其它材质（HPB300）靠后
      '直条/HPB300/32',
    ])
  })
})

describe('基价加价：只填空格子', () => {
  const rows = groupSpecRows([row(10, '9米'), row(12, '9米'), row(14, '9米')])
  const base = { material: 'HRB400E', spec: 10, length: '9米' }
  const items = [
    { material: 'HRB400E', spec: 10, length: '9米', delta: 0 },
    { material: 'HRB400E', spec: 12, length: '9米', delta: 50 },
    { material: 'HRB400E', spec: 14, length: '9米', delta: -20 },
  ]

  it('按 基价 + 加价 算出其它规格，跳过基价本身', () => {
    expect(
      buildBasePriceFillPlan({
        base,
        basePrice: 3200,
        items,
        specRows: rows,
        isFilled: () => false,
      }),
    ).toEqual([
      { rowKey: '螺纹钢|HRB400E|12|9米', value: 3250 },
      { rowKey: '螺纹钢|HRB400E|14|9米', value: 3180 },
    ])
  })

  it('已有价格不覆盖，没有配加价的规格不填', () => {
    const plan = buildBasePriceFillPlan({
      base,
      basePrice: 3200,
      items,
      specRows: rows,
      isFilled: (key) => key === '螺纹钢|HRB400E|12|9米',
    })
    expect(plan.map((cell) => cell.rowKey)).toEqual(['螺纹钢|HRB400E|14|9米'])
  })

  it('基价为空/非正/缺货时不填，算出来非正也不填；支持 delta=0 且结果舍入消除浮点尾差', () => {
    expect(
      buildBasePriceFillPlan({
        base,
        basePrice: 0,
        items,
        specRows: rows,
        isFilled: () => false,
      }),
    ).toEqual([])
    expect(
      buildBasePriceFillPlan({
        base,
        basePrice: 3200,
        baseOutOfStock: true,
        items,
        specRows: rows,
        isFilled: () => false,
      }),
    ).toEqual([])
    expect(
      buildBasePriceFillPlan({
        base,
        basePrice: 10,
        items: [{ ...items[2], delta: -20 }],
        specRows: rows,
        isFilled: () => false,
      }),
    ).toEqual([])
    expect(
      buildBasePriceFillPlan({
        base,
        basePrice: 3200.1,
        items: [
          { material: 'HRB400E', spec: 12, length: '9米', delta: 0 },
          { material: 'HRB400E', spec: 14, length: '9米', delta: 0.2 },
        ],
        specRows: rows,
        isFilled: () => false,
      }),
    ).toEqual([
      { rowKey: '螺纹钢|HRB400E|12|9米', value: 3200.1 },
      { rowKey: '螺纹钢|HRB400E|14|9米', value: 3200.3 },
    ])
  })
})

describe('品类模板并集与盘螺定尺归一', () => {
  it('保留固定骨架的同时并入商品资料里的额外定尺（6米/10米）与规格，并归一盘螺空定尺', () => {
    expect(templateLengthsOf('直条', ['6米', '9米', '10米'])).toEqual([
      '9米',
      '12米',
      '6米',
      '10米',
    ])
    expect(templateLengthsOf('螺纹钢', ['6米'])).toEqual(['9米', '12米', '6米'])
    expect(templateLengthsOf('盘螺', ['', '-'])).toEqual(['-'])
    expect(templateSpecsOf('直条', [12, 50])).toContain(50)
    expect(templateSpecsOf('螺纹钢', [8])).toContain(8)
    expect(templateSpecsOf('盘螺', [12])).toEqual([6, 8, 10, 12])
  })
})

describe('异常价防误录检测与报价过期判定', () => {
  it('<= 0 返回 non-positive 预警，偏离常规区间返回 range 预警，空值与正常价不误报', () => {
    expect(detectPriceOutlier({ price: 328, peerPrices: [] })).toEqual({
      kind: 'range',
      price: 328,
    })
    expect(detectPriceOutlier({ price: 32800, peerPrices: [] })).toEqual({
      kind: 'range',
      price: 32800,
    })
    expect(detectPriceOutlier({ price: 0, peerPrices: [3200] })).toEqual({
      kind: 'non-positive',
      price: 0,
    })
    expect(detectPriceOutlier({ price: -10, peerPrices: [3200] })).toEqual({
      kind: 'non-positive',
      price: -10,
    })
    expect(detectPriceOutlier({ price: null, peerPrices: [3200] })).toBeNull()
    expect(
      detectPriceOutlier({ price: 3330, peerPrices: [3280, 3300] }),
    ).toBeNull()
  })

  it('高于同行最低价 >10% 返回 high，低于同行中位价 >10% 返回 low', () => {
    expect(
      detectPriceOutlier({ price: 3600, peerPrices: [3200, 3300] }),
    ).toEqual({
      kind: 'high',
      diffPercent: 13,
      referencePrice: 3200,
    })
    expect(
      detectPriceOutlier({ price: 2800, peerPrices: [3200, 3300, 3400] }),
    ).toEqual({
      kind: 'low',
      diffPercent: 15,
      referencePrice: 3300,
    })
  })

  it('最后编辑早于当日零点视为过期，今日与未报价不误报', () => {
    const now = new Date('2026-11-23T14:00:00+08:00')
    expect(isQuoteStale('2026-11-22', now)).toBe(true)
    expect(isQuoteStale('2026-11-22T23:59:00+08:00', now)).toBe(true)
    expect(isQuoteStale('2026-11-23', now)).toBe(false)
    expect(isQuoteStale('2026-11-23T09:30:00+08:00', now)).toBe(false)
    expect(isQuoteStale(null, now)).toBe(false)
  })
})
