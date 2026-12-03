import { Select, Spin } from 'antd'
import i18next from 'i18next'
import { useMemo } from 'react'
import { useSmartSelect } from '@/hooks/useSmartSelect'
import type { ModuleLineItem } from '@/types/module-page'
import { asString } from '@/utils/type-narrowing'
import {
  type MaterialSelectOption,
  withCurrentMaterialOption,
} from './module-editor-material-options'

/** 商品下拉的服务端搜索控制器：输入时回调关键词，关闭下拉时复位。 */
export interface MaterialSearchController {
  searching: boolean
  onSearch: (keyword: string) => void
  onClose: () => void
}

interface Props {
  record: ModuleLineItem
  options: MaterialSelectOption[]
  search: MaterialSearchController
  onChange: (materialId: string) => void
}

/**
 * 商品编码单元格下拉：本地结构化/拼音过滤、个人常用智能排序与服务端搜索并用。
 * 本地只预加载首页 200 条，超出部分必须依赖输入关键词触发服务端搜索。
 */
export function ModuleEditorMaterialSelect({
  record,
  options,
  search,
  onChange,
}: Props) {
  const materialValue = asString(record.materialId).trim()
  const mergedOptions = useMemo(
    () => withCurrentMaterialOption(options, record),
    [options, record],
  )
  const smartSelect = useSmartSelect<MaterialSelectOption>({
    domain: 'material',
    options: mergedOptions,
    searchMode: 'material',
    onSearch: search.onSearch,
    onOpenChange: (open) => {
      if (!open) {
        search.onClose()
      }
    },
  })

  return (
    <Select
      value={materialValue || undefined}
      showSearch={smartSelect.showSearch}
      allowClear
      className="w-full"
      placeholder={i18next.t('modules.itemColumns.materialSearchPlaceholder')}
      optionLabelProp="label"
      notFoundContent={search.searching ? <Spin size="small" /> : undefined}
      onOpenChange={smartSelect.onOpenChange}
      onSelect={smartSelect.onSelect}
      onChange={(selectedValue) => onChange(String(selectedValue || ''))}
      options={smartSelect.options}
    />
  )
}
