import type { TFunction } from 'i18next'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { enUS } from '@/locales/en-US'
import { zhCN } from '@/locales/zh-CN'
import { SHEET_COLUMN_WIDTH, SHEET_HIDEABLE_COLUMN } from './core'
import {
  buildSheetColumns,
  buildVarietySelectOptions,
  type ColumnContext,
  FallbackBadge,
} from './sheet-columns'
import type { Brand, PriceRow, PriceSheet, Variety } from './types'

/** 只回显 key 的 t(): 列头文案不是本用例的断言对象。 */
const fakeT = ((key: string) => key) as unknown as TFunction

function makeSheet(overrides: Partial<PriceSheet> = {}): PriceSheet {
  return {
    id: 'sheet-1',
    name: '批次 1',
    status: 'QUOTING',
    projectId: 'project-1',
    projectName: '项目一',
    orderDate: '2026-10-31',
    refDate: '2026-10-31',
    refPeriod: '上午',
    lengthPremium: 30,
    inputs: {},
    rows: [],
    ...overrides,
  }
}

/** 每项宽度取不同值, 断言"列宽来自 ctx.widths"而不是写死。 */
function makeWidths(): Record<keyof typeof SHEET_COLUMN_WIDTH, number> {
  const widths = {} as Record<keyof typeof SHEET_COLUMN_WIDTH, number>
  const keys = Object.keys(
    SHEET_COLUMN_WIDTH,
  ) as (keyof typeof SHEET_COLUMN_WIDTH)[]
  keys.forEach((key, index) => {
    widths[key] = 100 + index
  })
  return widths
}

const brands: Brand[] = [
  { name: '中天', freight: 30 },
  { name: '沙钢', freight: 25 },
]

function makeContext(overrides: Partial<ColumnContext> = {}): ColumnContext {
  return {
    sheet: makeSheet(),
    t: fakeT,
    widths: makeWidths(),
    readOnly: false,
    refDate: '2026-10-31',
    refPeriod: '上午',
    lengthPremium: 30,
    lengthPremiums: {},
    varietyByLabel: new Map(),
    data: null,
    varieties: [],
    brands,
    rows: [],
    getSpot: () => undefined,
    getInput: () => undefined,
    patchRow: () => {},
    moveFocusTon: () => false,
    onReorderBrands: () => {},
    onToggleBrand: () => {},
    contextMenuRowId: null,
    onContextMenuRowChange: () => {},
    moveRow: () => {},
    insertRowAt: () => {},
    deleteRow: () => {},
    selectedIds: [],
    toggleSelect: () => {},
    toggleAll: () => {},
    attachSpotRef: false,
    allowHrb400eFallback: false,
    bestOn: false,
    spotRef: { current: null },
    allowedProducts: [],
    varietyOptionsFlat: [],
    hideRemark: false,
    hiddenBrands: [],
    visibleBrandCount: brands.length,
    ...overrides,
  }
}

/** 只读断言用形状: 列可以是分组列(children)或普通列。 */
type AnyColumn = {
  dataIndex?: unknown
  width?: number
  key?: unknown
  fixed?: unknown
  title?: unknown
  children?: AnyColumn[]
}

function columnsOf(overrides: Partial<ColumnContext> = {}): RenderableColumn[] {
  return buildSheetColumns(
    makeContext(overrides),
  ) as unknown as RenderableColumn[]
}

describe('比价表格列定义(sheet-columns)', () => {
  it('列顺序与列宽由 ctx 驱动: 选择+拖拽/备注/品类/规格/报单吨位/已开货/品牌组（无空白填充列）', () => {
    const ctx = makeContext()
    const columns = columnsOf()

    // 勾选与拖拽手柄共用一列(40), 固定在左侧并归属左侧行头区
    expect(columns[0]).toMatchObject({
      width: 40,
      fixed: 'left',
      className: 'price-compare-select-column price-compare-meta-col',
    })
    // 备注列宽度来自宽度表
    expect(columns[1]).toMatchObject({
      dataIndex: 'remark',
      width: ctx.widths.remark,
      className: 'price-compare-meta-col',
    })
    expect(columns[2]).toMatchObject({
      dataIndex: 'category',
      width: ctx.widths.category,
      className: 'price-compare-meta-col',
    })
    expect(columns[3]).toMatchObject({
      dataIndex: 'base',
      width: ctx.widths.spec,
      className: 'price-compare-meta-col',
    })
    // 报单吨位列紧随规格列
    expect(columns[4]).toMatchObject({
      key: 'ton',
      width: ctx.widths.ton,
      className: 'price-compare-meta-col',
    })
    // 已开货列紧邻报单吨位右侧，作为左侧固定信息区末列带加浓分隔线类名
    expect(columns[5]).toMatchObject({
      key: 'opened',
      width: ctx.widths.opened,
      fixed: 'left',
      className:
        'price-compare-meta-col price-compare-opened-col price-compare-section-end',
    })
    // 品牌组: 每个品牌一组 4 个子列(网价/现货/差价/简称), 宽度同样取宽度表
    const brandGroups = columns.filter((column) => column.children)
    expect(brandGroups).toHaveLength(brands.length)
    expect(brandGroups[0].children?.map((column) => column.width)).toEqual([
      ctx.widths.net,
      ctx.widths.spot,
      ctx.widths.diff,
      ctx.widths.supplier,
    ])
    expect(brandGroups[0].children?.[3]).toMatchObject({
      className: 'price-compare-brand-end',
    })
    // 表格卡片紧贴列宽收束，不再挂末尾 __filler__ 空白列
    expect(columns.some((column) => column.key === '__filler__')).toBe(false)
  })

  it('前置固定区含 6 列（选择+拖拽/备注/品类/规格/报单吨位/已开货）+ 品牌组', () => {
    const columns = columnsOf()
    const tonWidth = makeContext().widths.ton
    const openedWidth = makeContext().widths.opened
    expect(columns.filter((column) => column.width === tonWidth)).toHaveLength(
      1,
    )
    expect(
      columns.filter((column) => column.width === openedWidth),
    ).toHaveLength(1)
    // 6 个前置列(选择+拖拽/备注/品类/规格/吨位/已开货) + 品牌组（无空白填充列）
    expect(columns).toHaveLength(6 + brands.length)
  })

  it('隐藏备注列只移除备注列, 其余列顺序不变', () => {
    const shown = columnsOf({ hideRemark: false })
    const hidden = columnsOf({ hideRemark: true })

    expect(hidden).toHaveLength(shown.length - 1)
    expect(hidden.some((column) => column.dataIndex === 'remark')).toBe(false)
    // 去掉备注列后, 品类/规格列前移一位, 相对顺序不变
    expect(hidden[1]).toMatchObject({ dataIndex: 'category' })
    expect(hidden[2]).toMatchObject({ dataIndex: 'base' })
  })

  it('隐藏品牌不再生成该品牌列组, 可见品牌保持原顺序', () => {
    const withHidden = columnsOf({ hiddenBrands: ['沙钢'] })
    const brandGroups = withHidden.filter((column) => column.children)
    expect(brandGroups).toHaveLength(brands.length - 1)

    const visibleOnly = columnsOf({ hiddenBrands: [] }).filter(
      (column) => column.children,
    )
    expect(visibleOnly).toHaveLength(brands.length)
  })

  it('隐藏已开货列只移除已开货列, 并将左侧固定区分隔竖线转移到报单吨位列', () => {
    const shown = columnsOf({ hideOpened: false })
    const hidden = columnsOf({ hideOpened: true })

    expect(hidden).toHaveLength(shown.length - 1)
    expect(hidden.some((column) => column.key === 'opened')).toBe(false)
    const tonCol = hidden.find((column) => column.key === 'ton')
    expect(tonCol).toMatchObject({
      key: 'ton',
      className: 'price-compare-meta-col price-compare-section-end',
    })
  })

  it('可显隐列的 key 与偏好登记表同源', () => {
    // 备注列与已开货列 key 来自 SHEET_HIDEABLE_COLUMN（列设置弹层读写同一 key）
    const columns = columnsOf()
    const remark = columns.find((column) => column.dataIndex === 'remark')
    const opened = columns.find((column) => column.key === 'opened')
    expect(remark).toBeDefined()
    expect(opened).toBeDefined()
    expect(SHEET_HIDEABLE_COLUMN.remark).toBe('remark')
    expect(SHEET_HIDEABLE_COLUMN.opened).toBe('opened')
    // 采购订单派生的已开/未开两列 key 已移除
    expect(SHEET_HIDEABLE_COLUMN).not.toHaveProperty('issuedTon')
    expect(SHEET_HIDEABLE_COLUMN).not.toHaveProperty('unopenedTon')
  })
})

describe('FallbackBadge(列内角标唯一出口)', () => {
  it('带 label: role=img + aria-label + title, 读屏可区分来源', () => {
    const html = renderToStaticMarkup(<FallbackBadge label="按 HRB400E 代取" />)
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="按 HRB400E 代取"')
    expect(html).toContain('title="按 HRB400E 代取"')
    expect(html).toContain('>E</span>')
  })

  it('不带 label(表头图例): 装饰性 chip, aria-hidden', () => {
    const html = renderToStaticMarkup(<FallbackBadge />)
    expect(html).toContain('aria-hidden="true"')
    expect(html).not.toContain('role="img"')
  })
})

type RenderableColumn = AnyColumn & {
  render?: (
    value: unknown,
    row: { key: string; rowId: string; row: PriceRow },
  ) => React.ReactNode
}

/** 取某个品牌组的子列(网价/现货/差价/简称)。 */
function brandChildColumns(
  overrides: Partial<ColumnContext> = {},
  brandIndex = 0,
): RenderableColumn[] {
  const groups = columnsOf(overrides).filter((column) => column.children)
  return groups[brandIndex]?.children ?? []
}

function cellHtml(
  column: RenderableColumn,
  rowOverrides: Partial<PriceRow> = {},
): string {
  const row: PriceRow = {
    id: 'r1',
    rowType: 'PRODUCT',
    category: '螺纹钢',
    material: 'HRB400E',
    spec: 12,
    length: '9米',
    ...rowOverrides,
  }
  return renderToStaticMarkup(
    <div>
      {column.render?.(undefined, { key: row.id, rowId: row.id, row })}
    </div>,
  )
}

/**
 * 报单比价页「禁止手动改价」的渲染级契约。
 *
 * <p>现货价与供应商的格子必须是**只读文本**：去掉 input/Select 后，用户没有任何入口
 * 手工改价（唯一来源是「从供应商价格表导入」）。这里从列定义的 render 出口断言，
 * 避免只改注释、忘了删控件。</p>
 */
describe('比价表格现货/供应商列只读', () => {
  const spotCell = (overrides: Partial<ColumnContext> = {}) =>
    cellHtml(brandChildColumns(overrides)[1])

  it('现货格渲染只读文本, 不渲染任何输入控件', () => {
    const html = spotCell({
      getSpot: (brandName, rowId) =>
        brandName === '中天' && rowId === 'r1' ? 3280 : undefined,
    })
    expect(html).toContain('data-spot="中天:r1"')
    expect(html).toContain('3280')
    // 没有 input 就没有手工改价入口
    expect(html).not.toContain('<input')
    expect(html).not.toContain('ant-input')
  })

  it('空格子保持空白（不再用「—」占位），仍是可定位的只读节点', () => {
    const html = spotCell()
    expect(html).toContain('data-spot="中天:r1"')
    expect(html).not.toContain('—')
    expect(html).not.toContain('<input')
  })

  it('有代取来源时渲染 E 角标(来源仍来自落库字段)', () => {
    const html = spotCell({
      getSpot: () => 3280,
      getInput: (brandName, rowId) =>
        brandName === '中天' && rowId === 'r1'
          ? { spot: 3280, spotSourceMaterial: 'HRB400E' }
          : undefined,
    })
    expect(html).toContain('price-compare-fallback-badge')
    expect(html).toContain('role="img"')
    expect(html).not.toContain('<input')
  })

  it('供应商列渲染只读文本(简称；无值保持空白), 不渲染下拉', () => {
    const withSupplier = cellHtml(
      brandChildColumns({
        getInput: (brandName, rowId) =>
          brandName === '中天' && rowId === 'r1'
            ? { supplierId: 's1', supplierName: '沙钢' }
            : undefined,
      })[3],
    )
    expect(withSupplier).toContain('沙钢')
    expect(withSupplier).not.toContain('ant-select')

    const empty = cellHtml(brandChildColumns()[3])
    expect(empty).not.toContain('—')
    expect(empty).not.toContain('ant-select')
  })

  it('「简称」列头退回纯文本: 不再挂「一键填入供应商」按钮', () => {
    const supplierColumn = brandChildColumns()[3]
    // 列头是 t() 返回的纯文案；旧实现是 <SupplierFillHeader> 元素（带表头填入按钮）
    expect(typeof supplierColumn.title).toBe('string')
    expect(supplierColumn.title).toBe(
      'priceCompare.sheet.columns.supplierShort',
    )
  })
})

/*
 * 用户实测（2026-11-16）：多条「直条」行的「材质 / 规格 / 长度」显示空白，
 * 但读屏标签仍念得出「直条 HRB400 12 9米」。
 *
 * 根因：`filterVarieties` 按品牌启用类别 / 项目白名单裁剪选项，落在裁剪之外的历史行
 * 不在 options 里 → antd Select 的 label 渲染成空。
 */
describe('比价表格规格列：已保存值必须有 label', () => {
  /** 表里那一行（ctx.rows 决定选项补齐，cellHtml 决定渲染的那一格，两边必须是同一行）。 */
  const storedRow: PriceRow = {
    id: 'r1',
    rowType: 'PRODUCT',
    category: '直条',
    material: 'HRB400',
    spec: 12,
    length: '9米',
  }

  const varietyColumn = () =>
    columnsOf({ varieties: [], rows: [storedRow] }).find(
      (column) =>
        (column as { title?: unknown }).title ===
        'priceCompare.sheet.columns.variety',
    )

  it('已保存规格不在可选商品里时仍显示文字，不是空白', () => {
    const column = varietyColumn()
    expect(column?.render).toBeTypeOf('function')
    const html = cellHtml(column as RenderableColumn, {
      category: '直条',
      material: 'HRB400',
      spec: 12,
      length: '9米',
    })
    // label 既进正文也进 title（labelRender 的 title 兜住省略号）：没有 label 时两者都是空的
    expect(html).toContain('HRB400 12 9米')
    expect(html).toContain('title="HRB400 12 9米"')
  })

  /*
   * S15 的真实前置（项目 339483372885635072，库内实测）：
   * - 白名单：盘螺 HRB400 6/8/10 + 螺纹钢 HRB400E；
   * - 该批次已保存行：直条 HRB400 12/14/16/20/25/28（`直条` 与白名单 `螺纹钢` 不是同一 key）。
   * 所以 3 个盘螺 HRB400 必须仍可选，只有 6 个直条 HRB400 才是范围外补项。
   */
  const allowedProducts = [
    '盘螺|HRB400|6|-',
    '盘螺|HRB400|8|-',
    '盘螺|HRB400|10|-',
    '螺纹钢|HRB400E|12|9米',
  ]
  const allowedVarieties: Variety[] = [
    { category: '盘螺', material: 'HRB400', spec: 6, length: '-', label: '' },
    { category: '盘螺', material: 'HRB400', spec: 8, length: '-', label: '' },
    {
      category: '盘螺',
      material: 'HRB400',
      spec: 10,
      length: '-',
      label: '',
    },
    {
      category: '螺纹钢',
      material: 'HRB400E',
      spec: 12,
      length: '9米',
      label: '',
    },
  ]
  const storedStraightRows = [12, 14, 16, 20, 25, 28].map((spec, index) => ({
    ...storedRow,
    id: `r${index + 1}`,
    spec,
  }))

  it('白名单内的盘螺 HRB400 仍可选；6 个范围外直条 HRB400 disabled 且带 i18n 提示', () => {
    const options = buildVarietySelectOptions({
      varieties: allowedVarieties,
      brands,
      allowedProducts,
      rows: storedStraightRows,
      t: fakeT,
    })
    const flat = options.flatMap((group) => group.options)
    const hrb400 = flat.filter((option) => option.label.startsWith('HRB400 '))
    const selectable = hrb400.filter((option) => !option.disabled)
    const outOfScope = hrb400.filter((option) => option.disabled === true)

    // 3 个白名单内的盘螺 HRB400：仍可选（display 不含长度）
    expect(selectable.map((option) => option.label)).toEqual([
      'HRB400 6',
      'HRB400 8',
      'HRB400 10',
    ])
    // 6 个范围外直条 HRB400：disabled 是唯一判定出口，且带 i18n 提示文案
    expect(outOfScope).toHaveLength(6)
    expect(outOfScope.every((option) => option.disabled === true)).toBe(true)
    expect(
      outOfScope.every((option) =>
        option.title?.includes('priceCompare.sheet.varietyOutOfScope'),
      ),
    ).toBe(true)
    // 白名单内的 HRB400E 不受影响
    const allowedHrb400e = flat.find(
      (option) => option.label === 'HRB400E 12 9米',
    )
    expect(allowedHrb400e?.disabled).toBeUndefined()
  })

  /** 取 S15 真实上下文下的规格列。 */
  const s15VarietyColumn = () =>
    columnsOf({
      varieties: allowedVarieties,
      allowedProducts,
      rows: storedStraightRows,
    }).find(
      (column) =>
        (column as { title?: unknown }).title ===
        'priceCompare.sheet.columns.variety',
    )

  it('范围外规格在单元格本身有可见标记 + title/aria-label（不打开下拉也能看出需修正）', () => {
    const column = s15VarietyColumn()
    expect(column?.render).toBeTypeOf('function')
    const html = cellHtml(column as RenderableColumn, {
      category: '直条',
      material: 'HRB400',
      spec: 12,
      length: '9米',
    })

    // 可见标记：不打开下拉也能看到
    expect(html).toContain('⚠')
    // 可访问提示：Select aria-label 与外层 title 共用同一 i18n key（fakeT 原样返回 key）
    expect(html).toContain('priceCompare.sheet.varietyOutOfScope')
    expect(html).toContain(
      'aria-label="priceCompare.sheet.a11y.cell · priceCompare.sheet.varietyOutOfScope"',
    )
    // 回显文字仍在（S12 不回退）
    expect(html).toContain('HRB400 12 9米')
  })

  it('白名单内的盘螺 HRB400 单元格不显示范围外标记', () => {
    const column = s15VarietyColumn()
    const html = cellHtml(column as RenderableColumn, {
      category: '盘螺',
      material: 'HRB400',
      spec: 6,
      length: '-',
    })

    expect(html).not.toContain('⚠')
    expect(html).not.toContain('priceCompare.sheet.varietyOutOfScope')
  })
})

describe('范围外规格文案 key 迁移', () => {
  it('已迁到 priceCompare.sheet，supplierPrice 下不再保留旧 key', () => {
    expect(zhCN.priceCompare.sheet.varietyOutOfScope).toBe('不在项目可选范围')
    expect(enUS.priceCompare.sheet.varietyOutOfScope).toBe(
      'Not selectable for this project',
    )
    expect('varietyOutOfScope' in zhCN.priceCompare.supplierPrice).toBe(false)
    expect('varietyOutOfScope' in enUS.priceCompare.supplierPrice).toBe(false)
  })
})

describe('品牌不经营该类别的斜纹占位格', () => {
  it('品牌未启用当前行类别时，网价/现货/差价/简称 4 格均渲染斜纹占位与可读提示', () => {
    const childCols = brandChildColumns({
      brands: [{ name: '中天', freight: 30, categories: ['盘螺'] }],
    })
    const htmls = childCols.map((column) =>
      cellHtml(column, { category: '螺纹钢' }),
    )
    for (const html of htmls) {
      expect(html).toContain('price-compare-cell-na')
      expect(html).toContain('—')
      expect(html).toContain(
        'aria-label="priceCompare.sheet.brandCategoryNotEnabled"',
      )
      expect(html).toContain(
        'title="priceCompare.sheet.brandCategoryNotEnabled"',
      )
    }
    expect(htmls[1]).toContain('data-spot="中天:r1"')
    expect(zhCN.priceCompare.sheet.brandCategoryNotEnabled).toBe(
      '该品牌不经营此类别',
    )
    expect(enUS.priceCompare.sheet.brandCategoryNotEnabled).toBe(
      'Category not offered by this brand',
    )
  })
})

describe('品牌列头运费、差价算式 Tooltip 与隐藏品牌排除', () => {
  it('配置正运费时列头显示克制运费角标且保持 .price-compare-brand-name 文本纯粹；运费为 0 时不渲染角标', () => {
    const groups = columnsOf({
      brands: [
        { name: '中天', freight: 30 },
        { name: '沙钢', freight: 0 },
      ],
    }).filter((column) => column.children)
    const zhongtianHtml = renderToStaticMarkup(
      <div>{groups[0]?.title as React.ReactNode}</div>,
    )
    const shagangHtml = renderToStaticMarkup(
      <div>{groups[1]?.title as React.ReactNode}</div>,
    )
    expect(zhongtianHtml).toContain('price-compare-brand-freight')
    expect(zhongtianHtml).toContain('priceCompare.sheet.brandFreightTag')
    expect(zhongtianHtml).toContain('>中天</span>')
    expect(shagangHtml).not.toContain('price-compare-brand-freight')
  })

  it('差价格 Tooltip 使用完整算式文案 key（含网价、现货、运费与差价）', () => {
    const recordedCalls: Array<{
      key: string
      params?: Record<string, unknown>
    }> = []
    const recordingT = ((key: string, params?: Record<string, unknown>) => {
      recordedCalls.push({ key, params })
      return key
    }) as unknown as TFunction
    const childCols = brandChildColumns({
      t: recordingT,
      brands: [{ name: '中天', freight: 30 }],
      data: {
        '2026-10-31': {
          上午: {
            中天: { '螺纹钢|HRB400E': { '12': 3400 } },
          },
        },
      },
      getSpot: () => 3320,
    })
    const html = cellHtml(childCols[2])
    expect(html).toContain('+50')
    const formulaCall = recordedCalls.find(
      (call) => call.key === 'priceCompare.sheet.diffFormulaTooltip',
    )
    expect(formulaCall?.params).toMatchObject({
      net: 3400,
      spot: 3320,
      freight: 30,
      diff: '+50',
      summary: 'priceCompare.sheet.spotBetter',
    })
  })

  it('bestOf 排除隐藏品牌：隐藏最高差价品牌后，次优可见品牌标为 is-best 而不被淡出', () => {
    const data = {
      '2026-10-31': {
        上午: {
          中天: { '螺纹钢|HRB400E': { '12': 3500 } },
          沙钢: { '螺纹钢|HRB400E': { '12': 3400 } },
          永钢: { '螺纹钢|HRB400E': { '12': 3360 } },
        },
      },
    }
    const groups = columnsOf({
      brands: [
        { name: '中天', freight: 0 },
        { name: '沙钢', freight: 0 },
        { name: '永钢', freight: 0 },
      ],
      hiddenBrands: ['中天'],
      bestOn: true,
      data,
      getSpot: () => 3300,
    }).filter((column) => column.children)
    // 中天（+200）已隐藏；可见的沙钢（+100）应成为最优，永钢（+60）淡出
    expect(groups).toHaveLength(2)
    const shagangDiffHtml = cellHtml(groups[0].children![2])
    const yonggangDiffHtml = cellHtml(groups[1].children![2])
    expect(shagangDiffHtml).toContain('is-best')
    expect(shagangDiffHtml).not.toContain('price-compare-dim')
    expect(yonggangDiffHtml).not.toContain('is-best')
    expect(yonggangDiffHtml).toContain('price-compare-dim')
  })

  it('User Rule 3：现货格显示条件态角标（搭/待/议），同最低价多家供应商在简称格展示 +N', () => {
    const tiedSuppliers = [
      {
        supplierId: '1',
        supplierName: '杭州物产有限公司',
        shortName: '物产',
        priceListId: '101',
        updatedAt: '2026-10-31T10:00:00',
        priceStatus: 'BUNDLED',
        remark: '需搭配盘螺',
      },
      {
        supplierId: '2',
        supplierName: '浙江建发有限公司',
        shortName: '建发',
        priceListId: '102',
        updatedAt: '2026-10-31T09:00:00',
        priceStatus: 'NORMAL',
        remark: null,
      },
      {
        supplierId: '3',
        supplierName: '上海宝钢贸易',
        shortName: '宝贸',
        priceListId: '103',
        updatedAt: '2026-10-31T08:00:00',
        priceStatus: 'NORMAL',
        remark: null,
      },
    ]
    const childCols = brandChildColumns({
      brands: [{ name: '中天', freight: 0 }],
      getSpot: () => 3320,
      getInput: () => ({
        spot: 3320,
        supplierId: '1',
        supplierName: '杭州物产有限公司',
        supplierShortName: '物产',
        spotPriceStatus: 'BUNDLED',
        spotRemark: '需搭配盘螺',
        tiedSuppliers,
      }),
    })
    const spotHtml = cellHtml(childCols[1])
    const supplierHtml = cellHtml(childCols[3])
    expect(spotHtml).toContain('price-compare-spot-status-badge is-bundled')
    expect(spotHtml).toContain('priceCompare.sheet.priceStatus.bundledShort')
    expect(supplierHtml).toContain('物产')
    expect(supplierHtml).toContain('price-compare-tied-badge')
    expect(supplierHtml).toContain('+2')
  })

  it('User Rule 4：规格数量锁定时表头运费与差价按冻结快照计算，并展示锁定/偏离标识', () => {
    const groups = columnsOf({
      sheet: {
        id: 's1',
        name: '批次 1',
        status: 'QUOTING',
        projectId: 'p1',
        projectName: '项目',
        orderDate: '2026-10-31',
        refDate: '2026-10-31',
        refPeriod: '上午',
        lengthPremium: 30,
        specQuantityLocked: true,
        lockedFreight: 20,
        brands: [{ name: '中天', freight: 20 }],
        inputs: {},
        rows: [],
      },
      // 项目配置里当前实时运费已改为 50，但已锁定批次必须继续按冻结值 20 算差价
      brands: [{ name: '中天', freight: 50 }],
      data: {
        '2026-10-31': {
          上午: {
            中天: { '螺纹钢|HRB400E': { '12': 3400 } },
          },
        },
      },
      getSpot: () => 3300,
    }).filter((column) => column.children)
    const headerHtml = renderToStaticMarkup(
      <div>{groups[0]?.title as React.ReactNode}</div>,
    )
    expect(headerHtml).toContain(
      'price-compare-brand-freight is-locked is-diverged',
    )
    expect(headerHtml).toContain('price-compare-brand-freight-lock')
    const diffHtml = cellHtml(groups[0].children![2])
    // 3400 - 3300 - 20 = +80（若误用项目实时运费 50 会算出 +50）
    expect(diffHtml).toContain('+80')
  })
})
