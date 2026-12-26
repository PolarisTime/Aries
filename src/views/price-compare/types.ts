import type { TiedSupplier } from '@/api/market/supplier-price-lists'

/** 行情数据源: 日期 -> 时段 -> 品牌 -> "品种|材质" -> 规格 -> 网价 */
export type PriceData = Record<
  string,
  Record<string, Record<string, Record<string, Record<string, number>>>>
>

export type Variety = {
  category: string
  material: string
  spec: number
  length: string
  label: string
}

export type ProjectOption = {
  id: string
  name: string
  abbr: string
  /**
   * 项目资料里配置的允许品牌；空数组或未提供表示项目不限制。
   *
   * <p>比价页的「参与品牌」以此为上限——品牌范围的唯一配置入口是项目资料，
   * 比价页不再维护独立清单。</p>
   */
  allowedBrands?: string[]
}

export type Brand = {
  name: string
  freight: number
  /** 启用品种(类别); 为空表示全部启用。未启用则该品牌在该品种下不显示价格 */
  categories?: string[]
}

/** 项目级配置: 参与品牌(含运费/启用品种) 与 12 米加价 */
export type ProjectConfig = {
  brands: Brand[]
  lengthPremium: number
  /** HRB400 无网价时, 使用 HRB400E 价格兜底(展示前缀 E) */
  hrb400eFallback: boolean
  /** 可选择的商品键(类别|材质|规格|长度); 为空表示全部可选 */
  products?: string[]
  /** 备注信息(项目级文本) */
  remark?: string
  /** 服务端乐观锁版本号(用于 X-Resource-Version) */
  version?: string
  /** 项目取价数据源: MYSTEEL/STEELX; STEELX 时无品牌, 按规格一行一价。 */
  quoteSource?: 'MYSTEEL' | 'STEELX'
}

/** 行类型: 商品行(默认)/隔断行。 */
export type RowType = 'PRODUCT' | 'SEPARATOR'

export type PriceRow = {
  id: string
  /** 缺省视为 PRODUCT, 兼容历史数据与本地新建行。 */
  rowType?: RowType
  category: string
  material: string
  spec: number | null
  length: string
  /** 报单吨位(手动输入) */
  ton?: number
  /** 已开货吨位(表内轻量进度标记，不绑定采购单；缺省或 <=0 表示未开) */
  openedTon?: number
  /** 行级备注 */
  remark?: string
  /**
   * 行级锁定: 只冻结该行的规格与吨位(纯编辑保护, 与采购/销售无关)。隔断行恒为 false。
   *
   * <p>两级锁的第二级 —— 第一级是单据锁 {@link PriceSheet.specQuantityLocked}。</p>
   */
  locked?: boolean
}

export type SheetInput = {
  ton?: number
  spot?: number
  /**
   * 该现货价最后一次修改时间（来自供应商价格表条目）。
   *
   * <p>现货价改为**实时派生**后不再落库，这个时间只用于界面提示
   * 「这个价是供应商什么时候报的」，不参与保存。</p>
   */
  spotUpdatedAt?: string
  /** 现货价来源供应商(主数据) */
  supplierId?: string
  supplierName?: string
  /** 供应商简称（价格表取价时一并带出）；缺省时展示端回退全称。 */
  supplierShortName?: string
  /** 最低价条目的报价状态（NORMAL / BUNDLED / PENDING / NEGOTIABLE）；实时派生，不落库。 */
  spotPriceStatus?: string
  /** 最低价条目的备注（来自供应商价格表）；实时派生，不落库。 */
  spotRemark?: string
  /** 同最低价的全部供应商（按更新新鲜度倒序；len > 1 时界面支持悬停展示）。 */
  tiedSuppliers?: TiedSupplier[]
  /**
   * 现货价的**来源材质**：该格是按替代牌号代取来的（如行材质 HRB400、按 HRB400E 取价）。
   *
   * <p>落库后重新打开单据仍要能显示「E」角标与来源说明，因此必须存进单据数据，
   * 不能只放在会话内的 store 里。未代取的格子不写该字段（区分"精确匹配"与"代取"）。</p>
   */
  spotSourceMaterial?: string | null
}

export type SheetInputs = Record<string, SheetInput>

export type PriceSheet = {
  /** 本地单据 id(与服务端 id 对齐前只有本地含义) */
  id: string
  /**
   * 服务端单据 id。
   * 与 id 分开保存是为了让渲染期能直接派生"当前批次的 serverId"(编辑锁按 serverId 记账),
   * 不必在渲染期读取可变的 serverIdRef —— 那会破坏 React Compiler 的优化前提。
   */
  serverId?: string
  name: string
  status: string
  projectId: string
  projectName: string
  orderDate: string
  refDate: string
  refPeriod: string
  /** 参考网价锁定: 仅锁定参照日期/时段, 网价仍随刷新变化 */
  locked?: boolean
  /** 锁定规格和数量: 商品选择与数量输入只读 */
  specQuantityLocked?: boolean
  /** 规格数量锁定时固化的运费快照（解锁时为 null）；未锁定或历史单据缺省。 */
  lockedFreight?: number | null
  lengthPremium: number
  inputs: SheetInputs
  rows: PriceRow[]
  /** 服务端保存的品牌快照(仅回填配置兜底用) */
  brands?: Brand[]
  remark?: string
  /** 服务端乐观锁版本号(用于 X-Resource-Version) */
  version?: string
  /**
   * 最后保存时间(ISO 8601)。
   * <p>加载时取服务端 updatedAt; 行级写接口只回传版本, 因此写成功后用本地时刻兜底,
   * 保证「仅改单元格」的保存也能刷新保存时间。</p>
   */
  savedAt?: string
}

export type GridRow = {
  key: string
  rowId: string
  row: PriceRow
}
