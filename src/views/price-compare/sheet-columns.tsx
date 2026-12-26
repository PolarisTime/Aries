/**
 * 比价表格的列定义与单元格控件（从 `SheetPanel.tsx` 抽出的独立职责）。
 *
 * <p>只负责「列 id / 宽度 / 渲染函数」：`buildSheetColumns` 由 {@link ColumnContext} 配置驱动，
 * 列顺序、列宽与渲染行为与原实现逐字一致（本模块的提取不改变任何 UI 行为）。
 * 表格外壳、顶部栏与行操作栏仍留在 `SheetPanel.tsx`。</p>
 */
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  HolderOutlined,
  InsertRowAboveOutlined,
  InsertRowBelowOutlined,
  LockOutlined,
  MinusOutlined,
  MoreOutlined,
  UnlockOutlined,
} from '@ant-design/icons'
import { Button, Checkbox, Input, Popover, Select, Tooltip } from 'antd'
import type { MenuProps } from 'antd/es/menu'
import type { ColumnsType } from 'antd/es/table'
import type { TFunction } from 'i18next'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TiedSupplier } from '@/api/market/supplier-price-lists'
import { ColumnHeaderMenu } from '@/components/ColumnHeaderMenu'
import { ContextMenu } from '@/components/ContextMenu'
import { message, modal } from '@/utils/antd-app'
import {
  applyRowLock,
  buildVarietyOptions,
  fallbackBadgeMaterial,
  filterVarieties,
  formatSignedDiff,
  formatTonValue,
  isCategoryEnabled,
  isSeparatorRow,
  LOCK_REASON_KEYS,
  netPriceWithFallback,
  normalizeOpenedTon,
  pickBestDiffBrands,
  resolveBrandFreight,
  resolveLock,
  resolveRowOpenStatus,
  resolveSpotSourceMaterial,
  type SHEET_COLUMN_WIDTH,
  withStoredVarieties,
} from './core'
import { buildOpenedColumn } from './opened-column'
import { buildTonColumn } from './ton-column'
import type {
  Brand,
  GridRow,
  PriceData,
  PriceRow,
  PriceSheet,
  SheetInput,
  Variety,
} from './types'

/**
 * 「E」角标：**唯一**渲染出口（网价代取、现货价代取、表头图例共用）。
 *
 * <p>两种形态，语义不同，不要合并：</p>
 * <ul>
 *   <li>带 `label`：数据角标。`role="img"` + `aria-label` + `title`，读屏能听到
 *     「按 HRB400E 代取（来源 X）」，满足 WCAG 1.4.1（不以颜色/字母为唯一表达）。</li>
 *   <li>不带 `label`：表头图例里的装饰 chip —— 意义由紧邻的可见文案表达，
 *     这里 `aria-hidden` 掉，避免读屏把装饰字母单独念一遍再念文案。</li>
 * </ul>
 */
export function FallbackBadge({ label }: { label?: string }) {
  if (!label) {
    return (
      <span aria-hidden="true" className="price-compare-fallback-badge">
        E
      </span>
    )
  }
  return (
    <span
      aria-label={label}
      className="price-compare-fallback-badge"
      role="img"
      title={label}
    >
      E
    </span>
  )
}

/** 供应商报价条件态（非 NORMAL 时在现货格内展示紧凑标记与悬停说明）。 */
function resolvePriceStatusMeta(
  status: string | null | undefined,
  t: TFunction,
): { shortLabel: string; label: string; tone: string } | null {
  switch (status) {
    case 'BUNDLED':
      return {
        shortLabel: t('priceCompare.sheet.priceStatus.bundledShort'),
        label: t('priceCompare.sheet.priceStatus.bundledLabel'),
        tone: 'bundled',
      }
    case 'PENDING':
      return {
        shortLabel: t('priceCompare.sheet.priceStatus.pendingShort'),
        label: t('priceCompare.sheet.priceStatus.pendingLabel'),
        tone: 'pending',
      }
    case 'NEGOTIABLE':
      return {
        shortLabel: t('priceCompare.sheet.priceStatus.negotiableShort'),
        label: t('priceCompare.sheet.priceStatus.negotiableLabel'),
        tone: 'negotiable',
      }
    default:
      return null
  }
}

/** 同最低价多供应商悬停浮层内容（按更新时间倒序，首项标「最新」）。 */
function renderTiedSuppliersPopoverContent(
  tiedSuppliers: readonly TiedSupplier[],
  t: TFunction,
) {
  return (
    <ul className="price-compare-tied-list">
      {tiedSuppliers.map((item, index) => {
        const displayName = item.shortName || item.supplierName
        const showFullName = Boolean(
          item.shortName &&
            item.supplierName &&
            item.shortName !== item.supplierName,
        )
        const statusMeta = resolvePriceStatusMeta(item.priceStatus, t)
        return (
          <li
            key={`${item.supplierId}:${item.priceListId}`}
            className="price-compare-tied-item"
          >
            <div className="price-compare-tied-item-main">
              <span className="price-compare-tied-item-name">
                {displayName}
              </span>
              {index === 0 ? (
                <span className="price-compare-tied-primary-tag">
                  {t('priceCompare.sheet.tiedSupplierPrimaryBadge')}
                </span>
              ) : null}
              {statusMeta ? (
                <span
                  className={`price-compare-spot-status-badge is-${statusMeta.tone}`}
                >
                  {statusMeta.label}
                </span>
              ) : null}
              {item.updatedAt ? (
                <span className="price-compare-tied-item-time">
                  {formatSpotUpdatedAt(item.updatedAt)}
                </span>
              ) : null}
            </div>
            {showFullName ? (
              <div className="price-compare-tied-item-sub">
                {item.supplierName}
              </div>
            ) : null}
            {item.remark ? (
              <div className="price-compare-tied-item-remark">
                {item.remark}
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

/* ------------------------------------------------------------------ 列定义 */

export type ColumnContext = {
  sheet: PriceSheet
  t: TFunction
  /** 当前字号下的列宽表(见 core.sheetColumnWidths), 所有列宽只能从这里取。 */
  widths: Record<keyof typeof SHEET_COLUMN_WIDTH, number>
  readOnly: boolean
  /**
   * 实时协作字段（报单吨位 / 已开吨位 / 备注）的只读态；缺省回退 {@link readOnly}。
   * 协作已连接且票据可写时为 false，即使他人持有结构编辑锁也不阻断协同编辑吨位、已开与备注。
   */
  collabFieldsReadOnly?: boolean
  /** 是否开启「仅看未开完」筛选（筛选态禁用行右键上移/下移与插入隔断）。 */
  onlyUnopened?: boolean
  /** 仅看未开完筛选中暂停拖拽重排的原因提示（非空时拖拽手柄置灰并提示原因）。 */
  dragDisabledReason?: string
  refDate: string
  refPeriod: string
  /**
   * 迁移兜底用的旧「项目级 12 米加价」：**只在定尺主数据为空时**生效
   * （见 `core.lengthPremiumOf`），不是加价来源。
   */
  lengthPremium: number
  /** 定尺名称 → 每吨加价（来自定尺主数据）；空表时走迁移兜底。 */
  lengthPremiums: Readonly<Record<string, number>>
  varietyByLabel: Map<string, Variety>
  data: PriceData | null
  varieties: Variety[]
  brands: Brand[]
  rows: PriceRow[]
  getSpot: (brandName: string, rowId: string) => number | undefined
  getInput: (brandName: string, rowId: string) => SheetInput | undefined
  patchRow: (rowId: string, patch: Partial<PriceRow>) => void
  /** 切换商品规格并重置已开吨位时同步清理协作文档中的 openedTon，避免远端回灌旧值。 */
  onResetCollabOpenedTon?: (rowId: string) => void
  moveFocusTon: (rowId: string, delta: number) => boolean
  onReorderBrands: (from: number, to: number) => void
  /** 隐藏/显示整组品牌列(与「列显示」弹层共用同一份显隐状态)。 */
  onToggleBrand: (brandName: string, visible: boolean) => void
  /** 行操作菜单当前打开的行(Dropdown 受控开关: 右键行内区域与「更多」按钮共用)。 */
  contextMenuRowId: string | null
  onContextMenuRowChange: (rowId: string | null) => void
  /** 上移/下移一行: 拖拽排序的键盘等价物(delta 为 -1 上移, 1 下移)。 */
  moveRow: (rowId: string, delta: -1 | 1) => void
  /** 在指定行上方/下方插入商品行或隔断行(现有 addRow/addSeparator 只能追加)。 */
  insertRowAt: (
    rowId: string,
    kind: 'PRODUCT' | 'SEPARATOR',
    position: 'above' | 'below',
  ) => void
  /** 复制指定行并紧插在下方（保留商品规格、吨位与备注，重置行级锁定与已开货标记）。 */
  duplicateRow?: (rowId: string) => void
  /** 末行吨位回车提交有效正吨位后自动追加新行并聚焦其规格下拉。 */
  onAddRowAtEnd?: () => void
  /** 删除单行(连带清理该行各品牌的现货/供应商输入)。 */
  deleteRow: (rowId: string) => void
  selectedIds: string[]
  toggleSelect: (rowId: string, checked: boolean) => void
  toggleAll: (checked: boolean) => void
  attachSpotRef: boolean
  allowHrb400eFallback: boolean
  bestOn: boolean
  spotRef: React.RefObject<HTMLSpanElement | null>
  /** 项目可选商品白名单(空表示不限)。 */
  allowedProducts?: string[]
  /** 已按项目配置过滤的可选商品(添加行下拉与列内选择共用)。 */
  varietyOptionsFlat: Variety[]
  /** 是否隐藏备注列(列设置弹层可切换, 走用户偏好持久化)。 */
  hideRemark: boolean
  /** 是否隐藏已开货列(列设置弹层可切换, 默认显示)。 */
  hideOpened?: boolean
  /** 整组隐藏的品牌名。 */
  hiddenBrands: string[]
  /** 可见品牌列组数量(已排除隐藏品牌), 供 summary colSpan 与 scroll.x 复用 */
  visibleBrandCount: number
}

/**
 * 规格下拉选项的**唯一出口**：项目白名单/品牌类别裁剪 + 已保存但范围外的补项。
 *
 * <p>补项由 {@link withStoredVarieties} 标记 `disabled: true`（只回显、不可选），
 * 这里原样透传给 antd option；列定义与单测共用本函数，避免测试另写一份口径。</p>
 */
export function buildVarietySelectOptions(
  ctx: Pick<
    ColumnContext,
    'varieties' | 'brands' | 'allowedProducts' | 'rows' | 't'
  >,
) {
  const hint = ctx.t('priceCompare.sheet.varietyOutOfScope')
  return buildVarietyOptions(
    withStoredVarieties(
      filterVarieties(ctx.varieties, ctx.brands, ctx.allowedProducts),
      ctx.rows,
    ),
  ).map((group) => ({
    ...group,
    options: group.options.map((option) =>
      option.disabled
        ? { ...option, title: `${option.label} · ${hint}` }
        : option,
    ),
  }))
}

const cellOf = (
  title: React.ReactNode,
  width: number,
  render: (value: unknown, row: GridRow) => React.ReactNode,
  options?: { key?: string; className?: string },
) => ({
  key: options?.key,
  title,
  width,
  align: 'center' as const,
  className: options?.className,
  // 列宽固定且字号小, 表头文案会被裁切: 补 title 让鼠标用户能看到完整列名
  onHeaderCell: () =>
    typeof title === 'string' ? { title } : ({} as { title?: string }),
  // 隔断行不参与网价/现货/差价/供应商等任一品牌列
  render: (value: unknown, row: GridRow) =>
    isSeparatorRow(row.row) ? null : render(value, row),
})

/** 行操作单元格需要的数据: 菜单项与开关都由外层表格控件决定, 这里只做渲染。 */
type RowActionsCellProps = {
  rowLabel: string
  /** 行级锁 `row.locked`: 只影响该行的规格/吨位与关联前置条件。 */
  rowLocked: boolean
  /** 整个菜单不可用（他人签出且非协作可写席位）: 由外层 Tooltip 说明原因。 */
  disabled: boolean
  /** 仅结构编辑只读（他人持有结构编辑锁，但协作可写允许标记已开货）。 */
  structuralReadOnly?: boolean
  /** 「锁定规格和数量」是否生效: 只禁用会改动规格/数量的菜单项, 菜单本身仍可打开。 */
  specQuantityLocked: boolean
  /** 「仅看未开完」筛选生效: 禁用上移/下移与插入隔断并展示禁用原因。 */
  onlyUnopened?: boolean
  onlyUnopenedHint?: string
  tooltip: string
  /** 全局锁定或结构只读期间菜单顶部展示的原因说明(不可点击)。 */
  lockReason: string
  /**
   * 触发器只对读屏/键盘可见(sr-only): 行操作列已并入勾选列, 视觉上不再单独占一列宽度,
   * 但按钮仍是可聚焦、有可访问名的菜单入口; 键盘聚焦时由 `:focus-visible` 还原为可见
   * 小按钮(否则焦点落在 1×1 裁剪处, 等于没有焦点指示)。
   */
  srOnlyTrigger?: boolean
  /** 行菜单是否展开(受控), 与「更多」按钮的点击入口共用。 */
  menuOpen: boolean
  onMenuOpenChange: (open: boolean) => void
  /** 首行不可上移 / 末行不可下移: 禁用而不隐藏, 让读屏能发现边界。 */
  canMoveUp: boolean
  canMoveDown: boolean
  /** 行右键快捷标已开完（不受规格数量锁限制）。 */
  markOpenedFullLabel?: string
  onMarkOpenedFull?: () => void
  onClearOpened?: () => void
  onToggleLock: () => void
  onDuplicateRow?: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onInsertRowAbove: () => void
  onInsertRowBelow: () => void
  onInsertSeparatorBelow: () => void
  onDelete: () => void
}

/**
 * 行操作入口: 保留原有可见「更多」按钮(点击 / 键盘入口), 并让同一份菜单响应右键。
 * 右键菜单只是补充入口 —— 键盘可达性由触发器自身保证(WCAG 2.1.1): 它在行操作列并入
 * 勾选列后视觉隐藏(`aries-sr-only`), 但仍然可 Tab 聚焦; 为避免焦点落在看不见的位置
 * (WCAG 2.4.7), `.aries-sr-only:focus-visible` 会在键盘聚焦时把它还原为可见小按钮
 * (见 `src/styles/loading.css` 与 `price-compare.css` 的浮层落位)。
 */
function RowActionsCell({
  rowLabel,
  rowLocked,
  disabled,
  structuralReadOnly = false,
  specQuantityLocked,
  onlyUnopened = false,
  onlyUnopenedHint,
  tooltip,
  lockReason,
  srOnlyTrigger,
  menuOpen,
  onMenuOpenChange,
  canMoveUp,
  canMoveDown,
  markOpenedFullLabel,
  onMarkOpenedFull,
  onClearOpened,
  onToggleLock,
  onDuplicateRow,
  onMoveUp,
  onMoveDown,
  onInsertRowAbove,
  onInsertRowBelow,
  onInsertSeparatorBelow,
  onDelete,
}: RowActionsCellProps) {
  const { t } = useTranslation()
  /**
   * 「删除该行」的二次确认: 用 modal.confirm 而不是 Popconfirm。
   * Popconfirm 必须能拿到触发元素的 DOM ref 才能定位, 而它现在包在 ContextMenu(组件) 外面,
   * rc-trigger 量不到目标就把弹层放在 (-16800, -9500) 这类屏幕外坐标, 实测确认框根本点不到。
   */
  const confirmRowDelete = () =>
    modal.confirm({
      title: t('priceCompare.sheet.contextMenu.removeRowTitle'),
      content: t('priceCompare.sheet.contextMenu.removeRowContent'),
      okText: t('common.delete'),
      cancelText: t('common.cancel'),
      okButtonProps: { danger: true },
      onOk: onDelete,
    })
  /**
   * 有效锁定状态: 单据级「锁定规格和数量」与行级锁是同一件事的两种范围, 状态可见性必须一致 ——
   * 只按 row.locked 画图标会让整单锁定时每行仍显示"更多", 用户看不出规格/吨位已被冻结。
   */
  const effectiveLocked = rowLocked || specQuantityLocked
  /*
   * 层级文案: 单据级锁生效时说明"整单已锁定规格和数量", 不再显示「解锁该行」——
   * 那个入口此刻是禁用的, 显示解锁动作会把用户引向做不到的操作(与工具栏口径不一致)。
   */
  const lockLabel = specQuantityLocked
    ? t('priceCompare.sheet.specQuantityLockedShort')
    : t(
        rowLocked
          ? 'priceCompare.sheet.unlockRow'
          : 'priceCompare.sheet.lockRow',
      )
  /** 全局锁定或结构只读时统一禁用会改动规格/数量/结构的项; 已开货动作仍可正常操作。 */
  const mutationDisabled = specQuantityLocked || structuralReadOnly
  const effectiveLockReason = structuralReadOnly
    ? t('priceCompare.sheet.readOnlyHint')
    : lockReason
  /** 单据级锁或结构只读生效时, 行锁入口不可操作。 */
  const toggleDisabled = mutationDisabled || specQuantityLocked
  /** 仅看未开完筛选中禁用上下移动与插入隔断，避免把隐藏行错排到意料之外的位置。 */
  const filterMutationDisabled = mutationDisabled || onlyUnopened
  const openedMenuItems: NonNullable<MenuProps['items']> = [
    ...(onMarkOpenedFull && markOpenedFullLabel
      ? [
          {
            key: 'mark-opened-full',
            icon: <CheckOutlined />,
            label: markOpenedFullLabel,
          },
        ]
      : []),
    ...(onClearOpened
      ? [
          {
            key: 'clear-opened',
            icon: <CloseCircleOutlined />,
            label: t('priceCompare.sheet.contextMenu.clearOpened'),
          },
        ]
      : []),
  ]
  const items: MenuProps['items'] = [
    ...openedMenuItems,
    ...(openedMenuItems.length > 0 ? [{ type: 'divider' as const }] : []),
    ...(mutationDisabled
      ? [
          {
            key: 'lock-reason',
            label: effectiveLockReason,
            disabled: true,
          },
          { type: 'divider' as const },
        ]
      : onlyUnopened && onlyUnopenedHint
        ? [
            {
              key: 'filter-reason',
              label: onlyUnopenedHint,
              disabled: true,
            },
            { type: 'divider' as const },
          ]
        : []),
    {
      key: 'toggle-row-lock',
      icon: effectiveLocked ? <UnlockOutlined /> : <LockOutlined />,
      label: lockLabel,
      disabled: toggleDisabled,
    },
    ...(onDuplicateRow
      ? [
          {
            key: 'duplicate-row',
            icon: <CopyOutlined />,
            label: t('priceCompare.sheet.contextMenu.duplicateRow'),
            disabled: mutationDisabled,
          },
        ]
      : []),
    { type: 'divider' },
    {
      key: 'move-row-up',
      icon: <ArrowUpOutlined />,
      label: t('priceCompare.sheet.contextMenu.moveRowUp'),
      disabled: filterMutationDisabled || !canMoveUp,
    },
    {
      key: 'move-row-down',
      icon: <ArrowDownOutlined />,
      label: t('priceCompare.sheet.contextMenu.moveRowDown'),
      disabled: filterMutationDisabled || !canMoveDown,
    },
    { type: 'divider' },
    {
      key: 'insert-row-above',
      icon: <InsertRowAboveOutlined />,
      label: t('priceCompare.sheet.contextMenu.insertRowAbove'),
      disabled: mutationDisabled,
    },
    {
      key: 'insert-row-below',
      icon: <InsertRowBelowOutlined />,
      label: t('priceCompare.sheet.contextMenu.insertRowBelow'),
      disabled: mutationDisabled,
    },
    {
      key: 'insert-separator-below',
      icon: <MinusOutlined />,
      label: t('priceCompare.sheet.contextMenu.insertSeparatorBelow'),
      disabled: filterMutationDisabled,
    },
    { type: 'divider' },
    {
      key: 'delete-row',
      danger: true,
      icon: <DeleteOutlined />,
      label: t('priceCompare.sheet.contextMenu.deleteRow'),
      disabled: mutationDisabled,
    },
  ]

  const handleMenuClick: MenuProps['onClick'] = ({ key }) => {
    switch (key) {
      case 'mark-opened-full':
        onMarkOpenedFull?.()
        break
      case 'clear-opened':
        onClearOpened?.()
        break
      case 'toggle-row-lock':
        onToggleLock()
        break
      case 'duplicate-row':
        onDuplicateRow?.()
        break
      case 'move-row-up':
        if (!filterMutationDisabled) onMoveUp()
        break
      case 'move-row-down':
        if (!filterMutationDisabled) onMoveDown()
        break
      case 'insert-row-above':
        onInsertRowAbove()
        break
      case 'insert-row-below':
        onInsertRowBelow()
        break
      case 'insert-separator-below':
        if (!filterMutationDisabled) onInsertSeparatorBelow()
        break
      case 'delete-row':
        confirmRowDelete()
        break
      default:
        break
    }
  }

  return (
    <Tooltip title={tooltip}>
      {/*
        用原生 span 承接鼠标事件: 禁用按钮不派发 mouseenter, Tooltip 挂在按钮上
        会静默失效 —— 用户只看到灰按钮却不知原因(实测)。span 同时让 title 属性生效。
      */}
      <span
        className={`price-compare-row-actions-wrap${disabled ? ' price-compare-row-actions-wrap--disabled' : ''}`}
        title={tooltip}
      >
        <ContextMenu
          ariaLabel={t('priceCompare.sheet.contextMenu.rowLabel', {
            row: rowLabel,
          })}
          disabled={disabled}
          items={items}
          onClick={handleMenuClick}
          open={menuOpen}
          onOpenChange={onMenuOpenChange}
          // 可见「更多」按钮与行内右键共用同一份菜单, 也共用焦点进首项/Escape 归还焦点的契约
          triggers={['click', 'contextMenu']}
        >
          <Button
            aria-haspopup="menu"
            aria-label={t('priceCompare.sheet.rowActionsLabel', {
              row: rowLabel,
            })}
            /*
             * sr-only + primary 变体的可见像素陷阱(真机实测过一条"下横线"):
             * `.aries-sr-only` 靠 `clip` 裁剪, 而**按规范 `clip` 只对绝对定位元素生效** ——
             * 全局 `touch-targets.css` 给按钮加了 `position: relative`, 裁剪因此失效, 盒子
             * 只剩 1px 高(antd icon-only 的 min-width 仍把它撑到 24px 宽), `type="primary"`
             * 的实心主色背景 + 2px 主色投影就会被画成 24×1 的蓝线。
             * 因此未聚焦的 sr-only 触发器由 `price-compare.css` 强制无背景/无投影;
             * 改这里的 type 或给这个按钮加背景前, 先确认未聚焦态不会画出可见像素。
             */
            className={`price-compare-row-actions${effectiveLocked ? ' price-compare-row-actions--locked' : ''}${srOnlyTrigger ? ' aries-sr-only' : ''}`}
            disabled={disabled}
            icon={effectiveLocked ? <LockOutlined /> : <MoreOutlined />}
            size="small"
            type={effectiveLocked ? 'primary' : 'text'}
          />
        </ContextMenu>
      </span>
    </Tooltip>
  )
}

/**
 * 锁定原因提示包装。
 *
 * <p>被锁定的控件一律 `disabled`/`readOnly`, 而禁用控件不派发 mouseenter,
 * antd Tooltip 直接挂在它上面会静默失效。这里统一用一层 span 承接事件,
 * 保证「只读时必须给出原因」这条约束在真机上成立(而不是只写在注释里)。</p>
 */
function LockReason({
  reason,
  className,
  children,
}: {
  reason?: string
  className?: string
  children: React.ReactElement
}) {
  if (!reason) return children
  return (
    <Tooltip title={reason}>
      {/*
        title 与 Tooltip 双保险: Tooltip 是即时反馈, 原生 title 保证在
        Tooltip 被吞掉/焦点态下仍能读到原因, 也让"原因"可被测试稳定断言。
      */}
      <span className={className ?? 'price-compare-lock-reason'} title={reason}>
        {children}
      </span>
    </Tooltip>
  )
}

/**
 * 现货价修改时间的展示格式（`MM-DD HH:mm`）。
 *
 * <p>只用于 tooltip：同一批价的日期在同一屏里通常相同，显示到分钟足够判断"新不新"，
 * 也避免把 ISO 串原样丢给用户。解析失败时原样返回，不吞掉信息。</p>
 */
function formatSpotUpdatedAt(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (input: number) => String(input).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * 行备注受控草稿单元格（与 {@link TonCell} 同款模式）。
 *
 * <p>旧实现把 `row.remark` 拼进 `key` 并使用 `defaultValue`：回车或远端协同回写时整个 Input 会被
 * 卸载重挂载，导致光标直接掉到 `body`。改为稳定 `key` + 受控草稿后，回车与回写均保持焦点不丢失，
 * 同时通过 `lastCommittedRef` 避免回车后紧接着失焦重复提交同一值。</p>
 */
function RemarkCell({
  rowId,
  value,
  ariaLabel,
  disabled,
  onCommit,
}: {
  rowId: string
  value: string | undefined
  ariaLabel: string
  disabled: boolean
  onCommit: (next: string | undefined) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const committedText = value ?? ''
  const displayText = draft ?? committedText
  const lastCommittedRef = useRef<{ value: string | undefined } | null>(null)

  const commit = (raw: string) => {
    setDraft(null)
    const normalized = raw || undefined
    if (
      lastCommittedRef.current &&
      lastCommittedRef.current.value === normalized
    ) {
      return
    }
    lastCommittedRef.current = { value: normalized }
    if (normalized === value) return
    onCommit(normalized)
  }

  return (
    <Input
      key={`remark:${rowId}`}
      aria-label={ariaLabel}
      className="price-compare-row-remark"
      size="small"
      variant="borderless"
      disabled={disabled}
      maxLength={255}
      value={displayText}
      onChange={(event) => {
        lastCommittedRef.current = null
        setDraft(event.target.value)
      }}
      onBlur={(event) => {
        commit(event.target.value)
      }}
      onPressEnter={(event) => {
        commit((event.target as HTMLInputElement).value)
      }}
    />
  )
}

export function buildSheetColumns(ctx: ColumnContext): ColumnsType<GridRow> {
  const {
    refDate,
    refPeriod,
    lengthPremium,
    lengthPremiums,
    varietyByLabel,
    data,
    brands,
    rows,
    getSpot,
    getInput,
    patchRow,
    selectedIds,
    toggleSelect,
    toggleAll,
    onReorderBrands,
    attachSpotRef,
    allowHrb400eFallback,
    bestOn,
    t,
    readOnly,
    sheet,
    hideRemark,
    hideOpened = false,
    hiddenBrands,
    widths,
  } = ctx
  /** 可见品牌(O(1) 查找)。 */
  const hiddenBrandSet = new Set(hiddenBrands)
  /**
   * 可见品牌顺序: 「移到最前/最后」的边界与目标下标都基于它。
   * 否则隐藏了首位/末位品牌时, 最后一列(或第一列)的可点但点了没反应。
   */
  const visibleBrandNames = brands
    .filter((brand) => !hiddenBrandSet.has(brand.name))
    .map((brand) => brand.name)
  /** 锁定规格和数量: 一并禁掉行级增删与拖拽重排(会间接改变规格/数量顺序)。 */
  const quantityLocked = Boolean(sheet.specQuantityLocked)
  const rowInteractionLocked = readOnly || quantityLocked
  const rowLockedHint = t('priceCompare.sheet.specQuantityLockedHint')
  /** 仅由「锁定规格和数量」触发: 保持不可编辑, 但仍以正常文字色显示已保存值。 */
  const quantityLockClass =
    quantityLocked && !readOnly ? 'price-compare-locked-field' : undefined
  /*
   * 已保存的规格必须始终有 label：`filterVarieties` 会按品牌类别 / 项目白名单裁剪选项，
   * 落在裁剪之外的历史行若不在 options 里，Select 的 label 会渲染成空
   * （用户实测：多条「直条」行的材质/规格/长度空白，读屏却念得出「直条 HRB400 12 9米」）。
   * 范围外补项「只回显不可选」由 buildVarietySelectOptions / withStoredVarieties 统一保证。
   */
  const varietyOptions = buildVarietySelectOptions(ctx)
  /** 范围外规格的可见标记(与选项 title 共用同一 i18n key)。 */
  const outOfScopeHint = t('priceCompare.sheet.varietyOutOfScope')
  /**
   * 规格下拉选项按 value 索引：单元格的「范围外」标记与下拉 disabled 共用同一份判定
   * （disabled 的唯一来源是 withStoredVarieties），这里不重新比对白名单。
   */
  const varietyOptionByValue = new Map(
    varietyOptions.flatMap((group) =>
      group.options.map((option) => [option.value, option] as const),
    ),
  )
  /** 报单吨位列的构建上下文(列宽取整张宽度表, 不另设参数)。 */
  const collabFieldsReadOnly = ctx.collabFieldsReadOnly ?? readOnly
  let lastProductRowId: string | undefined
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    if (!isSeparatorRow(rows[index])) {
      lastProductRowId = rows[index].id
      break
    }
  }
  const tonColumnCtx = {
    t,
    sheetSpecQuantityLocked: Boolean(sheet.specQuantityLocked),
    readOnly: collabFieldsReadOnly,
    widths,
    quantityLockClass,
    moveFocusTon: ctx.moveFocusTon,
    patchRow,
    lastProductRowId,
    onEnterAtEnd: !rowInteractionLocked ? ctx.onAddRowAtEnd : undefined,
    isSectionEnd: hideOpened,
  }
  /*
   * 每行"差价最优"的品牌集合(并列时可能多家)。
   *
   * 返回 Set 而不是单个名字: 差价完全相同的多家都是最优报价, 旧实现用 `diff > bestVal`
   * 只留住了遍历到的第一个, 用户看到"明明一样便宜却只有一家标蓝"。
   *
   * 必须排除隐藏品牌：若最优品牌已被隐藏仍参与比较，`best` 里只有隐藏品牌，会导致
   * 所有可见品牌全部被 `isDimmed` 淡出。
   */
  const bestCache = new Map<string, ReadonlySet<string>>()
  const EMPTY_BEST: ReadonlySet<string> = new Set()
  const bestOf = (row: GridRow): ReadonlySet<string> => {
    if (!bestOn) return EMPTY_BEST
    const cached = bestCache.get(row.rowId)
    if (cached) return cached
    const cands: { brand: string; diff: number | undefined }[] = []
    for (const brand of brands) {
      if (hiddenBrandSet.has(brand.name)) continue
      const price = isCategoryEnabled(brand, row.row.category)
        ? netPriceWithFallback(
            data,
            refDate,
            refPeriod,
            brand.name,
            row.row,
            lengthPremiums,
            allowHrb400eFallback,
            lengthPremium,
          ).value
        : undefined
      const spot = getSpot(brand.name, row.row.id)
      if (price === undefined || spot === undefined) continue
      const { freight } = resolveBrandFreight(brand, sheet)
      cands.push({ brand: brand.name, diff: price - spot - freight })
    }
    const best: ReadonlySet<string> = new Set(pickBestDiffBrands(cands))
    bestCache.set(row.rowId, best)
    return best
  }
  /*
   * 非最优品牌淡出。并列最优的品牌**都不淡出**: 它们同为可选方案, 把并列者变灰等于
   * 又回到"只承认一个最优"的旧表现。
   */
  const isDimmed = (row: GridRow, brandName: string) => {
    const best = bestOf(row)
    return best.size > 0 && !best.has(brandName)
  }

  /** 行可访问名称: 商品信息文本, 空行回退为「空行」, 供单元格与选择框拼装 aria-label。 */
  const rowLabelOf = (row: GridRow) =>
    [row.row.category, row.row.material, row.row.spec, row.row.length]
      .filter(Boolean)
      .join(' ') || t('priceCompare.sheet.a11y.emptyRow')
  /** 单元格编辑器可访问名称: 列名 + 行名, 避免整表出现无名称输入控件。 */
  const cellLabel = (column: string, row: GridRow) =>
    t('priceCompare.sheet.a11y.cell', { column, row: rowLabelOf(row) })

  const selectedSet = new Set(selectedIds)
  const visibleSelectedCount = rows.reduce(
    (count, row) => count + (selectedSet.has(row.id) ? 1 : 0),
    0,
  )
  const allChecked = rows.length > 0 && visibleSelectedCount === rows.length
  const someChecked = visibleSelectedCount > 0 && !allChecked
  const dragDisabled = rowInteractionLocked || Boolean(ctx.dragDisabledReason)
  const dragDisabledTitle = rowInteractionLocked
    ? rowLockedHint
    : ctx.dragDisabledReason
  /**
   * 行操作菜单宿主。
   *
   * <p>原先它是一个独立列(锁定/更多按钮)。该列只剩一个 icon-only 按钮, 在窄屏白占 28px;
   * 去掉列之后把菜单宿主放进勾选列, 触发器设为 sr-only —— 视觉上不占位, 但仍是可聚焦、
   * 有可访问名的入口(键盘等价物), 键盘聚焦时经 `:focus-visible` 还原为可见按钮,
   * 行内右键继续走同一份受控菜单。</p>
   */
  const renderRowMenuHost = (row: GridRow) => {
    if (isSeparatorRow(row.row)) return null
    const rowLocked = Boolean(row.row.locked)
    const specQuantityLocked = Boolean(sheet.specQuantityLocked)
    const rowIndex = rows.findIndex((item) => item.id === row.rowId)
    const hasPlannedTon =
      row.row.ton !== undefined &&
      Number.isFinite(row.row.ton) &&
      row.row.ton > 0
    const openStatus = resolveRowOpenStatus(row.row)
    const canMarkFull =
      !collabFieldsReadOnly && hasPlannedTon && openStatus !== 'full'
    const canClearOpened =
      !collabFieldsReadOnly &&
      normalizeOpenedTon(row.row.openedTon) !== undefined
    // 他人持有结构编辑锁但实时协作可写时，仍允许右键打开菜单操作「已开货」，结构变更项在菜单内保持禁用
    const menuDisabled = readOnly && collabFieldsReadOnly
    return (
      <RowActionsCell
        srOnlyTrigger
        rowLabel={rowLabelOf(row)}
        rowLocked={rowLocked}
        disabled={menuDisabled}
        structuralReadOnly={readOnly}
        specQuantityLocked={specQuantityLocked}
        onlyUnopened={Boolean(ctx.onlyUnopened)}
        onlyUnopenedHint={t(
          'priceCompare.sheet.opened.onlyUnopenedMenuDisabledHint',
        )}
        lockReason={rowLockedHint}
        tooltip={
          readOnly
            ? t('priceCompare.sheet.readOnlyHint')
            : specQuantityLocked
              ? rowLockedHint
              : t('priceCompare.sheet.lockRowHint')
        }
        menuOpen={ctx.contextMenuRowId === row.rowId}
        onMenuOpenChange={(open) =>
          ctx.onContextMenuRowChange(open ? row.rowId : null)
        }
        canMoveUp={rowIndex > 0}
        canMoveDown={rowIndex >= 0 && rowIndex < rows.length - 1}
        markOpenedFullLabel={
          canMarkFull
            ? t('priceCompare.sheet.contextMenu.markOpenedFull', {
                ton: formatTonValue(row.row.ton as number),
              })
            : undefined
        }
        onMarkOpenedFull={
          canMarkFull
            ? () => patchRow(row.rowId, { openedTon: row.row.ton })
            : undefined
        }
        onClearOpened={
          canClearOpened
            ? () => patchRow(row.rowId, { openedTon: undefined })
            : undefined
        }
        onToggleLock={() =>
          patchRow(row.rowId, applyRowLock(row.row, !rowLocked))
        }
        onDuplicateRow={
          ctx.duplicateRow ? () => ctx.duplicateRow?.(row.rowId) : undefined
        }
        onMoveUp={() => ctx.moveRow(row.rowId, -1)}
        onMoveDown={() => ctx.moveRow(row.rowId, 1)}
        onInsertRowAbove={() => ctx.insertRowAt(row.rowId, 'PRODUCT', 'above')}
        onInsertRowBelow={() => ctx.insertRowAt(row.rowId, 'PRODUCT', 'below')}
        onInsertSeparatorBelow={() =>
          ctx.insertRowAt(row.rowId, 'SEPARATOR', 'below')
        }
        onDelete={() => ctx.deleteRow(row.rowId)}
      />
    )
  }

  const categoryNaLabel = t('priceCompare.sheet.brandCategoryNotEnabled')
  const renderCategoryNaCell = (dataSpot?: string) => (
    <span
      aria-label={categoryNaLabel}
      className="price-compare-cell-na"
      data-spot={dataSpot}
      role="img"
      title={categoryNaLabel}
    >
      —
    </span>
  )

  return [
    {
      key: 'select',
      title: (
        <Checkbox
          aria-label={t('priceCompare.sheet.a11y.selectAllRows')}
          checked={allChecked}
          indeterminate={someChecked}
          disabled={rows.length === 0}
          onChange={(event) => toggleAll(event.target.checked)}
        />
      ),
      width: 40,
      fixed: 'left',
      align: 'center',
      className: 'price-compare-select-column price-compare-meta-col',
      render: (_, row) => (
        <span className="price-compare-row-select">
          <Checkbox
            aria-label={t('priceCompare.sheet.a11y.selectRow', {
              row: rowLabelOf(row),
            })}
            checked={selectedSet.has(row.rowId)}
            onChange={(event) => toggleSelect(row.rowId, event.target.checked)}
          />
          {/* 拖拽手柄只作为「这行可以拖」的视觉提示: 真正承载拖拽的是 <tr>(整行可拖),
              两个元素各自 draggable 会让从手柄起拖时触发两遍 dragstart。
              与勾选共用一列(而不是单独 24px 列): 默认只露勾选，悬停行时才浮出手柄，
              避免表格最左侧常驻一条「管理控件」空列。 */}
          <Tooltip title={dragDisabled ? dragDisabledTitle : undefined}>
            <span
              className={`price-compare-row-drag${dragDisabled ? ' price-compare-row-drag-disabled' : ''}`}
              aria-disabled={dragDisabled}
              title={
                dragDisabled
                  ? dragDisabledTitle
                  : t('priceCompare.sheet.dragRow')
              }
            >
              <HolderOutlined />
            </span>
          </Tooltip>
          {renderRowMenuHost(row)}
        </span>
      ),
    },
    ...(hideRemark
      ? []
      : [
          {
            key: 'remark',
            title: t('priceCompare.sheet.columns.remark'),
            dataIndex: 'remark',
            width: widths.remark,
            // 列名在 154px 内会被裁切: 补 title 提供完整文案(鼠标悬停可见)
            onHeaderCell: () => ({
              title: t('priceCompare.sheet.columns.remark'),
            }),
            fixed: 'left' as const,
            align: 'center' as const,
            className: 'price-compare-meta-col',
            render: (_: unknown, row: GridRow) =>
              isSeparatorRow(row.row) ? null : (
                <RemarkCell
                  rowId={row.rowId}
                  value={row.row.remark}
                  ariaLabel={cellLabel(
                    t('priceCompare.sheet.columns.remark'),
                    row,
                  )}
                  disabled={collabFieldsReadOnly}
                  onCommit={(remark) => patchRow(row.rowId, { remark })}
                />
              ),
          },
        ]),
    {
      key: 'category',
      title: t('priceCompare.sheet.columns.category'),
      dataIndex: 'category',
      width: widths.category,
      onHeaderCell: () => ({ title: t('priceCompare.sheet.columns.category') }),
      fixed: 'left',
      align: 'center',
      className: 'price-compare-meta-col',
      render: (_, row) =>
        isSeparatorRow(row.row) ? null : (
          <span className="price-compare-category" title={row.row.category}>
            {row.row.category}
          </span>
        ),
    },
    {
      key: 'base',
      title: t('priceCompare.sheet.columns.variety'),
      dataIndex: 'base',
      width: widths.spec,
      onHeaderCell: () => ({ title: t('priceCompare.sheet.columns.variety') }),
      fixed: 'left',
      className: 'price-compare-meta-col',
      render: (_, row) => {
        const current = row.row
        if (isSeparatorRow(current)) return null
        const value =
          current && current.material
            ? `${current.category}|${current.material}|${current.spec}|${current.length}`
            : undefined
        /*
         * 范围外规格不只在 dropdown 里标：单元格本身也要能看出这行需修正。
         * 判定与下拉 disabled 同源（withStoredVarieties 唯一出口），不另写白名单判断。
         */
        const varietyOption = value
          ? varietyOptionByValue.get(value)
          : undefined
        const outOfScope = varietyOption?.disabled === true
        const varietyLabel = cellLabel(
          t('priceCompare.sheet.columns.variety'),
          row,
        )
        // 锁定层级 单据 > 行 > 单元格: 行级锁同样冻结本行规格(行锁 = 规格与吨位定稿)。
        const specLock = resolveLock({
          sheet: quantityLocked,
          row: Boolean(current.locked),
        })
        const selectDisabled = readOnly || specLock.locked
        const lockReason = !selectDisabled
          ? undefined
          : readOnly
            ? t('priceCompare.sheet.readOnlyHint')
            : t(LOCK_REASON_KEYS[specLock.level ?? 'row'])
        return (
          <LockReason reason={lockReason}>
            <div
              className="price-compare-variety-cell"
              data-variety-row={row.rowId}
              title={outOfScope ? varietyOption?.title : undefined}
            >
              <Select
                size="small"
                variant="borderless"
                aria-label={
                  outOfScope
                    ? `${varietyLabel} · ${outOfScopeHint}`
                    : varietyLabel
                }
                className={quantityLockClass}
                disabled={selectDisabled}
                status={outOfScope ? 'warning' : undefined}
                style={{ width: '100%' }}
                placeholder={t('priceCompare.sheet.selectProduct')}
                /*
                 * 下拉不能与选择器同宽: 选择器宽度受「规格」列宽约束(60~160px 量级),
                 * 同宽时选项文本只有约 117px, 「HRB400E 12 12米」这类复合商品名会被
                 * 省略成「HRB400 10 ...」, 用户看不到完整规格。按内容宽度撑开下拉,
                 * 让每个选项完整可读(选项数量有限, 关闭虚拟滚动无性能影响)。
                 */
                popupMatchSelectWidth={false}
                /*
                 * 「材质 / 规格 / 长度」是一条拼起来的复合文本, 列宽再宽也可能被更长的
                 * 材质名撑破。这里给选中项补原生 title: 即使被省略号收尾, 悬停仍能看到
                 * 完整商品名, 不会只剩半截让人猜。
                 */
                labelRender={({ label }) => (
                  <span title={typeof label === 'string' ? label : undefined}>
                    {/* 单元格内可见标记：不打开下拉也能看出该行规格不在项目可选范围。
                        标记本身 aria-hidden，可访问提示走 Select 的 aria-label 与外层 title。 */}
                    {outOfScope ? (
                      <span
                        aria-hidden="true"
                        className="price-compare-variety-out-of-scope-mark"
                        style={{ marginInlineEnd: 2 }}
                      >
                        ⚠
                      </span>
                    ) : null}
                    {label}
                  </span>
                )}
                showSearch={{ optionFilterProp: 'label' }}
                value={value}
                options={varietyOptions}
                /*
                 * 范围外规格只回显不可选: antd 对 disabled 选项自带 aria-disabled 并跳过键盘选择,
                 * 下拉项里再渲染完整 i18n 标记; 单元格本身用 ⚠ + title/aria-label 提示（见上）。
                 */
                optionRender={(option) => {
                  const data = option.data as
                    | { disabled?: boolean; title?: string }
                    | undefined
                  return data?.disabled ? (
                    <span
                      className="price-compare-variety-out-of-scope"
                      title={data.title}
                    >
                      {option.label} · {outOfScopeHint}
                    </span>
                  ) : (
                    option.label
                  )
                }}
                onChange={(key) => {
                  const target = varietyByLabel.get(key)
                  if (!target) return
                  const productChanged =
                    current.category !== target.category ||
                    current.material !== target.material ||
                    current.spec !== target.spec ||
                    current.length !== target.length
                  const hadOpened =
                    normalizeOpenedTon(current.openedTon) !== undefined
                  patchRow(row.rowId, {
                    category: target.category,
                    material: target.material,
                    spec: target.spec,
                    length: target.length,
                    ...(productChanged && hadOpened
                      ? { openedTon: undefined }
                      : {}),
                  })
                  if (productChanged && hadOpened) {
                    ctx.onResetCollabOpenedTon?.(row.rowId)
                    message.info(
                      t('priceCompare.sheet.opened.resetOnSpecChange'),
                    )
                  }
                  // 选完规格后若该行尚未填吨位且未锁，自动把焦点流转到报单吨位输入，减少鼠标切格
                  if (
                    current.ton === undefined &&
                    !collabFieldsReadOnly &&
                    !quantityLocked &&
                    !current.locked
                  ) {
                    window.requestAnimationFrame(() => {
                      const ton = document.querySelector<HTMLInputElement>(
                        `input[data-ton="${row.rowId}"]`,
                      )
                      if (ton && !ton.disabled) {
                        ton.focus()
                        ton.select()
                      }
                    })
                  }
                }}
              />
            </div>
          </LockReason>
        )
      },
    },
    buildTonColumn(tonColumnCtx),
    ...(hideOpened
      ? []
      : [
          buildOpenedColumn({
            t,
            readOnly: collabFieldsReadOnly,
            widths,
            patchRow,
          }),
        ]),

    ...brands.flatMap((brand, brandIndex): ColumnsType<GridRow> => {
      if (hiddenBrandSet.has(brand.name)) return []
      const freightInfo = resolveBrandFreight(brand, sheet)
      const effectiveFreight = freightInfo.freight
      const freightDiverged =
        freightInfo.locked && effectiveFreight !== freightInfo.liveFreight
      const showFreightTag =
        (Number.isFinite(effectiveFreight) && effectiveFreight > 0) ||
        freightDiverged
      const freightTooltip = freightInfo.locked
        ? freightDiverged
          ? t('priceCompare.sheet.brandFreightLockedDivergedTooltip', {
              freight: effectiveFreight,
              liveFreight: freightInfo.liveFreight,
            })
          : t('priceCompare.sheet.brandFreightLockedTooltip', {
              freight: effectiveFreight,
            })
        : t('priceCompare.sheet.brandFreightTooltip', {
            freight: effectiveFreight,
          })
      const visibleIndex = visibleBrandNames.indexOf(brand.name)
      const prevVisibleBrand =
        visibleIndex > 0 ? visibleBrandNames[visibleIndex - 1] : undefined
      const nextVisibleBrand =
        visibleIndex >= 0 && visibleIndex < visibleBrandNames.length - 1
          ? visibleBrandNames[visibleIndex + 1]
          : undefined
      const showStepMove = visibleBrandNames.length > 2
      return [
        {
          key: `brand:${brand.name}`,
          className: 'price-compare-brand-group-head price-compare-brand-end',
          title: (
            // 表头标题节点: 保留原有拖拽换序, 菜单本身复用共享列头基元
            // (隐藏该列 / 移到最前 / 3+ 品牌时左移右移 / 移到最后)。
            // 运费角标放为同级节点，保持 `.column-header-menu-trigger > .price-compare-brand-name` 结构与纯品牌名文本不变。
            <span className="price-compare-brand-head">
              <ColumnHeaderMenu
                ariaLabel={t('priceCompare.sheet.contextMenu.brandLabel', {
                  brand: brand.name,
                })}
                columnTitle={brand.name}
                isFirst={brand.name === visibleBrandNames[0]}
                isLast={brand.name === visibleBrandNames.at(-1)}
                onHide={() => ctx.onToggleBrand(brand.name, false)}
                onMoveFirst={() =>
                  onReorderBrands(
                    brandIndex,
                    brands.findIndex(
                      (item) => item.name === visibleBrandNames[0],
                    ),
                  )
                }
                onMoveLeft={
                  showStepMove
                    ? () => {
                        if (!prevVisibleBrand) return
                        const targetIndex = brands.findIndex(
                          (item) => item.name === prevVisibleBrand,
                        )
                        if (targetIndex >= 0) {
                          onReorderBrands(brandIndex, targetIndex)
                        }
                      }
                    : undefined
                }
                onMoveRight={
                  showStepMove
                    ? () => {
                        if (!nextVisibleBrand) return
                        const targetIndex = brands.findIndex(
                          (item) => item.name === nextVisibleBrand,
                        )
                        if (targetIndex >= 0) {
                          onReorderBrands(brandIndex, targetIndex)
                        }
                      }
                    : undefined
                }
                onMoveLast={() =>
                  onReorderBrands(
                    brandIndex,
                    brands.findIndex(
                      (item) =>
                        item.name ===
                        visibleBrandNames[visibleBrandNames.length - 1],
                    ),
                  )
                }
              >
                <span
                  className="price-compare-brand-name price-compare-drag"
                  draggable
                  title={t('priceCompare.sheet.dragBrand')}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', String(brandIndex))
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    const from = Number(
                      event.dataTransfer.getData('text/plain'),
                    )
                    if (!Number.isNaN(from)) onReorderBrands(from, brandIndex)
                  }}
                >
                  {brand.name}
                </span>
              </ColumnHeaderMenu>
              {showFreightTag ? (
                <Tooltip title={freightTooltip}>
                  <span
                    className={`price-compare-brand-freight${freightInfo.locked ? ' is-locked' : ''}${freightDiverged ? ' is-diverged' : ''}`}
                    role="img"
                    aria-label={freightTooltip}
                  >
                    {freightInfo.locked ? (
                      <LockOutlined
                        aria-hidden="true"
                        className="price-compare-brand-freight-lock"
                      />
                    ) : null}
                    {t('priceCompare.sheet.brandFreightTag', {
                      freight: effectiveFreight,
                    })}
                  </span>
                </Tooltip>
              ) : null}
            </span>
          ),
          children: [
            cellOf(
              t('priceCompare.sheet.columns.net'),
              widths.net,
              (_, row) => {
                if (!isCategoryEnabled(brand, row.row.category)) {
                  return renderCategoryNaCell()
                }
                const resolved = netPriceWithFallback(
                  data,
                  refDate,
                  refPeriod,
                  brand.name,
                  row.row,
                  lengthPremiums,
                  allowHrb400eFallback,
                  lengthPremium,
                )
                const price = resolved.value
                return price === undefined ? null : (
                  <div
                    className={`price-compare-net price-compare-num${isDimmed(row, brand.name) ? ' price-compare-dim' : ''}${resolved.fallback ? ' price-compare-fallback' : ''}`}
                  >
                    {resolved.fallback ? (
                      <Tooltip title={t('priceCompare.sheet.fallbackTooltip')}>
                        <span className="price-compare-fallback-value">
                          {price}
                          {/* 角标渲染统一走 FallbackBadge（网价/现货/图例共用一处） */}
                          <FallbackBadge
                            label={t('priceCompare.sheet.fallbackBadgeLabel', {
                              material:
                                fallbackBadgeMaterial(row.row.material) ?? '',
                            })}
                          />
                        </span>
                      </Tooltip>
                    ) : (
                      price
                    )}
                  </div>
                )
              },
              { key: `${brand.name}:net` },
            ),
            cellOf(
              t('priceCompare.sheet.columns.spot'),
              widths.spot,
              (_, row) => {
                const current = row.row
                const isFirst =
                  attachSpotRef &&
                  brandIndex === 0 &&
                  current.id === rows[0]?.id
                if (!isCategoryEnabled(brand, current.category)) {
                  const naNode = renderCategoryNaCell(
                    `${brand.name}:${current.id}`,
                  )
                  return isFirst ? (
                    <span ref={ctx.spotRef}>{naNode}</span>
                  ) : (
                    naNode
                  )
                }
                const spot = getSpot(brand.name, current.id)
                const spotInput = getInput(brand.name, current.id)
                // 代取来源的唯一判据出口（导入写入、重开回显）；手工改价已禁止，
                // 因此不再有"会话内行级开关"这条来源（见 core.resolveSpotSourceMaterial）。
                const spotSource = resolveSpotSourceMaterial({
                  input: spotInput,
                })
                const spotBadgeLabel = spotSource
                  ? t('priceCompare.sheet.spotSubstitutedLabel', {
                      material: spotSource,
                      supplier: spotInput?.supplierName ?? '',
                    })
                  : ''
                const statusMeta = resolvePriceStatusMeta(
                  spotInput?.spotPriceStatus,
                  t,
                )
                const tiedSuppliers = spotInput?.tiedSuppliers
                const hasTiedSuppliers = Boolean(
                  spot !== undefined &&
                    tiedSuppliers &&
                    tiedSuppliers.length > 1,
                )
                /*
                 * 现货价只读：唯一来源是**供应商价格表实时派生**，格子里不接受任何
                 * 手工输入（默认禁止手动改价，无例外）。`data-spot` 保留在原位置，
                 * 供 e2e 与测试按「品牌:行」定位；空格子保持空白。
                 *
                 * 悬停提示 = 价格 ｜ 报价状态 ｜ 供应商 ｜ 该价最后修改时间 ｜ 备注：实时派生后价格不再是
                 * "我导入时的快照"，用户必须能判断这个价是供应商什么时候报的、是否带条件。
                 */
                const spotUpdatedLabel = spotInput?.spotUpdatedAt
                  ? t('priceCompare.sheet.spotUpdatedAt', {
                      time: formatSpotUpdatedAt(spotInput.spotUpdatedAt),
                    })
                  : undefined
                // 简称优先：全称是「浙江企坤集团有限公司（融诚支付）」这种长串，挤在一格里读不出重点
                const supplierLabel =
                  spotInput?.supplierShortName ||
                  spotInput?.supplierName ||
                  undefined
                const spotTitle = [
                  spot === undefined ? undefined : String(spot),
                  statusMeta?.label,
                  supplierLabel,
                  spotUpdatedLabel,
                  spotInput?.spotRemark,
                ]
                  .filter(Boolean)
                  .join(' ｜ ')
                const spotSpan = (
                  <span
                    className={`price-compare-spot price-compare-num${isDimmed(row, brand.name) ? ' price-compare-dim' : ''}${spot === undefined ? ' price-compare-empty' : ''}`}
                    data-spot={`${brand.name}:${current.id}`}
                    title={spotTitle || undefined}
                  >
                    {spot === undefined ? null : spot}
                    {statusMeta ? (
                      <span
                        className={`price-compare-spot-status-badge is-${statusMeta.tone}`}
                        role="img"
                        aria-label={statusMeta.label}
                        title={statusMeta.label}
                      >
                        {statusMeta.shortLabel}
                      </span>
                    ) : null}
                    {spotSource ? (
                      <FallbackBadge label={spotBadgeLabel} />
                    ) : null}
                  </span>
                )
                const spotNode =
                  hasTiedSuppliers && tiedSuppliers && spot !== undefined ? (
                    <Popover
                      trigger="hover"
                      placement="top"
                      classNames={{ root: 'price-compare-tied-popover' }}
                      title={t('priceCompare.sheet.tiedSuppliersTitle', {
                        count: tiedSuppliers.length,
                        price: spot,
                      })}
                      content={renderTiedSuppliersPopoverContent(
                        tiedSuppliers,
                        t,
                      )}
                    >
                      {spotSpan}
                    </Popover>
                  ) : (
                    spotSpan
                  )
                return isFirst ? (
                  <span ref={ctx.spotRef}>{spotNode}</span>
                ) : (
                  spotNode
                )
              },
              { key: `${brand.name}:spot` },
            ),
            cellOf(
              t('priceCompare.sheet.columns.diff'),
              widths.diff,
              (_, row) => {
                if (!isCategoryEnabled(brand, row.row.category)) {
                  return renderCategoryNaCell()
                }
                const price = netPriceWithFallback(
                  data,
                  refDate,
                  refPeriod,
                  brand.name,
                  row.row,
                  lengthPremiums,
                  allowHrb400eFallback,
                  lengthPremium,
                ).value
                const spot = getSpot(brand.name, row.row.id)
                if (price === undefined || spot === undefined) {
                  return null
                }
                const diff = price - spot - effectiveFreight
                const signedDiff = formatSignedDiff(diff)
                const cls =
                  diff > 0 ? 'is-pos' : diff < 0 ? 'is-neg' : 'is-zero'
                const best = bestOf(row)
                const summary =
                  diff >= 0
                    ? t('priceCompare.sheet.spotBetter')
                    : t('priceCompare.sheet.netBetter')
                const diffTooltip = t('priceCompare.sheet.diffFormulaTooltip', {
                  net: price,
                  spot,
                  freight: effectiveFreight,
                  diff: signedDiff,
                  summary,
                })
                return (
                  <Tooltip title={diffTooltip}>
                    <span
                      className={`price-compare-diff ${cls}${best.has(brand.name) ? ' is-best' : ''}${isDimmed(row, brand.name) ? ' price-compare-dim' : ''}`}
                    >
                      {signedDiff}
                    </span>
                  </Tooltip>
                )
              },
              { key: `${brand.name}:diff` },
            ),
            cellOf(
              t('priceCompare.sheet.columns.supplierShort'),
              widths.supplier,
              (_, row) => {
                if (!isCategoryEnabled(brand, row.row.category)) {
                  return renderCategoryNaCell()
                }
                /*
                 * 供应商只读：与现货价同源（供应商价格表实时派生），格子里不提供下拉。
                 *
                 * 展示**简称**（md_supplier.short_name），全称放 title：列宽有限，
                 * 「浙江企坤集团有限公司（融诚支付）」这种全称在「简称」列里会把列撑开、
                 * 也读不出是哪家；没有简称时回退全称，不留空白。
                 * 同最低价有多家供应商时追加 `+N` 并支持悬停查看全部并列供应商。
                 */
                const supplierInput = getInput(brand.name, row.row.id)
                const supplierName = supplierInput?.supplierName
                const supplierShortName = supplierInput?.supplierShortName
                const tiedSuppliers = supplierInput?.tiedSuppliers
                const tiedExtraCount =
                  tiedSuppliers && tiedSuppliers.length > 1
                    ? tiedSuppliers.length - 1
                    : 0
                const supplierSpan = (
                  <span
                    className={`price-compare-supplier${isDimmed(row, brand.name) ? ' price-compare-dim' : ''}${tiedExtraCount > 0 ? ' is-tied' : ''}`}
                    title={supplierName || undefined}
                  >
                    {supplierShortName || supplierName || null}
                    {tiedExtraCount > 0 ? (
                      <span
                        className="price-compare-tied-badge"
                        role="img"
                        aria-label={t(
                          'priceCompare.sheet.tiedSuppliersExtraAria',
                          { count: tiedExtraCount },
                        )}
                      >
                        +{tiedExtraCount}
                      </span>
                    ) : null}
                  </span>
                )
                if (
                  tiedExtraCount > 0 &&
                  tiedSuppliers &&
                  supplierInput?.spot !== undefined
                ) {
                  return (
                    <Popover
                      trigger="hover"
                      placement="top"
                      classNames={{ root: 'price-compare-tied-popover' }}
                      title={t('priceCompare.sheet.tiedSuppliersTitle', {
                        count: tiedSuppliers.length,
                        price: supplierInput.spot,
                      })}
                      content={renderTiedSuppliersPopoverContent(
                        tiedSuppliers,
                        t,
                      )}
                    >
                      {supplierSpan}
                    </Popover>
                  )
                }
                return supplierSpan
              },
              {
                key: `${brand.name}:supplier`,
                className: 'price-compare-brand-end',
              },
            ),
          ],
        },
      ]
    }),
  ]
}
