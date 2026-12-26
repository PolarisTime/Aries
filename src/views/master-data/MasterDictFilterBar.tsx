import { SearchOutlined } from '@ant-design/icons'
import { Button, Form, Input, Select } from 'antd'
import { useTranslation } from 'react-i18next'
import { ModuleResetButton } from '@/components/ModuleResetButton'
import './master-data.css'

export interface MasterDictSelectOption<T extends string = string> {
  label: string
  value: T
}

interface Props<TSelect extends string> {
  /** 关键词输入值（受控草稿） */
  keyword: string
  /** 关键词无障碍标签 */
  keywordAriaLabel: string
  /** 关键词占位文案 */
  keywordPlaceholder: string
  /** 当前关键词是否已生效（非空且已提交） */
  keywordActive?: boolean
  /** 下拉筛选项标题 */
  selectLabel: string
  /** 下拉筛选项占位文案 */
  selectPlaceholder: string
  /** 下拉当前选中值 */
  selectValue: TSelect | undefined
  /** 下拉选项列表 */
  selectOptions: readonly MasterDictSelectOption<TSelect>[]
  /** 关键词变更（仅更新输入框草稿） */
  onKeywordChange: (value: string) => void
  /** 点击输入框清空按钮（×）：立即提交清空查询 */
  onKeywordClear: () => void
  /** 下拉变更：选中或清空后立即触发查询 */
  onSelectChange: (value: TSelect | undefined) => void
  /** 点击查询按钮或在关键词框按回车 */
  onSearch: () => void
  /** 点击重置按钮 */
  onReset: () => void
}

/**
 * 基础资料自定义字典页（定尺加价 / 取价地区 / 值映射）的统一筛选栏。
 *
 * <p>与 7 个通用主数据列表页（`ModuleFilterToolbar`）共用同一套 `.module-filter-grid`
 * 4 列网格与尾格动作收口，并保持一致的即时交互口径：
 * - 下拉筛选变更后立即自动查询，无需额外点「查询」；
 * - 关键词输入点击 `×` 清空后立即自动提交刷新；
 * - 生效中的条件高亮边框，配合命令区的 `ModuleFilterActiveSummary` 提供清晰反馈。</p>
 */
export function MasterDictFilterBar<TSelect extends string>({
  keyword,
  keywordAriaLabel,
  keywordPlaceholder,
  keywordActive = false,
  selectLabel,
  selectPlaceholder,
  selectValue,
  selectOptions,
  onKeywordChange,
  onKeywordClear,
  onSelectChange,
  onSearch,
  onReset,
}: Props<TSelect>) {
  const { t } = useTranslation()

  return (
    <div className="module-grid-filter-region">
      <Form
        colon={false}
        className="module-filter-toolbar master-dict-filter-bar"
        aria-label={t('modules.filter.conditions')}
      >
        <div className="module-filter-grid">
          <div className="module-filter-field">
            <span className="module-filter-field-label">
              {t('modules.filter.keyword')}
            </span>
            <Input
              aria-label={keywordAriaLabel}
              allowClear
              className={
                keywordActive
                  ? 'module-filter-control module-filter-control-input module-filter-control-active'
                  : 'module-filter-control module-filter-control-input'
              }
              prefix={
                <SearchOutlined className="module-filter-input-search-icon" />
              }
              placeholder={keywordPlaceholder}
              value={keyword}
              onChange={(event) => onKeywordChange(event.target.value)}
              onClear={onKeywordClear}
              onPressEnter={onSearch}
            />
          </div>
          <div className="module-filter-field">
            <span className="module-filter-field-label">{selectLabel}</span>
            <Select<TSelect>
              aria-label={selectLabel}
              allowClear
              className={
                selectValue !== undefined
                  ? 'module-filter-control module-filter-control-active'
                  : 'module-filter-control'
              }
              placeholder={selectPlaceholder}
              value={selectValue}
              onChange={(value) => onSelectChange(value)}
              options={[...selectOptions]}
            />
          </div>
          <div className="module-filter-tail-actions">
            <ModuleResetButton onClick={onReset} />
            <Button
              color="primary"
              variant="filled"
              icon={<SearchOutlined />}
              onClick={onSearch}
            >
              {t('common.search')}
            </Button>
          </div>
        </div>
      </Form>
    </div>
  )
}
