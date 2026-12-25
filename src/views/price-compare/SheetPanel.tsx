import {
  CheckCircleFilled,
  CheckOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  FilterOutlined,
  InfoCircleOutlined,
  LockOutlined,
  MinusOutlined,
  PlusOutlined,
  RedoOutlined,
  ReloadOutlined,
  SettingOutlined,
  SwapOutlined,
  TrophyOutlined,
  UndoOutlined,
  UnlockOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import {
  Badge,
  Button,
  Checkbox,
  DatePicker,
  Divider,
  Flex,
  Popconfirm,
  Popover,
  Select,
  Space,
  Table,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import type { TFunction } from 'i18next'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { fetchLowestBrandQuotes } from '@/api/market/supplier-price-lists'
import { isEditableFieldTarget } from '@/components/row-context-menu'
import { useColumnSettingsSupport } from '@/hooks/useColumnSettingsSupport'
import { message } from '@/utils/antd-app'
import { CollabStatusBar } from './collab/CollabStatusBar'
import { isCollabFeatureEnabled } from './collab/collab-config'
import type { CollabPeer } from './collab/collab-presence'
import { CollabCellCursors } from './collab/RemoteCursors'
import { useQuoteSheetCollab } from './collab/useQuoteSheetCollab'
import {
  type BrandSummary,
  buildBestPurchaseGroups,
  deriveSheetPricing,
  EMPTY_LENGTH_PREMIUMS,
  filterUnopenedRows,
  filterVarieties,
  formatBestPurchaseList,
  formatSignedAmount,
  formatSignedDiff,
  formatTonTotal,
  formatTonValue,
  isSeparatorRow,
  LOWEST_QUOTES_QUERY_KEY,
  LOWEST_QUOTES_QUERY_OPTIONS,
  moveItem,
  normalizeOpenedTon,
  type OpenedTonSummary,
  PRICE_COMPARE_COLUMN_SETTINGS_KEY,
  priceCompareColumnSettingsKey,
  readBestOnPreference,
  resolveRef,
  resolveRowOpenStatus,
  SHEET_HIDEABLE_COLUMN,
  summarizeBrands,
  summarizeOpenedTons,
  writeBestOnPreference,
} from './core'
import {
  buildSheetColumns,
  type ColumnContext,
  FallbackBadge,
} from './sheet-columns'
import { moveFocusTon } from './sheet-focus-navigation'
import type {
  Brand,
  GridRow,
  PriceData,
  PriceRow,
  PriceSheet,
  Variety,
} from './types'
import { useSheetColumnWidths } from './use-sheet-column-widths'
import { useSheetPanelInputActions } from './use-sheet-panel-inputs'
import { useSheetRowOperations } from './use-sheet-row-operations'
import './price-compare.css'

const { Text } = Typography

/**
 * 选择框 + 拖拽手柄合并成的一列宽度(40px)。
 * 这一列只放 icon-only 控件, 尺寸由命中区下限(WCAG 2.5.8)决定, 不随字号变化,
 * 因此不参与 core.sheetColumnWidths 的等比换算。
 *
 * <p>「行操作」列(锁定/更多按钮)已移除: 行级锁定与行操作统一走右键菜单与工具栏入口,
 * 单独的一列只在窄屏挤占宽度。</p>
 */
const SHEET_FIXED_CHROME_WIDTH = 40

/**
 * 表头吸顶配置：绑定到页面纵向滚动容器 `#price-compare-root`（不引入 `scroll.y` 嵌套滚动条），
 * 独立渲染或单元测试环境未挂载该根容器时回退 `window`。
 */
const SHEET_TABLE_STICKY = {
  getContainer: () => document.getElementById('price-compare-root') ?? window,
}

/* ------------------------------------------------------------- 单据表格 */

/** 锁定原因可见文案的元素 id(供禁用按钮的 aria-describedby 关联)。 */
const LOCK_REASON_ID = 'price-compare-lock-reason'

/** 行菜单长按(触摸)打开时长, 与移动端长按唤起上下文菜单的习惯一致。 */
const ROW_MENU_LONG_PRESS_MS = 600
/** 长按期间允许的手指抖动像素: 超过即视为滚动, 取消长按。 */
const ROW_MENU_LONG_PRESS_MOVE_TOLERANCE_PX = 10

type SheetTableProps = {
  rows: PriceRow[]
  base: Omit<ColumnContext, 'rows' | 'toggleAll' | 'attachSpotRef'> & {
    density: 'small' | 'middle' | 'large'
  }
  brandSummaries: ReadonlyMap<string, BrandSummary>
  /** 当前展示行的已开货汇总（表尾「已开货」列展示）。 */
  openedSummary: OpenedTonSummary
  /** 整张单据的已开货汇总（筛选状态下供表尾 Tooltip 同时告知全单进度）。 */
  sheetOpenedSummary: OpenedTonSummary
  /** 是否开启「仅看未开完」筛选。 */
  onlyUnopened: boolean
  /** 在筛选空态中一键恢复显示全部行。 */
  onShowAllRows: () => void
  onReorderRow: (fromId: string, toId: string, after: boolean) => void
  /** 点击「添加一行」追加空行, 商品由行内可搜索下拉选择。 */
  onAddRow: () => void
  onAddSeparator: () => void
  /** 勾选行后停靠在表格卡片顶部的上下文批量操作条（避免触发顶部工具栏重排）。 */
  selectionBarSlot?: ReactNode
  /** 表格底栏右侧的保存状态槽位（复用表格卡片底栏，减少底部垂直占位）。 */
  saveStatusSlot?: ReactNode
  /**
   * 协作：该行上的远端光标；不传表示未开启协作（DOM 与改动前一致）。
   *
   * <p>行光标画在「报单吨位」单元格上：那是这一行唯一的手填输入格，
   * 对方看到描边就知道你在改哪一行。</p>
   */
  collabPeersOfRow?: (rowId: string) => readonly CollabPeer[]
  /** 协作：焦点进入/离开某一行时上报自己的行光标（`null` = 离开所有行）。 */
  onCollabRowFocus?: (rowId: string | null) => void
}

/** 生成单品牌汇总提示文案（含总差价、加权/算术均差与报价覆盖度）。 */
function buildBrandSummaryTooltip(summary: BrandSummary, t: TFunction): string {
  const avgLabel = summary.isTonWeighted
    ? t('priceCompare.sheet.brandSummaryWeightedAvg')
    : t('priceCompare.sheet.brandSummarySimpleAvg')
  const avg =
    summary.weightedAvgDiff !== undefined
      ? formatSignedDiff(summary.weightedAvgDiff, 1)
      : '0'
  const baseText =
    summary.totalDiffAmount !== undefined
      ? t('priceCompare.sheet.brandSummaryTooltipWithAmount', {
          brand: summary.brandName,
          amount: formatSignedAmount(summary.totalDiffAmount),
          avgLabel,
          avg,
          covered: summary.coveredRows,
          total: summary.totalProductRows,
        })
      : t('priceCompare.sheet.brandSummaryTooltip', {
          brand: summary.brandName,
          avgLabel,
          avg,
          covered: summary.coveredRows,
          total: summary.totalProductRows,
        })
  const incomplete =
    summary.coveredRows < summary.totalProductRows
      ? t('priceCompare.sheet.brandSummaryIncompleteHint')
      : ''
  return `${baseText}${incomplete}`
}

/** 渲染表尾汇总行中品牌列的对应格：现货格显覆盖率、差价格显均差、简称格显总差价金额。 */
function renderBrandSummaryCell(
  columnKey: string,
  brandSummaries: ReadonlyMap<string, BrandSummary>,
  t: TFunction,
): ReactNode {
  const sepIndex = columnKey.lastIndexOf(':')
  if (sepIndex <= 0) return null
  const brandName = columnKey.slice(0, sepIndex)
  const field = columnKey.slice(sepIndex + 1)
  const summary = brandSummaries.get(brandName)
  if (!summary || summary.totalProductRows === 0) return null
  const incomplete = summary.coveredRows < summary.totalProductRows
  const incompleteClass = incomplete ? ' price-compare-summary-incomplete' : ''

  if (field === 'spot') {
    const coverageLabel = t('priceCompare.sheet.brandSummaryCoverageTooltip', {
      brand: brandName,
      covered: summary.coveredRows,
      total: summary.totalProductRows,
    })
    return (
      <Tooltip title={coverageLabel}>
        <span
          className={`price-compare-summary-coverage${incompleteClass}`}
          data-brand-summary-coverage={brandName}
        >
          {summary.coveredRows}/{summary.totalProductRows}
        </span>
      </Tooltip>
    )
  }

  if (field === 'diff' && summary.weightedAvgDiff !== undefined) {
    const val = summary.weightedAvgDiff
    const cls = val > 0 ? 'is-pos' : val < 0 ? 'is-neg' : 'is-zero'
    return (
      <Tooltip title={buildBrandSummaryTooltip(summary, t)}>
        <span
          className={`price-compare-summary-diff ${cls}${incompleteClass}`}
          data-brand-summary-diff={brandName}
        >
          {formatSignedDiff(val, 1)}
        </span>
      </Tooltip>
    )
  }

  if (field === 'supplier' && summary.totalDiffAmount !== undefined) {
    const amount = summary.totalDiffAmount
    const cls = amount > 0 ? 'is-pos' : amount < 0 ? 'is-neg' : 'is-zero'
    return (
      <Tooltip title={buildBrandSummaryTooltip(summary, t)}>
        <span
          className={`price-compare-summary-amount ${cls}${incompleteClass}`}
          data-brand-summary-amount={brandName}
        >
          {t('priceCompare.sheet.brandSummaryAmount', {
            amount: formatSignedAmount(amount),
          })}
        </span>
      </Tooltip>
    )
  }

  return null
}

/**
 * 给「报单吨位」列的渲染结果套一层远端光标锚点。
 *
 * <p>这是复用 {@link CollabCellCursors} 的**薄适配层**：不改 `buildSheetColumns`
 * （列定义的单一出口），只在 SheetPanel 这一侧包一层 DOM；没有远端光标时原样返回，
 * 不留空节点。</p>
 */
function withRowCursors(
  columns: ColumnsType<GridRow>,
  collabPeersOfRow?: (rowId: string) => readonly CollabPeer[],
): ColumnsType<GridRow> {
  if (!collabPeersOfRow) return columns
  return columns.map((column) => {
    if (column.key !== 'ton') return column
    // 吨位列的 render 只返回 ReactNode（antd 的 `RenderedCell` 分支在这里用不到）
    const renderCell = column.render as
      | ((value: unknown, row: GridRow, index: number) => ReactNode)
      | undefined
    return {
      ...column,
      render: (value: unknown, row: GridRow, index: number) => {
        const cell = renderCell ? renderCell(value, row, index) : null
        const peers = collabPeersOfRow(row.rowId)
        if (!peers.length) return cell
        return (
          <span className="collab-cell-anchor collab-cell-anchor--row">
            {cell}
            <CollabCellCursors cursors={peers} />
          </span>
        )
      },
    }
  })
}

/** 渲染表尾「已开货」列汇总格：双行紧凑展示已开 / 剩余未开吨位与全单进度提示，避免大吨位截断。 */
function renderOpenedSummaryCell(
  openedSummary: OpenedTonSummary,
  sheetOpenedSummary: OpenedTonSummary,
  onlyUnopened: boolean,
  t: TFunction,
): ReactNode {
  const hasAnyTon = openedSummary.totalTon > 0
  const hasAnyOpened = openedSummary.openedTon > 0
  const allFull =
    openedSummary.productCount > 0 && openedSummary.pendingCount === 0
  const cls = allFull ? ' is-all-full' : !hasAnyOpened ? ' is-none' : ''
  const tooltip = onlyUnopened
    ? t('priceCompare.sheet.opened.footerTooltipFiltered', {
        opened: openedSummary.openedTonText,
        remaining: openedSummary.remainingTonText,
        sheetTotal: sheetOpenedSummary.totalTonText,
        sheetOpened: sheetOpenedSummary.openedTonText,
        sheetRemaining: sheetOpenedSummary.remainingTonText,
        full: sheetOpenedSummary.fullCount,
        count: sheetOpenedSummary.productCount,
      })
    : t('priceCompare.sheet.opened.footerTooltip', {
        total: openedSummary.totalTonText,
        opened: openedSummary.openedTonText,
        remaining: openedSummary.remainingTonText,
        full: openedSummary.fullCount,
        count: openedSummary.productCount,
      })
  return (
    <Tooltip title={tooltip}>
      <span
        className={`price-compare-summary-opened${hasAnyTon ? ' is-stacked' : ''}${cls}`}
        data-opened-summary="true"
      >
        {hasAnyTon ? (
          <>
            <span className="price-compare-summary-opened-line">
              {t('priceCompare.sheet.opened.footerOpenedLine', {
                opened: openedSummary.openedTonText,
              })}
            </span>
            <span className="price-compare-summary-opened-line is-remaining">
              {t('priceCompare.sheet.opened.footerRemainingLine', {
                remaining: openedSummary.remainingTonText,
              })}
            </span>
          </>
        ) : hasAnyOpened ? (
          t('priceCompare.sheet.opened.footerOpenedOnly', {
            opened: openedSummary.openedTonText,
          })
        ) : (
          '-'
        )}
      </span>
    </Tooltip>
  )
}

function SheetTable(props: SheetTableProps) {
  const {
    rows,
    base,
    brandSummaries,
    openedSummary,
    sheetOpenedSummary,
    onlyUnopened,
    onShowAllRows,
    onReorderRow,
    onAddRow,
    onAddSeparator,
    selectionBarSlot,
    saveStatusSlot,
    collabPeersOfRow,
    onCollabRowFocus,
  } = props
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)
  const [dropAfter, setDropAfter] = useState(false)
  const { toggleSelect, t } = base
  /** 只读或被他人签出 / 锁定规格数量时: 禁止行级增删与拖拽重排。 */
  const rowLocked = base.readOnly || Boolean(base.sheet.specQuantityLocked)
  /** 仅看未开完筛选中暂停拖拽排序，避免把隐藏行错排到意料之外的位置。 */
  const dragLocked = rowLocked || onlyUnopened
  const addSeparatorDisabled = rowLocked || onlyUnopened
  const onlyUnopenedSeparatorReason =
    !rowLocked && onlyUnopened
      ? t('priceCompare.sheet.opened.onlyUnopenedAddSeparatorDisabled')
      : undefined
  const rowLockedHint = t('priceCompare.sheet.specQuantityLockedHint')
  /** 行结构被冻结的原因: 只读(他人签出) 与 全局锁定 是两回事, 文案不能混用。 */
  const rowLockedReason = base.readOnly
    ? t('priceCompare.sheet.readOnlyHint')
    : rowLockedHint
  /** 触摸长按打开行菜单的待决状态(与右键等价, 触屏没有右键)。 */
  /**
   * 本次 mousedown 是否落在输入控件上(输入框/可编辑下拉/数字输入)。
   *
   * <p>整行可拖之后, 在输入框里按下再移动会被浏览器当成"拖这一行" —— 用户就没法在
   * 文本框里拖选文字了。mousedown 一定早于 dragstart, 因此在这里记一笔, dragstart 时
   * 据此放行。用 ref 而不是 state: 两者之间没有渲染机会, state 更新来不及。</p>
   */
  const dragFromEditableRef = useRef(false)
  const longPressRef = useRef<{
    timer: ReturnType<typeof setTimeout>
    x: number
    y: number
  } | null>(null)

  const cancelLongPress = () => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current.timer)
      longPressRef.current = null
    }
  }

  /**
   * 触摸长按 600ms 打开行菜单(触屏没有右键, 长按是右键的等价物)。
   * 可编辑的文本/下拉上不劫持: 那里长按是文本选择/放大镜, 与仓库约定
   * 「不在输入控件内劫持右键」一致, 触屏用户改用可见的「行操作」按钮。
   */
  const onRowTouchStart = (
    rowId: string,
    event: React.TouchEvent<HTMLElement>,
  ) => {
    cancelLongPress()
    if (rowLocked || event.touches.length !== 1) return
    if (isEditableFieldTarget(event.target)) return
    const touch = event.touches[0]
    const timer = setTimeout(() => {
      longPressRef.current = null
      base.onContextMenuRowChange(rowId)
    }, ROW_MENU_LONG_PRESS_MS)
    longPressRef.current = { timer, x: touch.clientX, y: touch.clientY }
  }

  const onRowTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    const pending = longPressRef.current
    if (!pending || event.touches.length !== 1) {
      cancelLongPress()
      return
    }
    const touch = event.touches[0]
    if (
      Math.abs(touch.clientX - pending.x) >
        ROW_MENU_LONG_PRESS_MOVE_TOLERANCE_PX ||
      Math.abs(touch.clientY - pending.y) >
        ROW_MENU_LONG_PRESS_MOVE_TOLERANCE_PX
    ) {
      cancelLongPress()
    }
  }

  const onRowDragStart = (
    rowId: string,
    event: React.DragEvent<HTMLElement>,
  ) => {
    if (dragLocked) return
    setDragId(rowId)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/row-id', rowId)
    const tr = event.currentTarget.closest('tr')
    if (tr) event.dataTransfer.setDragImage(tr, 24, tr.offsetHeight / 2)
  }
  /**
   * 拖拽状态的**唯一出口**: 结束、取消与"数据/锁定态变化"的所有路径都必须走它。
   *
   * <p>HTML5 的 `dragend` 在真实浏览器里**可能丢失**: 拖拽中途组件重渲染把被拖的节点换掉、
   * 切到锁定态、窗口失焦、按 Escape 取消 —— 任一条漏掉都会让 `dragId/dropId/dropAfter`
   * 永久残留, 于是行上一直挂着 `price-compare-dragging` 与 2px 主色落点线(用户截图实测过
   * "锁定态行左端一条蓝线")。这里把清理收成一个出口, 禁止在多处各清一半。</p>
   */
  const resetDragState = useCallback(() => {
    setDragId(null)
    setDropId(null)
    setDropAfter(false)
  }, [])

  /** 拖拽中挂全局兜底: Escape 取消与窗口失焦都不会派发 dragend。 */
  useEffect(() => {
    if (!dragId) return undefined
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') resetDragState()
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('blur', resetDragState)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('blur', resetDragState)
    }
  }, [dragId, resetDragState])

  /** 行集合变化(增删/换单/重排)后旧的落点没有意义: 一起清掉, 免得指向已不存在的行。 */
  const rowIdsKey = useMemo(() => rows.map((row) => row.id).join('|'), [rows])
  // biome-ignore lint/correctness/useExhaustiveDependencies: rowIdsKey 变化本身就是「行集合已变、旧落点作废」的信号, 效果体内无需读它 —— 与 row-drag-sort.tsx 同一写法
  useEffect(() => {
    resetDragState()
  }, [rowIdsKey, resetDragState])

  /** 切换(进入)锁定/筛选态: 锁定或筛选时正在拖的行已经没有落点可言, 不清就会留下落点线。 */
  useEffect(() => {
    if (dragLocked) resetDragState()
  }, [dragLocked, resetDragState])

  /**
   * 卸载兜底: 本实例的 state 会随组件销毁, 但"所有生命周期路径都过唯一出口"这条约束
   * 要立住 —— 以后若把这三项状态提升到 store/ref, 这里就是必须的清理点。
   */
  useEffect(() => () => resetDragState(), [resetDragState])

  const onRowDragEnd = resetDragState

  const columns = buildSheetColumns({
    ...base,
    rows,
    attachSpotRef: true,
    dragDisabledReason: onlyUnopened
      ? t('priceCompare.sheet.opened.onlyUnopenedDragDisabled')
      : undefined,
    toggleAll: (checked) => {
      for (const row of rows) toggleSelect(row.id, checked)
    },
  })
  /* 协作行光标：只在吨位列上包一层锚点；未开启协作时原样返回 columns */
  const tableColumns = withRowCursors(columns, collabPeersOfRow)
  /** 展平后的叶列清单：供表尾合计行逐列对齐（品牌分组列有 4 个子列，直接遍历顶层会少列）。 */
  const summaryLeafColumns = useMemo(
    () =>
      tableColumns.flatMap((column) =>
        'children' in column && column.children ? column.children : [column],
      ),
    [tableColumns],
  )
  /** 报单吨位合计: 复用 core.formatTonTotal（与勾选行吨位小计同一口径）, 渲染在表格最后一行。 */
  const tonTotalText = useMemo(() => formatTonTotal(rows), [rows])
  const dataSource = useMemo<GridRow[]>(
    () => rows.map((row) => ({ key: row.id, rowId: row.id, row })),
    [rows],
  )

  const addSeparatorButton = (
    <Button
      type="text"
      size="small"
      className="price-compare-add-separator"
      icon={<MinusOutlined />}
      disabled={addSeparatorDisabled}
      aria-describedby={rowLocked ? LOCK_REASON_ID : undefined}
      onClick={() => {
        if (!addSeparatorDisabled) onAddSeparator()
      }}
    >
      {t('priceCompare.sheet.addSeparator')}
    </Button>
  )

  return (
    <section className="price-compare-sheet-card">
      {selectionBarSlot}
      <Table<GridRow>
        className="price-compare-table"
        // 表格没有可见标题: 用 aria-label 给 <table> 一个可访问名称(rc-table 会透传 aria-*)
        aria-label={t('priceCompare.sheet.a11y.table', {
          name: base.sheet.name,
        })}
        size={base.density}
        bordered
        tableLayout="fixed"
        sticky={SHEET_TABLE_STICKY}
        rowKey="key"
        columns={tableColumns}
        dataSource={dataSource}
        pagination={false}
        locale={
          onlyUnopened && rows.length === 0
            ? {
                emptyText: (
                  <div className="price-compare-filtered-empty">
                    <span>
                      {t('priceCompare.sheet.opened.onlyUnopenedEmpty')}
                    </span>
                    <Button type="link" size="small" onClick={onShowAllRows}>
                      {t('priceCompare.sheet.opened.showAllRows')}
                    </Button>
                  </div>
                ),
              }
            : undefined
        }
        /* 合计行: 报单吨位合计 + 已开/剩余未开汇总 + 各可见品牌汇总渲染在表格最后一行；
         标签落规格列、总吨位落吨位列、已开/剩余落已开货列、品牌覆盖率/均差/差价总额落在各自品牌列内，
         并按全部叶列铺齐，保证品牌分组竖线与底色完整延伸到表尾。 */
        summary={() => (
          <Table.Summary.Row className="price-compare-ton-total-row">
            {summaryLeafColumns.map((column, index) => {
              const columnKey = String(column.key ?? index)
              const isSpec =
                'dataIndex' in column && column.dataIndex === 'base'
              const isTon = column.key === 'ton'
              const isOpened = column.key === 'opened'
              const brandCell =
                !isSpec && !isTon && !isOpened
                  ? renderBrandSummaryCell(columnKey, brandSummaries, t)
                  : null
              return (
                <Table.Summary.Cell
                  key={columnKey}
                  index={index}
                  className={column.className}
                  align={isSpec ? 'right' : 'center'}
                >
                  {isSpec ? (
                    <span className="price-compare-total-label">
                      {t('priceCompare.sheet.tonTotal')}
                    </span>
                  ) : isTon ? (
                    <span className="price-compare-total-value">
                      {tonTotalText}
                    </span>
                  ) : isOpened ? (
                    renderOpenedSummaryCell(
                      openedSummary,
                      sheetOpenedSummary,
                      onlyUnopened,
                      t,
                    )
                  ) : (
                    brandCell
                  )}
                </Table.Summary.Cell>
              )
            })}
          </Table.Summary.Row>
        )}
        rowClassName={(row) => {
          const classes: string[] = []
          if (isSeparatorRow(row.row)) {
            classes.push('price-compare-separator-row')
          } else if (resolveRowOpenStatus(row.row) === 'full') {
            classes.push('price-compare-row-opened-full')
          }
          if (row.rowId === dragId) classes.push('price-compare-dragging')
          if (dragId && row.rowId === dropId && row.rowId !== dragId)
            classes.push(
              dropAfter
                ? 'price-compare-drop-after'
                : 'price-compare-drop-before',
            )
          return classes.join(' ')
        }}
        onRow={(row) => ({
          /*
           * 协作行光标：焦点进出本行时上报/清除。用 capture 阶段而不是给每个输入框接线，
           * 这样不必改列定义（`sheet-columns.tsx` 不在本次范围内）。
           */
          onFocusCapture: onCollabRowFocus
            ? () => onCollabRowFocus(row.rowId)
            : undefined,
          onBlurCapture: onCollabRowFocus
            ? (event) => {
                const next = event.relatedTarget as HTMLElement | null
                // 焦点仍在同一行内（如吨位格 → 备注格）时不清光标
                if (!next || !event.currentTarget.contains(next)) {
                  onCollabRowFocus(null)
                }
              }
            : undefined,
          /*
           * 行容器上的右键入口: 右键行内任意位置等同于点该行的「更多」按钮。
           *
           * 只有**正在编辑**的文本/数字输入控件或下拉才放行原生菜单(粘贴/全选,
           * 见 docs/antd-conventions.md「不在输入控件内劫持右键」); 只读展示格、
           * 已禁用/只读的控件、选择框、拖拽列等一律走行菜单 —— 否则整行铺满输入控件时
           * 右键几乎无处可点(实测只有拖拽列与非输入格能弹菜单)。
           *
           * 「更多」按钮自身已绑定 contextMenu 触发器, 交给它处理避免重复开合。
           */
          onContextMenuCapture: (event) => {
            /*
             * 分隔行没有操作列(不渲染「更多」), 右键必须完全放行:
             * 否则原生菜单被 preventDefault 抑制, 又没有任何自定义菜单, 用户以为卡住了。
             */
            if (isSeparatorRow(row.row)) return
            const target = event.target as HTMLElement
            if (target.closest('.price-compare-row-actions')) return
            if (isEditableFieldTarget(event.target)) return
            /*
             * 只读(他人签出)时整表不可写, 行菜单全部不可用: 放行原生菜单,
             * 原因由可见的「行操作」按钮与摘要行的说明文案给出, 不静默拦截。
             */
            if (base.readOnly) return
            event.preventDefault()
            base.onContextMenuRowChange(row.rowId)
          },
          /*
           * 整行可拖: 拖拽由 <tr> 承载, 不要求用户先找到那个 24px 的手柄。
           * 唯一的例外是「按下点落在输入控件上」—— 那里应该拖选文本, 见 ref 的注释。
           */
          draggable: !dragLocked,
          onMouseDown: (event) => {
            dragFromEditableRef.current = isEditableFieldTarget(event.target)
          },
          onDragStart: (event) => {
            if (dragLocked || dragFromEditableRef.current) {
              event.preventDefault()
              return
            }
            onRowDragStart(row.rowId, event)
          },
          onDragEnd: onRowDragEnd,
          onTouchStart: (event) => onRowTouchStart(row.rowId, event),
          onTouchMove: onRowTouchMove,
          onTouchCancel: cancelLongPress,
          onTouchEnd: cancelLongPress,
          onDragOver: (event) => {
            if (!dragId || dragLocked) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            const rect = event.currentTarget.getBoundingClientRect()
            const after = event.clientY > rect.top + rect.height / 2
            if (dropId !== row.rowId || dropAfter !== after) {
              setDropId(row.rowId)
              setDropAfter(after)
            }
          },
          onDrop: (event) => {
            event.preventDefault()
            if (dragLocked) {
              resetDragState()
              return
            }
            const fromId = event.dataTransfer.getData('text/row-id')
            if (fromId) onReorderRow(fromId, row.rowId, dropAfter)
            resetDragState()
          },
        })}
        scroll={{
          // 列宽随字号缩放, 因此 scroll.x 必须用同一份 widths 求和, 否则字号调大后
          // 表格仍按旧总宽布局, 固定列与内容会错位。
          x:
            SHEET_FIXED_CHROME_WIDTH +
            (base.hideRemark ? 0 : base.widths.remark) +
            base.widths.category +
            base.widths.spec +
            base.widths.ton +
            (base.hideOpened ? 0 : base.widths.opened) +
            base.visibleBrandCount *
              (base.widths.net +
                base.widths.spot +
                base.widths.diff +
                base.widths.supplier),
        }}
      />

      {/*
       * 表尾操作条：添加行/隔断从表格 summary 里移出来，贴着卡片底边放。
       * 放进表格行会让它长得像一条数据行、也吃掉了合计行的视觉位置；
       * 作为卡片底栏，低频的「添加隔断」可以弱化，但仍保持可见可点（不用 Tooltip 藏起来）。
       */}
      <div className="price-compare-table-footer">
        <Button
          type="text"
          size="small"
          className="price-compare-add-row"
          icon={<PlusOutlined />}
          disabled={rowLocked}
          // 原因同时给到可见文案与 AT: 只读时不静默禁用
          aria-describedby={rowLocked ? LOCK_REASON_ID : undefined}
          onClick={onAddRow}
        >
          {t('priceCompare.sheet.addRow')}
        </Button>
        {onlyUnopenedSeparatorReason ? (
          <Tooltip title={onlyUnopenedSeparatorReason}>
            <span title={onlyUnopenedSeparatorReason}>
              {addSeparatorButton}
            </span>
          </Tooltip>
        ) : (
          addSeparatorButton
        )}
        {/* 锁定原因常驻可见(不依赖 hover): 禁用按钮不派发鼠标事件, 仅靠 Tooltip 会静默 */}
        {rowLocked ? (
          <Text
            id={LOCK_REASON_ID}
            type="secondary"
            className="price-compare-lock-reason-text"
          >
            {rowLockedReason}
          </Text>
        ) : null}
        {saveStatusSlot ? (
          <div className="price-compare-table-footer-status">
            {saveStatusSlot}
          </div>
        ) : null}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- 顶部栏 */

/**
 * 列显示设置: 备注列、已开货列与整组品牌列的显隐。
 *
 * <p>所有开关都只调用 {@link onToggle} 并带上 {@link SHEET_HIDEABLE_COLUMN} 的 key ——
 * 显隐状态本身由 SheetPanel 持有并持久化(本地 + 云漫游), 这里只负责呈现与派发。</p>
 */
function ColumnSettingsButton({
  hideRemark,
  hideOpened,
  brands,
  hiddenBrands,
  hasCustomOrder = false,
  onResetOrder,
  onToggle,
}: {
  hideRemark: boolean
  hideOpened: boolean
  brands: Brand[]
  hiddenBrands: string[]
  hasCustomOrder?: boolean
  onResetOrder?: () => void
  onToggle: (key: string, visible: boolean) => void
}) {
  const { t } = useTranslation()
  const hiddenBrandSet = new Set(hiddenBrands)
  /* 隐藏列数: NN/g 的表格指南要求「列被隐藏」必须有可见的状态指示 —— 否则用户关掉弹层后
     完全没有线索, 只能靠"感觉少了一列"。徽标与可访问名同时给出这个数。 */
  const hiddenCount =
    (hideRemark ? 1 : 0) + (hideOpened ? 1 : 0) + hiddenBrands.length
  const settingsLabel =
    hiddenCount > 0
      ? t('priceCompare.sheet.columnSettingsHidden', { n: hiddenCount })
      : t('priceCompare.sheet.columnSettings')
  const visibleBrandCount = brands.length - hiddenBrands.length
  const checkbox = (checked: boolean, label: string, key: string) => (
    <Checkbox
      key={key}
      checked={checked}
      onChange={(event) => onToggle(key, event.target.checked)}
    >
      {label}
    </Checkbox>
  )
  /** 一键恢复全部列：比在网格里逐个勾回来快得多。 */
  const showAll = () => {
    if (hideRemark) {
      onToggle(SHEET_HIDEABLE_COLUMN.remark, true)
    }
    if (hideOpened) {
      onToggle(SHEET_HIDEABLE_COLUMN.opened, true)
    }
    for (const brandName of hiddenBrands) {
      onToggle(SHEET_HIDEABLE_COLUMN.brand(brandName), true)
    }
  }
  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      content={
        <Flex vertical gap={10} className="price-compare-column-settings">
          <Flex
            align="center"
            justify="space-between"
            className="price-compare-column-panel-head"
          >
            <Text strong>{t('priceCompare.sheet.columnSettings')}</Text>
            <Space size={8}>
              {hasCustomOrder && onResetOrder ? (
                <Button type="link" size="small" onClick={onResetOrder}>
                  {t('priceCompare.sheet.columnPanelResetOrder')}
                </Button>
              ) : null}
              {hiddenCount > 0 ? (
                <Button type="link" size="small" onClick={showAll}>
                  {t('priceCompare.sheet.columnPanelShowAll')}
                </Button>
              ) : null}
            </Space>
          </Flex>

          <div className="price-compare-column-panel">
            <span className="price-compare-column-panel-title">
              {t('priceCompare.sheet.columnPanelFixed')}
            </span>
            <div className="price-compare-column-panel-grid">
              {checkbox(
                !hideRemark,
                t('priceCompare.sheet.columns.remark'),
                SHEET_HIDEABLE_COLUMN.remark,
              )}
              {checkbox(
                !hideOpened,
                t('priceCompare.sheet.columns.opened'),
                SHEET_HIDEABLE_COLUMN.opened,
              )}
            </div>
          </div>

          {brands.length ? (
            <>
              <Divider className="price-compare-column-panel-divider" />
              <div className="price-compare-column-panel">
                <Flex justify="space-between" align="center">
                  <span className="price-compare-column-panel-title">
                    {t('priceCompare.sheet.columnPanelBrands')}
                  </span>
                  <Text type="secondary" className="price-compare-sub">
                    {visibleBrandCount}/{brands.length}
                  </Text>
                </Flex>
                <div className="price-compare-column-panel-grid">
                  {brands.map((brand) =>
                    checkbox(
                      !hiddenBrandSet.has(brand.name),
                      brand.name,
                      SHEET_HIDEABLE_COLUMN.brand(brand.name),
                    ),
                  )}
                </div>
              </div>
            </>
          ) : null}
        </Flex>
      }
    >
      <Tooltip title={settingsLabel}>
        <Badge count={hiddenCount} size="small" offset={[-2, 2]}>
          <Button
            size="small"
            icon={<SettingOutlined />}
            aria-label={settingsLabel}
          />
        </Badge>
      </Tooltip>
    </Popover>
  )
}

/** 锁定/解锁参照日期与时段。 */
function LockRefButton({
  sheet,
  readOnly,
  patchSheet,
}: {
  sheet: PriceSheet
  readOnly: boolean
  patchSheet: (id: string, patch: Partial<PriceSheet>) => void
}) {
  const { t } = useTranslation()
  return (
    <Tooltip
      title={
        sheet.locked
          ? t('priceCompare.sheet.unlockRefTooltip')
          : t('priceCompare.sheet.lockRefTooltip')
      }
    >
      <Button
        size="small"
        aria-pressed={sheet.locked}
        type={sheet.locked ? 'primary' : 'default'}
        icon={sheet.locked ? <LockOutlined /> : <UnlockOutlined />}
        disabled={readOnly}
        onClick={() => patchSheet(sheet.id, { locked: !sheet.locked })}
      >
        {sheet.locked
          ? t('priceCompare.sheet.unlockRef')
          : t('priceCompare.sheet.lockRef')}
      </Button>
    </Tooltip>
  )
}

/** 锁定/解锁规格与数量。 */
function LockSpecQuantityButton({
  sheet,
  readOnly,
  patchSheet,
}: {
  sheet: PriceSheet
  readOnly: boolean
  patchSheet: (id: string, patch: Partial<PriceSheet>) => void
}) {
  const { t } = useTranslation()
  return (
    <Tooltip
      title={
        sheet.specQuantityLocked
          ? t('priceCompare.sheet.unlockSpecQuantityTooltip')
          : t('priceCompare.sheet.lockSpecQuantityTooltip')
      }
    >
      <Button
        size="small"
        aria-pressed={sheet.specQuantityLocked}
        type={sheet.specQuantityLocked ? 'primary' : 'default'}
        icon={sheet.specQuantityLocked ? <LockOutlined /> : <UnlockOutlined />}
        disabled={readOnly}
        onClick={() =>
          patchSheet(sheet.id, {
            specQuantityLocked: !sheet.specQuantityLocked,
          })
        }
      >
        {sheet.specQuantityLocked
          ? t('priceCompare.sheet.unlockSpecQuantity')
          : t('priceCompare.sheet.lockSpecQuantity')}
      </Button>
    </Tooltip>
  )
}

/** 选中行后出现的操作: 勾选行吨位/剩余小计 + 批量标已开完/取消已开 + 删除所选行。 */
function SelectedRowActions({
  selectedCount,
  selectedTonText,
  selectedOpenedSummary,
  readOnly,
  openedReadOnly,
  specQuantityLocked,
  onMarkSelectedOpenedFull,
  onClearSelectedOpened,
  onRemoveSelected,
}: {
  selectedCount: number
  selectedTonText: string
  selectedOpenedSummary: OpenedTonSummary
  readOnly: boolean
  openedReadOnly: boolean
  specQuantityLocked: boolean
  onMarkSelectedOpenedFull: () => void
  onClearSelectedOpened: () => void
  onRemoveSelected: () => void
}) {
  const { t } = useTranslation()
  const summaryText =
    selectedOpenedSummary.openedTon > 0 && selectedOpenedSummary.totalTon > 0
      ? t('priceCompare.sheet.opened.selectedWithRemaining', {
          count: selectedCount,
          ton: selectedTonText,
          remaining: selectedOpenedSummary.remainingTonText,
        })
      : t('priceCompare.sheet.selectedSummary', {
          count: selectedCount,
          ton: selectedTonText,
        })
  return (
    <>
      <Text type="secondary" className="price-compare-selected-summary">
        {summaryText}
      </Text>
      {selectedOpenedSummary.productCount > 0 &&
      selectedOpenedSummary.pendingCount > 0 ? (
        <Button
          size="small"
          icon={<CheckOutlined />}
          disabled={openedReadOnly}
          onClick={onMarkSelectedOpenedFull}
        >
          {t('priceCompare.sheet.opened.batchMarkFull')}
        </Button>
      ) : null}
      {selectedOpenedSummary.openedTon > 0 ? (
        <Button
          size="small"
          icon={<CloseCircleOutlined />}
          disabled={openedReadOnly}
          onClick={onClearSelectedOpened}
        >
          {t('priceCompare.sheet.opened.batchClearOpened')}
        </Button>
      ) : null}
      {readOnly || specQuantityLocked ? (
        <Tooltip
          title={
            !readOnly && specQuantityLocked
              ? t('priceCompare.sheet.specQuantityLockedHint')
              : undefined
          }
        >
          <span>
            <Button size="small" danger icon={<DeleteOutlined />} disabled>
              {t('common.delete')}
            </Button>
          </span>
        </Tooltip>
      ) : (
        <Popconfirm
          title={t('priceCompare.sheet.removeSelectedTitle', {
            selected: selectedCount,
          })}
          okText={t('common.delete')}
          cancelText={t('common.cancel')}
          onConfirm={onRemoveSelected}
        >
          <Button size="small" danger icon={<DeleteOutlined />}>
            {t('common.delete')}
          </Button>
        </Popconfirm>
      )}
    </>
  )
}

function SheetHeader({
  sheet,
  refDate,
  refPeriod,
  patchSheet,
  periods,
  onRefresh,
  refreshing,
  onOpenConfig,
  availability,
  bestOn,
  onToggleBest,
  onlyUnopened,
  sheetOpenedSummary,
  onToggleOnlyUnopened,
  onCopyBestList,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  allowHrb400eFallback = false,
  hrb400eFallbackLoading = false,
  onToggleHrb400eFallback,
  readOnly = false,
  hideProjectTitle = false,
  columnSettingsSlot,
  spotUpdatedAt,
  spotPricesFailed,
  refreshingSpotPrices,
  onRefreshSpotPrices,
}: {
  sheet: PriceSheet
  refDate: string
  refPeriod: string
  patchSheet: (id: string, patch: Partial<PriceSheet>) => void
  periods: string[]
  onRefresh: () => void
  refreshing: boolean
  onOpenConfig?: () => void
  availability: Record<string, string[]>
  bestOn: boolean
  onToggleBest: () => void
  onlyUnopened: boolean
  sheetOpenedSummary: OpenedTonSummary
  onToggleOnlyUnopened: () => void
  onCopyBestList: () => void
  canUndo?: boolean
  canRedo?: boolean
  onUndo?: () => void
  onRedo?: () => void
  allowHrb400eFallback?: boolean
  hrb400eFallbackLoading?: boolean
  onToggleHrb400eFallback?: () => void
  readOnly?: boolean
  /** 顶部已有项目选择器时隐藏重复的项目名标题，改由紧凑已开货进度胶囊承载单据状态。 */
  hideProjectTitle?: boolean
  /** 列显示设置按钮: 由 SheetPanel 构造后作为节点下传(不再逐层透传 5 个 props)。 */
  columnSettingsSlot: React.ReactNode
  /** 现货价实时派生：最新修改时间 + 刷新入口（替代原来的手动「导入」）。 */
  spotUpdatedAt?: string
  /** 现货价查询失败：工具栏要明确告知「当前为快照」，并给出重试入口。 */
  spotPricesFailed: boolean
  refreshingSpotPrices: boolean
  onRefreshSpotPrices: () => void
}) {
  return (
    <Flex vertical gap={8} className="price-compare-toolbar">
      <SheetDateFields
        sheet={sheet}
        refDate={refDate}
        refPeriod={refPeriod}
        patchSheet={patchSheet}
        periods={periods}
        availability={availability}
        allowHrb400eFallback={allowHrb400eFallback}
        readOnly={readOnly}
        hideProjectTitle={hideProjectTitle}
        sheetOpenedSummary={sheetOpenedSummary}
      />

      <SheetActionRow
        sheet={sheet}
        readOnly={readOnly}
        patchSheet={patchSheet}
        bestOn={bestOn}
        onToggleBest={onToggleBest}
        onlyUnopened={onlyUnopened}
        unopenedPendingCount={sheetOpenedSummary.pendingCount}
        openedFullCount={sheetOpenedSummary.fullCount}
        onToggleOnlyUnopened={onToggleOnlyUnopened}
        onCopyBestList={onCopyBestList}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        refreshing={refreshing}
        onRefresh={onRefresh}
        columnSettingsSlot={columnSettingsSlot}
        onOpenConfig={onOpenConfig}
        spotUpdatedAt={spotUpdatedAt}
        spotPricesFailed={spotPricesFailed}
        refreshingSpotPrices={refreshingSpotPrices}
        onRefreshSpotPrices={onRefreshSpotPrices}
        allowHrb400eFallback={allowHrb400eFallback}
        hrb400eFallbackLoading={hrb400eFallbackLoading}
        onToggleHrb400eFallback={onToggleHrb400eFallback}
      />
    </Flex>
  )
}

/**
 * 表头第一行: （独立态项目名）+ 报单日期 + 参照日期/时段 + E 兜底标记 + 紧凑已开货总进度胶囊。
 * 从 SheetHeader 拆出: 该行分支较多, 混在表头里会让表头控制流难以跟进。
 */
function SheetDateFields({
  sheet,
  refDate,
  refPeriod,
  patchSheet,
  periods,
  availability,
  allowHrb400eFallback,
  readOnly,
  hideProjectTitle,
  sheetOpenedSummary,
}: {
  sheet: PriceSheet
  refDate: string
  refPeriod: string
  patchSheet: (id: string, patch: Partial<PriceSheet>) => void
  periods: string[]
  availability: Record<string, string[]>
  allowHrb400eFallback: boolean
  readOnly: boolean
  hideProjectTitle: boolean
  sheetOpenedSummary: OpenedTonSummary
}) {
  const { t } = useTranslation()
  const dateFormat = t('priceCompare.sheet.dateFormat')
  const orderDateId = 'price-compare-order-date'
  const refDateId = 'price-compare-ref-date'
  const showProgressPill = sheetOpenedSummary.totalTon > 0
  const isAllOpened =
    sheetOpenedSummary.productCount > 0 && sheetOpenedSummary.pendingCount === 0
  const progressPillClass = isAllOpened
    ? ' is-full'
    : sheetOpenedSummary.openedTon > 0
      ? ' is-partial'
      : ''
  const progressPillTooltip = showProgressPill
    ? t('priceCompare.sheet.opened.footerTooltip', {
        total: sheetOpenedSummary.totalTonText,
        opened: sheetOpenedSummary.openedTonText,
        remaining: sheetOpenedSummary.remainingTonText,
        full: sheetOpenedSummary.fullCount,
        count: sheetOpenedSummary.productCount,
      })
    : undefined
  return (
    <Flex align="center" justify="space-between" wrap="wrap" gap={8}>
      <Flex gap="small" align="center" wrap="wrap">
        {!hideProjectTitle ? (
          <Text strong className="price-compare-sheet-title">
            {sheet.projectName || t('priceCompare.sheet.unspecifiedProject')}
          </Text>
        ) : null}
        <Space size="small">
          <label htmlFor={orderDateId}>
            <Text type="secondary" className="price-compare-sub">
              {t('priceCompare.sheet.orderDate')}
            </Text>
          </label>
          {/*
            宽度必须放得下 `YYYY年MM月DD日`：132px 在 size="small" 下会把「日」截掉
            （实测只显示到「2026年10月19」，用户看不出是哪一天）。156px 留出图标与内边距。
          */}
          <DatePicker
            id={orderDateId}
            size="small"
            style={{ width: 156 }}
            value={sheet.orderDate ? dayjs(sheet.orderDate) : null}
            format={dateFormat}
            allowClear={false}
            disabled={readOnly}
            onChange={(value) =>
              value &&
              patchSheet(sheet.id, { orderDate: value.format('YYYY-MM-DD') })
            }
          />
        </Space>
        <Space size="small">
          <label htmlFor={refDateId}>
            <Tooltip title={t('priceCompare.sheet.refDateTooltip')}>
              <Text type="secondary" className="price-compare-sub">
                <InfoCircleOutlined /> {t('priceCompare.sheet.refPrice')}
              </Text>
            </Tooltip>
          </label>
          <DatePicker
            id={refDateId}
            size="small"
            style={{ width: 156 }}
            className={
              sheet.locked && !readOnly
                ? 'price-compare-locked-field'
                : undefined
            }
            value={refDate ? dayjs(refDate) : null}
            format={dateFormat}
            allowClear={false}
            disabled={readOnly || Boolean(sheet.locked)}
            cellRender={(current, info) => {
              if (info.type !== 'date') return info.originNode
              const key = (current as dayjs.Dayjs).format('YYYY-MM-DD')
              const periods = availability[key] ?? []
              return (
                <div className="price-compare-cal-cell">
                  {info.originNode}
                  <div className="price-compare-cal-dots">
                    {['上午', '中午', '下午'].map((period) => (
                      <i
                        key={period}
                        className={periods.includes(period) ? 'is-on' : ''}
                      />
                    ))}
                  </div>
                </div>
              )
            }}
            onChange={(value) => {
              if (!value) return
              patchSheet(sheet.id, { refDate: value.format('YYYY-MM-DD') })
            }}
          />
          <Select
            size="small"
            style={{ width: 110 }}
            aria-label={t('priceCompare.sheet.a11y.refPeriod')}
            className={
              sheet.locked && !readOnly
                ? 'price-compare-locked-field'
                : undefined
            }
            value={refPeriod || undefined}
            disabled={readOnly || Boolean(sheet.locked)}
            /* 同一契约: 固定窄宽选择器不限制下拉宽度(时段名将来变长也不会被截断)。 */
            popupMatchSelectWidth={false}
            onChange={(value) => patchSheet(sheet.id, { refPeriod: value })}
            options={periods.map((period) => ({
              value: period,
              label: period,
            }))}
          />
        </Space>
        {allowHrb400eFallback ? (
          <Tooltip title={t('priceCompare.sheet.fallbackTooltip')}>
            <Space size={4} align="center">
              {/* 图例 chip 是装饰：意义由紧邻文案表达，读屏不必单独念一个 "E" */}
              <FallbackBadge />
              <Text type="secondary" className="price-compare-sub">
                {t('priceCompare.sheet.fallbackLegend')}
              </Text>
            </Space>
          </Tooltip>
        ) : null}
      </Flex>
      {showProgressPill ? (
        <Tooltip title={progressPillTooltip}>
          <span
            className={`price-compare-opened-progress-pill${progressPillClass}`}
            data-opened-progress-pill="true"
          >
            {isAllOpened ? <CheckCircleFilled aria-hidden="true" /> : null}
            <span>
              {t('priceCompare.sheet.opened.headerProgressPill', {
                opened: sheetOpenedSummary.openedTonText,
                total: sheetOpenedSummary.totalTonText,
              })}
            </span>
          </span>
        </Tooltip>
      ) : null}
    </Flex>
  )
}

/** 现货价查询失败时的内联状态与重试按钮。 */
function SpotPricesErrorNotice({
  failed,
  onRetry,
}: {
  failed: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (!failed) return null
  return (
    <Flex align="center" gap={4} className="price-compare-spot-error">
      <Text type="warning" role="status">
        {t('priceCompare.sheet.spotPricesFailed', {
          defaultValue: '现货价获取失败，当前为快照',
        })}
      </Text>
      <Button size="small" onClick={onRetry}>
        {t('priceCompare.sheet.spotPricesRetry', { defaultValue: '重试' })}
      </Button>
    </Flex>
  )
}

/** 抗震牌号参考价切换按钮（带防连点 loading 与提示）。 */
function Hrb400eFallbackButton({
  enabled,
  loading,
  readOnly,
  onToggle,
}: {
  enabled: boolean
  loading: boolean
  readOnly: boolean
  onToggle?: () => void
}) {
  const { t } = useTranslation()
  if (!onToggle) return null
  return (
    <Tooltip title={t('priceCompare.sheet.hrb400eFallbackHint')}>
      <Button
        size="small"
        aria-pressed={enabled}
        icon={<SwapOutlined />}
        loading={loading}
        type={enabled ? 'primary' : 'default'}
        disabled={readOnly}
        onClick={onToggle}
      >
        {enabled
          ? t('priceCompare.sheet.hrb400eFallbackOff')
          : t('priceCompare.sheet.fillHrb400e')}
      </Button>
    </Tooltip>
  )
}

/** 表头操作行: 左侧（撤销重做 | 锁定 | 视角与导出） + 右侧（刷新取价 | 列设置与配置），勾选批量操作已独立停靠在表格顶部避免触发布局重排。 */
function SheetActionRow({
  sheet,
  readOnly,
  patchSheet,
  bestOn,
  onToggleBest,
  onlyUnopened,
  unopenedPendingCount,
  openedFullCount,
  onToggleOnlyUnopened,
  onCopyBestList,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  refreshing,
  onRefresh,
  columnSettingsSlot,
  onOpenConfig,
  spotUpdatedAt,
  spotPricesFailed,
  refreshingSpotPrices,
  onRefreshSpotPrices,
  allowHrb400eFallback,
  hrb400eFallbackLoading,
  onToggleHrb400eFallback,
}: {
  sheet: PriceSheet
  readOnly: boolean
  patchSheet: (id: string, patch: Partial<PriceSheet>) => void
  bestOn: boolean
  onToggleBest: () => void
  onlyUnopened: boolean
  unopenedPendingCount: number
  openedFullCount: number
  onToggleOnlyUnopened: () => void
  onCopyBestList: () => void
  canUndo: boolean
  canRedo: boolean
  onUndo?: () => void
  onRedo?: () => void
  refreshing: boolean
  onRefresh: () => void
  columnSettingsSlot: React.ReactNode
  onOpenConfig?: () => void
  /** 本批现货价里最新的修改时间（供应商价格表条目时间）；缺省表示还没取到。 */
  spotUpdatedAt?: string
  /** 现货价查询失败：明确告知「当前为快照」并给出重试入口。 */
  spotPricesFailed: boolean
  refreshingSpotPrices: boolean
  onRefreshSpotPrices: () => void
  allowHrb400eFallback: boolean
  hrb400eFallbackLoading: boolean
  onToggleHrb400eFallback?: () => void
}) {
  const { t } = useTranslation()

  return (
    <Flex
      align="center"
      justify="space-between"
      gap={8}
      wrap="wrap"
      className="price-compare-action-row"
    >
      <Flex align="center" gap={4} wrap="wrap">
        {onUndo || onRedo ? (
          <>
            {onUndo ? (
              <Tooltip title={t('priceCompare.sheet.undoTooltip')}>
                <Button
                  size="small"
                  icon={<UndoOutlined />}
                  aria-label={t('priceCompare.sheet.undoTooltip')}
                  disabled={!canUndo}
                  onClick={onUndo}
                />
              </Tooltip>
            ) : null}
            {onRedo ? (
              <Tooltip title={t('priceCompare.sheet.redoTooltip')}>
                <Button
                  size="small"
                  icon={<RedoOutlined />}
                  aria-label={t('priceCompare.sheet.redoTooltip')}
                  disabled={!canRedo}
                  onClick={onRedo}
                />
              </Tooltip>
            ) : null}
            <Divider
              className="price-compare-toolbar-divider"
              orientation="vertical"
            />
          </>
        ) : null}
        <LockRefButton
          sheet={sheet}
          readOnly={readOnly}
          patchSheet={patchSheet}
        />
        <LockSpecQuantityButton
          sheet={sheet}
          readOnly={readOnly}
          patchSheet={patchSheet}
        />
        <Divider
          className="price-compare-toolbar-divider"
          orientation="vertical"
        />
        <Button
          size="small"
          aria-pressed={bestOn}
          type={bestOn ? 'primary' : 'default'}
          icon={<TrophyOutlined />}
          onClick={onToggleBest}
        >
          {t('priceCompare.sheet.bestDiff')}
        </Button>
        <Tooltip title={t('priceCompare.sheet.opened.onlyUnopenedTooltip')}>
          <Button
            size="small"
            aria-pressed={onlyUnopened}
            type={onlyUnopened ? 'primary' : 'default'}
            icon={<FilterOutlined />}
            onClick={onToggleOnlyUnopened}
          >
            {openedFullCount > 0
              ? t('priceCompare.sheet.opened.onlyUnopenedCount', {
                  count: unopenedPendingCount,
                })
              : t('priceCompare.sheet.opened.onlyUnopened')}
          </Button>
        </Tooltip>
        <Tooltip title={t('priceCompare.sheet.copyBestListTooltip')}>
          <Button size="small" icon={<CopyOutlined />} onClick={onCopyBestList}>
            {t('priceCompare.sheet.copyBestList')}
          </Button>
        </Tooltip>
      </Flex>

      <Flex align="center" gap={4} wrap="wrap">
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={refreshing}
          onClick={onRefresh}
        >
          {t('priceCompare.sheet.refreshNetPrices')}
        </Button>
        {/*
         * 现货价改为实时派生后不再需要「导入」这个手动动作：价格随查询自动带出。
         * 保留一个刷新入口 + 更新时间，让用户知道屏幕上这个价是什么时候的。
         */}
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={refreshingSpotPrices}
          onClick={onRefreshSpotPrices}
        >
          {t('priceCompare.sheet.refreshSpotPrices')}
        </Button>
        <SpotPricesErrorNotice
          failed={spotPricesFailed}
          onRetry={onRefreshSpotPrices}
        />
        <Hrb400eFallbackButton
          enabled={allowHrb400eFallback}
          loading={hrb400eFallbackLoading}
          readOnly={readOnly}
          onToggle={onToggleHrb400eFallback}
        />
        {spotUpdatedAt ? (
          <Text type="secondary" className="price-compare-spot-updated-at">
            {t('priceCompare.sheet.spotUpdatedAt', {
              time: dayjs(spotUpdatedAt).format('MM-DD HH:mm'),
            })}
          </Text>
        ) : null}
        <Divider
          className="price-compare-toolbar-divider"
          orientation="vertical"
        />
        {columnSettingsSlot}
        {onOpenConfig ? (
          <Button
            size="small"
            icon={<SettingOutlined />}
            onClick={onOpenConfig}
          >
            {t('priceCompare.sheet.config')}
          </Button>
        ) : null}
      </Flex>
    </Flex>
  )
}

/* ------------------------------------------------------------------- 主体 */

/**
 * 报单比价实时协作状态桥接：供外层 {@link PriceCompareView} 协调编辑锁提示文案与撤销/重做快捷键。
 */
export type SheetCollabBridge = {
  active: boolean
  writable: boolean
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
}

/**
 * 按用户保存的品牌列顺序排列品牌：新加入的品牌按原顺序追加，已移除的旧名自动忽略。
 */
export function applyOrderedBrands(
  brands: readonly Brand[],
  orderedNames: readonly string[],
): Brand[] {
  if (!orderedNames.length || brands.length <= 1) return [...brands]
  const rank = new Map(orderedNames.map((name, index) => [name, index]))
  return [...brands].sort((left, right) => {
    const leftRank = rank.get(left.name) ?? Number.POSITIVE_INFINITY
    const rightRank = rank.get(right.name) ?? Number.POSITIVE_INFINITY
    if (leftRank === rightRank) {
      return brands.indexOf(left) - brands.indexOf(right)
    }
    return leftRank - rightRank
  })
}

type Props = {
  sheet: PriceSheet
  data: PriceData | null
  varieties: Variety[]
  brands: Brand[]
  rows: PriceRow[]
  density: 'small' | 'middle' | 'large'
  /** 迁移兜底用的旧「项目级 12 米加价」，只在定尺主数据为空时生效（见 core.netPrice）。 */
  lengthPremium: number
  /**
   * 定尺名称 → 每吨加价（来自定尺主数据）。
   *
   * <p>缺省/空表时 `netPrice` 回退旧口径（迁移兜底），因此既有调用点（含测试）不传也能工作。
   * 页面层用 `useLengthPremiumOptions()` 读一次传下来，避免逐行请求。</p>
   */
  lengthPremiums?: Readonly<Record<string, number>>
  patchSheet: (
    id: string,
    patch: Partial<PriceSheet>,
    coalesceKey?: string,
  ) => void
  setRows: (updater: (rows: PriceRow[]) => PriceRow[]) => void
  /** 实时协作 ton/remark 写回通道（绕过结构只读锁 readOnlyRef）；缺省时回退 setRows。 */
  applyCollabRows?: (
    sheetId: string,
    updater: (rows: PriceRow[]) => PriceRow[],
  ) => void
  /** 可选扩展回调：列顺序本身已由 SheetPanel 通过用户列偏好持久化，此回调保留给测试与外层联动。 */
  onReorderBrands?: (from: number, to: number) => void
  periods: string[]
  onRefresh: () => void
  refreshing?: boolean
  onOpenConfig?: () => void
  allowHrb400eFallback?: boolean
  /** 切换 HRB400E 参考价的 PATCH 请求进行中：防止连点竞态。 */
  hrb400eFallbackLoading?: boolean
  /**
   * 切换「HRB400 缺精确现货价时用 HRB400E 现货价填入」。
   *
   * <p>沿用项目配置里的 `hrb400eFallback`（同一业务口径只在一处），
   * 这里只是把它做成报单比价工具栏上可点的快捷按钮。</p>
   */
  onToggleHrb400eFallback?: () => void
  allowedProducts?: string[]
  availability?: Record<string, string[]>
  chrome?: boolean
  spotRef: React.RefObject<HTMLSpanElement | null>
  /** 被他人签出编辑时只读(禁用编辑类交互) */
  readOnly?: boolean
  /** 工具栏撤销/重做按钮状态与回调（未传入时不渲染图标按钮）。 */
  canUndo?: boolean
  canRedo?: boolean
  onUndo?: () => void
  onRedo?: () => void
  /** 上报实时协作连接态与撤销/重做句柄，供页面级编辑锁横幅和快捷键联动。 */
  onCollabStateChange?: (bridge: SheetCollabBridge | null) => void
  /** 顶部已有项目选择器时隐藏单据头内重复的项目名标题。 */
  hideProjectTitle?: boolean
  /** 表格卡片底栏右侧的保存状态槽位（与添加行/添加隔断同排）。 */
  saveStatusSlot?: ReactNode
}

/** 未设置过列显隐的新项目默认隐藏备注列（生产使用率 0%，需要时可在列设置里打开并持久化）。 */
const DEFAULT_HIDDEN_COLUMNS = [SHEET_HIDEABLE_COLUMN.remark]

/** 写入系统剪贴板（优先 Clipboard API，不支持时降级到临时 textarea）。 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 部分非 HTTPS 或受限环境会拒绝 Clipboard API，走降级路径
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    textarea.remove()
    return ok
  } catch {
    return false
  }
}

/** 单个报单: 一张扁平表格展示全部行; 现货价与供应商由「从供应商价格表导入」统一写入。 */
export function SheetPanel(props: Props) {
  const {
    sheet,
    data,
    varieties,
    brands,
    rows,
    density,
    lengthPremium,
    lengthPremiums = EMPTY_LENGTH_PREMIUMS,
    patchSheet,
    setRows,
    applyCollabRows,
    onReorderBrands,
    periods,
    onRefresh,
    refreshing = false,
    onOpenConfig,
    allowHrb400eFallback = false,
    hrb400eFallbackLoading = false,
    onToggleHrb400eFallback,
    allowedProducts = [],
    availability = {},
    chrome = true,
    spotRef,
    readOnly: readOnlyProp = false,
    canUndo = false,
    canRedo = false,
    onUndo,
    onRedo,
    onCollabStateChange,
    hideProjectTitle = false,
    saveStatusSlot,
  } = props
  const { t } = useTranslation()
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [onlyUnopened, setOnlyUnopened] = useState(false)
  const [bestOn, setBestOn] = useState<boolean>(() => readBestOnPreference())
  const handleToggleBest = () => {
    setBestOn((current) => {
      const next = !current
      writeBestOnPreference(next)
      return next
    })
  }
  /**
   * 列显隐(备注 / 已开货 / 整组品牌)走统一的用户偏好持久化: 本地立即写入 + 云端漫游同步,
   * 刷新与换设备都保留。
   *
   * <p>此前是纯内存 state(注释自称"仅临时列显隐"), 用户隐藏列后一刷新就复位 ——
   * 这正是本次要修的缺陷。key 统一来自 {@link SHEET_HIDEABLE_COLUMN}, 避免列设置弹层、
   * 品牌列头菜单与持久化各写一套字符串。未显式配置过列显隐时默认隐藏备注列，
   * 已保存过显式 `true`/`false` 偏好时完整保留用户选择。</p>
   */
  const columnSettings = useColumnSettingsSupport(
    // 按项目分别保存：不同项目参与比价的品牌不同，共用一套显隐会互相误伤
    priceCompareColumnSettingsKey(sheet.projectId),
    DEFAULT_HIDDEN_COLUMNS,
    /* 分母是表格的**总列数**(勾选+拖拽/备注/类别/规格/报单吨位/已开货 + 每个品牌 4 列) ——
       它是 hook 判定「隐藏比例异常」的基数。传「可显隐列数」会把正常操作误判成脏数据:
       例如 3 个品牌时隐藏备注与两个品牌组就是 3/5, 直接触发静默重置。 */
    6 + brands.length * 4,
    undefined,
    // 旧版全局 key：首次进入新 key 时继承一次，老用户不会突然看到默认列
    PRICE_COMPARE_COLUMN_SETTINGS_KEY,
  )
  const orderedBrands = useMemo(
    () => applyOrderedBrands(brands, columnSettings.columnOrder),
    [brands, columnSettings.columnOrder],
  )
  const hasCustomBrandOrder = columnSettings.columnOrder.length > 0
  const handleResetBrandOrder = () => {
    columnSettings.handleColumnOrderChange([])
  }
  const handleReorderBrands = (from: number, to: number) => {
    const next = moveItem(orderedBrands, from, to)
    columnSettings.handleColumnOrderChange(next.map((brand) => brand.name))
    onReorderBrands?.(from, to)
  }
  const columnVisibility = columnSettings.columnVisibility
  const setColumnVisible = (key: string, visible: boolean) =>
    columnSettings.handleColumnVisibilityChange((current) => ({
      ...current,
      [key]: visible,
    }))
  const hideRemark = columnVisibility[SHEET_HIDEABLE_COLUMN.remark] === false
  const hideOpened = columnVisibility[SHEET_HIDEABLE_COLUMN.opened] === false
  const hiddenBrands = useMemo(
    () =>
      orderedBrands
        .filter(
          (brand) =>
            columnVisibility[SHEET_HIDEABLE_COLUMN.brand(brand.name)] === false,
        )
        .map((brand) => brand.name),
    [columnVisibility, orderedBrands],
  )
  const visibleBrands = useMemo(() => {
    const hiddenSet = new Set(hiddenBrands)
    return orderedBrands.filter((brand) => !hiddenSet.has(brand.name))
  }, [hiddenBrands, orderedBrands])
  /** 行操作菜单当前打开的行: 右键行内区域与「更多」按钮共用一个受控开关。 */
  const [contextMenuRowId, setContextMenuRowId] = useState<string | null>(null)
  const toggleBrandVisible = (brandName: string, visible: boolean) =>
    setColumnVisible(SHEET_HIDEABLE_COLUMN.brand(brandName), visible)
  const { refDate, refPeriod } = resolveRef(data, sheet)
  const varietyByLabel = useMemo(
    () =>
      new Map(
        varieties.map((item) => [
          `${item.category}|${item.material}|${item.spec}|${item.length}`,
          item,
        ]),
      ),
    [varieties],
  )

  /*
   * 现货价改为**实时派生**（2026-11-14）：报单比价只填规格与吨位，价格全部只读。
   *
   * <p>数据流：供应商价格表 → `lowest-quotes`（服务端按品牌+商品取最低一家）→
   * `importLowestQuotes`（纯函数，沿用原有匹配/代取规则）→ 渲染用的 inputs。</p>
   *
   * <p>**不落库**：派生结果只参与渲染与合计，保存时不再携带 prices（见 sheet-snapshot）。
   * 因此供应商改价后刷新页面即可看到最新价，不再需要"导入"这个手动动作。</p>
   *
   * <p>**自动同步节奏**（用户实测要求：供应商改价后报单比价要自动跟上）：全站默认
   * `refetchOnWindowFocus: false`，这里显式打开焦点刷新与重连刷新，并加 60s 轮询；
   * `staleTime` 压到 15s —— 页面开着不放时最迟约 1 分钟、切回标签页约 15s 内即更新。
   * 供应商价格表本身是共享数据、单次查询只返回每格最低价（约几百行），轮询成本可接受；
   * 需要立刻刷新时仍有工具栏「刷新现货价」按钮。</p>
   */
  const lowestQuotesQuery = useQuery({
    // 键与刷新策略来自 `core.ts`：批次页签角标用同一份缓存，避免两处各自取数/各自口径
    queryKey: LOWEST_QUOTES_QUERY_KEY,
    queryFn: ({ signal }) => fetchLowestBrandQuotes(undefined, signal),
    ...LOWEST_QUOTES_QUERY_OPTIONS,
  })
  /**
   * 价格派生走 `deriveSheetPricing`（与批次页签角标**同一个出口**）。
   *
   * <p>没有报价数据时回退单据快照 `sheet.inputs`（此时工具栏会显示「当前为快照」），
   * 与改动前一致；有数据时 `missingCount` 也一并算好，表格与角标不会再各算一遍。</p>
   */
  const sheetPricing = useMemo(
    () =>
      lowestQuotesQuery.data
        ? deriveSheetPricing(sheet, lowestQuotesQuery.data, {
            allowHrb400eFallback,
            brands: orderedBrands,
            data,
            rows,
          })
        : { inputs: sheet.inputs, missingCount: 0 },
    [
      allowHrb400eFallback,
      data,
      lowestQuotesQuery.data,
      orderedBrands,
      rows,
      sheet,
    ],
  )
  const liveInputs = sheetPricing.inputs
  /** 渲染用快照：价格来自派生结果，其余字段与 sheet 一致。 */
  const sheetWithLivePrices = useMemo(
    () => ({ ...sheet, inputs: liveInputs }),
    [liveInputs, sheet],
  )
  /**
   * 「现货价修改时间」：只统计**本批次实际用到**的报价。
   *
   * <p>供应商价格表按条目记 updated_at（V217）；一格一个时间太碎，这里聚合到"整批价
   * 最新是什么时候改的"，用户据此判断要不要让供应商重新报价。</p>
   *
   * <p>聚合口径必须限定在**已有格子命中的报价**上：`importLowestQuotes` 命中某格时会把
   * 该条报价的 `updatedAt` 写进单元格（`spotUpdatedAt`），因此这里只遍历派生 `liveInputs`
   * 即可。价格表里其它品牌/其它商品、以及没被任何行用到的报价（例如不在本单范围、
   * 或仅作为代取候选但最终没代取的 HRB400E）都不参与 —— 否则一个无关报价的修改时间
   * 会让用户误以为本单价格已经刷新过。</p>
   */
  const spotUpdatedAt = useMemo(() => {
    let latest: string | undefined
    for (const input of Object.values(liveInputs)) {
      const updatedAt = input?.spotUpdatedAt
      if (updatedAt && (!latest || updatedAt > latest)) {
        latest = updatedAt
      }
    }
    return latest
  }, [liveInputs])

  /**
   * 「刷新现货价」按钮的转圈只跟**手动**刷新走。
   *
   * <p>`lowestQuotesQuery.isFetching` 在 60s 轮询、窗口重新聚焦、网络重连时都会变 true；
   * 直接拿它当 loading 会让按钮在后台上定时闪一下，看起来像有人在点。这里单独跟踪一次
   * 手动刷新，后台刷新不打扰用户。</p>
   */
  const [refreshingSpotPrices, setRefreshingSpotPrices] = useState(false)
  const { refetch: refetchLowestQuotes } = lowestQuotesQuery
  const handleRefreshSpotPrices = useCallback(async () => {
    setRefreshingSpotPrices(true)
    await refetchLowestQuotes()
    setRefreshingSpotPrices(false)
  }, [refetchLowestQuotes])

  // 单元格只读取数与行级写入动作抽到 use-sheet-panel-inputs.ts:
  // 现货价/供应商不再有手工写入动作(唯一来源是供应商价格表实时派生)。
  const {
    getSpot,
    patchRow: patchRowRest,
    getInput,
  } = useSheetPanelInputActions({
    setRows,
    sheet: sheetWithLivePrices,
  })

  const setCollabRows = useCallback(
    (updater: (rows: PriceRow[]) => PriceRow[]) => {
      if (applyCollabRows) {
        applyCollabRows(sheet.id, updater)
        return
      }
      setRows(updater)
    },
    [applyCollabRows, setRows, sheet.id],
  )

  /*
   * 报单比价实时协作（只协作「报单吨位 + 行备注」）。
   *
   * <p>开关关闭 / 没拿到票据 / 单据还没保存到服务端（无 sheetId）时 `mode` 恒为 `rest`，
   * patchRow 原样走既有 REST 保存链路，行为与改动前一致。</p>
   */
  const quoteSheetCollab = useQuoteSheetCollab({
    enabled: isCollabFeatureEnabled(),
    rows,
    setRows: setCollabRows,
    sheetId: sheet.serverId,
    specQuantityLocked: Boolean(sheet.specQuantityLocked),
  })
  const collabActive = quoteSheetCollab.mode === 'collab'
  /**
   * 结构只读判定：原有「他人签出」+ 协作票据 `writable=false`（只读席位）。
   *
   * <p>行增删、改规格、表头日期/锁定等结构变更始终受编辑锁保护。</p>
   */
  const readOnly = readOnlyProp || (collabActive && !quoteSheetCollab.writable)
  /**
   * 协作字段（报单吨位 / 行备注）只读判定：
   * 实时协作已连接且票据可写时，即使他人持有结构编辑锁也允许协同编辑吨位与备注；
   * 未进入协作时与 `readOnlyProp` 保持完全一致。
   */
  const collabFieldsReadOnly = collabActive
    ? !quoteSheetCollab.writable
    : readOnlyProp

  const collabUndoRef = useRef(quoteSheetCollab.undo)
  const collabRedoRef = useRef(quoteSheetCollab.redo)
  useEffect(() => {
    collabUndoRef.current = quoteSheetCollab.undo
    collabRedoRef.current = quoteSheetCollab.redo
  })

  useEffect(() => {
    if (!onCollabStateChange) return
    onCollabStateChange({
      active: collabActive,
      writable: quoteSheetCollab.writable,
      canUndo: quoteSheetCollab.canUndo,
      canRedo: quoteSheetCollab.canRedo,
      undo: () => collabUndoRef.current(),
      redo: () => collabRedoRef.current(),
    })
    return () => {
      onCollabStateChange(null)
    }
  }, [
    collabActive,
    onCollabStateChange,
    quoteSheetCollab.canRedo,
    quoteSheetCollab.canUndo,
    quoteSheetCollab.writable,
  ])

  /**
   * 行级写入的统一入口（唯一的「协作还是 REST」分岔点）。
   *
   * <p>只有**纯 ton/openedTon/remark** 的补丁进 Y.Doc；带其它字段（规格/锁定/行结构）的补丁
   * 一律走原路径 —— 结构变更不进 CRDT。写文档后由 hook 的观察者通过 `setRows`
   * 把值应用回 rows，因此本地与远端是同一条数据通路。</p>
   */
  const patchRow = (rowId: string, patch: Partial<PriceRow>) => {
    let effectivePatch = patch
    if (sheet.specQuantityLocked) {
      const {
        rowType: _rt,
        category: _cat,
        material: _mat,
        spec: _spec,
        length: _len,
        ton: _ton,
        ...allowed
      } = patch
      if (!Object.keys(allowed).length) return
      effectivePatch = allowed
    }
    if ('openedTon' in effectivePatch) {
      effectivePatch = {
        ...effectivePatch,
        openedTon: normalizeOpenedTon(effectivePatch.openedTon),
      }
    }
    const keys = Object.keys(effectivePatch)
    const collaborative =
      collabActive &&
      keys.length > 0 &&
      keys.every(
        (key) => key === 'ton' || key === 'remark' || key === 'openedTon',
      )
    if (collaborative) {
      quoteSheetCollab.patchItem(rowId, {
        ...('ton' in effectivePatch ? { ton: effectivePatch.ton ?? null } : {}),
        ...('openedTon' in effectivePatch
          ? { openedTon: effectivePatch.openedTon ?? null }
          : {}),
        ...('remark' in effectivePatch
          ? { remark: effectivePatch.remark ?? null }
          : {}),
      })
      return
    }
    patchRowRest(rowId, effectivePatch)
  }

  const toggleSelect = (rowId: string, checked: boolean) =>
    setSelectedIds((current) =>
      checked
        ? current.includes(rowId)
          ? current
          : [...current, rowId]
        : current.filter((id) => id !== rowId),
    )

  const visibleRows = useMemo(
    () => (onlyUnopened ? filterUnopenedRows(rows) : rows),
    [onlyUnopened, rows],
  )
  const visibleSelectedIds = useMemo(() => {
    if (!selectedIds.length || !onlyUnopened) return selectedIds
    const visibleIdSet = new Set(visibleRows.map((row) => row.id))
    return selectedIds.filter((id) => visibleIdSet.has(id))
  }, [onlyUnopened, selectedIds, visibleRows])

  /** 整行增删/排序(含右键菜单的上移/下移/插入/复制/删除)统一来自该 hook。 */
  const {
    removeSelected,
    reorderRow,
    addRow,
    addSeparator,
    moveRow,
    insertRowAt,
    duplicateRow,
    deleteRow,
  } = useSheetRowOperations({
    rows,
    selectedIds: visibleSelectedIds,
    setRows,
    brands: orderedBrands,
    sheet,
    patchSheet,
    setSelectedIds,
  })

  /** 添加新行后自动聚焦到新行的商品规格下拉，减少鼠标回点。 */
  const pendingFocusRowIdRef = useRef<string | null>(null)
  const handleAddRow = () => {
    pendingFocusRowIdRef.current = addRow()
  }
  const latestRowId = rows.at(-1)?.id
  useEffect(() => {
    const targetId = pendingFocusRowIdRef.current
    if (!targetId || latestRowId !== targetId) return
    const input = document.querySelector<HTMLInputElement>(
      `[data-variety-row="${targetId}"] input`,
    )
    if (!input) return
    pendingFocusRowIdRef.current = null
    input.focus()
  }, [latestRowId])

  const columnWidths = useSheetColumnWidths()
  const brandSummaries = useMemo(
    () =>
      summarizeBrands({
        rows: visibleRows,
        brands: visibleBrands,
        data,
        refDate,
        refPeriod,
        lengthPremiums,
        lengthPremium,
        allowHrb400eFallback,
        getInput,
      }),
    [
      allowHrb400eFallback,
      data,
      getInput,
      lengthPremium,
      lengthPremiums,
      refDate,
      refPeriod,
      visibleBrands,
      visibleRows,
    ],
  )
  const selectedRows = useMemo(() => {
    if (!visibleSelectedIds.length) return []
    const idSet = new Set(visibleSelectedIds)
    return visibleRows.filter((row) => idSet.has(row.id))
  }, [visibleRows, visibleSelectedIds])
  const selectedTonText = useMemo(
    () => formatTonTotal(selectedRows),
    [selectedRows],
  )
  const selectedOpenedSummary = useMemo(
    () => summarizeOpenedTons(selectedRows),
    [selectedRows],
  )
  const sheetOpenedSummary = useMemo(() => summarizeOpenedTons(rows), [rows])
  const visibleOpenedSummary = useMemo(
    () =>
      onlyUnopened ? summarizeOpenedTons(visibleRows) : sheetOpenedSummary,
    [onlyUnopened, sheetOpenedSummary, visibleRows],
  )

  const handleMarkSelectedOpenedFull = () => {
    if (collabFieldsReadOnly || !selectedRows.length) return
    const pendingProductRows = selectedRows.filter(
      (row) => !isSeparatorRow(row) && resolveRowOpenStatus(row) !== 'full',
    )
    const markable = pendingProductRows.filter(
      (row) => row.ton !== undefined && Number.isFinite(row.ton) && row.ton > 0,
    )
    const skipped = pendingProductRows.length - markable.length
    if (!markable.length) {
      message.warning(t('priceCompare.sheet.opened.batchMarkFullNoTon'))
      return
    }
    if (collabActive) {
      for (const row of markable) {
        const nextOpened = normalizeOpenedTon(row.ton)
        quoteSheetCollab.patchItem(row.id, { openedTon: nextOpened ?? null })
      }
    } else {
      const targetTonById = new Map(
        markable.map((row) => [row.id, normalizeOpenedTon(row.ton)]),
      )
      setRows((list) =>
        list.map((row) =>
          targetTonById.has(row.id)
            ? { ...row, openedTon: targetTonById.get(row.id) }
            : row,
        ),
      )
    }
    setSelectedIds([])
    if (skipped > 0) {
      message.success(
        t('priceCompare.sheet.opened.batchMarkFullPartialSkipped', {
          marked: markable.length,
          skipped,
        }),
      )
    } else {
      message.success(
        t('priceCompare.sheet.opened.batchMarkFullSuccess', {
          count: markable.length,
        }),
      )
    }
  }

  const handleClearSelectedOpened = () => {
    if (collabFieldsReadOnly || !selectedRows.length) return
    const openedRows = selectedRows.filter(
      (row) =>
        !isSeparatorRow(row) && normalizeOpenedTon(row.openedTon) !== undefined,
    )
    if (!openedRows.length) return
    if (collabActive) {
      for (const row of openedRows) {
        quoteSheetCollab.patchItem(row.id, { openedTon: null })
      }
    } else {
      const targetIds = new Set(openedRows.map((row) => row.id))
      setRows((list) =>
        list.map((row) =>
          targetIds.has(row.id) ? { ...row, openedTon: undefined } : row,
        ),
      )
    }
    setSelectedIds([])
    message.success(
      t('priceCompare.sheet.opened.batchClearOpenedSuccess', {
        count: openedRows.length,
      }),
    )
  }

  const handleCopyBestList = async () => {
    const pricingCtx = {
      rows,
      brands: visibleBrands,
      data,
      refDate,
      refPeriod,
      lengthPremiums,
      lengthPremium,
      allowHrb400eFallback,
      getInput,
      unspecifiedSupplierLabel: t(
        'priceCompare.sheet.bestListUnspecifiedSupplier',
      ),
    }
    const groups = buildBestPurchaseGroups(pricingCtx)
    if (!groups.length) {
      const allOpened =
        sheetOpenedSummary.fullCount > 0 &&
        buildBestPurchaseGroups({
          ...pricingCtx,
          rows: rows.map((row) =>
            resolveRowOpenStatus(row) === 'full'
              ? { ...row, openedTon: undefined }
              : row,
          ),
        }).length > 0
      message.info(
        t(
          allOpened
            ? 'priceCompare.sheet.copyBestListAllOpened'
            : 'priceCompare.sheet.copyBestListEmpty',
        ),
      )
      return
    }
    const refText = [refDate, refPeriod].filter(Boolean).join(' ')
    const text = formatBestPurchaseList(groups, {
      header: t('priceCompare.sheet.bestListHeader', {
        project:
          sheet.projectName || t('priceCompare.sheet.unspecifiedProject'),
        batch: sheet.name,
      }),
      refSuffix: refText
        ? t('priceCompare.sheet.bestListRef', { ref: refText })
        : '',
      formatRow: (entry, productText) => {
        const diffText = formatSignedDiff(entry.diff)
        const tiedSuffix = entry.tiedBrands.length
          ? t('priceCompare.sheet.bestListTied', {
              brands: entry.tiedBrands.join(' / '),
            })
          : ''
        const hasPurchaseTon =
          entry.purchaseTon !== undefined &&
          Number.isFinite(entry.purchaseTon) &&
          entry.purchaseTon > 0
        const partialSuffix =
          hasPurchaseTon &&
          entry.openedTon !== undefined &&
          entry.row.ton !== undefined
            ? t('priceCompare.sheet.bestListRowPartialSuffix', {
                total: formatTonValue(entry.row.ton),
                opened: formatTonValue(entry.openedTon),
              })
            : ''
        const baseLine = hasPurchaseTon
          ? t('priceCompare.sheet.bestListRowWithTon', {
              product: productText,
              ton: formatTonValue(entry.purchaseTon as number),
              spot: entry.spot,
              diff: diffText,
            })
          : t('priceCompare.sheet.bestListRowNoTon', {
              product: productText,
              spot: entry.spot,
              diff: diffText,
            })
        return `${baseLine}${partialSuffix}${tiedSuffix}`
      },
      formatGroupSubtotal: (tonText) =>
        t('priceCompare.sheet.bestListGroupSubtotal', { ton: tonText }),
      formatTotal: (count, tonText) =>
        tonText
          ? t('priceCompare.sheet.bestListTotalWithTon', {
              ton: tonText,
              count,
            })
          : t('priceCompare.sheet.bestListTotalNoTon', { count }),
    })
    const totalCount = groups.reduce(
      (sum, group) => sum + group.entries.length,
      0,
    )
    const copied = await copyTextToClipboard(text)
    if (copied) {
      message.success(
        t('priceCompare.sheet.copyBestListSuccess', { count: totalCount }),
      )
    } else {
      message.error(t('priceCompare.sheet.copyBestListFailed'))
    }
  }

  const base = {
    sheet: sheetWithLivePrices,
    t,
    // 列宽随个人设置字号等比缩放: 字号调大后不再把「材质 / 规格 / 长度」等列裁断
    widths: columnWidths,
    refDate,
    refPeriod,
    lengthPremium,
    lengthPremiums,
    varietyByLabel,
    data,
    varieties,
    brands: orderedBrands,
    density,
    getSpot,
    getInput,
    patchRow,
    onReorderBrands: handleReorderBrands,
    onToggleBrand: toggleBrandVisible,
    contextMenuRowId,
    onContextMenuRowChange: setContextMenuRowId,
    moveRow,
    insertRowAt,
    duplicateRow,
    onAddRowAtEnd: handleAddRow,
    deleteRow,
    selectedIds: visibleSelectedIds,
    toggleSelect,
    allowHrb400eFallback,
    bestOn,
    allowedProducts,
    spotRef,
    readOnly,
    collabFieldsReadOnly,
    hideRemark,
    hideOpened,
    hiddenBrands,
    varietyOptionsFlat: filterVarieties(
      varieties,
      orderedBrands,
      allowedProducts,
    ),
    visibleBrandCount: visibleBrands.length,
  }

  const selectionBarSlot =
    selectedRows.length > 0 ? (
      <section
        className="price-compare-selection-bar"
        aria-label={t('priceCompare.sheet.selectionBarAria')}
      >
        <Flex
          align="center"
          justify="space-between"
          gap={8}
          wrap="wrap"
          className="price-compare-selection-bar-inner"
        >
          <Flex align="center" gap={8} wrap="wrap">
            <SelectedRowActions
              selectedCount={selectedRows.length}
              selectedTonText={selectedTonText}
              selectedOpenedSummary={selectedOpenedSummary}
              readOnly={readOnly}
              openedReadOnly={collabFieldsReadOnly}
              specQuantityLocked={Boolean(sheet.specQuantityLocked)}
              onMarkSelectedOpenedFull={handleMarkSelectedOpenedFull}
              onClearSelectedOpened={handleClearSelectedOpened}
              onRemoveSelected={removeSelected}
            />
          </Flex>
          <Button
            type="text"
            size="small"
            className="price-compare-selection-clear"
            onClick={() => setSelectedIds([])}
          >
            {t('priceCompare.sheet.clearSelection')}
          </Button>
        </Flex>
      </section>
    ) : null

  const content = (
    <>
      <SheetHeader
        sheet={sheet}
        refDate={refDate}
        refPeriod={refPeriod}
        patchSheet={patchSheet}
        periods={periods}
        onRefresh={onRefresh}
        refreshing={refreshing}
        onOpenConfig={onOpenConfig}
        availability={availability}
        bestOn={bestOn}
        onToggleBest={handleToggleBest}
        onlyUnopened={onlyUnopened}
        sheetOpenedSummary={sheetOpenedSummary}
        onToggleOnlyUnopened={() => setOnlyUnopened((current) => !current)}
        onCopyBestList={() => {
          void handleCopyBestList()
        }}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        allowHrb400eFallback={allowHrb400eFallback}
        hrb400eFallbackLoading={hrb400eFallbackLoading}
        onToggleHrb400eFallback={onToggleHrb400eFallback}
        readOnly={readOnly}
        hideProjectTitle={hideProjectTitle}
        spotUpdatedAt={spotUpdatedAt}
        // 用 `error != null` 而不是 `isError`：初次取数失败与「已取到数据后轮询/手动刷新失败」
        // 都要提示，否则屏幕上留着上一轮价格、用户完全不知道这次没取到新价。
        spotPricesFailed={lowestQuotesQuery.error != null}
        refreshingSpotPrices={refreshingSpotPrices}
        onRefreshSpotPrices={() => void handleRefreshSpotPrices()}
        columnSettingsSlot={
          <ColumnSettingsButton
            hideRemark={hideRemark}
            hideOpened={hideOpened}
            brands={orderedBrands}
            hiddenBrands={hiddenBrands}
            hasCustomOrder={hasCustomBrandOrder}
            onResetOrder={handleResetBrandOrder}
            onToggle={setColumnVisible}
          />
        }
      />

      {/*
       * 协作状态与在线名单：未开启协作时 CollabStatusBar 渲染 null，
       * 外层不渲染，页面结构与改动前一致。
       */}
      {quoteSheetCollab.state !== 'disabled' ? (
        <div className="price-compare-collab-status">
          <CollabStatusBar
            peers={quoteSheetCollab.peers}
            state={quoteSheetCollab.state}
            writable={quoteSheetCollab.writable}
          />
        </div>
      ) : null}

      <SheetTable
        rows={visibleRows}
        base={{
          ...base,
          moveFocusTon: moveFocusTon(visibleRows),
        }}
        brandSummaries={brandSummaries}
        openedSummary={visibleOpenedSummary}
        sheetOpenedSummary={sheetOpenedSummary}
        onlyUnopened={onlyUnopened}
        onShowAllRows={() => setOnlyUnopened(false)}
        collabPeersOfRow={
          collabActive ? quoteSheetCollab.peersOfRow : undefined
        }
        onCollabRowFocus={collabActive ? quoteSheetCollab.setCursor : undefined}
        onReorderRow={reorderRow}
        onAddRow={handleAddRow}
        onAddSeparator={addSeparator}
        selectionBarSlot={selectionBarSlot}
        saveStatusSlot={saveStatusSlot}
      />
    </>
  )

  if (!chrome) return content
  /*
   * 工具栏落在浅灰画布上，表格本体（SheetTable 内的 section.price-compare-sheet-card）
   * 独立成圆角白卡并紧贴列宽收束，与「供应商报价表」保持一致的表格软件质感。
   */
  return <div className="price-compare-sheet-shell">{content}</div>
}
