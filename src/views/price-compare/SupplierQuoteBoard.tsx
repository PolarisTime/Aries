import {
  PayCircleFilled,
  QuestionCircleOutlined,
  RedoOutlined,
  UndoOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MenuProps } from 'antd'
import {
  Button,
  Empty,
  Flex,
  Input,
  Modal,
  Popover,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import {
  Fragment,
  type ChangeEvent as ReactChangeEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { readRequestError } from '@/api/core/request-errors'
import {
  basePriceRulesQueryKey,
  fetchSupplierBasePriceRules,
  type SupplierBasePriceRules,
} from '@/api/market/supplier-base-price-rules'
import {
  addSupplierPriceColumn,
  fetchQuotedSuppliers,
  fetchSpecRows,
  fetchSupplierPriceGrid,
  normalizeSupplierPriceLength,
  type SupplierPriceCellInput,
  type SupplierPriceColumn,
  type SupplierPriceGrid,
  saveSupplierPriceColumnItems,
} from '@/api/market/supplier-price-lists'
import { fetchSupplierBrandSpecs } from '@/api/master/supplier-brand-specs'
import {
  fetchSupplierOptions,
  type SupplierOption,
} from '@/api/master/supplier-options'
import { ContextMenu } from '@/components/ContextMenu'
import { EmptyState } from '@/components/EmptyState'
import {
  PriceCompareSaveStatus,
  type PriceCompareSaveStatusValue,
} from '@/components/PriceCompareSaveStatus'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STALE_MASTER_OPTIONS, STALE_STATIC } from '@/constants/query-policies'
import {
  hasShortcutModifier,
  isEditableShortcutTarget,
  useGlobalShortcut,
} from '@/hooks/useGlobalShortcut'
import { useHasPermission } from '@/hooks/usePermission'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import { useEditorSession } from '@/layouts/editor-session/EditorSessionGuard'
import { useUiSettingsStore } from '@/stores/uiSettingsStore'
import { message, notification } from '@/utils/antd-app'
import type {
  SmartSelectOptionEntry,
  SmartSelectOptionGroup,
} from '@/utils/smart-select-sort'
import { CollabStatusBar } from './collab/CollabStatusBar'
import { isCollabFeatureEnabled } from './collab/collab-config'
import {
  type CollabCellPatch,
  type CollabCellValue,
  collabCellKeyOf,
  collabCellKeyOfRowKey,
  collabRowKeyOfCellKey,
} from './collab/collab-doc'
import type { CollabPeer } from './collab/collab-presence'
import { CollabCellCursors } from './collab/RemoteCursors'
import {
  type CollabBatchCellWrite,
  type CollabCellsChangedEvent,
  type CollabTarget,
  useSupplierPriceCollab,
} from './collab/useSupplierPriceCollab'
import {
  canonicalCategory,
  LOWEST_QUOTES_QUERY_KEY,
  SHEET_WIDTH_BASE_FONT_SIZE,
  scaleSheetColumnWidth,
} from './core'
import { SupplierBasePriceRuleModal } from './SupplierBasePriceRuleModal'
import {
  type BrandDraft,
  buildBrandCatalog,
  buildColumnSavePlan,
  type CategoryCatalog,
  type CellDraftPatch,
  catalogCategoryOf,
  catalogHas,
  draftCount,
  draftEntryEquals,
  draftPrice,
  draftPriceStatus,
  isPriceOutOfStock,
  mergeSpecRows,
  normalizePriceStatus,
  PRICE_STATUS_NORMAL,
  PRICE_STATUS_OUT_OF_STOCK,
  type QuoteRow,
  quoteRowFromKey,
  quoteRowKey,
  type ServerCell,
  serverCellsOf,
  setDraftCell,
  sortSuppliersByQuoted,
} from './supplier-price-list-model'
import {
  applyEditHistoryToDrafts,
  EMPTY_EDIT_HISTORY,
  popRedoEntry,
  popUndoEntry,
  pruneEditHistoryForCollab,
  pushEditHistory,
  type QuoteCellEdit,
  type QuoteEditHistory,
  type QuoteHistoryEntry,
} from './supplier-quote-edits'
import {
  evaluatePriceFormula,
  type FormulaFailureReason,
  isPlainPriceText,
} from './supplier-quote-formula'
import {
  buildBasePriceFillPlan,
  detectPriceOutlier,
  type SpecRow as GridSpecRow,
  groupSpecRows,
  isQuoteStale,
  matchesBaseRuleRef,
  materialRankOf,
  type PriceOutlierWarning,
  parseClipboardGrid,
  roundPrice,
  templateLengthsOf,
  templateSpecsOf,
} from './supplier-quote-grid'
import {
  boundsContain,
  buildFillPlan,
  type CellPoint,
  extendSelection,
  type GridAddress,
  type GridCellValue,
  type GridLookup,
  type GridSelection,
  listSelectionCells,
  nextCell,
  remapSelectionBySpecs,
  type SelectionBounds,
  selectionBounds,
  selectSingle,
  stepSelectionFocus,
} from './supplier-quote-selection'
import {
  gridQueryKey,
  readDrafts,
  readMaterialTabs,
  readOnlyQuotedPref,
  readSupplierTabs,
  writeDrafts,
  writeMaterialTabs,
  writeOnlyQuotedPref,
  writeSupplierTabs,
} from './supplier-quote-view-prefs'
import './excel-workbench.css'
import './supplier-price.css'

/** 一列的保存状态：安静地告诉用户「存了没」，不需要点保存按钮。 */
type SaveState = 'idle' | 'saving' | 'saved' | 'error'

/** 单品牌保存结果：切换/关闭供应商前据此决定放行、提示还是弹三选一。 */
type BrandSaveOutcome = 'saved' | 'skipped' | 'failed'

/** 顶部供应商单选下拉项（保留纯文本 label 供拼音检索，hasPrice 驱动图标与优先排序）。 */
type SupplierSelectOption = {
  value: string
  label: string
  hasPrice: boolean
}

const EMPTY_SUPPLIERS: readonly SupplierOption[] = []

/** 自动保存的防抖时长：打字停顿这么久就落库。 */
const AUTOSAVE_DELAY_MS = 800

/** 按「供应商 + 品牌」隔离在途保存键，防止切换供应商后旧请求清理或阻塞新供应商同名品牌。 */
const saveKeyOf = (sid: string | undefined, brandName: string) =>
  `${sid ?? ''}\u0000${brandName}`

/** 顶部供应商单选下拉框 DOM id（与可见 label 的 htmlFor 关联）。 */
const SUPPLIER_SELECT_ID = 'supplier-quote-supplier-select'

/** 顶部「只看已报/缺货」开关 DOM id（与可见 label 的 htmlFor 关联）。 */
const ONLY_QUOTED_SWITCH_ID = 'supplier-quote-only-quoted-switch'

/** 批量调价弹窗快捷调幅步进（高频改价一键填入）。 */
const BATCH_ADJUST_QUICK_STEPS = ['-20', '-10', '+10', '+20'] as const

/** 单格写入载荷：支持只改价、只改缺货状态或同时改价并恢复状态。 */
type CellMutation = {
  brandName: string
  rowKey: string
  /** 新的价格；undefined 表示保留当前价格不变（只改状态）。 */
  price?: number | null
  /** 新的价格状态；undefined 表示保留当前状态不变（如批量调价）。 */
  priceStatus?: string
}

/**
 * 保存失败后的重试退避（毫秒）：只在网络错误 / 5xx 时使用。
 *
 * <p>依次 2s → 4s → 8s → 16s → 30s，最多 5 次；4xx（409/412/422）是用户可修复的错误，
 * 自动重试没有意义（S6：负价会让整列保存永久失败，旧实现每 800ms 重发一次，10 秒 12 次）。</p>
 */
const SAVE_RETRY_DELAYS_MS = [2000, 4000, 8000, 16000, 30000] as const

/**
 * 列宽（px）。
 *
 * <p>按「Excel 报价单」的密度定：材质/规格/类别三列只放短文本，能窄就窄；
 * 品牌价格列 96 ≈ 6 位数金额 + 内边距。整表在 1280 宽下能容下 6~8 个品牌列而不横向滚动。</p>
 */
const ROW_HEAD_WIDTHS = {
  material: 88,
  /** 规格列同时承载材质名（HRB400E），52px 放不下，按 6 个字符留宽。 */
  spec: 72,
  category: 56,
} as const
/*
 * 价格列宽 = 刚好装下 4 位数字。
 * 14px 字宽约 7px/位 → 4 位 ≈ 28px，加输入框左右内边距（0.25em×2）与单元格内边距（0.3em×2）
 * 约 16px，再留一点余量：64px。**不要给得更宽**：价格列一宽，整表就被拉得很散，
 * 一屏看不下几列；四位数（几万块一吨）已经覆盖实际报价。
 */
const BRAND_COLUMN_WIDTH = 64
/* 单定尺（盘螺）时品牌表头直接坐在价格列上，64px 放不下「武钢汉钢」+ ⋯，列宽单独放宽。 */
const BRAND_FLAT_COLUMN_WIDTH = 96

/**
 * 列宽随个人设置字号等比换算（与报单比价 `useSheetColumnWidths` 同一口径）。
 *
 * <p>上面几条宽度都是按 **14px 基准字号**量出来的设计值（"64px 刚好装下 4 位数字"）。字号调到
 * 16/18 后数字变宽，列宽不跟就会把第 4 位裁掉，所以列宽一律由字号换算，而不是各处写死。</p>
 */
export function supplierBoardWidths(fontSize: number) {
  return {
    rowHead: {
      material: scaleSheetColumnWidth(ROW_HEAD_WIDTHS.material, fontSize),
      spec: scaleSheetColumnWidth(ROW_HEAD_WIDTHS.spec, fontSize),
      category: scaleSheetColumnWidth(ROW_HEAD_WIDTHS.category, fontSize),
    },
    brand: scaleSheetColumnWidth(BRAND_COLUMN_WIDTH, fontSize),
    brandFlat: scaleSheetColumnWidth(BRAND_FLAT_COLUMN_WIDTH, fontSize),
  }
}

/** 订阅个人设置字号 → 现算列宽（字号是唯一真源，保存设置的同一帧就重算）。 */
function useSupplierBoardWidths() {
  const fontSize = useUiSettingsStore(
    (state) => state.settings?.fontSize ?? SHEET_WIDTH_BASE_FONT_SIZE,
  )
  return useMemo(() => supplierBoardWidths(fontSize), [fontSize])
}

/*
 * 通知卡片的固定 key：同一类提示只保留一张。重复失败时 key 相同 → antd 原地刷新卡片，
 * 不会一失败就叠出一串；失败消除后调用 `notification.destroy(key)` 主动收起。
 */
const SAVE_FAILED_NOTIFICATION_KEY = 'supplier-price-save-failed'
const DRAFTS_RESTORED_NOTIFICATION_KEY = 'supplier-price-drafts-restored'
const SPECS_FAILED_NOTIFICATION_KEY = 'supplier-price-specs-failed'

/** 定尺排序：9米 → 12米 → 其它 → 不分定尺(-)，与报价单习惯一致。 */
const sortLengths = (left: string, right: string) => {
  if (left === right) return 0
  if (left === '-') return 1
  if (right === '-') return -1
  const leftMeters = Number.parseInt(left, 10)
  const rightMeters = Number.parseInt(right, 10)
  if (Number.isFinite(leftMeters) && Number.isFinite(rightMeters)) {
    return leftMeters - rightMeters
  }
  return left.localeCompare(right)
}

/**
 * 该类别下的列顺序：品牌 → 材质 → 定尺。
 *
 * <p>定尺取**品类模板**（直条固定 9米/12米，盘螺单列）：品牌在商品资料里没有某个定尺时，
 * 列仍然保留，只是整列不可填（渲染层用 `catalogHas` 判断并画斜纹）。
 * 这样同一材质下所有供应商的表结构一致，可以直接横向对比。</p>
 */
const cellColumnsOf = (
  category: CategoryCatalog | undefined,
  brandNames: readonly string[],
): CellColumn[] => {
  if (!category) return []
  const columns: CellColumn[] = []
  for (const brandName of brandNames) {
    const brandCatalog = category.byBrand.get(brandName)
    if (!brandCatalog) continue
    const materials = [...brandCatalog.materials.entries()].sort(
      ([left], [right]) =>
        materialRankOf(left) - materialRankOf(right) ||
        left.localeCompare(right, 'zh-Hans-CN'),
    )
    for (const [material, lengths] of materials) {
      const orderedLengths = templateLengthsOf(category.category, [
        ...lengths.keys(),
      ]).sort(sortLengths)
      for (const length of orderedLengths) {
        columns.push({
          category: category.category,
          brandName,
          material,
          length,
        })
      }
    }
  }
  return columns
}

/** 类别显示顺序：直条/螺纹钢在前、盘螺在后，其余按字典序接在后面（按规范类别比对）。 */
const PREFERRED_CANONICAL_CATEGORY_ORDER = ['螺纹钢', '盘螺']

/**
 * 空的远端光标列表（模块级常量）。
 *
 * <p>协作未开启或这一格没人停留时复用它，避免每次渲染都造一个新数组 ——
 * `SheetCell` 是逐格渲染的热点路径。</p>
 */
const EMPTY_COLLAB_PEERS: readonly CollabPeer[] = []

/** Shift+方向键 → 选区焦点端的位移（行 / 列下标）。 */
const SHIFT_ARROW_DELTAS: Readonly<Record<string, CellPoint>> = {
  ArrowUp: { row: -1, col: 0 },
  ArrowDown: { row: 1, col: 0 },
  ArrowLeft: { row: 0, col: -1 },
  ArrowRight: { row: 0, col: 1 },
}

/** 一个价格列 = 类别 + 品牌 + 材质 + 定尺；材质与定尺都已经进了表头。 */
type CellColumn = {
  category: string
  brandName: string
  material: string
  length: string
}

/**
 * 单元格定位键：列下标 + 商品组合键（列下标已包含品牌、材质与定尺）。
 *
 * <p>分隔符用 `~` 而不是 NUL（`\u0000`）：这个键会拼进
 * `input[data-grid-cell="..."]` 作为 CSS 选择器，而含 NUL 的属性选择器是**非法选择器** ——
 * `document.querySelector` 会直接抛 `SyntaxError`，上下方向键的移动因此整体失效
 * （异常被吞在事件回调里，看起来只是"按键没反应"）。`~` 在引号内的属性值里没有特殊含义。</p>
 */
const cellKey = (columnIndex: number, leafKey: string) =>
  `${columnIndex}~${leafKey}`

/** 列 + 规格 → 真正的商品组合（混有直条/螺纹钢时还原商品资料原类别，并归一盘螺定尺）。 */
const leafOfSpec = (
  column: CellColumn,
  spec: number,
  categoryCatalog?: CategoryCatalog,
): QuoteRow => {
  const category =
    catalogCategoryOf(
      categoryCatalog,
      column.brandName,
      column.material,
      spec,
      column.length,
    ) ?? column.category
  return {
    brand: column.brandName,
    category,
    material: column.material,
    spec,
    length: normalizeSupplierPriceLength(category, column.length),
  }
}

/** 规范化从 localStorage 读回的历史草稿键（把历史盘螺空定尺 `盘螺|...|` 归一到 `盘螺|...|-`）。 */
function normalizeRestoredDrafts(
  stored: Record<string, BrandDraft>,
): Record<string, BrandDraft> {
  const result: Record<string, BrandDraft> = {}
  for (const [brandName, draft] of Object.entries(stored)) {
    const normalizedBrandDraft: BrandDraft = {}
    for (const [key, value] of Object.entries(draft)) {
      const parsed = quoteRowFromKey(key)
      const normalizedKey = parsed ? quoteRowKey(parsed) : key
      normalizedBrandDraft[normalizedKey] = value
    }
    if (Object.keys(normalizedBrandDraft).length > 0) {
      result[brandName] = normalizedBrandDraft
    }
  }
  return result
}

/**
 * 「最后编辑」显示口径（列头与工具栏共用这一处，避免两处格式不一致）。
 *
 * <p>`updatedAt` 是带时间的 ISO；`quotedOn` 只有日期（历史数据 / 后端建列时的默认值）。
 * 有时间的显示到分钟，只有日期的显示 `MM-DD`。</p>
 */
const formatLastEdit = (value: string | null): string | null => {
  if (!value) return null
  const parsed = dayjs(value)
  if (!parsed.isValid()) return null
  return value.length > 10
    ? parsed.format('MM-DD HH:mm')
    : parsed.format('MM-DD')
}

type SheetCellProps = {
  ariaLabel: string
  /** `data-grid-cell`：Tab / 方向键据此定位目标格（列下标 + 商品组合键）。 */
  cellId: string
  className: string
  disabled: boolean
  /** 已提交的价格（null = 空格或无价缺货）。 */
  value: number | null
  /** 批量操作令牌：变化时丢弃本格正在输入的算式文本。 */
  resetToken: number
  onCommit: (next: number | null) => void
  /** 求值一条算式；成功时已提交并返回结果，失败返回 null（提示由调用方负责）。 */
  onSubmitFormula: (text: string) => number | null
  /** 上下移动一格（自动跳过不可填「—」格）；返回是否真的移动了。 */
  onMove: (delta: 1 | -1) => boolean
  /** 左右移动一格（非文本光标移动时跳过不可填「—」格）；返回是否真的移动了。 */
  onMoveHorizontal: (delta: 1 | -1) => boolean
  /** Tab / Shift+Tab；返回是否移动。 */
  onTab: (backward: boolean) => boolean
  onFocusCell: () => void
  onPointerDownCell: (event: ReactPointerEvent<HTMLInputElement>) => void
  onPointerEnterCell: () => void
  /** 聚焦时把当前格的提交函数注册给表格（供 Ctrl+D/Ctrl+R 填充前先提交未落格输入）。 */
  onRegisterCommit?: (commit: (() => boolean) | null) => void
  /**
   * 悬停/聚焦说明（目前只用于异常价：「高于本行最低价 N%」）。
   *
   * <p>必须由**格子内部**包 Tooltip：Tooltip 要把事件与 ref 挂到真实 DOM 节点上，
   * 而 SheetCell 是个不转发 ref 的函数组件 —— 在外面 `<Tooltip><SheetCell/></Tooltip>`
   * 会把事件挂丢，气泡永远不出现。</p>
   */
  tooltip?: string
  /** 远端光标（谁正停在这一格）；空数组 = 没人停留，不渲染覆盖层。 */
  remoteCursors?: readonly CollabPeer[]
  /** 离开格子（失焦）时回调：协作模式用它清掉自己的光标。 */
  onBlurCell?: () => void
  /** 是否处于缺货态（有价保留原价+角标；无价居中展示缺货徽标）。 */
  outOfStock?: boolean
  /** 有价缺货紧凑角标文案（例如「缺」/「Out」）。 */
  outOfStockBadge?: string
  /** 无价缺货居中徽标文案（例如「缺货」/「OOS」）。 */
  outOfStockBlankBadge?: string
  /** 缺货角标的可访问名称（供读屏）。 */
  outOfStockAria?: string
}

/**
 * 报价表格子：一个能直接敲算式的文本输入框。
 *
 * <p>为什么不再是 `InputNumber`：Excel 式录入允许敲 `3200+50`、`*1.02` 这类算式，而
 * `InputNumber` 会把非数字字符过掉，运算符根本敲不进去。这里用受控文本，逐键分流：
 * 普通数字立即落草稿（保持「敲完即存」），含运算符的文本等回车再整体求值 —— 否则敲到
 * `3200+` 这种半截算式时会被当成一次改价。</p>
 *
 * <p>本地文本只在「正在输入」时优先于 `value`：失焦、提交、批量操作都会把它丢掉，
 * 于是格子里显示的一定是**已经落草稿的值**，不会留一个看起来已保存的半截算式。</p>
 */
function SheetCell({
  ariaLabel,
  cellId,
  className,
  disabled,
  value,
  resetToken,
  onCommit,
  onSubmitFormula,
  onMove,
  onMoveHorizontal,
  onTab,
  onFocusCell,
  onPointerDownCell,
  onPointerEnterCell,
  onRegisterCommit,
  tooltip,
  remoteCursors,
  onBlurCell,
  outOfStock,
  outOfStockBadge,
  outOfStockBlankBadge,
  outOfStockAria,
}: SheetCellProps) {
  const [text, setText] = useState<string | null>(null)
  const [seenResetToken, setSeenResetToken] = useState(resetToken)
  /**
   * 已经处理过的那段算式文本。
   *
   * <p>Tab / ↑↓ 会先显式收尾，紧接着 `focus()` 又触发一次 blur；若不做这个去重，
   * 同一个错误算式会连弹两次提示、成功时也会重复提交一次。
   */
  const handledTextRef = useRef<string | null>(null)
  /**
   * 本地文本的同步镜像。
   *
   * <p>`setText` 是异步的，而 Tab 提交会**同步**移动焦点、立刻触发旧格的 blur：
   * 只读 state 会让同一次编辑被提交两次（多推一条重复历史，Ctrl+Z 一次看不出变化，S9）。
   * 提交/放弃时先清这个 ref 再 `setText(null)`，blur 再来时就是空操作。</p>
   */
  const pendingTextRef = useRef<string | null>(null)
  const commitLatestRef = useRef<() => boolean>(() => true)
  const registeredCommitRef = useRef<(() => boolean) | null>(null)
  /*
   * 错误反馈：算式求值失败时给这一格红色闪一下（同时父级已弹 message.warning）。
   *
   * <p>只闪 900ms：用户看到"这一格出错了"，改对后红色消失，不需要常驻错误态
   * （常驻的话每格都要带红框，整张表会变成报错墙）。</p>
   */
  const [errorFlash, setErrorFlash] = useState(false)
  const errorFlashTimerRef = useRef<number | null>(null)
  const flashError = () => {
    if (errorFlashTimerRef.current !== null) {
      window.clearTimeout(errorFlashTimerRef.current)
    }
    setErrorFlash(true)
    errorFlashTimerRef.current = window.setTimeout(() => {
      errorFlashTimerRef.current = null
      setErrorFlash(false)
    }, 900)
  }
  useEffect(() => {
    return () => {
      if (errorFlashTimerRef.current !== null) {
        window.clearTimeout(errorFlashTimerRef.current)
      }
      if (registeredCommitRef.current) {
        onRegisterCommit?.(null)
        registeredCommitRef.current = null
      }
    }
  }, [onRegisterCommit])

  /*
   * 批量操作（清空 / 填充 / 批量调价）改的是外面这格的值：本格若还留着半截算式文本，
   * 界面就会显示一个已经不成立的值。用渲染期状态校正（React 文档的
   * "adjusting state when a prop changes" 写法）而不是 effect，免得先画一帧旧文本。
   */
  if (seenResetToken !== resetToken) {
    setSeenResetToken(resetToken)
    setText(null)
    // 文本已清空，commitEditing 会直接返回；「已处理」标记也由下一次输入/聚焦重置
  }

  const display = text ?? (value === null ? '' : String(value))
  const blankOutOfStock = Boolean(outOfStock && value === null)

  const handleChange = (event: ReactChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value
    /*
     * 新一轮输入：清掉上一轮的「已处理」标记。
     *
     * 否则同一格再次敲同样的算式（第一次 +50 已经 Tab 提交过，回头再敲一次 +50）会被
     * 误判成「这段文本处理过了」而静默丢掉 —— 去重只能作用于**一次编辑会话**。
     */
    handledTextRef.current = null
    /*
     * 输入期只更新本地文本，不逐键落草稿：逐键 onCommit 会让「一个键 = 一条历史 +
     * 一次排保存」，撤销一次只退一个字符（S9），Esc 也失去了「恢复原值」的语义（S8）。
     * 数字与算式统一在 Enter / Tab / ↑↓ / 失焦时提交一次。
     */
    pendingTextRef.current = raw
    setText(raw)
  }

  /**
   * 提交当前编辑会话（一次会话只提交一次）。
   *
   * <p>普通数字与算式走同一入口：普通数字直接落草稿；算式整体求值，失败时红色闪一下
   * 并保留文本（Enter 路径）或回退到已提交值（失焦 / 移动路径），提示由 `onSubmitFormula`
   * 统一负责，避免重复弹消息。</p>
   *
   * @param keepOnFailure 失败时是否保留文本：回车保留让用户就地改，失焦/移动则丢弃回原值
   * @returns 是否提交成功
   */
  const commitEditing = ({
    keepOnFailure,
  }: {
    keepOnFailure?: boolean
  } = {}): boolean => {
    // 读同步镜像而不是 state：Tab 同步移焦触发的 blur 会在 setText 生效前再次进来
    const raw = pendingTextRef.current
    // 镜像与 state 都为空 = 本次会话已提交/被批量操作清空：幂等返回（不再推历史）
    if (raw === null || text === null) {
      pendingTextRef.current = null
      return true
    }
    const trimmed = raw.trim()
    if (trimmed === '') {
      pendingTextRef.current = null
      setText(null)
      // 幂等：本来就是空值且非缺货时不重复写草稿；有价或无价缺货清空则落草稿
      if (value !== null || outOfStock) onCommit(null)
      return true
    }
    if (isPlainPriceText(raw)) {
      const parsed = Number(trimmed)
      // `12.`、`.` 这类半成品：回车时留着让用户敲完；离开时丢弃回已提交值
      if (!Number.isFinite(parsed)) {
        flashError()
        if (!keepOnFailure) {
          pendingTextRef.current = null
          setText(null)
        }
        return false
      }
      const next = roundPrice(parsed)
      pendingTextRef.current = null
      setText(null)
      // 幂等：与当前已提交值相同就不重复写草稿（缺货格重新录入价格时仍触发提交以恢复有货）
      if (next !== value || outOfStock) onCommit(next)
      return true
    }
    if (handledTextRef.current === raw) {
      // 同一个失败算式已经提示过一次（回车失败后紧跟 blur）：不再重复提示
      pendingTextRef.current = null
      setText(null)
      return true
    }
    handledTextRef.current = raw
    if (onSubmitFormula(raw) === null) {
      flashError()
      if (!keepOnFailure) {
        pendingTextRef.current = null
        setText(null)
      }
      return false
    }
    pendingTextRef.current = null
    setText(null)
    return true
  }

  useLayoutEffect(() => {
    commitLatestRef.current = () => commitEditing({ keepOnFailure: true })
  })

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (commitEditing({ keepOnFailure: true })) onMove(1)
      return
    }
    /*
     * Shift+↑↓ 不是移格：不在编辑时由表格容器扩选（见 handleBoardKeyDown），
     * 编辑时交给输入框的原生文本选择。这里一律放行，免得先移焦把选区收成单格。
     */
    if (event.key === 'ArrowDown' && !event.shiftKey) {
      commitEditing()
      if (onMove(1)) event.preventDefault()
      return
    }
    if (event.key === 'ArrowUp' && !event.shiftKey) {
      commitEditing()
      if (onMove(-1)) event.preventDefault()
      return
    }
    if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      text === null
    ) {
      const inputEl = event.currentTarget
      const len = inputEl.value.length
      const start = inputEl.selectionStart
      const end = inputEl.selectionEnd
      const allSelected = start === 0 && end === len
      const atLeftEdge = start === 0 && end === 0
      const atRightEdge = start === len && end === len
      if (
        event.key === 'ArrowLeft' &&
        (len === 0 || allSelected || atLeftEdge)
      ) {
        if (onMoveHorizontal(-1)) event.preventDefault()
        return
      }
      if (
        event.key === 'ArrowRight' &&
        (len === 0 || allSelected || atRightEdge)
      ) {
        if (onMoveHorizontal(1)) event.preventDefault()
        return
      }
    }
    if (event.key === 'Tab') {
      // Tab 由 nextCell 决定落点（行优先、跳过不存在的格子、不回环）
      commitEditing()
      if (onTab(event.shiftKey)) event.preventDefault()
      return
    }
    if (event.key === 'Escape') {
      /*
       * 恢复聚焦时 / 上次提交的值，焦点留在格内（S8：不再 blur，否则焦点掉到 body）。
       * 这里只丢本地文本；`value` 仍是已提交值，display 自然回退。
       */
      handledTextRef.current = null
      pendingTextRef.current = null
      setText(null)
      event.preventDefault()
    }
  }

  const input = (
    <Input
      aria-invalid={errorFlash || undefined}
      aria-label={ariaLabel}
      className={
        errorFlash ? `${className} supplier-price-cell-error` : className
      }
      data-editing={text === null ? undefined : 'true'}
      data-grid-cell={cellId}
      data-price-status={outOfStock ? PRICE_STATUS_OUT_OF_STOCK : undefined}
      disabled={disabled}
      size="small"
      value={display}
      onBlur={() => {
        // 失焦 = 一次编辑会话的结束：提交一次（失败则回退到已提交值）
        commitEditing()
        if (registeredCommitRef.current) {
          onRegisterCommit?.(null)
          registeredCommitRef.current = null
        }
        onBlurCell?.()
      }}
      onChange={handleChange}
      onFocus={() => {
        // 重新聚焦 = 新一次编辑会话（与 handleChange 同一个理由）
        handledTextRef.current = null
        const commitProxy = () => commitLatestRef.current()
        registeredCommitRef.current = commitProxy
        onRegisterCommit?.(commitProxy)
        onFocusCell()
      }}
      onKeyDown={handleKeyDown}
      onPointerDown={onPointerDownCell}
      onPointerEnter={onPointerEnterCell}
    />
  )
  /*
   * 远端光标覆盖层与缺货角标只在需要时才包一层锚点：
   * 普通格子 DOM 与未接入协作时完全一致（不占位、不影响输入框尺寸）。
   */
  const showBlankOosBadge = blankOutOfStock && text === null
  const showPricedOosBadge = Boolean(
    outOfStock && !blankOutOfStock && outOfStockBadge,
  )
  const needsWrap = Boolean(outOfStock || remoteCursors?.length)
  const cell = needsWrap ? (
    <span
      className={[
        remoteCursors?.length ? 'collab-cell-anchor' : '',
        outOfStock ? 'supplier-price-cell-oos-wrap' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {input}
      {showBlankOosBadge ? (
        <span
          aria-label={outOfStockAria}
          className="supplier-price-oos-badge supplier-price-oos-badge-blank"
          data-oos-badge="true"
          role="img"
        >
          {outOfStockBlankBadge ?? outOfStockAria}
        </span>
      ) : showPricedOosBadge ? (
        <span
          aria-label={outOfStockAria}
          className="supplier-price-oos-badge"
          data-oos-badge="true"
          role="img"
        >
          {outOfStockBadge}
        </span>
      ) : null}
      {remoteCursors?.length ? (
        <CollabCellCursors cursors={remoteCursors} />
      ) : null}
    </span>
  ) : (
    input
  )
  if (!tooltip) return cell
  /*
   * `focus` 也触发：异常价/缺货/同行最低价提示要对键盘与读屏用户同样可达（WCAG 1.4.1）。
   * 与本仓库 TonCell 里短状态标签的气泡保持一致（同样是 `trigger={['hover','focus']}`）。
   */
  return (
    <Tooltip title={tooltip} trigger={['hover', 'focus']}>
      {cell}
    </Tooltip>
  )
}

/**
 * 供应商报价表（比价一手价）——**以供应商为主轴**的报价工作台。
 *
 * <p>业务动作只有一个：「这家供应商，这几个品牌，每个规格报多少」。页面结构就是这句话：</p>
 * <ul>
 *   <li><b>一张表 = 一个供应商</b>（顶部选供应商）；</li>
 *   <li><b>行 = 商品规格</b>（只来自商品资料，见 {@link mergeQuoteRows}）；</li>
 *   <li><b>列 = 该供应商的经营品牌</b>：一个品牌一列，材质/定尺退回成行字段，
 *       不再拆「品牌 → 材质 → 定尺」多级表头 —— 于是不会再有满屏的「—」；</li>
 *   <li><b>格 = 报价</b>：敲完即存（防抖自动保存），没有保存按钮、没有确认弹窗；</li>
 *   <li><b>行末 = 本行最低价品牌</b>，直接回答报价时最关心的问题。</li>
 * </ul>
 */
export function SupplierQuoteBoard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const canUpdate = useHasPermission('supplier-price-lists:update')
  /**
   * 实时协作开关（构建期 `VITE_COLLAB_ENABLED` + 运行时 `window._CONFIG.collabEnabled`）。
   *
   * <p>关闭时本组件的行为与改动前**逐字一致**：不取票据、不加载 yjs、不建连，
   * 继续走原有 REST 草稿 + 自动保存（设计文档 §9.3 的降级口径）。</p>
   */
  const collabEnabled = isCollabFeatureEnabled()

  /**
   * 是否已完成「上次选中供应商的恢复判断」。
   *
   * <p>供应商列表是异步加载的，恢复必须在列表就绪后进行，且**只能做一次**；
   * 写回本地也只在恢复完成后才开始，避免首帧的空值把上次存档冲掉。</p>
   */
  const [supplierRestored, setSupplierRestored] = useState(false)
  /** 当前选中的供应商（单选下拉框受控值）。 */
  const [activeSupplierId, setActiveSupplierId] = useState<string>()
  /**
   * 每个品类当前选中的材质 tab（直条 → HRB400 / HRB400E / HRB500E，盘螺 → HRB400 / HRB400E）。
   *
   * <p>材质表用 tab 承载：一屏只显示一个材质，避免同屏堆叠时把页面拉得很长。
   * 品类之间互相独立（直条的材质选择不影响盘螺）。</p>
   */
  const [activeMaterialByCategory, setActiveMaterialByCategory] = useState<
    Record<string, string>
  >({})
  /** 未落库的改动：品牌 →（行键 → 价格或价格+状态补丁；null = 明确清空）。 */
  const [drafts, setDrafts] = useState<Record<string, BrandDraft>>({})
  /** 已保存但缓存可能尚未刷新的值：让「敲完即显示」不依赖一次网络往返。 */
  const [savedValues, setSavedValues] = useState<
    Record<string, Record<string, number>>
  >({})
  /** 已保存但缓存可能尚未刷新的价格状态：避免缺货/恢复有货后在缓存刷新前闪回旧状态。 */
  const [savedStatuses, setSavedStatuses] = useState<
    Record<string, Record<string, string>>
  >({})
  /** 「只看已报/缺货」紧凑视图开关：开启后隐藏当前表内全空规格行，适配高频调价。 */
  const [onlyQuoted, setOnlyQuoted] = useState<boolean>(() =>
    readOnlyQuotedPref(),
  )
  /** 本次会话内建/更新过的列（保存后版本号以服务端返回为准）。 */
  const [columns, setColumns] = useState<Record<string, SupplierPriceColumn>>(
    {},
  )
  const [saveState, setSaveState] = useState<Record<string, SaveState>>({})
  /**
   * 刚保存成功的格子（品牌 + 草稿键集合），用于给单元格和工具栏一个短促的成功反馈。
   *
   * <p>自动保存是静默的：输入后 800ms 落库，界面没有任何变化，用户无法确认"到底存没存"。
   * 保存成功时把本次真正写库的格子标绿闪一下、工具栏显示「已保存」，约 900ms 后自动消失；
   * 只做视觉提示，不阻塞输入，也不再往表头塞常驻状态点。</p>
   */
  const [savedFlash, setSavedFlash] = useState<{
    brand: string
    keys: readonly string[]
  } | null>(null)
  const savedFlashTimerRef = useRef<number | null>(null)
  const flashSavedCells = useCallback(
    (brand: string, keys: readonly string[]) => {
      if (savedFlashTimerRef.current !== null) {
        window.clearTimeout(savedFlashTimerRef.current)
      }
      setSavedFlash({ brand, keys })
      savedFlashTimerRef.current = window.setTimeout(() => {
        savedFlashTimerRef.current = null
        setSavedFlash(null)
      }, 900)
    },
    [],
  )
  useEffect(() => {
    return () => {
      if (savedFlashTimerRef.current !== null) {
        window.clearTimeout(savedFlashTimerRef.current)
      }
    }
  }, [])
  const [history, setHistory] = useState<QuoteEditHistory>(EMPTY_EDIT_HISTORY)
  const pageRef = useRef<HTMLDivElement | null>(null)
  /** 本次进页是否从 localStorage 恢复了上次未保存的草稿（恢复后提示「已恢复 / 放弃」）。 */
  const [restoredDrafts, setRestoredDrafts] = useState(false)
  /** 已完成「恢复判断」的供应商；只有它等于当前供应商时才允许把草稿写回本地。 */
  const [draftsRestoredFor, setDraftsRestoredFor] = useState<string>()
  /**
   * 已完成材质 tab 恢复的供应商。
   *
   * <p>与草稿同一套路：切供应商时 `resetBoardState` 会把材质选择清空（不能把上一家的
   * 材质带过去），所以「恢复」和「写回」必须分开两拍 —— 先按新供应商读回存档，
   * 之后才允许把当前选择写回去，否则切页瞬间的空对象会把存档冲掉。</p>
   */
  const [materialTabsRestoredFor, setMaterialTabsRestoredFor] =
    useState<string>()
  /**
   * 当前选区（Excel 式区域选择）。
   *
   * <p>只记坐标、不记价格；anchor 是按下时的格子，focus 是当前拖到 / Shift 点到的格子。
   * 选区只在同一「类别 + 材质」表内扩展 —— 跨表框选没有意义（行/列下标在两表间不可比）。</p>
   */
  const [selection, setSelection] = useState<GridSelection | null>(null)
  /** 批量调价弹窗。 */
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchText, setBatchText] = useState('')
  /** 正在配置基价加价规则的品牌（null = 关闭弹窗）。 */
  const [baseRuleBrand, setBaseRuleBrand] = useState<string | null>(null)
  /**
   * 切换供应商前的三选一弹窗：只有「草稿保存失败」时才会出现。
   * 保存成功 / 无需保存时直接放行，不再像旧实现那样一律弹「放弃草稿」确认。
   */
  const [pendingLeave, setPendingLeave] = useState<{
    run: () => void
  } | null>(null)
  /** 批量操作令牌：自增后让所有格子丢掉正在输入的算式文本（见 {@link SheetCell}）。 */
  const [bulkResetToken, setBulkResetToken] = useState(0)

  /** 是否正在用指针拖拽框选（pointerdown 打开，window pointerup/cancel 收尾）。 */
  const draggingRef = useRef(false)
  /** 当前聚焦格子的提交函数（Ctrl+D / Ctrl+R 填充前先同步提交未落格输入）。 */
  const commitActiveCellRef = useRef<(() => boolean) | null>(null)
  /** 最近一次多格复制的时间戳（防止 keydown Ctrl+C 与原生 copy 事件重复弹提示）。 */
  const lastCopiedAtRef = useRef(0)
  /** 实时协作产生改动后的品牌最后编辑时间镜像（刷新列头时间与清除「非今日报价」徽标）。 */
  const [collabLastEditedByBrand, setCollabLastEditedByBrand] = useState<
    Record<string, string>
  >({})
  /** 供应商下拉搜索词：空搜索时按「已有报价 / 暂未报价」显式分组，搜索时平铺按拼音相关性排序。 */
  const [supplierSearch, setSupplierSearch] = useState('')

  const { beginSession, endSession, setSessionStatus } = useEditorSession()
  const hasUnsavedDrafts = Object.values(drafts).some(
    (draft) => draftCount(draft) > 0,
  )
  const hasSavingBrand = Object.values(saveState).some(
    (state) => state === 'saving',
  )
  useEffect(() => {
    beginSession({ moduleKey: 'supplier-price-lists', mode: 'edit' })
    return endSession
  }, [beginSession, endSession])

  const suppliersQuery = useQuery({
    queryKey: QUERY_KEYS.masterOptions.supplier,
    queryFn: () => fetchSupplierOptions(),
    staleTime: Number.POSITIVE_INFINITY,
  })
  /**
   * 已有有效报价的供应商清单（用于下拉优先排序与有价图标展示）。
   * 接口异常时静默降级为空列表，不阻塞报价表正常打开。
   */
  const quotedSuppliersQuery = useQuery({
    queryKey: QUERY_KEYS.priceCompare.quotedSuppliers,
    queryFn: ({ signal }) =>
      fetchQuotedSuppliers(signal, { suppressGlobalErrorToast: true }).catch(
        () => [],
      ),
    staleTime: 30_000,
  })
  /** 与报单比价共享商品规格缓存键，商品主数据变更后自动刷新，不再永久陈旧。 */
  const specsQuery = useQuery({
    queryKey: QUERY_KEYS.priceCompare.varieties,
    queryFn: ({ signal }) => fetchSpecRows(signal),
    staleTime: STALE_STATIC,
  })

  const suppliers = suppliersQuery.data ?? EMPTY_SUPPLIERS

  const quotedSupplierIds = useMemo(
    () =>
      new Set((quotedSuppliersQuery.data ?? []).map((item) => item.supplierId)),
    [quotedSuppliersQuery.data],
  )

  const sortedSuppliers = useMemo(
    () => sortSuppliersByQuoted(suppliers, quotedSupplierIds),
    [quotedSupplierIds, suppliers],
  )

  const supplierOptions = useMemo<SupplierSelectOption[]>(
    () =>
      sortedSuppliers.map((option) => ({
        value: option.value,
        label: option.label,
        hasPrice: quotedSupplierIds.has(option.value),
      })),
    [quotedSupplierIds, sortedSuppliers],
  )
  /*
   * 不传 domain：避免全局其它模块（采购单等）的 Frecency 使用频次把未报价供应商顶到「已有报价」上方，
   * 同时继续复用统一的中文/拼音检索与相关性排序（同档按有价优先的原始顺序稳定落位）。
   */
  const supplierSmartSelect = useSmartSelect<SupplierSelectOption>({
    options: supplierOptions,
    onSearch: setSupplierSearch,
    onOpenChange: (open) => {
      if (!open) setSupplierSearch('')
    },
  })

  /** 空搜索且同时存在已报与未报供应商时，显式分为「已有报价 / 暂未报价」两组。 */
  const supplierSelectOptions = useMemo<
    SmartSelectOptionEntry<SupplierSelectOption>[]
  >(() => {
    if (supplierSearch.trim()) return supplierSmartSelect.options
    const quoted = supplierOptions.filter((item) => item.hasPrice)
    const unquoted = supplierOptions.filter((item) => !item.hasPrice)
    if (quoted.length === 0 || unquoted.length === 0) {
      return supplierSmartSelect.options
    }
    const quotedLabel = t('priceCompare.supplierPrice.supplierGroupQuoted')
    const unquotedLabel = t('priceCompare.supplierPrice.supplierGroupUnquoted')
    const groups: SmartSelectOptionGroup<SupplierSelectOption>[] = [
      { label: quotedLabel, title: quotedLabel, options: quoted },
      { label: unquotedLabel, title: unquotedLabel, options: unquoted },
    ]
    return groups
  }, [supplierOptions, supplierSearch, supplierSmartSelect.options, t])

  const supplierId = activeSupplierId

  /*
   * 拖拽框选只在表格内用 pointerenter 扩展焦点，但指针可能在表格外松开 —— 收尾必须挂在
   * window 上，否则「按下后拖到表外松手」会让之后每次划过的格子都继续扩展选区。
   * pointercancel 覆盖触屏手势被系统抢走的情况。
   */
  useEffect(() => {
    const stopDragging = () => {
      draggingRef.current = false
    }
    window.addEventListener('pointerup', stopDragging)
    window.addEventListener('pointercancel', stopDragging)
    return () => {
      window.removeEventListener('pointerup', stopDragging)
      window.removeEventListener('pointercancel', stopDragging)
    }
  }, [])

  /*
   * 上次选中的供应商恢复：供应商列表就绪后只执行一次，优先恢复上次的 `activeSupplierId`
   * （兼容早期多页签存档的 `openSupplierIds`）；无存档或已失效则等待有价清单就绪后默认选中排序首位。
   */
  useEffect(() => {
    if (suppliers.length === 0 || supplierRestored) return
    const validIds = new Set(suppliers.map((option) => option.value))
    const stored = readSupplierTabs()
    const restoredId =
      stored?.activeSupplierId && validIds.has(stored.activeSupplierId)
        ? stored.activeSupplierId
        : stored?.openSupplierIds.find((id) => validIds.has(id))
    if (restoredId) {
      setActiveSupplierId(restoredId)
      setSupplierRestored(true)
      return
    }
    if (quotedSuppliersQuery.isPending) return
    setActiveSupplierId(sortedSuppliers[0].value)
    setSupplierRestored(true)
  }, [
    quotedSuppliersQuery.isPending,
    sortedSuppliers,
    supplierRestored,
    suppliers,
  ])

  /*
   * 选中的供应商写回本地与跨端同步分片（沿用 `supplierQuote` 结构，保持历史/跨端兼容）。
   * 只在恢复完成后生效，避免首帧空值覆盖存档。
   */
  useEffect(() => {
    if (!supplierRestored || !activeSupplierId) return
    writeSupplierTabs({
      openSupplierIds: [activeSupplierId],
      activeSupplierId,
    })
  }, [activeSupplierId, supplierRestored])

  /*
   * 恢复该供应商上次停留的材质 tab：切供应商后 resetBoardState 已清空，这里读回存档。
   * 新打开的供应商没有存档 → 空对象，渲染侧回落到第一个材质。
   */
  useEffect(() => {
    if (!supplierId) return
    setActiveMaterialByCategory(readMaterialTabs(supplierId))
    setMaterialTabsRestoredFor(supplierId)
  }, [supplierId])

  /*
   * 材质 tab 选择写回本地。只在当前供应商已完成恢复后才写 —— 切页那一帧的
   * `activeMaterialByCategory` 是被清空的，提前写会把上一家的偏好抹掉。
   */
  useEffect(() => {
    if (!supplierId || materialTabsRestoredFor !== supplierId) return
    writeMaterialTabs(supplierId, activeMaterialByCategory)
  }, [activeMaterialByCategory, materialTabsRestoredFor, supplierId])

  const supplier = useMemo(
    () => suppliers.find((option) => option.value === supplierId),
    [supplierId, suppliers],
  )

  /**
   * 「经营品牌」= 供应商资料里维护的品牌，是品牌列的**主口径**。
   *
   * <p>品牌来自主数据，报价页不自己发明；「加品牌」本质上也是给这家供应商建一条
   * (供应商, 品牌) 价格表，仍以主数据为最后口径。</p>
   */
  const declaredBrands = useMemo(
    () => (supplier?.brands ?? []).map((name) => name.trim()).filter(Boolean),
    [supplier?.brands],
  )

  /**
   * 需要查询价格表的品牌 = **供应商资料的经营品牌** ∪ 本次会话手动加的列。
   *
   * <p>口径只有一个：供应商资料里配了什么品牌，报价表就只出现这些品牌。
   * 库里若残留不在经营品牌内的价格表（例如经营品牌被改小过），那些表**不展示、也不改写** ——
   * 保存只针对展示出来的列，所以它们的数据原样留在库中，不会被清空。</p>
   *
   * <p>2026-11-03 曾按「历史价格不能被藏起来」把这类品牌也成列，用户指出与经营品牌配置不符，
   * 已改回严格按经营品牌。</p>
   */
  const candidateBrands = useMemo(
    () => [...new Set([...declaredBrands, ...Object.keys(columns)])],
    [columns, declaredBrands],
  )

  const gridQueries = useQueries({
    queries: supplierId
      ? candidateBrands.map((brandName) => ({
          queryKey: gridQueryKey(brandName),
          queryFn: ({ signal }: { signal: AbortSignal }) =>
            fetchSupplierPriceGrid(brandName, signal),
          staleTime: 0,
        }))
      : [],
  })

  /** 供应商品牌规格白名单（md_supplier_brand_spec）：未配置或接口异常时降级空数组（展示全量商品规格）。 */
  const brandSpecsQuery = useQuery({
    queryKey: QUERY_KEYS.masterOptions.supplierBrandSpecs(supplierId ?? ''),
    queryFn: ({ signal }) =>
      supplierId
        ? fetchSupplierBrandSpecs(supplierId, signal, {
            suppressGlobalErrorToast: true,
          }).catch(() => [])
        : Promise.resolve([]),
    enabled: Boolean(supplierId),
    staleTime: STALE_MASTER_OPTIONS,
  })

  /** 各品牌的基价加价规则：录入基价规格后按规则自动填充空格。 */
  const basePriceRuleQueries = useQueries({
    queries: supplierId
      ? candidateBrands.map((brandName) => ({
          queryKey: basePriceRulesQueryKey(supplierId, brandName),
          queryFn: ({ signal }: { signal: AbortSignal }) =>
            fetchSupplierBasePriceRules(supplierId, brandName, signal, {
              suppressGlobalErrorToast: true,
            }).catch(() => null),
          staleTime: STALE_MASTER_OPTIONS,
        }))
      : [],
  })

  const baseRulesByBrand = useMemo(() => {
    const map = new Map<string, SupplierBasePriceRules>()
    candidateBrands.forEach((brandName, index) => {
      const data = basePriceRuleQueries[index]?.data
      if (data) map.set(brandName, data)
    })
    return map
  }, [basePriceRuleQueries, candidateBrands])

  /** 品牌 → 网格。以 Map 传递，避免下游还要按下标回查 candidateBrands。 */
  const gridByBrand = useMemo(() => {
    const map = new Map<string, SupplierPriceGrid | undefined>()
    candidateBrands.forEach((brandName, index) => {
      map.set(brandName, gridQueries[index]?.data)
    })
    return map
  }, [candidateBrands, gridQueries])

  /**
   * 价格表是否已全部加载成功。
   *
   * <p>草稿恢复与自动保存都要等它：加载中 `byBrand` 里还没有列，`saveBrand` 会把
   * 「还没读到」误判成「未建列」而去 `addSupplierPriceColumn` 新建（S13：慢网 5 秒内 4 次 POST）。</p>
   */
  const gridsReady = gridQueries.every((query) => query.isSuccess)
  /** 任一品牌的价格表加载失败：整屏错误态 + 重试，不把「没读到」当成「未报价」可编辑（S11）。 */
  const gridsError = gridQueries.some((query) => query.isError)

  /** 品牌 → 该品牌价格表是否加载成功；saveBrand 的守卫读它（异步回调里读不到最新渲染值）。 */
  const gridReadyByBrandRef = useRef(new Map<string, boolean>())
  useEffect(() => {
    const next = new Map<string, boolean>()
    candidateBrands.forEach((brandName, index) => {
      next.set(brandName, gridQueries[index]?.isSuccess === true)
    })
    gridReadyByBrandRef.current = next
  }, [candidateBrands, gridQueries])

  /** 该供应商在这个品牌下的价格表列；没有则 null（= 该品牌尚未建列）。 */
  const columnOf = useCallback(
    (brandName: string): SupplierPriceColumn | null => {
      const local = columns[brandName]
      if (local && local.supplierId === supplierId) return local
      return (
        gridByBrand
          .get(brandName)
          ?.columns.find((item) => item.supplierId === supplierId) ?? null
      )
    },
    [columns, gridByBrand, supplierId],
  )

  /** 展示的品牌列 = 供应商资料的经营品牌 ∪ 本次手动加的列（不再按「库里有没有价格表」扩展）。 */
  const brandNames = candidateBrands

  /** 品牌 → 网格 / 该供应商的列 / 服务端价格。三张表一次算好，避免每格都重算一遍。 */
  const byBrand = useMemo(() => {
    const grids = new Map<string, SupplierPriceGrid | undefined>()
    const columnMap = new Map<string, SupplierPriceColumn | null>()
    const cellMap = new Map<string, Map<string, ServerCell>>()
    for (const brandName of brandNames) {
      const grid = gridByBrand.get(brandName)
      const column = columnOf(brandName)
      grids.set(brandName, grid)
      columnMap.set(brandName, column)
      cellMap.set(brandName, serverCellsOf(grid, column))
    }
    return { grids, columns: columnMap, cells: cellMap }
  }, [brandNames, columnOf, gridByBrand])

  const byBrandRef = useRef(byBrand)

  useEffect(() => {
    byBrandRef.current = byBrand
  }, [byBrand])

  /** listId → 品牌列名：协作写入、光标与冲突提示都要把 listId 换回人能读的列名。 */
  const brandByListId = useMemo(() => {
    const map = new Map<string, string>()
    for (const [brandName, column] of byBrand.columns) {
      if (column?.listId) map.set(column.listId, brandName)
    }
    return map
  }, [byBrand.columns])

  /**
   * 需要协作的表 = 已经有价格表头的品牌列。
   *
   * <p>没建过列的品牌没有 listId，服务端也无从签票据，它们继续留在 REST 侧；
   * 拿到票据的那些表才进协作（`isCollabList` 逐表判断）。</p>
   */
  const collabTargets: CollabTarget[] = useMemo(
    () =>
      brandNames.flatMap((brandName) => {
        const listId = byBrand.columns.get(brandName)?.listId
        return listId ? [{ brandName, listId }] : []
      }),
    [brandNames, byBrand.columns],
  )

  /** 商品的全部行（只来自商品资料）——保存载荷必须用它，不能用过滤后的行。 */
  const allRows = useMemo(
    () => mergeSpecRows(specsQuery.data ?? []),
    [specsQuery.data],
  )

  /** 商品资料按品牌切好的目录（叠加供应商品牌规格白名单，唯一口径，见 buildBrandCatalog）。 */
  const catalog = useMemo(
    () => buildBrandCatalog(allRows, brandSpecsQuery.data),
    [allRows, brandSpecsQuery.data],
  )

  /** 某品牌允许维护的规格行（供基价加价配置弹层与自动带价共用，天然遵循品牌规格白名单）。 */
  const specRowsForBrand = useCallback(
    (brandName: string): GridSpecRow[] => {
      const rows: QuoteRow[] = []
      for (const [categoryName, categoryCatalog] of catalog) {
        const brandCatalog = categoryCatalog.byBrand.get(brandName)
        if (!brandCatalog) continue
        for (const [material, lengths] of brandCatalog.materials) {
          for (const [length, specs] of lengths) {
            for (const spec of specs) {
              const rawCategory =
                catalogCategoryOf(
                  categoryCatalog,
                  brandName,
                  material,
                  spec,
                  length,
                ) ?? categoryName
              rows.push({
                brand: brandName,
                category: rawCategory,
                material,
                spec,
                length: normalizeSupplierPriceLength(rawCategory, length),
              })
            }
          }
        }
      }
      return groupSpecRows(rows)
    },
    [catalog],
  )

  /** 同品牌同规格的其它供应商有效报价（排除缺货 OUT_OF_STOCK），用于异常价防误录与同行最低价提示。 */
  const peerPricesByBrandRowKey = useMemo(() => {
    const result = new Map<string, Map<string, number[]>>()
    for (const brandName of brandNames) {
      const grid = byBrand.grids.get(brandName)
      const currentListId = byBrand.columns.get(brandName)?.listId
      const rowMap = new Map<string, number[]>()
      for (const row of grid?.rows ?? []) {
        const peers: number[] = []
        for (const [listId, price] of Object.entries(row.prices)) {
          if (listId === currentListId) continue
          if (isPriceOutOfStock(row.priceStatuses[listId])) continue
          if (
            typeof price === 'number' &&
            Number.isFinite(price) &&
            price > 0
          ) {
            peers.push(price)
          }
        }
        if (peers.length > 0) rowMap.set(quoteRowKey(row), peers)
      }
      result.set(brandName, rowMap)
    }
    return result
  }, [brandNames, byBrand.columns, byBrand.grids])

  const formatOutlierMessage = useCallback(
    (warning: PriceOutlierWarning): string => {
      if (warning.kind === 'non-positive') {
        return t('priceCompare.supplierPrice.outlierNonPositive', {
          price: warning.price,
        })
      }
      if (warning.kind === 'range') {
        return t('priceCompare.supplierPrice.outlierRange', {
          price: warning.price,
        })
      }
      if (warning.kind === 'high') {
        return t('priceCompare.supplierPrice.outlierHigh', {
          percent: warning.diffPercent,
          ref: warning.referencePrice,
        })
      }
      return t('priceCompare.supplierPrice.outlierLow', {
        percent: warning.diffPercent,
        ref: warning.referencePrice,
      })
    },
    [t],
  )

  /** 表格行：只有规格（材质与定尺都已经在表头里）。 */
  type SpecRow = { spec: number }

  const allRowsRef = useRef(allRows)

  useEffect(() => {
    allRowsRef.current = allRows
  }, [allRows])

  const serverPriceOf = useCallback(
    (brandName: string, key: string) =>
      byBrand.cells.get(brandName)?.get(key)?.price,
    [byBrand],
  )

  const serverStatusOf = useCallback(
    (brandName: string, key: string) =>
      byBrand.cells.get(brandName)?.get(key)?.priceStatus,
    [byBrand],
  )

  /**
   * 一格当前应显示的价格：草稿优先（含清空）→ 已保存值 → 服务端值。
   *
   * <p>选区批量操作（清空 / 填充 / 批量调价）拿到的只有 `{brandName, rowKey}` 这样的**地址**，
   * 没有 `QuoteRow`，所以以地址为主入口；`cellValueOfLeaf` 只是它的便利包装 ——
   * 「这一格显示多少」与「这一格要清成什么」必须是同一个口径。</p>
   */
  const cellValueAt = (address: GridAddress): number | null =>
    draftPrice(
      drafts[address.brandName],
      address.rowKey,
      savedValues[address.brandName]?.[address.rowKey] ??
        serverPriceOf(address.brandName, address.rowKey),
    )

  const cellValueOfLeaf = (brandName: string, leaf: QuoteRow): number | null =>
    cellValueAt({ brandName, rowKey: quoteRowKey(leaf) })

  /** 一格当前应生效的价格状态（REST 侧）：草稿优先 → 已保存状态 → 服务端状态。 */
  const cellStatusAt = (address: GridAddress): string =>
    draftPriceStatus(
      drafts[address.brandName],
      address.rowKey,
      savedStatuses[address.brandName]?.[address.rowKey] ??
        serverStatusOf(address.brandName, address.rowKey),
    )

  /**
   * 每个类别的表格数据：行 = 规格，列 = 品牌 × 材质 × 定尺。
   *
   * <p>行取「固定模板骨架 ∪ 商品资料实际规格」（升序去重），既保持多供应商横向表结构对齐，
   * 又不静默截断商品主数据里的扩展规格/定尺。</p>
   */
  const categoryGroups = useMemo(() => {
    const order: string[] = []
    for (const preferredCanonical of PREFERRED_CANONICAL_CATEGORY_ORDER) {
      for (const categoryName of catalog.keys()) {
        if (canonicalCategory(categoryName) === preferredCanonical) {
          order.push(categoryName)
        }
      }
    }
    const orderedCategories = new Set(order)
    for (const categoryName of catalog.keys()) {
      if (!orderedCategories.has(categoryName)) order.push(categoryName)
    }

    return order.map((categoryName) => {
      const category = catalog.get(categoryName)
      const cellColumns = cellColumnsOf(category, brandNames)
      const materialSet = new Set<string>()
      for (const column of cellColumns) materialSet.add(column.material)
      const materialNames = [...materialSet].sort(
        (left, right) =>
          materialRankOf(left) - materialRankOf(right) ||
          left.localeCompare(right, 'zh-Hans-CN'),
      )
      const sheets = materialNames.map((material) => {
        const materialColumns = cellColumns.filter(
          (column) => column.material === material,
        )
        const actualSpecSet = new Set<number>()
        for (const column of materialColumns) {
          const specsOfColumn =
            category?.byBrand
              .get(column.brandName)
              ?.materials.get(column.material)
              ?.get(column.length) ?? []
          for (const spec of specsOfColumn) actualSpecSet.add(spec)
        }
        const actualSpecs = [...actualSpecSet].sort(
          (left, right) => left - right,
        )
        const specs = templateSpecsOf(categoryName, actualSpecs) ?? actualSpecs
        const rows: SpecRow[] = specs.map((spec) => ({ spec }))
        const indexBySpec = new Map<number, number>()
        for (const [index, row] of rows.entries()) {
          indexBySpec.set(row.spec, index)
        }
        return { material, rows, indexBySpec, cellColumns: materialColumns }
      })
      return {
        categoryName,
        category,
        sheets,
      }
    })
  }, [brandNames, catalog])

  /** 一张类别表 / 一张材质表的类型别名：选区、列宽与批量操作都以它们为单位。 */
  type CategoryGroup = (typeof categoryGroups)[number]
  type CategorySheet = CategoryGroup['sheets'][number]

  /* ---------------------------------------------------------------- 自动保存 */

  /*
   * 异步保存要读到「最新值」，但**不能在渲染期写 ref**（会破坏并发渲染与 React Compiler 的
   * 优化假设）。草稿走 commitDrafts（只在事件/异步回调里写），其余用 effect 在提交后同步。
   */
  const draftsRef = useRef<Record<string, BrandDraft>>({})
  const savedValuesRef = useRef<Record<string, Record<string, number>>>({})
  const savedStatusesRef = useRef<Record<string, Record<string, string>>>({})
  /** 品牌 → 上次本地保存回写进 React Query 缓存的网格引用；当服务端刷新带来新网格时据此清理本地覆盖态。 */
  const savedGridSnapshotRef = useRef(
    new Map<string, SupplierPriceGrid | undefined>(),
  )
  /**
   * 首次建列尚未完成首轮 saveItems 的临时列头缓存（key = saveKeyOf(supplierId, brandName)）：
   * 避免建列后立刻 setColumns 触发协作房间提前接管导致首次 saveItems 命中 409 COLLAB_ACTIVE，
   * 同时若首轮 saveItems 失败重试时不重复 POST 建列。
   */
  const pendingCreatedColumnsRef = useRef(
    new Map<string, SupplierPriceColumn>(),
  )
  const historyRef = useRef<QuoteEditHistory>(EMPTY_EDIT_HISTORY)
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const savingRef = useRef(new Set<string>())
  /** (供应商, 品牌) → 正在进行的保存 Promise：切换前保存与自动保存同时触发时复用同一次请求。 */
  const savingPromiseRef = useRef(new Map<string, Promise<BrandSaveOutcome>>())
  /** (供应商, 品牌) → 已自动重试次数（S6：只用 5xx/网络错误推进，4xx 清零）。 */
  const saveRetryRef = useRef(new Map<string, number>())
  const supplierIdRef = useRef(supplierId)

  useEffect(() => {
    supplierIdRef.current = supplierId
  }, [supplierId])

  /** 稳定引用：草稿恢复 effect 依赖它，普通函数每次渲染都会换身份、把 effect 变成每次都跑。 */
  const commitDrafts = useCallback((next: Record<string, BrandDraft>) => {
    draftsRef.current = next
    setDrafts(next)
  }, [])

  /** 同步镜像撤销历史：失焦提交紧接点击撤销时同拍可读到最新栈，避免过期闭包一次吞掉两步。 */
  const commitHistory = useCallback((next: QuoteEditHistory) => {
    historyRef.current = next
    setHistory(next)
  }, [])

  const commitSavedValues = useCallback(
    (
      updater: (
        current: Record<string, Record<string, number>>,
      ) => Record<string, Record<string, number>>,
    ) => {
      const next = updater(savedValuesRef.current)
      savedValuesRef.current = next
      setSavedValues(next)
    },
    [],
  )

  const commitSavedStatuses = useCallback(
    (
      updater: (
        current: Record<string, Record<string, string>>,
      ) => Record<string, Record<string, string>>,
    ) => {
      const next = updater(savedStatusesRef.current)
      savedStatusesRef.current = next
      setSavedStatuses(next)
    },
    [],
  )

  /**
   * 清理指定品牌的本地已保存覆盖态（savedValues / savedStatuses / columns）：
   * 服务端网格刷新、4093 协作冲突或 409/412 版本冲突失效回刷时调用，避免旧覆盖态永久遮蔽服务端最新值与 version。
   */
  const clearBrandServerOverrides = useCallback(
    (brandName: string) => {
      savedGridSnapshotRef.current.delete(brandName)
      commitSavedValues((current) => {
        if (!(brandName in current)) return current
        const next = { ...current }
        delete next[brandName]
        return next
      })
      commitSavedStatuses((current) => {
        if (!(brandName in current)) return current
        const next = { ...current }
        delete next[brandName]
        return next
      })
      setColumns((current) => {
        if (!(brandName in current)) return current
        const next = { ...current }
        delete next[brandName]
        return next
      })
    },
    [commitSavedStatuses, commitSavedValues],
  )

  // 当 React Query 拿到比上次本地回写更新的服务端网格数据时，清掉对应品牌的本地已保存覆盖，
  // 让界面、事件读数与 dirty 判定统一回到最新服务端快照，消除假阳性琥珀脏条（A3）。
  useEffect(() => {
    for (const [brandName, savedGrid] of [
      ...savedGridSnapshotRef.current.entries(),
    ]) {
      const latestGrid = gridByBrand.get(brandName)
      if (latestGrid && latestGrid !== savedGrid) {
        clearBrandServerOverrides(brandName)
      }
    }
  }, [clearBrandServerOverrides, gridByBrand])

  /**
   * 协作文档为空时用「REST 快照 + 本地未保存草稿」播种（设计文档 §9.4）。
   *
   * <p>支持无价缺货（`price: null, priceStatus: 'OUT_OF_STOCK'`）；纯清空时同步清空 `remark: ''`。</p>
   */
  const seedCollabFromSnapshot = (
    listId: string,
  ): Array<readonly [string, CollabCellValue]> => {
    const brandName = brandByListId.get(listId)
    if (!brandName) return []
    const serverCells = byBrandRef.current.cells.get(brandName)
    const draft = draftsRef.current[brandName] ?? {}
    const rowKeys = new Set<string>([
      ...(serverCells?.keys() ?? []),
      ...Object.keys(draft),
    ])
    const seeded: Array<readonly [string, CollabCellValue]> = []
    for (const rowKey of rowKeys) {
      const server = serverCells?.get(rowKey)
      const price = draftPrice(draft, rowKey, server?.price)
      const rawStatus = draftPriceStatus(draft, rowKey, server?.priceStatus)
      const isBlankOos = price === null && isPriceOutOfStock(rawStatus)
      const priceStatus =
        price === null && !isBlankOos ? PRICE_STATUS_NORMAL : rawStatus
      const cleared = price === null && !isBlankOos
      seeded.push([
        collabCellKeyOfRowKey(rowKey),
        {
          price,
          priceStatus,
          remark: cleared ? '' : (server?.remark ?? ''),
        },
      ])
    }
    return seeded
  }

  /** 实时协作收到或写入有效改格后：失效最低价与有价供应商缓存，并更新品牌最后编辑时间与过期状态。 */
  const handleCollabCellsChanged = useCallback(
    (event: CollabCellsChangedEvent) => {
      const iso = new Date(event.at).toISOString()
      setCollabLastEditedByBrand((current) =>
        current[event.brandName] === iso
          ? current
          : { ...current, [event.brandName]: iso },
      )
      void queryClient.invalidateQueries({
        queryKey: LOWEST_QUOTES_QUERY_KEY,
      })
      void queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.priceCompare.quotedSuppliers,
      })
    },
    [queryClient],
  )

  /** 实时协作（M3/M4）。未开启 / 拿不到票据时 `mode` 恒为 `rest`，继续走原有链路。 */
  const collab = useSupplierPriceCollab({
    enabled: collabEnabled,
    onCellsChanged: handleCollabCellsChanged,
    seed: seedCollabFromSnapshot,
    supplierId,
    targets: collabTargets,
  })

  /**
   * 编辑器未保存离开守卫（C20 + 离线协作保护）：
   * 只要当前存在未落库草稿、正在保存或离线协作未同步改动，就拦截标签/路由切换与关窗。
   */
  const hasUnsyncedCollab = collab.hasUnsyncedChanges
  useEffect(() => {
    setSessionStatus(
      hasSavingBrand
        ? 'submitting'
        : hasUnsavedDrafts || hasUnsyncedCollab
          ? 'dirty'
          : 'clean',
    )
  }, [hasSavingBrand, hasUnsavedDrafts, hasUnsyncedCollab, setSessionStatus])
  useEffect(() => {
    if (!hasUnsavedDrafts && !hasSavingBrand && !hasUnsyncedCollab) return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [hasSavingBrand, hasUnsavedDrafts, hasUnsyncedCollab])

  /**
   * 该品牌列此刻是否在协作；是则返回 listId。
   *
   * <p>"协作还是 REST"的判断只有这一处：逐格输入、粘贴、批量操作都经过它，
   * 不要在别处再写一遍 `isCollabList`。</p>
   */
  const collabListIdOf = (brandName: string): string | undefined => {
    const listId = byBrand.columns.get(brandName)?.listId
    if (!collabEnabled || !listId) return undefined
    return collab.isCollabList(listId) ? listId : undefined
  }

  /** 协作只读（票据 writable=false）：所有写入口（输入框、粘贴、批量）都要拦住。 */
  const collabReadOnly = collab.mode === 'collab' && !collab.writable
  // 价格表未全部成功前不可编辑（S11：加载中/失败时格子不能看起来像「未报价」）
  const canEdit = canUpdate && !collabReadOnly && gridsReady

  /*
   * 草稿的本地持久化 —— 自动保存有 800ms 防抖，保存失败还会把改动留在内存；
   * 只要用户在这个窗口内切页或刷新，改动就静默消失。写进 localStorage 后回到页面能恢复。
   *
   * 两个 effect 的先后顺序很重要：先「恢复判断」再「写回」，否则首次挂载时空草稿会立刻
   * 把待恢复的内容删掉。用 draftsRestoredFor 当作「该供应商已完成恢复判断」的闸门。
   */
  useEffect(() => {
    if (!supplierId || draftsRestoredFor === supplierId) return
    const stored = normalizeRestoredDrafts(readDrafts(supplierId))
    if (Object.keys(stored).length) {
      commitDrafts(stored)
      setRestoredDrafts(true)
      /*
       * 恢复出来的草稿按「未保存改动」处理，但**不能在这里立刻排保存**：
       * 价格表还没加载完时 saveBrand 读不到列，会走 addSupplierPriceColumn 新建列
       * （S13 慢网实测 4 次 POST）。排期改由下方 gridsReady 的 effect 负责。
       */
    }
    setDraftsRestoredFor(supplierId)
  }, [commitDrafts, supplierId, draftsRestoredFor])

  useEffect(() => {
    if (!supplierId || draftsRestoredFor !== supplierId) return
    writeDrafts(supplierId, drafts)
    if (!Object.keys(drafts).length) setRestoredDrafts(false)
  }, [drafts, supplierId, draftsRestoredFor])

  /** 放弃恢复出来的草稿：清空草稿、待发定时器、保存态与本地存储，价格回到服务端值。 */
  const discardRestoredDrafts = () => {
    for (const timer of timersRef.current.values()) clearTimeout(timer)
    timersRef.current.clear()
    saveRetryRef.current.clear()
    commitDrafts({})
    commitHistory(EMPTY_EDIT_HISTORY)
    setSaveState({})
    setRestoredDrafts(false)
    if (supplierId) writeDrafts(supplierId, {})
  }

  /** 把保存结果写回缓存：不刷新页面也能立刻看到刚存的值（含无价缺货与恢复 NORMAL 时清理旧 OUT_OF_STOCK）。 */
  const applySavedToGrid = (
    grid: SupplierPriceGrid | undefined,
    column: SupplierPriceColumn,
    items: readonly SupplierPriceCellInput[],
  ): SupplierPriceGrid | undefined => {
    if (!grid) return undefined
    const byKey = new Map(items.map((item) => [quoteRowKey(item), item]))
    const rows = grid.rows.map((row) => {
      const saved = byKey.get(quoteRowKey(row))
      const prices = { ...row.prices }
      const priceStatuses = { ...row.priceStatuses }
      const remarks = { ...row.remarks }
      if (saved) {
        if (saved.price !== null) {
          prices[column.listId] = saved.price
        } else {
          delete prices[column.listId]
        }
        if (saved.priceStatus) {
          priceStatuses[column.listId] = saved.priceStatus
        } else {
          delete priceStatuses[column.listId]
        }
        if (saved.remark) {
          remarks[column.listId] = saved.remark
        } else {
          delete remarks[column.listId]
        }
      } else {
        delete prices[column.listId]
        delete priceStatuses[column.listId]
        delete remarks[column.listId]
      }
      return { ...row, prices, priceStatuses, remarks }
    })
    for (const item of items) {
      const key = quoteRowKey(item)
      if (rows.some((row) => quoteRowKey(row) === key)) continue
      rows.push({
        category: item.category,
        material: item.material,
        spec: item.spec,
        length: normalizeSupplierPriceLength(item.category, item.length),
        prices: item.price !== null ? { [column.listId]: item.price } : {},
        priceStatuses: item.priceStatus
          ? { [column.listId]: item.priceStatus }
          : {},
        remarks: item.remark ? { [column.listId]: item.remark } : {},
      })
    }
    const nextColumns = grid.columns.some(
      (item) => item.listId === column.listId,
    )
      ? grid.columns.map((item) =>
          item.listId === column.listId ? column : item,
        )
      : [...grid.columns, column]
    const nextGrid: SupplierPriceGrid = {
      ...grid,
      columns: nextColumns,
      rows,
    }
    queryClient.setQueryData<SupplierPriceGrid>(
      gridQueryKey(grid.brandName),
      nextGrid,
    )
    return nextGrid
  }

  /**
   * 落库一列。
   *
   * <p>保存接口是 `PUT .../items` 的整列替换，载荷由 {@link buildColumnSavePlan} 生成 ——
   * 「可见行 ∪ 服务端已有条目」，所以商品资料里已停用的历史行不会被清掉；这里传的是
   * **全部商品行**（不是搜索过滤后的行），否则搜索会把其它行的价格删掉。</p>
   */
  /** 真正执行一次保存；返回值供「切换/关闭供应商前保存」判断是否放行。 */
  const runSaveBrand = async (brandName: string): Promise<BrandSaveOutcome> => {
    const currentSupplierId = supplierIdRef.current
    if (!currentSupplierId) return 'skipped'
    const isSameSupplier = () => supplierIdRef.current === currentSupplierId
    const saveKey = saveKeyOf(currentSupplierId, brandName)
    // 该品牌已进协作：值和落库由边车物化器负责，前端不能再整列 PUT（两写者会互相覆盖）
    if (collabListIdOf(brandName)) return 'skipped'
    const snapshot = draftsRef.current[brandName]
    if (draftCount(snapshot) === 0) return 'skipped'

    /*
     * 该品牌的价格表还没加载成功：此时无法判断「有没有列」，先不保存、保留草稿，
     * 避免把一次「还没读到」误判成「未建列」而 addSupplierPriceColumn（S13）。
     */
    if (gridReadyByBrandRef.current.get(brandName) !== true) return 'failed'

    const existing =
      byBrandRef.current.columns.get(brandName) ??
      pendingCreatedColumnsRef.current.get(saveKey) ??
      null
    const serverCells = byBrandRef.current.cells.get(brandName) ?? new Map()
    const initialPlan = buildColumnSavePlan({
      brandName,
      column: existing,
      rows: allRowsRef.current,
      draft: snapshot,
      serverCells,
    })
    if (!initialPlan) {
      // 新列且没有有效价格或无价缺货标记：不建空列，只清理本次快照对应的草稿键
      const now = draftsRef.current[brandName]
      if (now) {
        const rest: BrandDraft = { ...now }
        for (const [key, value] of Object.entries(snapshot ?? {})) {
          if (draftEntryEquals(rest[key], value)) delete rest[key]
        }
        const next = { ...draftsRef.current }
        if (Object.keys(rest).length === 0) delete next[brandName]
        else next[brandName] = rest
        commitDrafts(next)
      }
      setSaveState((current) => ({ ...current, [brandName]: 'saved' }))
      saveRetryRef.current.delete(saveKey)
      return 'saved'
    }
    savingRef.current.add(saveKey)
    setSaveState((current) => ({ ...current, [brandName]: 'saving' }))
    let savedOk = false
    try {
      // 没有列就先建一条 (供应商, 品牌) 价格表；先缓存在 ref 中，等首次 saveItems 完成后
      // 再写入 columns 状态，避免协作房间提前接管导致首次 saveItems 命中 409 COLLAB_ACTIVE
      const created = existing
        ? null
        : await addSupplierPriceColumn({
            brandName,
            supplierId: currentSupplierId,
            quotedOn: dayjs().format('YYYY-MM-DD'),
          })
      if (created) {
        pendingCreatedColumnsRef.current.set(saveKey, created)
      }
      const target = existing ?? created
      // target 一定非空（刚创建或本来就存在）；这里的守卫只用于满足类型收窄
      if (!target) return 'failed'
      const plan = existing ? initialPlan : { ...initialPlan, column: target }
      const saved = await saveSupplierPriceColumnItems(
        target.listId,
        target.version,
        plan.items,
        { suppressGlobalErrorToast: true },
      )
      pendingCreatedColumnsRef.current.delete(saveKey)
      // 始终按 saved.listId 回写该品牌的共享 React Query 网格缓存，并失效下游缓存；
      // 但所有组件级 React 状态更新必须校验仍在同一供应商，杜绝 A1 跨供应商串写。
      const latestCachedGrid =
        queryClient.getQueryData<SupplierPriceGrid>(gridQueryKey(brandName)) ??
        byBrandRef.current.grids.get(brandName)
      const appliedGrid = applySavedToGrid(latestCachedGrid, saved, plan.items)
      // 首次录价或清空最后一条报价后，同步刷新下拉的「有价优先排序 + 图标」与报单比价最低现货价
      void queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.priceCompare.quotedSuppliers,
      })
      void queryClient.invalidateQueries({
        queryKey: LOWEST_QUOTES_QUERY_KEY,
      })
      saveRetryRef.current.delete(saveKey)
      savedOk = true
      if (!isSameSupplier()) return 'saved'

      // 同步刷新 byBrandRef，确保紧随其后的二次补存（如切换供应商前连续冲刷）立刻读到新 version 与 serverCells
      const nextGrids = new Map(byBrandRef.current.grids)
      const nextColumnsMap = new Map(byBrandRef.current.columns)
      const nextCellsMap = new Map(byBrandRef.current.cells)
      if (appliedGrid) nextGrids.set(brandName, appliedGrid)
      nextColumnsMap.set(brandName, saved)
      nextCellsMap.set(
        brandName,
        serverCellsOf(appliedGrid ?? latestCachedGrid, saved),
      )
      byBrandRef.current = {
        grids: nextGrids,
        columns: nextColumnsMap,
        cells: nextCellsMap,
      }

      setColumns((current) => ({ ...current, [brandName]: saved }))
      savedGridSnapshotRef.current.set(brandName, appliedGrid)
      commitSavedValues((current) => {
        const values = { ...(current[brandName] ?? {}) }
        const pricedKeys = new Set<string>()
        for (const item of plan.items) {
          const key = quoteRowKey(item)
          if (item.price !== null) {
            pricedKeys.add(key)
            values[key] = item.price
          } else {
            delete values[key]
          }
        }
        /*
         * 清空的格子与无价缺货格都没有数值价：必须把 savedValues 中上一次保存留下的旧价删掉，
         * 避免草稿清理后旧价回弹。
         */
        for (const key of Object.keys(snapshot ?? {})) {
          if (!pricedKeys.has(key)) delete values[key]
        }
        return { ...current, [brandName]: values }
      })
      commitSavedStatuses((current) => {
        const statuses = { ...(current[brandName] ?? {}) }
        const plannedKeys = new Set<string>()
        for (const item of plan.items) {
          const key = quoteRowKey(item)
          plannedKeys.add(key)
          statuses[key] = normalizePriceStatus(item.priceStatus)
        }
        for (const key of Object.keys(snapshot ?? {})) {
          if (!plannedKeys.has(key)) delete statuses[key]
        }
        return { ...current, [brandName]: statuses }
      })
      // 只丢弃「已提交的那部分」草稿：保存期间继续敲的格子留着，接着自动存
      const now = draftsRef.current[brandName]
      if (now) {
        const rest: BrandDraft = { ...now }
        for (const [key, value] of Object.entries(snapshot ?? {})) {
          if (draftEntryEquals(rest[key], value)) delete rest[key]
        }
        const next = { ...draftsRef.current }
        if (Object.keys(rest).length === 0) delete next[brandName]
        else next[brandName] = rest
        commitDrafts(next)
      }
      setSaveState((current) => ({ ...current, [brandName]: 'saved' }))
      /*
       * 保存成功的即时反馈只标「这次真的变了」的格子（价格或缺货状态与已落库值不同），
       * 不是整列都闪 —— 否则一次保存会把几十个没改过的价格一起点亮。
       */
      flashSavedCells(
        brandName,
        Object.keys(snapshot ?? {}).filter((key) => {
          const prev = serverCells.get(key)
          const nextPrice = draftPrice(snapshot, key, prev?.price)
          const nextStatus = draftPriceStatus(snapshot, key, prev?.priceStatus)
          if (nextPrice === null && !isPriceOutOfStock(nextStatus)) {
            return false
          }
          return (
            nextPrice !== (prev?.price ?? null) ||
            nextStatus !== normalizePriceStatus(prev?.priceStatus)
          )
        }),
      )
      return 'saved'
    } catch (error) {
      /*
       * 失败分类（S6 + A3 + C15）：
       * - 409 COLLAB_ACTIVE（4093）：该列正在实时协作中，禁止 REST 重试覆写，清理本地覆盖、提示并刷新网格；
       * - 409 / 412 / 428 版本冲突：清理本地旧 version 与覆盖缓存、显式告警并刷新网格拿到新 version，打破无限 412 死循环；
       * - 无 HTTP 状态（网络错误）或 5xx：可重试，按 2 → 4 → 8 → 16 → 30s 退避，最多 5 次；
       * - 其余 4xx（400/422…）：用户可修复（例如负价），自动重试没有意义。
       */
      const reqError = readRequestError(error)
      const isCollabActive = reqError.code === 4093
      const status = reqError.status
      const isVersionConflict =
        !isCollabActive &&
        (status === 409 ||
          status === 412 ||
          status === 428 ||
          reqError.code === 4090 ||
          reqError.code === 4120 ||
          reqError.code === 4280)
      if (isCollabActive || isVersionConflict) {
        pendingCreatedColumnsRef.current.delete(saveKey)
        void queryClient.invalidateQueries({
          queryKey: gridQueryKey(brandName),
        })
      }
      if (!isSameSupplier()) {
        saveRetryRef.current.delete(saveKey)
        return 'failed'
      }
      // 失败保留草稿：用户不必重敲，点重试即可再次提交
      setSaveState((current) => ({ ...current, [brandName]: 'error' }))
      if (isCollabActive) {
        saveRetryRef.current.delete(saveKey)
        clearBrandServerOverrides(brandName)
        message.warning(t('priceCompare.supplierPrice.collabActiveConflict'))
        return 'failed'
      }
      if (isVersionConflict) {
        saveRetryRef.current.delete(saveKey)
        clearBrandServerOverrides(brandName)
        message.warning(
          t('priceCompare.supplierPrice.versionConflict', { name: brandName }),
        )
        return 'failed'
      }
      const transient = status === undefined || status >= 500
      if (transient) {
        const attempt = (saveRetryRef.current.get(saveKey) ?? 0) + 1
        if (attempt <= SAVE_RETRY_DELAYS_MS.length) {
          saveRetryRef.current.set(saveKey, attempt)
          scheduleSave(brandName, SAVE_RETRY_DELAYS_MS[attempt - 1])
        }
      } else {
        saveRetryRef.current.delete(saveKey)
      }
      return 'failed'
    } finally {
      savingRef.current.delete(saveKey)
      /*
       * 只有「同一供应商 + 成功 + 保存期间又有新改动」才续排；
       * 已切到其它供应商时绝不把新供应商的同名品牌草稿提前排期保存。
       */
      if (
        isSameSupplier() &&
        savedOk &&
        draftCount(draftsRef.current[brandName]) > 0
      ) {
        scheduleSave(brandName)
      }
    }
  }

  /**
   * 保存一个品牌。同供应商同品牌已有 in-flight 时复用同一个 Promise，避免「切换前保存」与
   * 800ms 自动保存同时触发两次整列 PUT；返回值用于决定是否允许离开当前供应商。
   */
  const saveBrand = (brandName: string): Promise<BrandSaveOutcome> => {
    const saveKey = saveKeyOf(supplierIdRef.current, brandName)
    const inFlight = savingPromiseRef.current.get(saveKey)
    if (inFlight) return inFlight
    const existingTimer = timersRef.current.get(brandName)
    if (existingTimer) {
      clearTimeout(existingTimer)
      timersRef.current.delete(brandName)
    }
    const promise = runSaveBrand(brandName)
    savingPromiseRef.current.set(saveKey, promise)
    return promise.finally(() => {
      if (savingPromiseRef.current.get(saveKey) === promise) {
        savingPromiseRef.current.delete(saveKey)
      }
    })
  }

  /**
   * 草稿恢复 effect 早于 `scheduleSave` 定义（它依赖后面的 saveBrand），
   * 用 ref 转发：每次渲染后同步成最新实现，effect 里调用拿到的永远是最新闭包。
   */
  const scheduleSaveRef = useRef<(brandName: string) => void>(() => {})

  const scheduleSave = (
    brandName: string,
    delayMs: number = AUTOSAVE_DELAY_MS,
  ) => {
    // 协作表不经 REST 落库：连排期都免了，避免切到协作后还有迟到的整列 PUT
    if (collabListIdOf(brandName)) return
    /*
     * 价格表尚未全部加载成功前不排保存：此时 byBrand 里还没有列，saveBrand 会误走
     * addSupplierPriceColumn 新建列（S13）。草稿留在内存/localStorage，加载成功后再排期。
     */
    if (!gridsReady) return
    const timers = timersRef.current
    const existing = timers.get(brandName)
    if (existing) clearTimeout(existing)
    timers.set(
      brandName,
      setTimeout(() => {
        timers.delete(brandName)
        void saveBrand(brandName)
      }, delayMs),
    )
  }

  /*
   * 渲染期写 ref 会破坏并发渲染与 React Compiler 的优化假设（见「自动保存」段约束），
   * 因此改到 layout effect 里同步：草稿恢复等子 effect 在 layout effect 之后执行，
   * 调用 ref 时拿到的已是最新闭包。
   */
  useLayoutEffect(() => {
    // 不写依赖数组：scheduleSave 是普通函数、每次渲染都会换身份；这里要的就是「每次渲染后同步最新闭包」。
    // （写成 [scheduleSave] 会被 biome 的 useExhaustiveDependencies 判为不稳定依赖。）
    scheduleSaveRef.current = scheduleSave
  })

  /*
   * 草稿恢复后的自动保存要等价格表全部加载成功：否则 saveBrand 读不到列，
   * 会把「还没读到」误判成「未建列」去 addSupplierPriceColumn 新建（S13）。
   * gridsReady 由 false→true 或恢复完成时触发一次；之后的新编辑走 updateCell 的 scheduleSave。
   */
  useEffect(() => {
    if (!supplierId || draftsRestoredFor !== supplierId) return
    if (!gridsReady) return
    for (const brandName of Object.keys(draftsRef.current)) {
      if (draftCount(draftsRef.current[brandName]) > 0) {
        scheduleSaveRef.current(brandName)
      }
    }
  }, [draftsRestoredFor, gridsReady, supplierId])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  /** 一格当前有效价格（渲染期读态：协作态优先读 Y.Doc，其余读草稿 → 已保存 → 服务端）。 */
  const effectiveCellValue = (
    brandName: string,
    rowKey: string,
  ): number | null => {
    const collabListId = collabListIdOf(brandName)
    if (collabListId) {
      const collabPrice = collab.priceOf(
        collabListId,
        collabCellKeyOfRowKey(rowKey),
      )
      if (collabPrice !== undefined) return collabPrice
    }
    return cellValueAt({ brandName, rowKey })
  }

  const effectiveCellValueAt = (address: GridAddress): number | null =>
    effectiveCellValue(address.brandName, address.rowKey)

  /** 一格当前有效价格状态（渲染期读态：协作态优先读 Y.Doc，其余读草稿 → 已保存 → 服务端）。 */
  const effectiveCellStatus = (brandName: string, rowKey: string): string => {
    const collabListId = collabListIdOf(brandName)
    if (collabListId) {
      const collabStatus = collab.statusOf(
        collabListId,
        collabCellKeyOfRowKey(rowKey),
      )
      if (collabStatus !== undefined) return normalizePriceStatus(collabStatus)
    }
    return cellStatusAt({ brandName, rowKey })
  }

  const effectiveCellStatusAt = (address: GridAddress): string =>
    effectiveCellStatus(address.brandName, address.rowKey)

  /** 事件期读取该格已落库价格（不依赖未提交渲染态）。 */
  const persistedPriceOf = (brandName: string, rowKey: string): number | null =>
    savedValuesRef.current[brandName]?.[rowKey] ??
    byBrandRef.current.cells.get(brandName)?.get(rowKey)?.price ??
    null

  /** 事件期读取该格已落库状态（不依赖未提交渲染态）。 */
  const persistedStatusOf = (brandName: string, rowKey: string): string =>
    normalizePriceStatus(
      savedStatusesRef.current[brandName]?.[rowKey] ??
        byBrandRef.current.cells.get(brandName)?.get(rowKey)?.priceStatus,
    )

  /** 事件期读取该格最新有效价格（含同拍刚写入的草稿与协作文档）。 */
  const latestCellValueAt = (address: GridAddress): number | null => {
    const collabListId = collabListIdOf(address.brandName)
    if (collabListId) {
      const collabPrice = collab.priceOf(
        collabListId,
        collabCellKeyOfRowKey(address.rowKey),
      )
      if (collabPrice !== undefined) return collabPrice
    }
    return draftPrice(
      draftsRef.current[address.brandName],
      address.rowKey,
      persistedPriceOf(address.brandName, address.rowKey) ?? undefined,
    )
  }

  /** 事件期读取该格最新有效价格状态（含同拍刚写入的草稿与协作文档）。 */
  const latestCellStatusAt = (address: GridAddress): string => {
    const collabListId = collabListIdOf(address.brandName)
    if (collabListId) {
      const collabStatus = collab.statusOf(
        collabListId,
        collabCellKeyOfRowKey(address.rowKey),
      )
      if (collabStatus !== undefined) return normalizePriceStatus(collabStatus)
    }
    return draftPriceStatus(
      draftsRef.current[address.brandName],
      address.rowKey,
      persistedStatusOf(address.brandName, address.rowKey),
    )
  }

  /**
   * 当前展示的类别表：开启「只看已报/缺货」时隐藏该表内全空的规格行（保留已报与无价缺货行），
   * 选区坐标、方向键、粘贴与表格渲染共用这一份口径，避免索引错位。
   */
  const displayCategoryGroups = (() => {
    if (!onlyQuoted) return categoryGroups
    return categoryGroups.map((group) => ({
      ...group,
      sheets: group.sheets.map((sheet) => {
        const rows = sheet.rows.filter((row) =>
          sheet.cellColumns.some((column) => {
            if (
              !catalogHas(
                group.category,
                column.brandName,
                column.material,
                row.spec,
                column.length,
              )
            ) {
              return false
            }
            const key = quoteRowKey(
              leafOfSpec(column, row.spec, group.category),
            )
            return (
              effectiveCellValue(column.brandName, key) !== null ||
              isPriceOutOfStock(effectiveCellStatus(column.brandName, key))
            )
          }),
        )
        const indexBySpec = new Map<number, number>()
        for (const [index, row] of rows.entries()) {
          indexBySpec.set(row.spec, index)
        }
        return { ...sheet, rows, indexBySpec }
      }),
    }))
  })()

  /**
   * 按当前可见表的 spec 身份重映射选区（A2）：
   * 开启「只看已报/缺货」后若清空某行并同步触发 onMove(1)，旧下标会在重渲染后左移；
   * 这里按 spec 找回新下标（或原行已消失时归 null），彻底杜绝误删/误标错行及「已选 0 格」越界残留。
   */
  const effectiveSelection: GridSelection | null = (() => {
    if (!selection) return null
    const group = displayCategoryGroups.find(
      (item) => item.categoryName === selection.category,
    )
    const sheet = group?.sheets.find(
      (item) => item.material === selection.material,
    )
    if (!group || !sheet) return null
    return remapSelectionBySpecs(selection, sheet.rows, sheet.indexBySpec)
  })()
  /** 归一化后的选区矩形；批量清空 / 填充 / 拖拽高亮都读它，避免各处各算一遍。 */
  const selectedBounds = effectiveSelection
    ? selectionBounds(effectiveSelection)
    : null
  useEffect(() => {
    if (selection && effectiveSelection !== selection) {
      setSelection(effectiveSelection)
    }
  }, [effectiveSelection, selection])

  /** 切换「只看已报/缺货」紧凑视图：同步写本机偏好，并清选区避免旧行号越界。 */
  const toggleOnlyQuoted = (next: boolean) => {
    setOnlyQuoted(next)
    writeOnlyQuotedPref(next)
    setSelection(null)
  }

  /**
   * 全部写格入口的唯一收敛处（逐格输入 / 基价自动补全 / 粘贴 / 清空 / 填充 / 批量调价 / 缺货切换）：
   *
   * <ul>
   *   <li>支持三态缺货语义（空 / 无价缺货 `price=null, OUT_OF_STOCK` / 有价缺货）；</li>
   *   <li>协作表按 listId 合并为单次 Yjs 事务（清空时显式清 `remark: ''`），REST 表落草稿并排自动保存；</li>
   *   <li>返回本次实际发生改动的格数（供 Ctrl+D/R 精确判定是否弹出提示）。</li>
   * </ul>
   */
  const commitCellChanges = (mutations: readonly CellMutation[]): number => {
    if (!canEdit || mutations.length === 0) return 0
    // 同批写入出现重复坐标时合并字段（后写覆盖前写），避免重复读取导致 before 失真
    const deduped = new Map<string, CellMutation>()
    for (const item of mutations) {
      const key = `${item.brandName}\u0000${item.rowKey}`
      const prev = deduped.get(key)
      deduped.set(key, prev ? { ...prev, ...item } : item)
    }

    const nextDrafts: Record<string, BrandDraft> = { ...draftsRef.current }
    const restEdits: QuoteCellEdit[] = []
    const touchedRestBrands = new Set<string>()
    const collabWrites: CollabBatchCellWrite[] = []

    for (const cell of deduped.values()) {
      const beforePrice = latestCellValueAt(cell)
      const beforeStatus = latestCellStatusAt(cell)
      const hasPriceField = 'price' in cell && cell.price !== undefined
      const afterPrice = hasPriceField ? (cell.price ?? null) : beforePrice
      const rawAfterStatus =
        cell.priceStatus !== undefined
          ? normalizePriceStatus(cell.priceStatus)
          : afterPrice === null && hasPriceField
            ? PRICE_STATUS_NORMAL
            : beforeStatus
      // 仅允许 price !== null 或 status === OUT_OF_STOCK；其余空单元格状态归一为 NORMAL
      const afterStatus =
        afterPrice === null && !isPriceOutOfStock(rawAfterStatus)
          ? PRICE_STATUS_NORMAL
          : rawAfterStatus
      // 原本就是空格且目标仍为普通空格（如对空格尝试设 NORMAL）：跳过
      if (
        beforePrice === null &&
        afterPrice === null &&
        !isPriceOutOfStock(beforeStatus) &&
        !isPriceOutOfStock(afterStatus)
      ) {
        continue
      }

      const priceChanged = beforePrice !== afterPrice
      const statusChanged = beforeStatus !== afterStatus
      if (!priceChanged && !statusChanged) continue

      const collabListId = collabListIdOf(cell.brandName)
      if (collabListId) {
        if (collab.writable) {
          const cellKey = collabCellKeyOfRowKey(cell.rowKey)
          const patch: CollabCellPatch = {}
          const inDoc = collab.priceOf(collabListId, cellKey) !== undefined
          const clearingCell =
            afterPrice === null && !isPriceOutOfStock(afterStatus)
          if (priceChanged || (!inDoc && statusChanged) || clearingCell) {
            patch.price = afterPrice
          }
          if (statusChanged || clearingCell) {
            patch.priceStatus = afterStatus
          }
          if (clearingCell) {
            // 清空单元格时显式清空 remark，避免重新填价时复活历史备注
            patch.remark = ''
          }
          collabWrites.push({ listId: collabListId, cellKey, patch })
        }
        continue
      }

      if (afterPrice === null && !isPriceOutOfStock(afterStatus)) {
        nextDrafts[cell.brandName] = setDraftCell(
          nextDrafts[cell.brandName],
          cell.rowKey,
          { price: null },
        )
      } else if (afterPrice === null && isPriceOutOfStock(afterStatus)) {
        nextDrafts[cell.brandName] = setDraftCell(
          nextDrafts[cell.brandName],
          cell.rowKey,
          { price: null, priceStatus: PRICE_STATUS_OUT_OF_STOCK },
        )
      } else {
        const patch: CellDraftPatch = {}
        if (priceChanged) patch.price = afterPrice
        if (statusChanged) patch.priceStatus = afterStatus
        nextDrafts[cell.brandName] = setDraftCell(
          nextDrafts[cell.brandName],
          cell.rowKey,
          patch,
        )
      }
      restEdits.push({
        brandName: cell.brandName,
        rowKey: cell.rowKey,
        before: beforePrice,
        after: afterPrice,
        ...(statusChanged ? { beforeStatus, afterStatus } : {}),
      })
      touchedRestBrands.add(cell.brandName)
    }

    const collabListIds =
      collabWrites.length > 0 ? collab.applyBatchCells(collabWrites) : []

    if (touchedRestBrands.size > 0) {
      commitDrafts(nextDrafts)
      for (const brandName of touchedRestBrands) {
        // 用户重新编辑 = 新意图：清掉上轮失败留下的退避计数，按正常防抖保存
        saveRetryRef.current.delete(saveKeyOf(supplierIdRef.current, brandName))
        scheduleSave(brandName)
      }
    }

    const nextHistory = pushEditHistory(historyRef.current, {
      rest: restEdits,
      collabListIds,
    })
    if (nextHistory !== historyRef.current) {
      commitHistory(nextHistory)
    }

    return restEdits.length + collabWrites.length
  }

  const updateCell = (
    brandName: string,
    rowKey: string,
    value: number | null,
  ) => {
    if (!canEdit) return
    const collabListId = collabListIdOf(brandName)
    if (collabListId && !collab.writable) return

    // 缺货格直接录入新价格时自动恢复为正常有货（保留非缺货其它状态不动）
    const currentStatus = latestCellStatusAt({ brandName, rowKey })
    const restoreNormal = value !== null && isPriceOutOfStock(currentStatus)

    // 录入基价规格的正数价格时，按该品牌的「基价 + 加价」规则自动补全其它空格（不覆盖已有价或已标缺货格）
    let fillPlan: { rowKey: string; value: number }[] = []
    const rules = baseRulesByBrand.get(brandName)
    if (value !== null && value > 0 && rules?.base) {
      const [category, material, specText, ...lengthParts] = rowKey.split('|')
      const length = normalizeSupplierPriceLength(
        category,
        lengthParts.join('|'),
      )
      const spec = Number(specText)
      if (
        material &&
        Number.isInteger(spec) &&
        matchesBaseRuleRef(rules.base, { category, material, spec, length })
      ) {
        fillPlan = buildBasePriceFillPlan({
          base: rules.base,
          basePrice: value,
          baseOutOfStock: false,
          items: rules.items,
          specRows: specRowsForBrand(brandName),
          isFilled: (candidateKey) =>
            candidateKey === rowKey ||
            latestCellValueAt({ brandName, rowKey: candidateKey }) !== null ||
            isPriceOutOfStock(
              latestCellStatusAt({ brandName, rowKey: candidateKey }),
            ),
        })
      }
    }

    commitCellChanges([
      {
        brandName,
        rowKey,
        price: value,
        ...(restoreNormal ? { priceStatus: PRICE_STATUS_NORMAL } : {}),
      },
      ...fillPlan.map((cell) => ({
        brandName,
        rowKey: cell.rowKey,
        price: cell.value,
      })),
    ])

    if (fillPlan.length > 0) {
      message.success(
        t('priceCompare.supplierPrice.autoFilled', { count: fillPlan.length }),
      )
    }

    // 异常价纯预警不阻断保存：含 <= 0（不参与比价最低价）、区间异常与偏离同行 >10%
    if (value !== null) {
      const outlier = detectPriceOutlier({
        price: value,
        peerPrices: peerPricesByBrandRowKey.get(brandName)?.get(rowKey) ?? [],
      })
      if (outlier) {
        message.warning(formatOutlierMessage(outlier))
      }
    }
  }

  /* ---------------------------------------------------------------- 操作 */

  /** 判断一条统一时间线记录此刻是否可执行（防止协作重连重建 Y.Doc 后残留不可撤空步）。 */
  const isHistoryEntryActionable = (
    entry: QuoteHistoryEntry,
    direction: 'undo' | 'redo',
  ): boolean => {
    if (entry.rest.length > 0) return true
    return entry.collabListIds.some((listId) =>
      direction === 'undo'
        ? collab.canUndoList(listId)
        : collab.canRedoList(listId),
    )
  }

  const runHistoryStep = (direction: 'undo' | 'redo') => {
    if (!canEdit) return
    let working = historyRef.current
    let actionable: QuoteHistoryEntry | null = null
    let committedHistory = working

    while (true) {
      const popped =
        direction === 'undo' ? popUndoEntry(working) : popRedoEntry(working)
      if (!popped.entry) break
      if (isHistoryEntryActionable(popped.entry, direction)) {
        actionable = popped.entry
        committedHistory = popped.history
        break
      }
      // 已失效的纯协作条目直接丢弃，不推入反向栈
      working =
        direction === 'undo'
          ? { past: popped.history.past, future: working.future }
          : { past: working.past, future: popped.history.future }
      committedHistory = working
    }

    if (committedHistory !== historyRef.current) {
      commitHistory(committedHistory)
    }
    if (!actionable) return

    if (actionable.rest.length > 0) {
      const applied = applyEditHistoryToDrafts(
        draftsRef.current,
        actionable.rest,
        direction,
        {
          shouldOmit: (brandName, rowKey, target, targetStatus) => {
            if (
              savingRef.current.has(saveKeyOf(supplierIdRef.current, brandName))
            )
              return false
            if (target !== persistedPriceOf(brandName, rowKey)) return false
            const persistedStatus = persistedStatusOf(brandName, rowKey)
            const effectiveStatus =
              targetStatus ??
              (target === null
                ? PRICE_STATUS_NORMAL
                : draftPriceStatus(
                    draftsRef.current[brandName],
                    rowKey,
                    persistedStatus,
                  ))
            return effectiveStatus === persistedStatus
          },
        },
      )
      const nextDrafts = { ...applied.drafts }
      // 补正无价缺货格（price=null, priceStatus=OUT_OF_STOCK）的撤销/重做
      for (const edit of actionable.rest) {
        const target = direction === 'undo' ? edit.before : edit.after
        const targetStatus =
          direction === 'undo' ? edit.beforeStatus : edit.afterStatus
        if (target === null && isPriceOutOfStock(targetStatus)) {
          const alreadyPersisted =
            !savingRef.current.has(
              saveKeyOf(supplierIdRef.current, edit.brandName),
            ) &&
            persistedPriceOf(edit.brandName, edit.rowKey) === null &&
            isPriceOutOfStock(persistedStatusOf(edit.brandName, edit.rowKey))
          if (!alreadyPersisted) {
            nextDrafts[edit.brandName] = setDraftCell(
              nextDrafts[edit.brandName],
              edit.rowKey,
              { price: null, priceStatus: PRICE_STATUS_OUT_OF_STOCK },
            )
          }
        }
      }
      commitDrafts(nextDrafts)
      const cleanedBrands: string[] = []
      for (const brandName of applied.touchedBrands) {
        saveRetryRef.current.delete(saveKeyOf(supplierIdRef.current, brandName))
        if (draftCount(nextDrafts[brandName]) > 0) {
          scheduleSave(brandName)
        } else {
          const timer = timersRef.current.get(brandName)
          if (timer) {
            clearTimeout(timer)
            timersRef.current.delete(brandName)
          }
          cleanedBrands.push(brandName)
        }
      }
      if (cleanedBrands.length > 0) {
        setSaveState((current) => {
          let changed = false
          const next = { ...current }
          for (const brandName of cleanedBrands) {
            if (next[brandName] === 'error') {
              next[brandName] = 'idle'
              changed = true
            }
          }
          return changed ? next : current
        })
      }
    }

    if (actionable.collabListIds.length > 0) {
      if (direction === 'undo') collab.undoLists(actionable.collabListIds)
      else collab.redoLists(actionable.collabListIds)
    }

    // 重置单元格本地未提交输入文本，确保界面立即回显撤销/重做后的最新值
    setBulkResetToken((token) => token + 1)
  }

  const undo = () => runHistoryStep('undo')
  const redo = () => runHistoryStep('redo')

  /** 切到某个供应商前先清空这一屏的临时状态（草稿、历史、选区、新建列缓存）。 */
  const resetBoardState = () => {
    /*
     * 先删本地草稿再清内存：只清内存的话 localStorage 还留着，切回这家供应商时
     * 又会提示「已恢复 N 格草稿」，用户明明已经在「放弃草稿并切换」里放弃过（实测反馈）。
     */
    if (supplierId) {
      writeDrafts(supplierId, {})
      const prefix = `${supplierId}\u0000`
      for (const key of [...pendingCreatedColumnsRef.current.keys()]) {
        if (key.startsWith(prefix)) pendingCreatedColumnsRef.current.delete(key)
      }
    }
    commitDrafts({})
    // 上一个供应商的自动保存计时器不能跨供应商触发：清空后由当前草稿重新排期，
    // 否则迟到的一次 saveBrand 会拿新供应商的草稿提前落库（保存提示也会错位）。
    for (const timer of timersRef.current.values()) clearTimeout(timer)
    timersRef.current.clear()
    savedGridSnapshotRef.current.clear()
    commitHistory(EMPTY_EDIT_HISTORY)
    commitSavedValues(() => ({}))
    commitSavedStatuses(() => ({}))
    setColumns({})
    setCollabLastEditedByBrand({})
    setSaveState({})
    // 材质 tab 是上一个供应商的数据形状（有的供应商直条只有 HRB400E），不能带过去
    setActiveMaterialByCategory({})
    // 选区坐标只对上一家供应商的表有意义
    setSelection(null)
    setBatchOpen(false)
    setBatchText('')
    setBaseRuleBrand(null)
  }

  /**
   * 把当前供应商所有品牌草稿及在途保存循环冲刷至完全落库；返回是否允许离开。
   *
   * <p>为什么必须循环冲刷：若用户在某次自动保存仍在途时又改了其它格并立刻切供应商，
   * 第一轮只能等到旧的 in-flight Promise 完成，新改动的格还留在 `draftsRef` 里；
   * 下一轮立刻补发一次保存，直到无在途请求且无残留草稿才放行 `resetBoardState`。</p>
   */
  const saveDraftsBeforeLeave = async (): Promise<boolean> => {
    if (collab.hasUnsyncedChanges) return false
    const currentSupplierId = supplierIdRef.current
    if (!currentSupplierId) return true
    const prefix = `${currentSupplierId}\u0000`
    for (let round = 0; round < 10; round += 1) {
      if (supplierIdRef.current !== currentSupplierId) return false
      const draftBrands = new Set(
        Object.keys(draftsRef.current).filter(
          (brandName) =>
            !collabListIdOf(brandName) &&
            draftCount(draftsRef.current[brandName]) > 0,
        ),
      )
      const inFlightPromises: Promise<BrandSaveOutcome>[] = []
      const inFlightBrands = new Set<string>()
      for (const [key, promise] of savingPromiseRef.current.entries()) {
        if (!key.startsWith(prefix)) continue
        const brandName = key.slice(prefix.length)
        inFlightBrands.add(brandName)
        inFlightPromises.push(promise)
      }
      const tasks: Promise<BrandSaveOutcome>[] = [...inFlightPromises]
      for (const brandName of draftBrands) {
        if (!inFlightBrands.has(brandName)) {
          tasks.push(saveBrand(brandName))
        }
      }
      if (tasks.length === 0) return !collab.hasUnsyncedChanges
      const outcomes = await Promise.all(tasks)
      if (!outcomes.every((outcome) => outcome !== 'failed')) {
        return false
      }
    }
    return (
      !collab.hasUnsyncedChanges &&
      Object.keys(draftsRef.current).every(
        (brandName) =>
          Boolean(collabListIdOf(brandName)) ||
          draftCount(draftsRef.current[brandName]) === 0,
      )
    )
  }

  /**
   * 切换供应商前先保存（P1-1）。
   *
   * <p>成功或无需保存 → 直接执行切换动作；仍有失败或存在离线未同步协作改动 → 弹「重试 / 放弃并切换 / 取消」。</p>
   */
  const requestLeave = (run: () => void) => {
    void (async () => {
      const saved = await saveDraftsBeforeLeave()
      if (saved) {
        run()
        return
      }
      setPendingLeave({ run })
    })()
  }

  /** 弹窗里的重试：再存一轮，全部成功才放行；仍失败则保持弹窗。 */
  const retryPendingLeave = async () => {
    const pending = pendingLeave
    if (!pending) return
    const saved = await saveDraftsBeforeLeave()
    if (!saved) return
    pending.run()
    setPendingLeave(null)
  }

  /** 下拉切换供应商：有未保存草稿时先尝试保存，失败才弹三选一确认。 */
  const switchSupplier = (nextSupplierId: string) => {
    if (!nextSupplierId || nextSupplierId === supplierId) return
    requestLeave(() => {
      resetBoardState()
      setActiveSupplierId(nextSupplierId)
    })
  }

  /* ------------------------------------------------------------ Excel 式选区操作 */

  /**
   * 一张表的「(行下标, 列下标) → 可写格子」查表。
   *
   * <p>批量计划（清空 / 填充 / 批量调价）只认坐标，格子是否存在由这里回答：商品资料里没有的
   * 「品牌 + 材质 + 定尺 + 规格」组合连输入框都没有，必须跳过而不是写脏键。</p>
   */
  const lookupOfSheet =
    (group: CategoryGroup, sheet: CategorySheet): GridLookup =>
    (row, col) => {
      const column = sheet.cellColumns[col]
      const specRow = sheet.rows[row]
      if (!column || !specRow) return null
      if (
        !catalogHas(
          group.category,
          column.brandName,
          column.material,
          specRow.spec,
          column.length,
        )
      ) {
        return null
      }
      return {
        brandName: column.brandName,
        rowKey: quoteRowKey(leafOfSpec(column, specRow.spec, group.category)),
      }
    }

  /**
   * 一次写入多格：清空 / 填充 / 批量调价共用。
   *
   * <p>合并成**一条**撤销记录（`commitCellChanges` 只 push 一次历史），并按受影响品牌排队自动保存 ——
   * 逐格写会让 Ctrl+Z 要按十几次才能回到操作前。</p>
   */
  /**
   * 批量写格的**唯一分岔点**：协作表写 Y.Doc，其余表落草稿并排队 REST 保存。
   *
   * <p>逐格输入之外的写入口（粘贴 / 清空 / 填充 / 批量调价）都走这里，
   * 避免每处各写一遍"协作还是 REST"的判断（同一口径只在一处）。</p>
   */
  const writeCellValues = (cells: readonly GridCellValue[]) => {
    commitCellChanges(
      cells.map(({ brandName, rowKey, value }) => ({
        brandName,
        rowKey,
        price: value,
      })),
    )
  }

  const applyBulkValues = (cells: readonly GridCellValue[]) => {
    if (!cells.length) return
    writeCellValues(cells)
    // 让格子里正在输入的算式文本失效：值已经被批量操作覆盖掉了
    setBulkResetToken((token) => token + 1)
  }

  /** 选区所在的表；与当前可见表对不上（切表 / 换供应商后的残留）时返回 null。 */
  const selectionTarget = (): {
    group: CategoryGroup
    sheet: CategorySheet
    bounds: SelectionBounds
  } | null => {
    if (!effectiveSelection) return null
    const group = displayCategoryGroups.find(
      (item) => item.categoryName === effectiveSelection.category,
    )
    const sheet = group?.sheets.find(
      (item) => item.material === effectiveSelection.material,
    )
    if (!group || !sheet) return null
    return { group, sheet, bounds: selectionBounds(effectiveSelection) }
  }

  /**
   * 选区里**真正可写**的格子（商品资料里没有的组合连输入框都没有）。
   *
   * <p>「已选 N 格」、批量按钮的可用状态、Ctrl+D/Ctrl+R 的拦截条件都读它 ——
   * 按矩形面积算会把不存在的格子算进去，于是按钮亮着却什么也做不了。</p>
   */
  const selectionWritableCells = (() => {
    const target = selectionTarget()
    if (!target) return []
    return listSelectionCells({
      bounds: target.bounds,
      lookup: lookupOfSheet(target.group, target.sheet),
    })
  })()
  const selectionWritableCount = selectionWritableCells.length

  /**
   * 选区内可写格子的缺货状态分类（右键菜单、工具栏按钮与切换动作共用同一口径）：
   * 支持对空格直接标记「无价缺货」（`price=null, OUT_OF_STOCK`），也支持恢复有货/清回空。
   */
  const selectionPricedSummary = (() => {
    const normal: GridAddress[] = []
    const outOfStock: GridAddress[] = []
    for (const { address } of selectionWritableCells) {
      if (isPriceOutOfStock(effectiveCellStatusAt(address))) {
        outOfStock.push(address)
      } else {
        normal.push(address)
      }
    }
    return {
      normal,
      outOfStock,
      pricedCount: normal.length + outOfStock.length,
    }
  })()

  /**
   * 批量/单格标记缺货或恢复有货（记为一步撤销/重做）：
   * - 标记缺货：已报价保留原价 + `OUT_OF_STOCK`；空格写 `price: null, priceStatus: 'OUT_OF_STOCK'`；
   * - 恢复有货：已报价恢复保留价 + `NORMAL`；无价缺货格恢复为空（`price: null, priceStatus: 'NORMAL'`）。
   */
  const applySelectionPriceStatus = (
    targetStatus: typeof PRICE_STATUS_OUT_OF_STOCK | typeof PRICE_STATUS_NORMAL,
  ) => {
    if (!canEdit) return
    const mutations: CellMutation[] = []
    for (const { address } of selectionWritableCells) {
      const currentPrice = latestCellValueAt(address)
      const currentOutOfStock = isPriceOutOfStock(latestCellStatusAt(address))
      if (targetStatus === PRICE_STATUS_OUT_OF_STOCK && !currentOutOfStock) {
        mutations.push({
          ...address,
          ...(currentPrice === null ? { price: null } : {}),
          priceStatus: PRICE_STATUS_OUT_OF_STOCK,
        })
      } else if (targetStatus === PRICE_STATUS_NORMAL && currentOutOfStock) {
        mutations.push({
          ...address,
          ...(currentPrice === null ? { price: null } : {}),
          priceStatus: PRICE_STATUS_NORMAL,
        })
      }
    }
    if (mutations.length === 0) return
    const changed = commitCellChanges(mutations)
    if (changed === 0) return
    setBulkResetToken((token) => token + 1)
    message.success(
      targetStatus === PRICE_STATUS_OUT_OF_STOCK
        ? t('priceCompare.supplierPrice.markedOutOfStock', {
            count: changed,
          })
        : t('priceCompare.supplierPrice.restoredInStock', {
            count: changed,
          }),
    )
  }

  /** Delete：清空选区内有价或无价缺货的格子（纯空格不算清空，免得草稿里塞一堆 null）。 */
  const clearSelectedCells = () => {
    const target = selectionTarget()
    if (!canEdit || !target) return
    const mutations: CellMutation[] = []
    for (const { address } of selectionWritableCells) {
      const hasPrice = latestCellValueAt(address) !== null
      const isOos = isPriceOutOfStock(latestCellStatusAt(address))
      if (!hasPrice && !isOos) continue
      mutations.push({
        ...address,
        price: null,
        priceStatus: PRICE_STATUS_NORMAL,
      })
    }
    if (!mutations.length) {
      message.info(t('priceCompare.supplierPrice.clearNothing'))
      return
    }
    const changed = commitCellChanges(mutations)
    if (changed > 0) {
      setBulkResetToken((token) => token + 1)
      message.success(
        t('priceCompare.supplierPrice.clearApplied', {
          count: changed,
        }),
      )
    }
  }

  /**
   * 框选后的**单元格右键菜单**（批量调价 / 标记缺货 / 恢复有货 / 清空价格）。
   *
   * <p>为什么只在「多格框选」时接管右键：价格格本身是可编辑 input，单格右键应当保留
   * 浏览器原生菜单（粘贴 / 检查等）——这也是本仓库上下文菜单契约的要求（参见 `SheetPanel`：
   * 右键可编辑输入控件时放行原生菜单）。而用户框选出一片单元格之后，意图已经从"编辑这一格"
   * 变成"对这一片做批量操作"，此时右键弹出批量菜单才符合预期，与 Excel 一致。</p>
   *
   * <p>菜单复用 {@link ContextMenu}（antd Dropdown 封装）：可访问名、打开后焦点进首项、
   * Escape 关闭并把焦点还给原格子，都走同一份 APG 契约；`disabled` 时 antd 不拦截事件，
   * 原生右键菜单照常出现。</p>
   */
  const selectionMenuItems: MenuProps['items'] = [
    {
      key: 'bulk-adjust',
      label: t('priceCompare.supplierPrice.menuBatchAdjust'),
    },
    ...(selectionPricedSummary.normal.length > 0
      ? [
          {
            key: 'mark-out-of-stock',
            label: t('priceCompare.supplierPrice.markOutOfStock'),
          },
        ]
      : []),
    ...(selectionPricedSummary.outOfStock.length > 0
      ? [
          {
            key: 'restore-in-stock',
            label: t('priceCompare.supplierPrice.restoreInStock'),
          },
        ]
      : []),
    {
      key: 'clear-prices',
      label: t('priceCompare.supplierPrice.menuClearPrices'),
      // 清空是破坏性动作：与列表页删除项同一约定（danger 语义色），但不清空就无法批量重填
      danger: true,
    },
  ]

  const handleSelectionMenuClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'bulk-adjust') {
      // 与 tab 栏「批量调价」按钮同一份状态：清掉上次输入，打开同一个弹层
      setBatchText('')
      setBatchOpen(true)
      return
    }
    if (key === 'mark-out-of-stock') {
      applySelectionPriceStatus(PRICE_STATUS_OUT_OF_STOCK)
      return
    }
    if (key === 'restore-in-stock') {
      applySelectionPriceStatus(PRICE_STATUS_NORMAL)
      return
    }
    if (key === 'clear-prices') {
      clearSelectedCells()
    }
  }

  /**
   * 这张表上是否有"可执行批量动作的框选"。
   *
   * <p>选区只属于一个品类 + 一种材质（`selection.category/material`），因此只有选区
   * 所属的那张表才接管右键；其它材质表、以及单格选区，都放行原生菜单。</p>
   */
  const selectionMenuActiveHere = (
    group: CategoryGroup,
    sheet: CategorySheet,
  ) =>
    canEdit &&
    effectiveSelection !== null &&
    effectiveSelection.category === group.categoryName &&
    effectiveSelection.material === sheet.material &&
    selectionWritableCount > 1

  /** Ctrl+D / Ctrl+R：把选区首行向下 / 首列向右填满（写入新价覆盖缺货格时自动恢复正常有货，仅实际改动 > 0 才提示）。 */
  const fillSelectedCells = (mode: 'down' | 'right') => {
    const target = selectionTarget()
    if (!canEdit || !target) return
    const plan = buildFillPlan({
      bounds: target.bounds,
      mode,
      lookup: lookupOfSheet(target.group, target.sheet),
      valueOf: latestCellValueAt,
    })
    const changed = plan.cells.length
      ? commitCellChanges(
          plan.cells.map(({ brandName, rowKey, value }) => {
            const restoreNormal =
              value !== null &&
              isPriceOutOfStock(latestCellStatusAt({ brandName, rowKey }))
            return {
              brandName,
              rowKey,
              price: value,
              ...(restoreNormal ? { priceStatus: PRICE_STATUS_NORMAL } : {}),
            }
          }),
        )
      : 0
    if (changed > 0) {
      setBulkResetToken((token) => token + 1)
      message.success(
        t('priceCompare.supplierPrice.fillApplied', {
          count: changed,
        }),
      )
    }
    if (plan.skipped > 0) {
      message.warning(
        t('priceCompare.supplierPrice.fillSkipped', { count: plan.skipped }),
      )
    }
  }

  /**
   * 算式失败的原因 → 提示文案。
   *
   * <p>「除以 0」与「语法错误」要分开报：一个能改（换个除数）、一个只能重敲；
   * 「没有基价」也不是算式写错，而是这一格还没有价格可作基准。</p>
   */
  const reportFormulaFailure = (failure: {
    reason: FormulaFailureReason | 'invalid'
    text: string
  }) => {
    if (failure.reason === 'no-base') {
      message.warning(t('priceCompare.supplierPrice.formulaNoBase'))
      return
    }
    if (failure.reason === 'divide-by-zero') {
      message.warning(t('priceCompare.supplierPrice.formulaDivideByZero'))
      return
    }
    if (failure.reason === 'negative') {
      message.warning(t('priceCompare.supplierPrice.formulaNegative'))
      return
    }
    message.warning(
      t('priceCompare.supplierPrice.formulaInvalid', { text: failure.text }),
    )
  }

  /** 格子里回车：求值一条算式并落草稿；成功返回结果，失败返回 null（提示已弹出）。 */
  const applyCellFormula = (
    brandName: string,
    rowKey: string,
    text: string,
  ): number | null => {
    const result = evaluatePriceFormula(text, {
      base: latestCellValueAt({ brandName, rowKey }),
    })
    if (!result.ok) {
      reportFormulaFailure({ reason: result.reason, text })
      return null
    }
    const value = roundPrice(result.value)
    updateCell(brandName, rowKey, value)
    return value
  }

  /**
   * 计算批量调价方案（弹窗实时预览与提交落库共用同一口径，避免两套计算逻辑分叉）。
   *
   * <p>相对调价（`+50`/`-20`/`*1.02`）仅调整已有价的格子并保留缺货状态；
   * 直接设绝对价（如 `3300`）覆盖已有价与无价缺货格，并自动恢复 `OUT_OF_STOCK → NORMAL`。</p>
   */
  const computeBatchAdjustPlan = (
    rawText: string,
  ):
    | {
        ok: true
        relative: boolean
        cells: { address: GridAddress; before: number | null; after: number }[]
      }
    | { ok: false; reason: FormulaFailureReason | 'empty' } => {
    const text = rawText.trim()
    if (!text) return { ok: false, reason: 'empty' }
    // 以运算符开头 = 在该格当前值上调整；否则整块设为该价
    const relative = /^[+\-*/]/.test(text)
    /*
     * 「直接设价」不再用 Number()：与粘贴 / 单格同一口径走 evaluatePriceFormula，
     * ￥/¥/逗号/`=` 去噪，负数与非法算式按各自 reason 拒绝（S7）。
     */
    const absoluteResult = relative ? null : evaluatePriceFormula(text)
    if (absoluteResult && !absoluteResult.ok) {
      return { ok: false, reason: absoluteResult.reason }
    }
    const absolute = absoluteResult?.ok ? absoluteResult.value : 0
    const next: {
      address: GridAddress
      before: number | null
      after: number
    }[] = []
    for (const cell of selectionWritableCells) {
      const current = effectiveCellValueAt(cell.address)
      const isOos = isPriceOutOfStock(effectiveCellStatusAt(cell.address))
      if (relative) {
        // 相对调价只改「本来有价」的格子
        if (current === null) continue
        const result = evaluatePriceFormula(text, { base: current })
        if (!result.ok) {
          return { ok: false, reason: result.reason }
        }
        next.push({
          address: cell.address,
          before: current,
          after: roundPrice(result.value),
        })
        continue
      }
      // 直接设绝对价：跳过纯空格，但覆盖有价格与无价缺货格并自动恢复有货
      if (current === null && !isOos) continue
      next.push({
        address: cell.address,
        before: current,
        after: roundPrice(absolute),
      })
    }
    return { ok: true, relative, cells: next }
  }

  /** 批量调价：逐格求值后一次落草稿；任何一格不合法都保持弹窗打开让用户改。 */
  const applyBatchAdjust = () => {
    const target = selectionTarget()
    if (!canEdit || !target) return
    const text = batchText.trim()
    const plan = computeBatchAdjustPlan(text)
    if (!plan.ok) {
      if (plan.reason === 'empty') {
        // 空输入不是「什么都不发生」：确认按钮已禁用，但回车仍会走到这里。
        // 复用 batchAdjustHint 提示可填什么，不静默返回。
        message.info(t('priceCompare.supplierPrice.batchAdjustHint'))
        return
      }
      reportFormulaFailure({ reason: plan.reason, text })
      return
    }
    if (!plan.cells.length) {
      message.info(t('priceCompare.supplierPrice.batchAdjustNothing'))
      setBatchOpen(false)
      return
    }
    commitCellChanges(
      plan.cells.map(({ address, after }) => {
        const restoreNormal =
          !plan.relative && isPriceOutOfStock(latestCellStatusAt(address))
        return {
          ...address,
          price: after,
          ...(restoreNormal ? { priceStatus: PRICE_STATUS_NORMAL } : {}),
        }
      }),
    )
    setBulkResetToken((token) => token + 1)
    message.success(
      t('priceCompare.supplierPrice.batchAdjustApplied', {
        count: plan.cells.length,
      }),
    )
    setBatchOpen(false)
  }

  /** 点格子：普通单击 = 单格选区；Shift+单击 = 从 anchor 扩展（仅同一张表）。 */
  const selectOnPointerDown = (
    event: ReactPointerEvent<HTMLInputElement>,
    category: string,
    material: string,
    row: number,
    col: number,
    spec: number,
  ) => {
    // 只响应左键：右键要留给上下文菜单，中键留给浏览器
    if (event.button !== 0) return
    draggingRef.current = true
    const point = { row, col }
    setSelection((current) => {
      const sheet = displayCategoryGroups
        .find((item) => item.categoryName === category)
        ?.sheets.find((item) => item.material === material)
      const base =
        current &&
        current.category === category &&
        current.material === material &&
        sheet
          ? remapSelectionBySpecs(current, sheet.rows, sheet.indexBySpec)
          : current
      return event.shiftKey &&
        base?.category === category &&
        base.material === material
        ? extendSelection(base, point, spec)
        : selectSingle(category, material, point, spec)
    })
  }

  /** 拖过其它格子：拖拽中才扩展焦点，且只在同一张表内（跨表的行/列下标不可比）。 */
  const extendSelectionTo = (
    category: string,
    material: string,
    row: number,
    col: number,
    spec: number,
  ) => {
    if (!draggingRef.current) return
    const point = { row, col }
    setSelection((current) =>
      current && current.category === category && current.material === material
        ? extendSelection(current, point, spec)
        : current,
    )
  }

  /** 聚焦一个格子并全选内容（Tab / 方向键 / Enter 共用；定位键就是 `data-grid-cell`）。 */
  const focusGridCell = (id: string): boolean => {
    const node = document.querySelector<HTMLInputElement>(
      `input[data-grid-cell="${id}"]`,
    )
    if (!node) return false
    node.focus()
    node.select()
    return true
  }

  /** 同一列里上下移动（↑ / ↓ / 回车）：自动跳过不可填「—」格，直到命中可编辑格或表界。 */
  const moveWithinColumn = (
    group: CategoryGroup,
    sheet: CategorySheet,
    columnIndex: number,
    spec: number,
    delta: 1 | -1,
  ): boolean => {
    const index = sheet.indexBySpec.get(spec) ?? -1
    const column = sheet.cellColumns[columnIndex]
    if (index < 0 || !column) return false
    for (
      let nextIndex = index + delta;
      nextIndex >= 0 && nextIndex < sheet.rows.length;
      nextIndex += delta
    ) {
      const target = sheet.rows[nextIndex]
      if (!target) continue
      if (
        !catalogHas(
          group.category,
          column.brandName,
          column.material,
          target.spec,
          column.length,
        )
      ) {
        continue
      }
      return focusGridCell(
        cellKey(
          columnIndex,
          quoteRowKey(leafOfSpec(column, target.spec, group.category)),
        ),
      )
    }
    return false
  }

  /** 同一行里左右移动（← / →）：自动跳过不可填「—」格，直到命中可编辑格或表界。 */
  const moveWithinRow = (
    group: CategoryGroup,
    sheet: CategorySheet,
    rowIndex: number,
    columnIndex: number,
    delta: 1 | -1,
  ): boolean => {
    const row = sheet.rows[rowIndex]
    if (!row) return false
    for (
      let nextCol = columnIndex + delta;
      nextCol >= 0 && nextCol < sheet.cellColumns.length;
      nextCol += delta
    ) {
      const column = sheet.cellColumns[nextCol]
      if (!column) continue
      if (
        !catalogHas(
          group.category,
          column.brandName,
          column.material,
          row.spec,
          column.length,
        )
      ) {
        continue
      }
      return focusGridCell(
        cellKey(
          nextCol,
          quoteRowKey(leafOfSpec(column, row.spec, group.category)),
        ),
      )
    }
    return false
  }

  /** Tab / Shift+Tab：行优先走到下一个可写格（跳过不存在的格子，走到末尾不回环）。 */
  const moveToNextCell = (
    group: CategoryGroup,
    sheet: CategorySheet,
    rowIndex: number,
    columnIndex: number,
    backward: boolean,
  ): boolean => {
    const point = nextCell({
      rows: sheet.rows.length,
      cols: sheet.cellColumns.length,
      current: { row: rowIndex, col: columnIndex },
      step: backward ? -1 : 1,
      exists: (candidate) => {
        const column = sheet.cellColumns[candidate.col]
        const row = sheet.rows[candidate.row]
        if (!column || !row) return false
        return catalogHas(
          group.category,
          column.brandName,
          column.material,
          row.spec,
          column.length,
        )
      },
    })
    if (!point) return false
    const column = sheet.cellColumns[point.col]
    const row = sheet.rows[point.row]
    if (!column || !row) return false
    return focusGridCell(
      cellKey(
        point.col,
        quoteRowKey(leafOfSpec(column, row.spec, group.category)),
      ),
    )
  }

  /**
   * Shift+方向键扩选：右键批量菜单（Shift+F10）的**键盘等价入口**（WCAG 2.1.1）。
   *
   * <p>只挪选区的焦点端、不挪 DOM 焦点：焦点一旦离开选区，`onFocusCell` 就会把选区收成单格；
   * 留在原格还让 Shift+F10 / Esc 有一个稳定的落点。与 Excel 一致，越过不存在的占位格也算一步。</p>
   *
   * @returns 是否处理了该按键（未处理时交还浏览器默认行为）
   */
  const extendSelectionByKey = (key: string): boolean => {
    const delta = SHIFT_ARROW_DELTAS[key]
    const target = selectionTarget()
    if (!delta || !effectiveSelection || !target) return false
    const next = stepSelectionFocus(
      effectiveSelection,
      delta,
      {
        rows: target.sheet.rows.length,
        cols: target.sheet.cellColumns.length,
      },
      (rowIndex) => target.sheet.rows[rowIndex]?.spec,
    )
    if (next !== effectiveSelection) setSelection(next)
    // 撞到表格边界也吞掉按键：否则 ←→ 会落回输入框，变成"选中格内文字"
    return true
  }

  /* ---------------------------------------------------------------- 复制、粘贴与撤销 */

  /** 把当前多格选区序列化为制表符分隔文本（TSV），可直接粘贴回 Excel。 */
  const buildSelectionCopyTsv = (): { tsv: string; count: number } | null => {
    const target = selectionTarget()
    if (!target || selectionWritableCount <= 1) return null
    const lookup = lookupOfSheet(target.group, target.sheet)
    const lines: string[] = []
    let count = 0
    for (let row = target.bounds.top; row <= target.bounds.bottom; row += 1) {
      const cells: string[] = []
      for (let col = target.bounds.left; col <= target.bounds.right; col += 1) {
        const address = lookup(row, col)
        if (!address) {
          cells.push('')
          continue
        }
        count += 1
        const val = latestCellValueAt(address)
        cells.push(val === null ? '' : String(val))
      }
      lines.push(cells.join('\t'))
    }
    return { tsv: lines.join('\n'), count }
  }

  /** 多格框选时复制（支持浏览器原生 `copy` 事件，兼容 HTTP 无 `navigator.clipboard` 环境）。 */
  const handleCopy = (event: ReactClipboardEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.target as Node)) return
    const editing =
      (event.target as HTMLElement | null)?.dataset.editing === 'true'
    if (editing || selectionWritableCount <= 1) return
    const payload = buildSelectionCopyTsv()
    if (!payload) return
    event.clipboardData?.setData('text/plain', payload.tsv)
    event.preventDefault()
    const now = Date.now()
    if (now - lastCopiedAtRef.current > 100) {
      lastCopiedAtRef.current = now
      message.success(
        t('priceCompare.supplierPrice.copyApplied', { count: payload.count }),
      )
    }
  }

  /**
   * 粘贴锚点：哪一张类别表（category）+ 第几列（品牌 × 定尺）+ 哪一行。
   * 拆表后同一页有多张 Table，锚点必须带上类别才能定位回落点。
   */
  const anchorRef = useRef<{
    category: string
    material: string
    columnIndex: number
    rowKey: string
  } | null>(null)

  /**
   * 从 Excel 粘贴：以当前格为左上角，**向下填规格、向右填「品牌 × 定尺」列**。
   *
   * <p>开启「只看已报/缺货」筛选时禁止多行粘贴（避免被隐藏规格导致后续行错位落到错误规格），
   * 单行/单格粘贴照常放行。</p>
   */
  const handlePaste = (event: ReactClipboardEvent<HTMLDivElement>) => {
    if (!canEdit) return
    const anchor = anchorRef.current
    if (!anchor) return
    const text = event.clipboardData.getData('text/plain')
    if (!text) return
    const matrix = parseClipboardGrid(text)
    if (!matrix.length) return
    const group = displayCategoryGroups.find(
      (candidate) => candidate.categoryName === anchor.category,
    )
    const sheet = group?.sheets.find(
      (candidate) => candidate.material === anchor.material,
    )
    if (!group || !sheet) return
    const startRow = sheet.indexBySpec.get(Number(anchor.rowKey)) ?? -1
    const startColumn = anchor.columnIndex
    if (startRow < 0 || startColumn < 0) return
    event.preventDefault()

    // 开启「只看已报/缺货」时禁止多行粘贴，避免隐藏规格行导致价格错位落到被跳过的规格上
    if (onlyQuoted && matrix.length > 1) {
      message.warning(t('priceCompare.supplierPrice.pasteBlockedOnlyQuoted'))
      return
    }

    const plan: CellMutation[] = []
    let filled = 0
    let dropped = 0
    matrix.forEach((values, rowOffset) => {
      values.forEach((raw, columnOffset) => {
        const row = sheet.rows[startRow + rowOffset]
        const column = sheet.cellColumns[startColumn + columnOffset]
        if (!row || !column) {
          dropped += 1
          return
        }
        // 商品资料里没有这个「品牌 + 材质 + 定尺 + 规格」：丢弃该格，不写脏数据
        if (
          !catalogHas(
            group.category,
            column.brandName,
            column.material,
            row.spec,
            column.length,
          )
        ) {
          dropped += 1
          return
        }
        const leaf = leafOfSpec(column, row.spec, group.category)
        const rowKey = quoteRowKey(leaf)
        const brandName = column.brandName
        const trimmed = raw.trim()
        if (trimmed === '') {
          plan.push({ brandName, rowKey, price: null })
          filled += 1
          return
        }
        /*
         * 与单格算式 / 批量直接设价同一口径：￥/¥/逗号/`=` 去噪，负数与非法算式一律丢弃
         * （旧实现只去 `[,¥\\s]`、不认 `￥`/`=`，还会把 -3200 当合法价写进去，S7）。
         */
        const parsed = evaluatePriceFormula(trimmed)
        if (!parsed.ok) {
          dropped += 1
          return
        }
        // 粘贴新价覆盖缺货格时自动恢复正常有货
        const restoreNormal = isPriceOutOfStock(
          latestCellStatusAt({ brandName, rowKey }),
        )
        plan.push({
          brandName,
          rowKey,
          price: roundPrice(parsed.value),
          ...(restoreNormal ? { priceStatus: PRICE_STATUS_NORMAL } : {}),
        })
        filled += 1
      })
    })
    if (!filled) {
      // 整块粘贴都被拒（负数 / 非法算式 / 越界）时也要告诉用户为什么没生效（S7）
      if (dropped > 0) {
        message.warning(
          t('priceCompare.supplierPrice.pasteDropped', { count: dropped }),
        )
      }
      return
    }
    commitCellChanges(plan)
    // 粘贴覆盖格值后丢弃格内半输入的未提交文本，防止失焦时把半输入文本写回覆盖粘贴结果
    setBulkResetToken((token) => token + 1)
    message.success(
      t('priceCompare.supplierPrice.pasteApplied', { count: filled }),
    )
    if (dropped > 0) {
      message.warning(
        t('priceCompare.supplierPrice.pasteDropped', { count: dropped }),
      )
    }
    let outlierCount = 0
    for (const item of plan) {
      if (item.price === undefined || item.price === null) {
        continue
      }
      const warning = detectPriceOutlier({
        price: item.price,
        peerPrices:
          peerPricesByBrandRowKey.get(item.brandName)?.get(item.rowKey) ?? [],
      })
      if (warning) outlierCount += 1
    }
    if (outlierCount > 0) {
      message.warning(
        t('priceCompare.supplierPrice.pasteOutlierWarning', {
          count: outlierCount,
        }),
      )
    }
  }

  /**
   * 页面级撤销/重做快捷键（Ctrl/Cmd+Z、Ctrl/Cmd+Shift+Z、Ctrl/Cmd+Y）：
   *
   * <p>复用 `useGlobalShortcut` 挂在 `window` 捕获阶段，避免关掉批量调价/基价规则弹窗或点击页面空白区后
   * 焦点落到 `document.body` 导致快捷键失灵；同时按 keep-alive 面板可见性、弹窗态、只读态、输入法组合态
   * 与编辑态（`data-editing="true"`）以及非价格格输入框（如顶部供应商搜索框）严格放行原生行为。</p>
   */
  useGlobalShortcut({
    enabled:
      Boolean(supplierId) &&
      canEdit &&
      !batchOpen &&
      baseRuleBrand === null &&
      !pendingLeave,
    containerRef: pageRef,
    capture: true,
    match: (event) => {
      if (!hasShortcutModifier(event)) return false
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return false
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target?.dataset.editing === 'true') return false
      if (target?.closest('.ant-modal-root')) return false
      if (isEditableShortcutTarget(target)) {
        if (
          !target?.hasAttribute('data-grid-cell') ||
          !pageRef.current?.contains(target)
        ) {
          return false
        }
      }
      return true
    },
    run: (event) => {
      event.preventDefault()
      const key = event.key.toLowerCase()
      if (key === 'y' || event.shiftKey) redo()
      else undo()
    },
  })

  /**
   * 表格容器上的快捷键（捕获阶段：格子里的输入框还没处理就先分流）。
   *
   * <ul>
   *   <li>Ctrl+C：多格框选时复制为制表符表格（TSV）；</li>
   *   <li>Ctrl+D / Ctrl+R：先提交当前格未落格输入，再把选区首行向下 / 首列向右填满；</li>
   *   <li>Shift+方向键：扩大 / 收缩选区（键盘框选，配合 Shift+F10 打开批量菜单）；</li>
   *   <li>Delete：清空选区内已有价格/无价缺货 —— 正在格内编辑、选区为单格且光标在文字中间/选中部分字符时交给输入框原生逐字删；</li>
   *   <li>Esc：清掉选区。</li>
   * </ul>
   */
  const handleBoardKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    /*
     * 右键菜单是 portal：React 合成事件沿组件树（不是 DOM 树）冒泡，菜单里的按键会先进到这里。
     * 不排除的话，在菜单里按 Esc 会顺带清掉选区，按 Delete 会直接清空价格。
     */
    if (!event.currentTarget.contains(event.target as Node)) return
    /*
     * SheetCell 在有未提交文本时挂 `data-editing`：输入框自己的按键
     * （Ctrl+Z 原生撤销、Delete 删字符、Esc 放弃这段文本）不再由表格拦截（S9）。
     */
    const editing =
      (event.target as HTMLElement | null)?.dataset.editing === 'true'
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase()
      if (key === 'c' && !editing && selectionWritableCount > 1) {
        const payload = buildSelectionCopyTsv()
        if (payload && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(payload.tsv).catch(() => {})
          const now = Date.now()
          if (now - lastCopiedAtRef.current > 100) {
            lastCopiedAtRef.current = now
            message.success(
              t('priceCompare.supplierPrice.copyApplied', {
                count: payload.count,
              }),
            )
          }
        }
        return
      }
      if ((key === 'd' || key === 'r') && selectionWritableCount > 1) {
        event.preventDefault()
        const committed = commitActiveCellRef.current?.() ?? true
        if (!committed) return
        fillSelectedCells(key === 'd' ? 'down' : 'right')
        return
      }
    }
    // Shift+方向键扩选；正在输入时让给输入框（Shift+←→ 选中格内文字）
    if (
      event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !editing &&
      extendSelectionByKey(event.key)
    ) {
      // 阻止输入框的默认动作（移光标 / 选中格内文字）
      event.preventDefault()
      return
    }
    if (event.key !== 'Delete' && event.key !== 'Escape') return
    if (!effectiveSelection) return
    if (editing) return
    if (event.key === 'Escape') {
      setSelection(null)
      return
    }
    // 单格内聚焦且光标在文字中间/开头（右侧有字符）或仅选中部分文字时，交给输入框删单个字符，避免误清空整格
    if (selectionWritableCount <= 1) {
      const input =
        event.target instanceof HTMLInputElement &&
        event.target.hasAttribute('data-grid-cell')
          ? event.target
          : null
      if (input && document.activeElement === input && input.value.length > 0) {
        const start = input.selectionStart
        const end = input.selectionEnd
        if (start !== null && end !== null) {
          const hasPartialSelection =
            start !== end && end - start < input.value.length
          const hasCollapsedCaretBeforeChar =
            start === end && start < input.value.length
          if (hasPartialSelection || hasCollapsedCaretBeforeChar) {
            return
          }
        }
      }
    }
    event.preventDefault()
    clearSelectedCells()
  }

  /* ---------------------------------------------------------------- 渲染 */

  /*
   * 页内不再放任何提示条 / 提示按钮：保存失败、只读、草稿恢复、规格加载失败
   * 全部改走 antd `notification` / `message`，页面主体保持干净。
   *
   * 失败通知带「重试」按钮且不自动消失（duration: 0），点击后对失败品牌重新保存；
   * 用固定 key 保证重复失败只刷新同一张卡片，成功后主动 destroy。
   */
  const failedBrands = Object.keys(saveState).filter(
    (brandName) => saveState[brandName] === 'error',
  )
  const failedNames = failedBrands.join('、')
  const failedBrandsRef = useRef(failedBrands)
  failedBrandsRef.current = failedBrands
  const saveBrandRef = useRef(saveBrand)
  saveBrandRef.current = saveBrand
  useEffect(() => {
    if (failedBrands.length === 0) {
      notification.destroy(SAVE_FAILED_NOTIFICATION_KEY)
      return
    }
    notification.error({
      key: SAVE_FAILED_NOTIFICATION_KEY,
      title: t('common.saveFailed'),
      description: t('priceCompare.supplierPrice.saveFailedNames', {
        names: failedNames,
      }),
      duration: 0,
      actions: (
        <Button
          size="small"
          onClick={() => {
            for (const brandName of failedBrandsRef.current) {
              // 手动重试 = 用户明确要求再来一次：重置退避计数
              saveRetryRef.current.delete(
                saveKeyOf(supplierIdRef.current, brandName),
              )
              void saveBrandRef.current(brandName)
            }
          }}
        >
          {t('priceCompare.supplierPrice.retry')}
        </Button>
      ),
    })
  }, [failedBrands.length, failedNames, t])

  /** 只读账号：进页面提示一次即可，不再常驻一行灰字。 */
  const readOnlyHintedRef = useRef(false)
  useEffect(() => {
    if (canUpdate || readOnlyHintedRef.current) return
    readOnlyHintedRef.current = true
    message.warning(t('priceCompare.supplierPrice.readOnlyHint'))
  }, [canUpdate, t])

  /** 恢复出未保存草稿：通知里给「放弃草稿」，替代原来的橙色 Alert 条。 */
  const discardDraftsRef = useRef(discardRestoredDrafts)
  discardDraftsRef.current = discardRestoredDrafts
  useEffect(() => {
    if (!restoredDrafts) {
      notification.destroy(DRAFTS_RESTORED_NOTIFICATION_KEY)
      return
    }
    notification.warning({
      key: DRAFTS_RESTORED_NOTIFICATION_KEY,
      title: t('priceCompare.supplierPrice.draftsRestored'),
      duration: 0,
      actions: (
        <Button size="small" onClick={() => discardDraftsRef.current()}>
          {t('priceCompare.supplierPrice.discardDrafts')}
        </Button>
      ),
    })
  }, [restoredDrafts, t])

  /** 规格列表加载失败：通知带「重试」，页面只保留一个空态占位。 */
  useEffect(() => {
    if (!specsQuery.isError) {
      notification.destroy(SPECS_FAILED_NOTIFICATION_KEY)
      return
    }
    notification.error({
      key: SPECS_FAILED_NOTIFICATION_KEY,
      title: t('priceCompare.supplierPrice.specsLoadFailed'),
      duration: 0,
      actions: (
        <Button size="small" onClick={() => void specsQuery.refetch()}>
          {t('priceCompare.supplierPrice.retry')}
        </Button>
      ),
    })
  }, [specsQuery.isError, specsQuery.refetch, t])

  /*
   * 某品牌进入协作模式后，绝不直接清空本地未落库草稿：
   * - 若服务端房间原本已有数据，`seedIfNeeded` 会跳过播种；此时先把本地草稿差异合并写入 Y.Doc，
   *   确认已接管且可写后再清掉对应品牌的草稿、定时器与 REST 历史；
   * - 若协作会话为只读（`!collab.writable`），保留本地草稿不静默抹除；
   * - 其余仍处于 REST 模式的品牌完全不受影响。
   */
  const collabBrandsKey = brandNames
    .filter((brandName) => Boolean(collabListIdOf(brandName)))
    .join('\u0000')
  const collabSyncRef = useRef({
    collab,
    collabListIdOf,
  })
  useLayoutEffect(() => {
    collabSyncRef.current = { collab, collabListIdOf }
  })
  useEffect(() => {
    if (!collabBrandsKey || !supplierId || draftsRestoredFor !== supplierId) {
      return
    }
    const { collab: liveCollab, collabListIdOf: listIdOf } =
      collabSyncRef.current
    const collabBrands = new Set(collabBrandsKey.split('\u0000'))
    const mergedBrands = new Set<string>()
    const pendingCollabWrites: CollabBatchCellWrite[] = []

    for (const brandName of collabBrands) {
      const listId = listIdOf(brandName)
      if (!listId) continue
      const draft = draftsRef.current[brandName]
      if (draftCount(draft) > 0) {
        // 只读会话不能写回 Y.Doc，禁止抹除未落库草稿
        if (!liveCollab.writable) continue
        const serverCells = byBrandRef.current.cells.get(brandName)
        for (const rowKey of Object.keys(draft ?? {})) {
          const server = serverCells?.get(rowKey)
          const targetPrice = draftPrice(draft, rowKey, server?.price)
          const rawTargetStatus = draftPriceStatus(
            draft,
            rowKey,
            server?.priceStatus,
          )
          const isBlankOos =
            targetPrice === null && isPriceOutOfStock(rawTargetStatus)
          const targetStatus =
            targetPrice === null && !isBlankOos
              ? PRICE_STATUS_NORMAL
              : rawTargetStatus
          const cellKey = collabCellKeyOfRowKey(rowKey)
          const docPrice = liveCollab.priceOf(listId, cellKey)
          const docStatus = liveCollab.statusOf(listId, cellKey)
          const currentPrice = docPrice === undefined ? null : docPrice
          const currentStatus = normalizePriceStatus(docStatus)
          if (currentPrice !== targetPrice || currentStatus !== targetStatus) {
            const clearingCell =
              targetPrice === null && !isPriceOutOfStock(targetStatus)
            pendingCollabWrites.push({
              listId,
              cellKey,
              patch: {
                price: targetPrice,
                priceStatus: targetStatus,
                ...(clearingCell ? { remark: '' } : {}),
              },
            })
          }
        }
      }
      mergedBrands.add(brandName)
    }

    if (pendingCollabWrites.length > 0) {
      liveCollab.applyBatchCells(pendingCollabWrites)
    }

    if (mergedBrands.size === 0) return
    for (const brandName of mergedBrands) {
      const timer = timersRef.current.get(brandName)
      if (timer) {
        clearTimeout(timer)
        timersRef.current.delete(brandName)
      }
    }
    const currentDrafts = draftsRef.current
    let draftsChanged = false
    const nextDrafts: Record<string, BrandDraft> = {}
    for (const [brandName, draft] of Object.entries(currentDrafts)) {
      if (mergedBrands.has(brandName)) {
        draftsChanged = true
      } else {
        nextDrafts[brandName] = draft
      }
    }
    if (draftsChanged) commitDrafts(nextDrafts)
    setSaveState((current) => {
      let stateChanged = false
      const nextState: Record<string, SaveState> = {}
      for (const [brandName, state] of Object.entries(current)) {
        if (mergedBrands.has(brandName)) {
          stateChanged = true
        } else {
          nextState[brandName] = state
        }
      }
      return stateChanged ? nextState : current
    })
    const nextHistory = pruneEditHistoryForCollab(
      historyRef.current,
      mergedBrands,
    )
    if (nextHistory !== historyRef.current) commitHistory(nextHistory)
  }, [
    collabBrandsKey,
    commitDrafts,
    commitHistory,
    draftsRestoredFor,
    supplierId,
  ])

  /*
   * 同格冲突提示（设计文档 §8）：本地刚改过这一格、紧接着收到别人对同一格的改动时，
   * 提示「该格刚被他人改为 X」，不静默覆盖用户刚敲的值。窗口期由 hook 判定，
   * 这里只负责把格键翻译成人能读的列名 + 规格。
   */
  const lastPeerEdit = collab.lastPeerEdit
  useEffect(() => {
    if (!lastPeerEdit) return
    const brandName = brandByListId.get(lastPeerEdit.listId) ?? ''
    const [, material, spec, length] = collabRowKeyOfCellKey(
      lastPeerEdit.cellKey,
    ).split('|')
    const cellLabel = [brandName, material, spec, length]
      .filter(Boolean)
      .join(' ')
    message.warning(
      lastPeerEdit.price === null
        ? t('collab.conflict.cleared', { cell: cellLabel })
        : t('collab.conflict.edited', {
            cell: cellLabel,
            price: lastPeerEdit.price,
          }),
    )
  }, [brandByListId, lastPeerEdit, t])

  /** 单品牌最近编辑时间（唯一口径）：取服务端保存时间与实时协作最新改格时间中较新者。 */
  const effectiveBrandLastEdit = useCallback(
    (brandName: string): string | null => {
      const column = byBrand.columns.get(brandName) ?? null
      const serverValue = column?.updatedAt ?? column?.quotedOn ?? null
      const collabValue = collabLastEditedByBrand[brandName] ?? null
      if (!serverValue) return collabValue
      if (!collabValue) return serverValue
      const serverTime = dayjs(serverValue).valueOf()
      const collabTime = dayjs(collabValue).valueOf()
      if (!Number.isFinite(serverTime)) return collabValue
      if (!Number.isFinite(collabTime)) return serverValue
      return collabTime >= serverTime ? collabValue : serverValue
    },
    [byBrand.columns, collabLastEditedByBrand],
  )

  /*
   * 「最后编辑」= 当前供应商所有品牌列里最近一次保存/协作编辑时间（`updatedAt` / 协作时间，回退 `quotedOn`）。
   */
  const lastEdited = useMemo(() => {
    let latest: string | null = null
    let latestAt = 0
    for (const brandName of brandNames) {
      const value = effectiveBrandLastEdit(brandName)
      if (!value) continue
      const time = dayjs(value).valueOf()
      if (!Number.isFinite(time)) continue
      if (time > latestAt) {
        latestAt = time
        latest = value
      }
    }
    return latest
  }, [brandNames, effectiveBrandLastEdit])

  /**
   * 品类级「已填 / 可填」计数：分母只算商品资料里真实存在的格子（斜纹格不计入），
   * 分子含已报价格与无价缺货格，与列头「未报价」、单元格可填判断共用同一套 `catalogHas`。
   */
  const categoryProgress = (group: CategoryGroup) => {
    const sourceGroup =
      categoryGroups.find(
        (candidate) => candidate.categoryName === group.categoryName,
      ) ?? group
    let total = 0
    let filled = 0
    for (const sheet of sourceGroup.sheets) {
      for (const row of sheet.rows) {
        for (const column of sheet.cellColumns) {
          if (
            !catalogHas(
              sourceGroup.category,
              column.brandName,
              column.material,
              row.spec,
              column.length,
            )
          ) {
            continue
          }
          total += 1
          const key = quoteRowKey(
            leafOfSpec(column, row.spec, sourceGroup.category),
          )
          if (
            effectiveCellValue(column.brandName, key) !== null ||
            isPriceOutOfStock(effectiveCellStatus(column.brandName, key))
          ) {
            filled += 1
          }
        }
      }
    }
    return { total, filled }
  }

  /**
   * 品牌列头：品牌名**独立居中**，最后编辑与过期提醒挂在 title 上（实时联动协作改格时间）。
   */
  const brandHeaderOf = (brandName: string) => {
    const rawLastEdit = effectiveBrandLastEdit(brandName)
    const lastEdit = formatLastEdit(rawLastEdit)
    const stale = isQuoteStale(rawLastEdit)
    const baseTitle = lastEdit
      ? `${t('priceCompare.supplierPrice.lastEdited')} ${lastEdit}`
      : t('priceCompare.supplierPrice.notQuotedHint')
    const fullTitle =
      stale && lastEdit
        ? `${baseTitle} · ${t('priceCompare.supplierPrice.staleQuoteHint', { time: lastEdit })}`
        : baseTitle
    /*
     * 品牌列头保持简洁（只显示品牌名，无状态点/⋯/列宽把手）：
     * 最后编辑与过期提醒挂在 title 上，右键列头可快捷打开「基价加价…」配置弹层。
     */
    const head = (
      <span
        className={
          stale
            ? 'supplier-price-brand-head supplier-price-brand-head-stale'
            : 'supplier-price-brand-head'
        }
        data-brand-stale={stale ? 'true' : undefined}
        data-brand-status={lastEdit ? 'saved' : 'not-quoted'}
      >
        <span className="supplier-price-brand-head-title" title={fullTitle}>
          {brandName}
        </span>
      </span>
    )
    if (!canUpdate) return head
    return (
      <ContextMenu
        ariaLabel={`${brandName} · ${t('priceCompare.supplierPrice.basePriceRuleTitle')}`}
        items={[
          {
            key: 'base-rules',
            label: t('priceCompare.supplierPrice.basePriceRuleMenu'),
          },
        ]}
        onClick={() => setBaseRuleBrand(brandName)}
      >
        {head}
      </ContextMenu>
    )
  }

  /**
   * 列宽（随个人设置字号等比缩放，见 {@link supplierBoardWidths}）。
   * 只在这里取一次，列定义与 `scroll.x` 共用同一份值 —— 两者各算一遍就会错位。
   */
  const boardWidths = useSupplierBoardWidths()

  /**
   * 一张类别表（盘螺 / 直条）的列定义：行 = 规格，列 = 品牌 → 材质 → 定尺。
   *
   * <p>三级表头都来自商品资料：某个品牌没有的材质、没有的定尺，连列都不出现（见
   * {@link buildBrandCatalog}）。只有一个定尺时（盘螺）不套定尺层，避免每个品牌头顶挂一个「—」。</p>
   *
   * <p>同时返回 {@code totalWidth}：表格的 `scroll.x` 必须是「固定列宽 + 各叶列宽度之和」，
   * 而叶列宽度可以被用户拖动 / 方向键调。若列定义与 `scroll.x` 各算一遍，调完列宽就会出现
   * 「列变宽了、横向滚动范围还是老样子」的错位。</p>
   */
  const columnsOfSheet = (
    group: CategoryGroup,
    sheet: CategorySheet,
  ): { columns: ColumnsType<SpecRow>; totalWidth: number } => {
    /*
     * 左上角单元格：材质 + 规格。
     *
     * 材质不再单独占一行标题（那会让每张表上面多一条横带），而是收进表格的第一行第一列：
     * 「HRB400E / 规格」两行文字，一眼看出这张表是哪个材质、第一列是规格。
     */
    const columns: ColumnsType<SpecRow> = [
      {
        title: (
          <span className="supplier-price-corner">
            <span className="supplier-price-corner-material">
              {sheet.material}
            </span>
            <span className="supplier-price-corner-spec">
              {t('priceCompare.supplierPrice.specNo')}
            </span>
          </span>
        ),
        key: 'spec',
        width: boardWidths.rowHead.spec,
        align: 'center',
        fixed: 'left',
        render: (_value, row) => row.spec,
      },
    ]
    let totalWidth = boardWidths.rowHead.spec
    /*
     * 列下标查表（品牌|材质|定尺 → 列下标）：每次渲染只建一次。
     * 之前在每个叶列里 `findIndex`，列数一多就变成 O(列²)，属于典型的「循环里做数组查找」。
     */
    const columnIndexOf = new Map<string, number>()
    sheet.cellColumns.forEach((column, index) => {
      columnIndexOf.set(
        `${column.brandName}\u0000${column.material}\u0000${column.length}`,
        index,
      )
    })

    const material = sheet.material
    for (const brandName of brandNames) {
      /*
       * 定尺列来自**品类模板**（不是商品资料里该品牌有的定尺）：品牌只报 9 米时，
       * 12 米列仍然保留并整列标「不可填」，保证同一材质下所有供应商的表结构一致。
       */
      const lengthKeys = sheet.cellColumns
        .filter(
          (column) =>
            column.brandName === brandName && column.material === material,
        )
        .map((column) => column.length)
      if (lengthKeys.length === 0) continue
      const materialColumns: ColumnsType<SpecRow> = []
      {
        /*
         * `label` 是叶子表头显示的文字：多定尺时是定尺名（9米 / 12米），单定尺时退回材质名
         * （品牌名已经在上一行）。**列宽把手必须跟着它一起渲染** —— 单定尺列也需要能调宽，
         * 早期版本把整格 title 覆盖成纯文本，把手就只存在于多定尺列上。
         */
        const cellOf = (
          length: string,
          label: string,
          headerNode?: ReactNode,
        ): ColumnsType<SpecRow>[number] => {
          const columnIndex =
            columnIndexOf.get(`${brandName}\u0000${material}\u0000${length}`) ??
            -1
          const column = sheet.cellColumns[columnIndex]
          /*
           * 列宽固定（不做拖拽 / 记忆）：单定尺（盘螺）的品牌表头直接坐在价格列上，
           * 用 96px；多定尺用 64px，刚好装下 4 位数字。
           */
          const leafWidth =
            length === '-' ? boardWidths.brandFlat : boardWidths.brand
          totalWidth += leafWidth
          /*
           * 「整列不可填」：该品牌在商品资料里没有任何这个定尺的规格。
           * 表头划线 + 单元格斜纹，两层都表达同一件事，不靠颜色单打独斗。
           */
          const lengthWritable =
            group.category?.byBrand
              .get(brandName)
              ?.materials.get(material)
              ?.has(length) ?? false
          return {
            title: (
              <span className="supplier-price-col-head">
                {headerNode ?? (
                  <span
                    className={[
                      'supplier-price-col-head-label',
                      lengthWritable ? '' : 'supplier-price-col-head-na',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    title={
                      lengthWritable
                        ? undefined
                        : t('priceCompare.supplierPrice.lengthUnavailable', {
                            length,
                          })
                    }
                  >
                    {label}
                  </span>
                )}
              </span>
            ),
            key: `${brandName}\u0000${material}\u0000${length}`,
            width: leafWidth,
            // 金额与表头（定尺名）都居中：一列里文字与数字对齐在同一条中轴上
            align: 'center' as const,
            render: (_value: unknown, row: SpecRow) => {
              if (
                !catalogHas(
                  group.category,
                  brandName,
                  material,
                  row.spec,
                  length,
                )
              ) {
                /*
                 * 商品资料里没有这个组合：**渲染成不可填的占位**（不是空白）。
                 * 空白会让人以为漏了数据；斜纹 + 「—」明确表示"这一格不能报价"。
                 * 两个原因分开说：该品牌没有这个定尺（整列不可填），或没有这个规格。
                 */
                const hasLength =
                  group.category?.byBrand
                    .get(brandName)
                    ?.materials.get(material)
                    ?.has(length) ?? false
                const reason = hasLength
                  ? t('priceCompare.supplierPrice.specUnavailable', {
                      spec: row.spec,
                    })
                  : t('priceCompare.supplierPrice.lengthUnavailable', {
                      length,
                    })
                return (
                  <span
                    aria-label={reason}
                    className="supplier-price-cell-na"
                    role="img"
                    title={reason}
                  >
                    —
                  </span>
                )
              }
              const leaf = leafOfSpec(column, row.spec, group.category)
              const rowKey = quoteRowKey(leaf)
              /*
               * 协作表：显示值以 Y.Doc 为准（本地即写即显示，离线也一样）；文档里还没有
               * 这一格（`undefined`）才回退到原口径：「草稿 → 已保存 → 服务端」。
               */
              const collabListId = collabListIdOf(brandName)
              const collabCell = collabListId
                ? collabCellKeyOf(leaf)
                : undefined
              const collabPrice =
                collabListId && collabCell
                  ? collab.priceOf(collabListId, collabCell)
                  : undefined
              const value =
                collabPrice === undefined
                  ? cellValueOfLeaf(brandName, leaf)
                  : collabPrice
              const status = effectiveCellStatus(brandName, rowKey)
              const outOfStock = isPriceOutOfStock(status)
              const blankOutOfStock = outOfStock && value === null
              const remoteCursors =
                collabListId && collabCell
                  ? collab.peersOfCell(collabListId, collabCell)
                  : EMPTY_COLLAB_PEERS
              /*
               * 交互反馈：草稿与已落库值或状态不一致 = 这一格有未保存改动（左侧琥珀细条）；
               * 刚保存成功 = 绿色闪一下（`savedFlash` 由 saveBrand 成功后派发）。
               * 协作表不参与「脏」标记：落库由边车物化决定，前端拿不到可靠对照值，
               * 标脏只会一直亮着（协作状态由顶部徽标表达）。
               */
              const dirty =
                !collabListId &&
                (value !== (serverPriceOf(brandName, rowKey) ?? null) ||
                  status !==
                    normalizePriceStatus(serverStatusOf(brandName, rowKey)))
              const flashing =
                savedFlash?.brand === brandName &&
                savedFlash.keys.includes(rowKey)
              const rowIndex = sheet.indexBySpec.get(row.spec) ?? -1
              const isSelected =
                selectedBounds !== null &&
                effectiveSelection !== null &&
                effectiveSelection.category === group.categoryName &&
                effectiveSelection.material === material &&
                boundsContain(selectedBounds, rowIndex, columnIndex)
              const rules = baseRulesByBrand.get(brandName)
              const isBaseCell = Boolean(
                rules?.base &&
                  matchesBaseRuleRef(rules.base, {
                    category: leaf.category,
                    material,
                    spec: row.spec,
                    length: leaf.length,
                  }),
              )
              const peerPrices =
                peerPricesByBrandRowKey.get(brandName)?.get(rowKey) ?? []
              // 缺货格不参与报单比价，也不触发异常价预警
              const outlier = outOfStock
                ? null
                : detectPriceOutlier({
                    price: value,
                    peerPrices,
                  })
              const lowestPeerPrice =
                peerPrices.length > 0 ? Math.min(...peerPrices) : null
              const hasLowerPeer =
                !outOfStock &&
                value !== null &&
                value > 0 &&
                lowestPeerPrice !== null &&
                lowestPeerPrice < value
              const tooltipParts: string[] = []
              if (outOfStock) {
                tooltipParts.push(
                  t('priceCompare.supplierPrice.outOfStockTooltip'),
                )
              }
              if (outlier) tooltipParts.push(formatOutlierMessage(outlier))
              if (hasLowerPeer && lowestPeerPrice !== null) {
                tooltipParts.push(
                  t('priceCompare.supplierPrice.lowerPeerHint', {
                    price: lowestPeerPrice,
                    diff: roundPrice(value - lowestPeerPrice),
                  }),
                )
              }
              if (isBaseCell) {
                tooltipParts.push(
                  t('priceCompare.supplierPrice.basePriceCellHint'),
                )
              }
              const cellTooltip = tooltipParts.length
                ? tooltipParts.join('；')
                : undefined
              const className = [
                'supplier-price-sheet-input',
                isSelected ? 'supplier-price-cell-selected' : '',
                dirty ? 'supplier-price-cell-dirty' : '',
                flashing ? 'supplier-price-cell-saved' : '',
                isBaseCell ? 'supplier-price-base-cell' : '',
                hasLowerPeer && !outlier
                  ? 'supplier-price-cell-above-peer'
                  : '',
                outlier ? 'supplier-price-cell-outlier' : '',
                outOfStock ? 'supplier-price-cell-oos' : '',
                blankOutOfStock ? 'supplier-price-cell-oos-blank' : '',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <SheetCell
                  ariaLabel={`${brandName} ${material} ${row.spec} ${length}`}
                  cellId={cellKey(columnIndex, rowKey)}
                  className={className}
                  disabled={!canEdit}
                  outOfStock={outOfStock}
                  outOfStockAria={t(
                    'priceCompare.supplierPrice.outOfStockAria',
                  )}
                  outOfStockBadge={t(
                    'priceCompare.supplierPrice.outOfStockBadge',
                  )}
                  outOfStockBlankBadge={t(
                    'priceCompare.supplierPrice.outOfStockBlankBadge',
                  )}
                  tooltip={cellTooltip}
                  onBlurCell={() => {
                    // 离开格子：清掉自己的光标，别人的描边随之消失
                    if (collabListId) collab.setCursor(collabListId, null)
                  }}
                  onCommit={(next) => updateCell(brandName, rowKey, next)}
                  onSubmitFormula={(text) =>
                    applyCellFormula(brandName, rowKey, text)
                  }
                  onFocusCell={() => {
                    anchorRef.current = {
                      category: group.categoryName,
                      material,
                      columnIndex,
                      rowKey: String(row.spec),
                    }
                    /*
                     * 焦点即选区：方向键 / Tab / Enter 把焦点移到另一格时，选区必须跟着走。
                     *
                     * <p>这里原先只更新粘贴锚点，`selection`（Delete 清空、Ctrl+D/R 填充、
                     * 右键菜单、批量调价都读它）还停在上一次点选/拖选的那片格子。用户实测：
                     * 点「亚新 HRB400 8」（3320）→ ↑ 移到空格「6」→ Delete，被清空的是 8。</p>
                     *
                     * <p>只在焦点确实换了格时才写，避免同一格重复聚焦把多格选区缩成单格。</p>
                     */
                    setSelection((current) => {
                      const activeSel = current
                        ? remapSelectionBySpecs(
                            current,
                            sheet.rows,
                            sheet.indexBySpec,
                          )
                        : null
                      if (!activeSel) {
                        return selectSingle(
                          group.categoryName,
                          material,
                          { row: rowIndex, col: columnIndex },
                          row.spec,
                        )
                      }
                      if (
                        activeSel.category !== group.categoryName ||
                        activeSel.material !== material
                      ) {
                        return selectSingle(
                          group.categoryName,
                          material,
                          { row: rowIndex, col: columnIndex },
                          row.spec,
                        )
                      }
                      /*
                       * 焦点落进当前选区（右键已选中的格子、点选已框选区域）时必须保留整块：
                       * 右键会先触发 focus，若这里按“焦点换格”缩成单格，批量菜单就被 disabled 掉，
                       * 用户看到的就是「框选后右键没反应」。只有焦点离开选区才重新开单格选区。
                       */
                      if (
                        boundsContain(
                          selectionBounds(activeSel),
                          rowIndex,
                          columnIndex,
                        )
                      ) {
                        return activeSel
                      }
                      return selectSingle(
                        group.categoryName,
                        material,
                        { row: rowIndex, col: columnIndex },
                        row.spec,
                      )
                    })
                    // 协作表：把光标共享给同房间的人（节流在 hook 内，80ms 一次）
                    if (collabListId && collabCell) {
                      collab.setCursor(collabListId, collabCell)
                    }
                  }}
                  onMove={(delta) =>
                    moveWithinColumn(group, sheet, columnIndex, row.spec, delta)
                  }
                  onMoveHorizontal={(delta) =>
                    moveWithinRow(group, sheet, rowIndex, columnIndex, delta)
                  }
                  onPointerDownCell={(event) =>
                    selectOnPointerDown(
                      event,
                      group.categoryName,
                      material,
                      rowIndex,
                      columnIndex,
                      row.spec,
                    )
                  }
                  onPointerEnterCell={() =>
                    extendSelectionTo(
                      group.categoryName,
                      material,
                      rowIndex,
                      columnIndex,
                      row.spec,
                    )
                  }
                  onRegisterCommit={(commit) => {
                    commitActiveCellRef.current = commit
                  }}
                  onTab={(backward) =>
                    moveToNextCell(
                      group,
                      sheet,
                      rowIndex,
                      columnIndex,
                      backward,
                    )
                  }
                  remoteCursors={remoteCursors}
                  resetToken={bulkResetToken}
                  value={value}
                />
              )
            },
          }
        }
        /*
         * 材质已经是**分区标题**（每个材质一张表），列头里不再重复材质名：
         * 多定尺时叶子格显示定尺（9米 / 12米），单定尺（盘螺）留空，品牌名由上一行表达。
         * 列宽把手仍然渲染在叶子格上（单定尺列也需要能调宽）。
         */
        if (lengthKeys.length === 1) {
          // 单定尺（盘螺）：品牌表头直接坐在价格列上，省掉一行空表头
          columns.push({
            ...cellOf(lengthKeys[0] ?? '-', '', brandHeaderOf(brandName)),
            key: brandName,
            align: 'center',
          })
          continue
        }
        for (const length of lengthKeys) {
          materialColumns.push({
            ...cellOf(length, length),
            key: `${brandName}\u0000${material}\u0000${length}`,
            align: 'center',
          })
        }
      }
      if (materialColumns.length) {
        columns.push({
          title: brandHeaderOf(brandName),
          key: brandName,
          align: 'center',
          children: materialColumns,
        })
      }
    }

    return { columns, totalWidth }
  }

  /*
   * 一张材质表（材质卡片 + antd Table）。
   *
   * 列定义与 `scroll.x` 取自**同一处**：叶列宽由固定常量算出，两处各算一遍就会
   * 变成「列和横向滚动范围不一致」。材质 tab 与单材质直出共用这一个渲染出口。
   */
  const sheetViewOf = (group: CategoryGroup, sheet: CategorySheet) => {
    const { columns: sheetColumns, totalWidth } = columnsOfSheet(group, sheet)
    return (
      <ContextMenu
        ariaLabel={t('priceCompare.supplierPrice.selectionMenuLabel', {
          count: selectionWritableCount,
        })}
        disabled={!selectionMenuActiveHere(group, sheet)}
        items={selectionMenuItems}
        onClick={handleSelectionMenuClick}
      >
        <section
          className="supplier-price-sheet-material excel-sheet-card"
          key={sheet.material}
        >
          <Table<SpecRow>
            bordered
            columns={sheetColumns}
            dataSource={sheet.rows}
            locale={
              onlyQuoted
                ? {
                    emptyText: (
                      <div className="supplier-price-only-quoted-empty">
                        <span>
                          {t('priceCompare.supplierPrice.onlyQuotedEmpty')}
                        </span>
                        <Button
                          size="small"
                          type="link"
                          onClick={() => toggleOnlyQuoted(false)}
                        >
                          {t('priceCompare.supplierPrice.showAllRowsAction')}
                        </Button>
                      </div>
                    ),
                  }
                : undefined
            }
            pagination={false}
            rowKey={(row) => row.spec}
            /*
             * 始终给 `scroll.x`：表格宽度 = 各列宽之和，**不随容器拉伸**。
             * 之前不传 scroll 时表格会撑满 100%，价格列被摊到几百像素宽
             * （用户反馈「怎么变成自动拉伸了」）。
             */
            scroll={{ x: totalWidth }}
            size="small"
            tableLayout="fixed"
          />
        </section>
      </ContextMenu>
    )
  }

  /**
   * 一个品类下的材质区：材质**一律**用 tab 承载（直条 HRB400 / HRB400E / HRB500E）。
   *
   * <p>即使该品类只有一种材质也保留 tab 行 —— 各品类版式因此完全一致（标题 / 材质行 /
   * 表格三段式），扫读时不会出现"有的品类多一行、有的少一行"的错位感。单材质时那个
   * tab 只是当前状态的展示，没有可切换项。</p>
   *
   * <p>`destroyOnHidden`：只挂载当前材质的表，切走即卸载 —— 否则几张表都留在 DOM 里，
   * 键盘 Tab 顺序与 `data-grid-cell` 定位都会跨到隐藏表上。</p>
   */
  /**
   * 品类名挂在 tab 栏**左侧**，右侧放「已选 N 格 + 批量调价」与最后编辑
   * （antd `tabBarExtraContent`）。
   *
   * <p>为什么用 extra content 而不是自己拼一行 flex：antd 的 tab 栏本身就是
   * 「一行 + 下划线」，把两侧内容交给它，品类名/时间与 tab 文字天然同基线，
   * 不需要靠 padding 去凑；表格仍然只属于 tab 内容区，不会被 flex 布局拉进那一行。</p>
   *
   * <p>选区动作也放这里：选区天然只属于**一个品类**（`selection.category`），
   * 独立蓝条会平白多占一行，而且不在选区所属品类的行上，用户得来回看。</p>
   */
  /** 按品牌逐列统计非今日更新的品牌（联动实时协作改格时间），避免多品牌下被最新一列掩盖其它滞后品牌。 */
  const staleBrands = useMemo(() => {
    const list: { brandName: string; lastEdit: string }[] = []
    for (const brandName of brandNames) {
      const raw = effectiveBrandLastEdit(brandName)
      if (!isQuoteStale(raw)) continue
      const formatted = formatLastEdit(raw)
      if (formatted) list.push({ brandName, lastEdit: formatted })
    }
    return list
  }, [brandNames, effectiveBrandLastEdit])

  /** 全表触发异常价预警的单元格定位键集合（含 <= 0），供顶部「N 处异常价」按钮轮询跳转聚焦。 */
  const outlierCellIds: string[] = []
  for (const group of displayCategoryGroups) {
    for (const sheet of group.sheets) {
      for (const row of sheet.rows) {
        sheet.cellColumns.forEach((column, columnIndex) => {
          if (
            !catalogHas(
              group.category,
              column.brandName,
              column.material,
              row.spec,
              column.length,
            )
          ) {
            return
          }
          const leaf = leafOfSpec(column, row.spec, group.category)
          const rowKey = quoteRowKey(leaf)
          const value = effectiveCellValue(column.brandName, rowKey)
          if (value === null) return
          if (
            isPriceOutOfStock(effectiveCellStatus(column.brandName, rowKey))
          ) {
            return
          }
          const warning = detectPriceOutlier({
            price: value,
            peerPrices:
              peerPricesByBrandRowKey.get(column.brandName)?.get(rowKey) ?? [],
          })
          if (warning) {
            outlierCellIds.push(cellKey(columnIndex, rowKey))
          }
        })
      }
    }
  }
  const outlierCursorRef = useRef(-1)
  const jumpToNextOutlier = () => {
    if (!outlierCellIds.length) return
    const nextIndex = (outlierCursorRef.current + 1) % outlierCellIds.length
    outlierCursorRef.current = nextIndex
    const targetId = outlierCellIds[nextIndex]
    if (targetId) focusGridCell(targetId)
  }

  const canUndo = history.past.some((entry) =>
    isHistoryEntryActionable(entry, 'undo'),
  )
  const canRedo = history.future.some((entry) =>
    isHistoryEntryActionable(entry, 'redo'),
  )

  const staleTag = (() => {
    if (staleBrands.length === 0) return null
    if (brandNames.length <= 1) {
      return (
        <Tooltip
          title={t('priceCompare.supplierPrice.staleQuoteHint', {
            time: staleBrands[0]?.lastEdit ?? '',
          })}
        >
          <Tag color="warning" className="supplier-price-stale-tag">
            {t('priceCompare.supplierPrice.staleQuoteBadge')}
          </Tag>
        </Tooltip>
      )
    }
    const details = staleBrands
      .map((item) => `${item.brandName}（${item.lastEdit}）`)
      .join('、')
    return (
      <Tooltip
        title={t('priceCompare.supplierPrice.staleBrandsHint', {
          details,
        })}
      >
        <Tag color="warning" className="supplier-price-stale-tag">
          {t('priceCompare.supplierPrice.staleBrandsBadge', {
            count: staleBrands.length,
          })}
        </Tag>
      </Tooltip>
    )
  })()

  const materialTabExtrasOf = (group: CategoryGroup, groupIndex: number) => {
    /** 选区只属于一个品类：动作只出现在该品类的 tab 栏上（过滤后无有效格子时不展示「已选 0 格」）。 */
    const selectionHere =
      effectiveSelection?.category === group.categoryName &&
      selectionWritableCount > 0
    return {
      left: (
        <span
          className="supplier-price-sheet-category-name"
          title={t('priceCompare.supplierPrice.categoryScale', {
            materials: group.sheets.length,
            ...categoryProgress(group),
          })}
        >
          {group.categoryName}
        </span>
      ),
      /*
       * 右侧：选区动作（只在选区所属品类）+ 快捷工具/状态（只在第一行）。
       * 两者都没有时整个 right 不传，tab 栏不会留空位。
       */
      ...(selectionHere || groupIndex === 0
        ? {
            right: (
              <Flex
                align="center"
                className="supplier-price-tabs-extras"
                gap={8}
                wrap="wrap"
              >
                {selectionHere ? (
                  <>
                    <Typography.Text type="secondary">
                      {t('priceCompare.supplierPrice.selectionCount', {
                        count: selectionWritableCount,
                      })}
                    </Typography.Text>
                    <Button
                      disabled={!canEdit}
                      onClick={() => {
                        setBatchText('')
                        setBatchOpen(true)
                      }}
                      size="small"
                    >
                      {t('priceCompare.supplierPrice.batchAdjust')}
                    </Button>
                    {selectionPricedSummary.normal.length > 0 ? (
                      <Button
                        disabled={!canEdit}
                        onClick={() =>
                          applySelectionPriceStatus(PRICE_STATUS_OUT_OF_STOCK)
                        }
                        size="small"
                      >
                        {t('priceCompare.supplierPrice.markOutOfStock')}
                      </Button>
                    ) : null}
                    {selectionPricedSummary.outOfStock.length > 0 ? (
                      <Button
                        disabled={!canEdit}
                        onClick={() =>
                          applySelectionPriceStatus(PRICE_STATUS_NORMAL)
                        }
                        size="small"
                      >
                        {t('priceCompare.supplierPrice.restoreInStock')}
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {groupIndex === 0 ? (
                  <>
                    {canEdit ? (
                      <Space.Compact size="small">
                        <Tooltip
                          title={t('priceCompare.supplierPrice.undoTooltip')}
                        >
                          <Button
                            aria-label={t(
                              'priceCompare.supplierPrice.undoTooltip',
                            )}
                            disabled={!canUndo}
                            icon={<UndoOutlined />}
                            size="small"
                            onClick={undo}
                          />
                        </Tooltip>
                        <Tooltip
                          title={t('priceCompare.supplierPrice.redoTooltip')}
                        >
                          <Button
                            aria-label={t(
                              'priceCompare.supplierPrice.redoTooltip',
                            )}
                            disabled={!canRedo}
                            icon={<RedoOutlined />}
                            size="small"
                            onClick={redo}
                          />
                        </Tooltip>
                      </Space.Compact>
                    ) : null}
                    {canUpdate && brandNames.length === 1 ? (
                      <Button
                        size="small"
                        onClick={() => setBaseRuleBrand(brandNames[0])}
                      >
                        {t('priceCompare.supplierPrice.basePriceRuleButton')}
                        {baseRulesByBrand.get(brandNames[0])?.base
                          ? `（${t('priceCompare.supplierPrice.basePriceRuleConfigured')}）`
                          : ''}
                      </Button>
                    ) : canUpdate && brandNames.length > 1 ? (
                      <ContextMenu
                        ariaLabel={t(
                          'priceCompare.supplierPrice.basePriceRuleTitle',
                        )}
                        items={brandNames.map((name) => ({
                          key: name,
                          label: baseRulesByBrand.get(name)?.base
                            ? `${name}（${t('priceCompare.supplierPrice.basePriceRuleConfigured')}）`
                            : name,
                        }))}
                        onClick={({ key }) => setBaseRuleBrand(String(key))}
                        triggers={['click']}
                      >
                        <Button size="small">
                          {t('priceCompare.supplierPrice.basePriceRuleButton')}
                        </Button>
                      </ContextMenu>
                    ) : null}
                    {outlierCellIds.length > 0 ? (
                      <Tooltip
                        title={t('priceCompare.supplierPrice.outlierJumpHint')}
                      >
                        <Button
                          className="supplier-price-outlier-btn"
                          icon={<WarningOutlined />}
                          size="small"
                          onClick={jumpToNextOutlier}
                        >
                          {t('priceCompare.supplierPrice.outlierCountBadge', {
                            count: outlierCellIds.length,
                          })}
                        </Button>
                      </Tooltip>
                    ) : null}
                    <Tooltip
                      title={t('priceCompare.supplierPrice.lastEditedHint')}
                    >
                      <Typography.Text
                        className="supplier-price-last-edited"
                        type="secondary"
                      >
                        {t('priceCompare.supplierPrice.lastEdited')}：
                        {formatLastEdit(lastEdited) ??
                          t('priceCompare.supplierPrice.neverEdited')}
                      </Typography.Text>
                    </Tooltip>
                    {staleTag}
                    {savedFlash ? (
                      <Typography.Text
                        className="supplier-price-saved-hint"
                        type="success"
                      >
                        {t('priceCompare.supplierPrice.saved')}
                      </Typography.Text>
                    ) : null}
                    <Popover
                      content={
                        <ul className="supplier-price-shortcuts-list">
                          <li>
                            {t('priceCompare.supplierPrice.shortcutFormula')}
                          </li>
                          <li>
                            {t('priceCompare.supplierPrice.shortcutSelect')}
                          </li>
                          <li>
                            {t('priceCompare.supplierPrice.shortcutFill')}
                          </li>
                          <li>
                            {t('priceCompare.supplierPrice.shortcutCopy')}
                          </li>
                          <li>
                            {t('priceCompare.supplierPrice.shortcutClear')}
                          </li>
                          <li>
                            {t('priceCompare.supplierPrice.shortcutUndo')}
                          </li>
                          <li>
                            {t('priceCompare.supplierPrice.shortcutBaseRule')}
                          </li>
                          <li>
                            {t('priceCompare.supplierPrice.shortcutOutOfStock')}
                          </li>
                        </ul>
                      }
                      placement="bottomRight"
                      title={t('priceCompare.supplierPrice.shortcutsHelpTitle')}
                      trigger="click"
                    >
                      <Tooltip
                        title={t(
                          'priceCompare.supplierPrice.shortcutsHelpTitle',
                        )}
                      >
                        <Button
                          aria-label={t(
                            'priceCompare.supplierPrice.shortcutsHelpAria',
                          )}
                          icon={<QuestionCircleOutlined />}
                          size="small"
                          type="text"
                        />
                      </Tooltip>
                    </Popover>
                  </>
                ) : null}
              </Flex>
            ),
          }
        : {}),
    }
  }

  /**
   * 一个品类下的「平铺材质区」（demo）：不再用 tab 切换材质，直接把每种材质的一张表并排摆开，
   * 表与表之间用一条竖向分隔线断开 —— 左侧 HRB400、右侧 HRB400E 同屏对照，报价时不用来回切。
   *
   * <p>品类名与右侧状态（已选 / 批量调价 / 最后编辑）复用材质 tab 栏的 extras，
   * 只是从 tab 栏挪到分区标题行，平铺后这些信息仍有落点。</p>
   */
  const materialRowOf = (group: CategoryGroup, groupIndex: number) => {
    if (group.sheets.length === 0) return null
    const extras = materialTabExtrasOf(group, groupIndex)
    return (
      <section className="supplier-price-material-row">
        <header className="supplier-price-material-row-head">
          {extras.left}
          {extras.right ?? null}
        </header>
        <div className="supplier-price-material-row-body">
          {group.sheets.map((sheet, index) => (
            <Fragment key={sheet.material}>
              {index > 0 ? (
                <span
                  aria-hidden="true"
                  className="supplier-price-material-divider"
                />
              ) : null}
              {sheetViewOf(group, sheet)}
            </Fragment>
          ))}
        </div>
      </section>
    )
  }

  const materialTabsOf = (group: CategoryGroup, groupIndex: number) => {
    if (group.sheets.length === 0) return null
    const active = activeMaterialByCategory[group.categoryName]
    const activeKey = group.sheets.some((sheet) => sheet.material === active)
      ? active
      : group.sheets[0].material
    return (
      <Tabs
        activeKey={activeKey}
        className="supplier-price-material-tabs"
        destroyOnHidden
        tabBarExtraContent={materialTabExtrasOf(group, groupIndex)}
        items={group.sheets.map((sheet) => ({
          key: sheet.material,
          label: sheet.material,
          children: sheetViewOf(group, sheet),
        }))}
        onChange={(key) => {
          setActiveMaterialByCategory((current) => ({
            ...current,
            [group.categoryName]: key,
          }))
          // 选区坐标绑定「品类 + 材质」：换材质后之前的行列不再指向同一批格子
          setSelection(null)
        }}
        size="small"
      />
    )
  }

  const failedBrandNames = brandNames.filter(
    (brandName) => saveState[brandName] === 'error',
  )
  /** 供应商报价表的保存状态：按品牌汇总，优先级 saving > error > dirty > saved。 */
  const aggregateSaveStatus: PriceCompareSaveStatusValue = (() => {
    let status: PriceCompareSaveStatusValue = 'idle'
    let hasSaved = false
    for (const brandName of brandNames) {
      const brandState = saveState[brandName]
      if (brandState === 'saving') return 'saving'
      if (brandState === 'error') status = 'error'
      if (draftCount(drafts[brandName]) > 0 && status !== 'error') {
        status = 'dirty'
      }
      if (brandState === 'saved') hasSaved = true
    }
    if (status === 'idle' && hasSaved) return 'saved'
    return status
  })()
  const aggregateSaveDetail =
    aggregateSaveStatus === 'error' && failedBrandNames.length > 0
      ? t('priceCompare.supplierPrice.saveFailedNames', {
          names: failedBrandNames.join('、'),
        })
      : undefined
  const retryFailedBrands = () => {
    for (const brandName of failedBrandNames) {
      saveRetryRef.current.delete(saveKeyOf(supplierIdRef.current, brandName))
      void saveBrand(brandName)
    }
  }

  const boardModals = (
    <>
      {/* 切换供应商前的三选一：草稿保存失败或离线协作仍有未同步改价时出现。 */}
      <Modal
        centered
        cancelText={t('common.cancel')}
        footer={[
          <Button key="cancel" onClick={() => setPendingLeave(null)}>
            {t('common.cancel')}
          </Button>,
          <Button
            danger
            key="discard"
            onClick={() => {
              pendingLeave?.run()
              setPendingLeave(null)
            }}
          >
            {t('priceCompare.supplierPrice.discardOk')}
          </Button>,
          <Button
            key="retry"
            onClick={() => void retryPendingLeave()}
            type="primary"
          >
            {t('priceCompare.supplierPrice.retry')}
          </Button>,
        ]}
        mask={{ blur: true }}
        onCancel={() => setPendingLeave(null)}
        open={Boolean(pendingLeave)}
        title={t('priceCompare.supplierPrice.discardTitle')}
      >
        <Typography.Text>
          {hasUnsyncedCollab
            ? t('priceCompare.supplierPrice.collabUnsyncedLeaveContent')
            : t('priceCompare.supplierPrice.discardContent')}
        </Typography.Text>
        {failedBrandNames.length > 0 ? (
          <Typography.Text
            style={{ display: 'block', marginTop: 8 }}
            type="secondary"
          >
            {t('priceCompare.supplierPrice.saveFailedNames', {
              names: failedBrandNames.join('、'),
            })}
          </Typography.Text>
        ) : null}
      </Modal>
      {/*
       * 批量调价：一个输入框，两套语义（以运算符开头 = 相对调整，否则 = 设为该价）。
       * 不合法时**不关弹窗**，让用户就地改；调完/没可调的格子才关。
       */}
      <Modal
        centered
        cancelText={t('common.cancel')}
        destroyOnHidden
        mask={{ blur: true }}
        okButtonProps={{ disabled: !batchText.trim() }}
        okText={t('priceCompare.supplierPrice.batchAdjust')}
        open={batchOpen}
        styles={{ body: { paddingTop: 8 } }}
        title={t('priceCompare.supplierPrice.batchAdjustTitle', {
          count: selectionWritableCount,
        })}
        onCancel={() => setBatchOpen(false)}
        onOk={applyBatchAdjust}
      >
        <Flex gap={8} vertical>
          <Input
            aria-label={t('priceCompare.supplierPrice.batchAdjust')}
            placeholder={t('priceCompare.supplierPrice.batchAdjustPlaceholder')}
            value={batchText}
            onChange={(event) => setBatchText(event.target.value)}
            onPressEnter={applyBatchAdjust}
          />
          <Flex
            align="center"
            className="supplier-price-batch-steps"
            gap={6}
            wrap="wrap"
          >
            <Typography.Text type="secondary">
              {t('priceCompare.supplierPrice.batchAdjustQuickSteps')}
            </Typography.Text>
            {BATCH_ADJUST_QUICK_STEPS.map((step) => {
              const active = batchText.trim() === step
              return (
                <Button
                  color={active ? 'primary' : 'default'}
                  key={step}
                  shape="round"
                  size="small"
                  variant={active ? 'filled' : 'outlined'}
                  onClick={() => setBatchText(step)}
                >
                  {step}
                </Button>
              )
            })}
          </Flex>
          {(() => {
            if (!batchOpen || !batchText.trim()) return null
            const plan = computeBatchAdjustPlan(batchText)
            if (!plan.ok) return null
            const previewText =
              plan.cells.length === 0
                ? t('priceCompare.supplierPrice.batchAdjustPreviewZero')
                : t('priceCompare.supplierPrice.batchAdjustPreview', {
                    count: plan.cells.length,
                    before:
                      plan.cells[0].before ??
                      t('priceCompare.supplierPrice.outOfStockAria'),
                    after: plan.cells[0].after,
                  })
            return (
              <Typography.Text
                className="supplier-price-batch-preview"
                type="secondary"
              >
                {previewText}
              </Typography.Text>
            )
          })()}
          <Typography.Text type="secondary">
            {t('priceCompare.supplierPrice.batchAdjustHint')}
          </Typography.Text>
        </Flex>
      </Modal>
      <SupplierBasePriceRuleModal
        brandName={baseRuleBrand ?? ''}
        onClose={() => setBaseRuleBrand(null)}
        onSaved={(saved) => {
          queryClient.setQueryData(
            basePriceRulesQueryKey(supplierId, saved.brandName),
            saved,
          )
          // 若基价规格已有有效报价且未标缺货，保存新规则后立刻按规则补全空格（不覆盖已有价或已标缺货格）
          if (!canEdit || !saved.base) return
          const brandRows = specRowsForBrand(saved.brandName)
          let baseRowKey: string | null = null
          for (const row of brandRows) {
            for (const length of row.lengths) {
              if (
                matchesBaseRuleRef(saved.base, {
                  category: row.category,
                  material: row.material,
                  spec: row.spec,
                  length,
                })
              ) {
                baseRowKey = `${row.category}|${row.material}|${row.spec}|${normalizeSupplierPriceLength(row.category, length)}`
                break
              }
            }
            if (baseRowKey) break
          }
          if (!baseRowKey) return
          const basePrice = effectiveCellValue(saved.brandName, baseRowKey)
          const baseOutOfStock = isPriceOutOfStock(
            effectiveCellStatus(saved.brandName, baseRowKey),
          )
          if (baseOutOfStock || basePrice === null || basePrice <= 0) return
          const fillPlan = buildBasePriceFillPlan({
            base: saved.base,
            basePrice,
            baseOutOfStock,
            items: saved.items,
            specRows: brandRows,
            isFilled: (candidateKey) =>
              candidateKey === baseRowKey ||
              effectiveCellValue(saved.brandName, candidateKey) !== null ||
              isPriceOutOfStock(
                effectiveCellStatus(saved.brandName, candidateKey),
              ),
          })
          if (!fillPlan.length) return
          applyBulkValues(
            fillPlan.map((cell) => ({
              brandName: saved.brandName,
              rowKey: cell.rowKey,
              value: cell.value,
            })),
          )
          message.success(
            t('priceCompare.supplierPrice.autoFilled', {
              count: fillPlan.length,
            }),
          )
        }}
        open={baseRuleBrand !== null}
        rows={baseRuleBrand ? specRowsForBrand(baseRuleBrand) : []}
        supplierId={supplierId}
      />
    </>
  )

  const boardContent =
    brandNames.length === 0 ? (
      <Typography.Text type="secondary">
        {t('priceCompare.supplierPrice.noBrands')}
      </Typography.Text>
    ) : specsQuery.isError ? (
      <Empty description={t('priceCompare.supplierPrice.specsLoadFailed')} />
    ) : gridsError ? (
      <EmptyState
        primaryAction={{
          label: t('common.retry'),
          onClick: () => {
            for (const query of gridQueries) void query.refetch()
          },
        }}
        title={t('common.loadFailed')}
        type="error"
      />
    ) : !gridsReady ? (
      <div aria-busy="true" className="supplier-price-grid-skeleton">
        <Skeleton active paragraph={{ rows: 6 }} />
      </div>
    ) : categoryGroups.every((group) =>
        group.sheets.every((sheet) => sheet.rows.length === 0),
      ) ? (
      <Empty description={t('priceCompare.supplierPrice.empty')} />
    ) : (
      /*
       * 必须套上 `supplier-price-sheet` 这两层：紧凑行高、单元格内边距、框线颜色、
       * 输入框高度全部写在那套 CSS 里（行高 = 字号 × 1.8，约 25px）。重做工作台时
       * 漏了这几个类名，表格退回 antd 默认内边距 —— 行高翻倍、列被容器拉宽，
       * 一屏只能看到二十来行，就是「不像 Excel」的直接原因。
       */
      <div
        className="supplier-price-sheet supplier-price-sheet-shell supplier-price-board excel-sheet-grid"
        onCopy={handleCopy}
        onKeyDownCapture={handleBoardKeyDown}
        onPaste={handlePaste}
      >
        <div className="supplier-price-sheet-body supplier-price-board-columns">
          {displayCategoryGroups.map((group, groupIndex) => (
            <div
              className="supplier-price-sheet-category"
              key={group.categoryName}
            >
              {/*
               * demo：所有品类都改为平铺（材质不再用 tab 切换）。
               * 只有一个材质时就是「分区标题 + 一张表」，多个材质时并排 + 竖向分隔线。
               */}
              {group.sheets.length > 0
                ? materialRowOf(group, groupIndex)
                : materialTabsOf(group, groupIndex)}
            </div>
          ))}
        </div>
      </div>
    )

  /*
   * 顶部供应商切换栏：单选 antd Select（有价格的优先排前并显示图标，支持中文与拼音搜索）+ 协作状态栏。
   * 取代原多公司页签栏，避免供应商较多时页签行拥挤与「已开页签 / 添加下拉」两套入口并存。
   */
  const quotedBadgeLabel = t('priceCompare.supplierPrice.hasQuotedPrices')
  const renderSupplierOption = (
    label: ReactNode,
    hasPrice: boolean,
  ): ReactNode => (
    <span className="supplier-price-supplier-option">
      {hasPrice ? (
        <PayCircleFilled
          aria-label={quotedBadgeLabel}
          className="supplier-price-supplier-quoted-icon"
          title={quotedBadgeLabel}
        />
      ) : null}
      <span className="supplier-price-supplier-option-name">{label}</span>
    </span>
  )

  const supplierSelector = (
    <Flex
      align="center"
      className="supplier-price-supplier-bar"
      gap={12}
      wrap="wrap"
    >
      <Flex align="center" className="supplier-price-supplier-field" gap={8}>
        <label
          className="supplier-price-supplier-label"
          htmlFor={SUPPLIER_SELECT_ID}
        >
          {t('priceCompare.supplierPrice.supplier')}
        </label>
        <Select<string, SmartSelectOptionEntry<SupplierSelectOption>>
          aria-label={t('priceCompare.supplierPrice.supplier')}
          className="supplier-price-supplier-select"
          id={SUPPLIER_SELECT_ID}
          labelRender={(props) => {
            const value =
              props.value === undefined || props.value === null
                ? ''
                : String(props.value)
            return renderSupplierOption(
              props.label ?? value,
              quotedSupplierIds.has(value),
            )
          }}
          loading={
            suppliersQuery.isPending ||
            (!supplierId && quotedSuppliersQuery.isPending)
          }
          onChange={switchSupplier}
          onOpenChange={supplierSmartSelect.onOpenChange}
          onSelect={supplierSmartSelect.onSelect}
          optionRender={(option) =>
            renderSupplierOption(
              option.data.label,
              Boolean('hasPrice' in option.data && option.data.hasPrice),
            )
          }
          options={supplierSelectOptions}
          placeholder={t('priceCompare.supplierPrice.supplierPlaceholder')}
          popupMatchSelectWidth={false}
          showSearch={supplierSmartSelect.showSearch}
          value={supplierId}
        />
      </Flex>
      {supplierId ? (
        <Tooltip title={t('priceCompare.supplierPrice.onlyQuotedTooltip')}>
          <label
            className="supplier-price-only-quoted-toggle"
            htmlFor={ONLY_QUOTED_SWITCH_ID}
          >
            <Switch
              aria-label={t('priceCompare.supplierPrice.onlyQuotedToggle')}
              checked={onlyQuoted}
              id={ONLY_QUOTED_SWITCH_ID}
              size="small"
              onChange={toggleOnlyQuoted}
            />
            <span>{t('priceCompare.supplierPrice.onlyQuotedToggle')}</span>
          </label>
        </Tooltip>
      ) : null}
      <CollabStatusBar
        peers={collab.peers}
        state={collab.state}
        writable={collab.writable}
      />
    </Flex>
  )

  if (!supplierId) {
    return (
      <Flex
        vertical
        gap={12}
        className="supplier-price-page excel-sheet-page"
        ref={pageRef}
      >
        {supplierSelector}
        <Typography.Text type="secondary">
          {t('priceCompare.supplierPrice.pickSupplier')}
        </Typography.Text>
      </Flex>
    )
  }

  return (
    <Flex
      vertical
      gap={12}
      className="supplier-price-page excel-sheet-page"
      ref={pageRef}
    >
      {supplierSelector}
      {/* 按 supplierId 重挂载报价表主体，确保切换供应商后格内临时编辑态不会跨供应商残留。 */}
      <div className="supplier-price-board-container" key={supplierId}>
        {boardContent}
      </div>
      <div className="price-compare-save-status-row">
        <PriceCompareSaveStatus
          detail={aggregateSaveDetail}
          onRetry={failedBrandNames.length > 0 ? retryFailedBrands : undefined}
          status={aggregateSaveStatus}
        />
      </div>
      {boardModals}
    </Flex>
  )
}
