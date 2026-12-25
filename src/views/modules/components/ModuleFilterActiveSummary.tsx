import { CloseOutlined, DownOutlined } from '@ant-design/icons'
import { Button, Popover } from 'antd'
import { isEqual } from 'es-toolkit'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SearchParams } from '@/types/api-raw'
import {
  type ActiveFilterSummaryItem,
  hasFilterValue,
} from '@/views/modules/components/module-filter-summary-items'

/** 数出口: 已生效筛选条件的项数(与 isEqual 口径一致, 供可见汇总与读屏共用)。 */
export function countActiveFilters(
  submittedFilters: SearchParams,
  defaultFilters: SearchParams,
): number {
  return Object.entries(submittedFilters).filter(([key, value]) => {
    if (!hasFilterValue(value)) return false
    return !(key in defaultFilters) || !isEqual(value, defaultFilters[key])
  }).length
}

interface Props {
  submittedFilters: SearchParams
  defaultFilters: SearchParams
  items?: readonly ActiveFilterSummaryItem[]
  onRemoveItem?: (key: string) => void
  onClear: () => void
}

/**
 * 筛选生效提示（命令区轻徽章 + 点击展开明细浮层）。
 *
 * <p>计数口径与「重置」按钮判定同源：只算与默认值不同的条件（N = 0 时不渲染）。
 * 传入 `items` 时，点击轻徽章弹出明细浮层支持逐项清除；不传时退化为仅展示计数 + 清空按钮。</p>
 */
export function ModuleFilterActiveSummary({
  submittedFilters,
  defaultFilters,
  items,
  onRemoveItem,
  onClear,
}: Props) {
  const { t } = useTranslation()
  const [popoverOpen, setPopoverOpen] = useState(false)
  const activeCount = useMemo(
    () => countActiveFilters(submittedFilters, defaultFilters),
    [submittedFilters, defaultFilters],
  )
  if (!activeCount) return null

  const hasDetailItems = Boolean(items && items.length > 0)

  const popoverContent = hasDetailItems ? (
    <div className="module-filter-active-popover">
      <div className="module-filter-active-popover-head">
        <span>
          {t('modules.filter.activeFilterCount', { count: activeCount })}
        </span>
        <Button
          className="module-filter-active-clear"
          type="link"
          size="small"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setPopoverOpen(false)
            onClear()
          }}
        >
          {t('modules.filter.clearActiveFilters')}
        </Button>
      </div>
      {items?.map((item) => (
        <div className="module-filter-active-popover-row" key={item.key}>
          <span className="module-filter-active-popover-text">
            <span className="module-filter-active-popover-label">
              {item.label}:
            </span>
            <span className="module-filter-active-popover-value">
              {item.value}
            </span>
          </span>
          {onRemoveItem ? (
            <Button
              type="text"
              size="small"
              className="module-filter-active-popover-remove"
              aria-label={item.label}
              icon={<CloseOutlined />}
              onClick={() => onRemoveItem(item.key)}
            />
          ) : null}
        </div>
      ))}
    </div>
  ) : null

  return (
    <div
      className="module-filter-active-summary"
      data-testid="module-filter-active-summary"
      role="status"
      aria-live="polite"
    >
      {hasDetailItems ? (
        <Popover
          trigger="click"
          placement="bottomRight"
          open={popoverOpen}
          onOpenChange={setPopoverOpen}
          content={popoverContent}
        >
          <button
            type="button"
            className="module-filter-active-summary-text module-filter-active-summary-trigger"
            aria-expanded={popoverOpen}
          >
            <span className="module-filter-active-dot" aria-hidden="true" />
            <span>
              {t('modules.filter.activeFilterCount', { count: activeCount })}
            </span>
            <DownOutlined className="module-filter-active-caret" />
          </button>
        </Popover>
      ) : (
        <span className="module-filter-active-summary-text">
          <span className="module-filter-active-dot" aria-hidden="true" />
          <span>
            {t('modules.filter.activeFilterCount', { count: activeCount })}
          </span>
        </span>
      )}
      <Button
        className="module-filter-active-clear"
        type="link"
        size="small"
        icon={hasDetailItems ? undefined : <CloseOutlined />}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          setPopoverOpen(false)
          onClear()
        }}
      >
        {t('modules.filter.clearActiveFilters')}
      </Button>
    </div>
  )
}
