import { CheckCircleOutlined } from '@ant-design/icons'
import { QueryClientContext, useQuery } from '@tanstack/react-query'
import type { TreeSelectProps } from 'antd'
import { Flex, Segmented, Tag, TreeSelect, Typography } from 'antd'
import { useContext, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchSpecRows } from '@/api/market/supplier-price-lists'
import { QUERY_KEYS } from '@/constants/query-keys'
import { STALE_STATIC } from '@/constants/query-policies'
import { queryClient as defaultQueryClient } from '@/lib/query-client'
import { useAuthStore } from '@/stores/authStore'
import { categoriesOf } from '@/views/price-compare/core'
import varietiesJson from '@/views/price-compare/data/varieties.json'
import type { Variety } from '@/views/price-compare/types'
import { specRowsToVarieties } from '@/views/price-compare/usePriceCompareData'

/**
 * 项目资料「比价配置」区的复合字段控件。
 *
 * <p>2026-11-16 用户定稿：**项目资料是品牌/品种/规格/加价/代取/指定品牌的唯一配置点**。
 * 现用「全部允许 / 按指定范围」显式分段开关 + 树形多选（`TreeSelect treeCheckable`）彻底消除
 * 此前「点击清空或取消最后一项又立刻反弹成 100% 全选」的挫败交互。</p>
 *
 * <p>存储口径严格不变（后端契约不动）：
 * - 品牌 × 品种：`Record<品牌, 品类[]>`（缺键 / 空数组 / `{}` = 全部允许）；
 * - 商品规格：`类别|材质|规格|长度` 键数组（空数组 / `undefined` = 全部允许）。</p>
 */

/** 树节点值分隔符：与商品键 `类别|材质|规格|长度` 同一分隔符，品牌/品类名里不会出现。 */
const SEP = '|'

export type ScopeMode = 'all' | 'custom'

export interface QuoteTreeNode {
  value: string
  title: string
  children?: QuoteTreeNode[]
}

/** 静态兜底数据：仅在加载中、未登录或主数据查询失败时使用，正常态实时读取商品主数据。 */
const FALLBACK_VARIETIES: Variety[] = (varietiesJson as Variety[]).map(
  (item) => ({
    ...item,
    label: item.label.replace(/Φ\s*/g, '').replace(/\s+/g, ' ').trim(),
  }),
)

/** 实时读取商品主数据派生品种清单（与比价页共用 QUERY_KEYS.priceCompare.varieties 缓存）。 */
function useQuoteConfigVarieties(): Variety[] {
  const contextQueryClient = useContext(QueryClientContext)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const varietiesQuery = useQuery(
    {
      queryKey: QUERY_KEYS.priceCompare.varieties,
      queryFn: ({ signal }) => fetchSpecRows(signal),
      enabled: isAuthenticated,
      staleTime: STALE_STATIC,
    },
    contextQueryClient ?? defaultQueryClient,
  )
  return useMemo(() => {
    const dynamic = varietiesQuery.data
      ? specRowsToVarieties(varietiesQuery.data)
      : []
    return dynamic.length > 0 ? dynamic : FALLBACK_VARIETIES
  }, [varietiesQuery.data])
}

/**
 * 清理 `quoteBrandCategories` 中已从「允许品牌」移除的残留品牌键（唯一出口）。
 *
 * <p>当用户从 `allowedBrands` 删除某个品牌后，若不清理其对应的 `quoteBrandCategories[brand]`，
 * 提交载荷里会永久带着幽灵品牌的配置。`allowedBrands` 为空（不限品牌）时直接返回空对象 `{}`。</p>
 */
export function pruneStaleQuoteBrandCategories(
  allowedBrands: unknown,
  quoteBrandCategories: unknown,
): Record<string, string[]> {
  if (
    !quoteBrandCategories ||
    typeof quoteBrandCategories !== 'object' ||
    Array.isArray(quoteBrandCategories)
  ) {
    return {}
  }
  const allowedSet = new Set(
    Array.isArray(allowedBrands)
      ? allowedBrands
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
      : [],
  )
  if (allowedSet.size === 0) {
    return {}
  }
  const cleaned: Record<string, string[]> = {}
  for (const [brand, categories] of Object.entries(
    quoteBrandCategories as Record<string, unknown>,
  )) {
    if (!allowedSet.has(brand)) continue
    cleaned[brand] = Array.isArray(categories)
      ? categories
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
      : []
  }
  return cleaned
}

/** 品牌 × 品种树：品牌为父节点，品种为叶子（父节点值 = 品牌名）。 */
export function buildBrandCategoryTree(
  brands: readonly string[],
  categories: readonly string[],
): QuoteTreeNode[] {
  return brands.map((brand) => ({
    value: brand,
    title: brand,
    children: categories.map((category) => ({
      value: `${brand}${SEP}${category}`,
      title: category,
    })),
  }))
}

/**
 * 存储值 → 树勾选值（只返回「最大已全选前缀」，让标签保持简短）。
 *
 * <p>空数组/缺键按业务口径表示「全部品种」，等价于勾中该品牌父节点。</p>
 */
export function brandCategoriesToTreeValue(
  record: Record<string, string[]> | undefined,
  brands: readonly string[],
  categories: readonly string[],
): string[] {
  const value: string[] = []
  for (const brand of brands) {
    const picked = (record?.[brand] ?? []).filter((item) =>
      categories.includes(item),
    )
    if (picked.length === 0 || picked.length === categories.length) {
      value.push(brand)
      continue
    }
    value.push(...picked.map((category) => `${brand}${SEP}${category}`))
  }
  return value
}

/** 判断品牌 × 品种配置是否存在部分限定（非「全部允许」）。 */
export function hasCustomBrandCategories(
  record: Record<string, string[]> | undefined,
  brands: readonly string[],
  categories: readonly string[],
): boolean {
  if (!record || !brands.length || !categories.length) {
    return false
  }
  return brands.some((brand) => {
    const picked = (record[brand] ?? []).filter((item) =>
      categories.includes(item),
    )
    return picked.length > 0 && picked.length < categories.length
  })
}

/** 树勾选值 → 存储值：父节点（品牌）表示该品牌全部品种（空数组）。 */
export function brandCategoriesFromTreeValue(
  values: readonly string[],
): Record<string, string[]> {
  const record: Record<string, string[]> = {}
  for (const value of values) {
    const index = value.indexOf(SEP)
    if (index < 0) {
      // 勾中品牌 = 全部品种；后出现的叶子不再覆盖（SHOW_PARENT 下二者不会并存）
      record[value] ??= []
      continue
    }
    const brand = value.slice(0, index)
    const category = value.slice(index + 1)
    if (record[brand] === undefined || record[brand].length > 0) {
      record[brand] = [...(record[brand] ?? []), category]
    }
  }
  return record
}

/** 商品树：类别 → 材质 → 规格 → 长度（叶子值 = 商品键）。 */
export function buildProductTree(
  varieties: readonly Variety[],
): QuoteTreeNode[] {
  const categories = new Map<string, Map<string, Map<string, Set<string>>>>()
  for (const item of varieties) {
    const materials = categories.get(item.category) ?? new Map()
    categories.set(item.category, materials)
    const specs = materials.get(item.material) ?? new Map()
    materials.set(item.material, specs)
    const lengths = specs.get(String(item.spec)) ?? new Set<string>()
    specs.set(String(item.spec), lengths)
    lengths.add(item.length)
  }
  return [...categories.entries()].map(([category, materials]) => ({
    value: category,
    title: category,
    children: [...materials.entries()].map(([material, specs]) => ({
      value: `${category}${SEP}${material}`,
      title: material,
      children: [...specs.entries()].map(([spec, lengths]) => ({
        value: `${category}${SEP}${material}${SEP}${spec}`,
        title: spec,
        children: [...lengths].map((length) => ({
          value: `${category}${SEP}${material}${SEP}${spec}${SEP}${length}`,
          title: length,
        })),
      })),
    })),
  }))
}

function collectLeafValues(node: QuoteTreeNode): string[] {
  if (!node.children?.length) {
    return [node.value]
  }
  return node.children.flatMap(collectLeafValues)
}

/** 存储的商品键 → 树勾选值：全部叶子都被选中时提升为父节点，标签才不会被 26 个键刷屏。 */
export function productsToTreeValue(
  keys: readonly string[] | undefined,
  tree: readonly QuoteTreeNode[],
): string[] {
  if (!keys?.length) {
    return tree.map((node) => node.value)
  }
  const selected = new Set(keys)
  const result: string[] = []
  const walk = (node: QuoteTreeNode) => {
    const leaves = collectLeafValues(node)
    if (leaves.every((leaf) => selected.has(leaf))) {
      result.push(node.value)
      return
    }
    if (node.children?.length) {
      node.children.forEach(walk)
    }
  }
  tree.forEach(walk)
  return result
}

/** 判断商品规格配置是否存在部分限定（非「全部允许」）。 */
export function hasCustomProducts(
  keys: readonly string[] | undefined,
  tree: readonly QuoteTreeNode[],
): boolean {
  if (!keys?.length) {
    return false
  }
  const allLeaves = tree.flatMap(collectLeafValues)
  if (!allLeaves.length) {
    return keys.length > 0
  }
  const selected = new Set(keys)
  return allLeaves.some((leaf) => !selected.has(leaf))
}

/** 树勾选值 → 存储的商品键：父节点展开成它名下全部叶子（后端只认四段键）。 */
export function productsFromTreeValue(
  values: readonly string[],
  tree: readonly QuoteTreeNode[],
): string[] {
  const leaves: string[] = []
  const collect = (node: QuoteTreeNode): string[] =>
    node.children?.length ? node.children.flatMap(collect) : [node.value]
  const walk = (
    nodes: readonly QuoteTreeNode[],
    prefixes: readonly string[],
  ) => {
    for (const node of nodes) {
      const path = [...prefixes, node.value]
      if (values.includes(node.value) || values.includes(path.join(SEP))) {
        leaves.push(...collect(node))
        continue
      }
      if (node.children?.length) {
        walk(node.children, path)
      }
    }
  }
  walk(tree, [])
  return [...new Set(leaves)]
}

/** 标签文案：层级值用空格连接，品牌 × 品种用「·」连接。 */
export function formatTreeValueLabel(
  value: string,
  kind: 'brand-category' | 'product',
): string {
  const parts = value.split(SEP)
  if (kind === 'brand-category') {
    return parts.length > 1 ? `${parts[0]} · ${parts[1]}` : parts[0]
  }
  return parts.join(' ')
}

function treeTagRender(
  kind: 'brand-category' | 'product',
): TreeSelectProps['tagRender'] {
  return ({ label, value, closable, onClose, disabled }) => {
    /*
     * `value` 为空的是 antd 的「折叠剩余项」（maxTagCount=responsive 时产生）：
     * 它会走同一个 tagRender，若照常拼 label 会渲染出字面量 "undefined"。
     * 这种情况交回 antd 的默认占位（由 maxTagPlaceholder 决定）。
     */
    if (value === undefined || value === null) {
      return (
        <Tag closable={false} style={{ marginInlineEnd: 4 }}>
          {label}
        </Tag>
      )
    }
    return (
      <Tag
        closable={closable && !disabled}
        onClose={onClose}
        style={{ marginInlineEnd: 4 }}
        title={formatTreeValueLabel(String(value), kind)}
      >
        {formatTreeValueLabel(String(value), kind)}
      </Tag>
    )
  }
}

/**
 * 品牌 × 品种：显式「全部允许 / 按指定范围」模式切换 + 树形多选。
 *
 * <p>在「按指定范围」模式下允许清空为 `[]` 而不反弹回全选；用户也可一键切回「全部允许」
 * （向表单写入 `{}`，与后端契约 100% 一致）。</p>
 */
export function ProjectQuoteBrandCategoriesField({
  value,
  onChange,
  disabled,
  label,
  brands,
}: {
  value?: Record<string, string[]>
  onChange?: (value: Record<string, string[]>) => void
  disabled?: boolean
  label: string
  /** 品牌清单来自同表单的「允许的品牌」字段（空 = 项目不限品牌，此时不渲染树）。 */
  brands: readonly string[]
}) {
  const { t } = useTranslation()
  const varieties = useQuoteConfigVarieties()
  const categories = useMemo(() => categoriesOf(varieties), [varieties])
  const treeData = useMemo(
    () => buildBrandCategoryTree(brands, categories),
    [brands, categories],
  )
  const inferredCustom = useMemo(
    () => hasCustomBrandCategories(value, brands, categories),
    [brands, categories, value],
  )
  const [manualMode, setManualMode] = useState<ScopeMode | null>(null)
  const mode: ScopeMode = manualMode ?? (inferredCustom ? 'custom' : 'all')

  // 「按指定范围」模式下保留真实已选集合：当用户点清空或取消最后一项时保持 []，绝不反弹全选！
  const customChecked = useMemo(() => {
    if (!value || Object.keys(value).length === 0) {
      return []
    }
    const result: string[] = []
    for (const brand of brands) {
      if (!Object.hasOwn(value, brand)) continue
      const picked = (value[brand] ?? []).filter((item) =>
        categories.includes(item),
      )
      if (picked.length === 0 || picked.length === categories.length) {
        result.push(brand)
      } else {
        result.push(...picked.map((category) => `${brand}${SEP}${category}`))
      }
    }
    return result
  }, [brands, categories, value])

  if (brands.length === 0) {
    return (
      <Typography.Text type="secondary">
        {t('modules.pages.project.quoteBrandCategoriesEmpty')}
      </Typography.Text>
    )
  }

  const handleModeChange = (nextMode: ScopeMode) => {
    setManualMode(nextMode)
    if (nextMode === 'all') {
      onChange?.({})
    }
  }

  return (
    <Flex vertical gap={8} className="project-scope-field">
      <Flex align="center" gap={12} wrap>
        <Segmented<ScopeMode>
          aria-label={label}
          disabled={disabled}
          size="small"
          value={mode}
          onChange={handleModeChange}
          options={[
            {
              label: t('modules.pages.project.scopeModeAll', {
                defaultValue: '全部允许',
              }),
              value: 'all',
            },
            {
              label: t('modules.pages.project.scopeModeCustom', {
                defaultValue: '按指定范围',
              }),
              value: 'custom',
            },
          ]}
        />
        {mode === 'all' ? (
          <Tag color="success" variant="filled" icon={<CheckCircleOutlined />}>
            {t('modules.pages.project.quoteBrandCategoriesAllSummary', {
              count: brands.length,
              defaultValue: `已选 ${brands.length} 个品牌全部品种参与比价`,
            })}
          </Tag>
        ) : null}
      </Flex>

      {mode === 'custom' ? (
        <>
          <TreeSelect<string[]>
            aria-label={label}
            allowClear
            disabled={disabled}
            maxTagCount={6}
            maxTagPlaceholder={(omitted) => `+ ${omitted.length} …`}
            onChange={(next) =>
              onChange?.(brandCategoriesFromTreeValue(next ?? []))
            }
            placeholder={t(
              'modules.pages.project.quoteBrandCategoriesPlaceholder',
            )}
            showSearch
            showCheckedStrategy={TreeSelect.SHOW_PARENT}
            /* 下拉不与控件同宽：整行宽度会让树铺满一屏，眼睛要横跨 1.4 米找勾选框 */
            styles={{ popup: { root: { width: 420 } } }}
            style={{ width: '100%' }}
            tagRender={treeTagRender('brand-category')}
            treeCheckable
            treeData={treeData}
            treeDefaultExpandAll
            value={customChecked}
          />
          {customChecked.length === 0 ? (
            <Typography.Text type="secondary" className="text-xs">
              {t('modules.pages.project.scopeEmptyFallbackHint', {
                defaultValue:
                  '当前未勾选任何项，保存时将按「全部允许」生效；如需限定范围请在上方勾选具体项。',
              })}
            </Typography.Text>
          ) : null}
        </>
      ) : null}
    </Flex>
  )
}

/**
 * 参与比价的商品规格：显式「全部允许 / 按指定范围」模式切换 + 四层树（类别 → 材质 → 规格 → 长度）。
 *
 * <p>切换至「按指定范围」后清空或取消最后一项保持空选，彻底消除反弹全选问题；
 * 切换回「全部允许」向表单写入 `[]`（后端口径：空数组 = 全部商品）。</p>
 */
export function ProjectQuoteProductsField({
  value,
  onChange,
  disabled,
  label,
}: {
  value?: string[]
  onChange?: (value: string[]) => void
  disabled?: boolean
  label: string
}) {
  const { t } = useTranslation()
  const varieties = useQuoteConfigVarieties()
  const tree = useMemo(() => buildProductTree(varieties), [varieties])
  const inferredCustom = useMemo(
    () => hasCustomProducts(value, tree),
    [tree, value],
  )
  const [manualMode, setManualMode] = useState<ScopeMode | null>(null)
  const mode: ScopeMode = manualMode ?? (inferredCustom ? 'custom' : 'all')

  // 「按指定范围」模式下空值严格保持 []（不调用 productsToTreeValue 的「空→全选」回退），避免反弹。
  const customChecked = useMemo(() => {
    if (!value?.length) {
      return []
    }
    return productsToTreeValue(value, tree)
  }, [tree, value])

  const handleModeChange = (nextMode: ScopeMode) => {
    setManualMode(nextMode)
    if (nextMode === 'all') {
      onChange?.([])
    }
  }

  return (
    <Flex vertical gap={8} className="project-scope-field">
      <Flex align="center" gap={12} wrap>
        <Segmented<ScopeMode>
          aria-label={label}
          disabled={disabled}
          size="small"
          value={mode}
          onChange={handleModeChange}
          options={[
            {
              label: t('modules.pages.project.scopeModeAll', {
                defaultValue: '全部允许',
              }),
              value: 'all',
            },
            {
              label: t('modules.pages.project.scopeModeCustom', {
                defaultValue: '按指定范围',
              }),
              value: 'custom',
            },
          ]}
        />
        {mode === 'all' ? (
          <Tag color="success" variant="filled" icon={<CheckCircleOutlined />}>
            {t('modules.pages.project.quoteProductsAllSummary', {
              defaultValue: '全部商品规格参与比价（不限制）',
            })}
          </Tag>
        ) : null}
      </Flex>

      {mode === 'custom' ? (
        <>
          <TreeSelect<string[]>
            aria-label={label}
            allowClear
            disabled={disabled}
            maxTagCount={5}
            maxTagPlaceholder={(omitted) => `+ ${omitted.length} …`}
            onChange={(next) =>
              onChange?.(productsFromTreeValue(next ?? [], tree))
            }
            placeholder={t('modules.pages.project.quoteProductsPlaceholder')}
            showSearch
            showCheckedStrategy={TreeSelect.SHOW_PARENT}
            styles={{ popup: { root: { width: 420 } } }}
            style={{ width: '100%' }}
            tagRender={treeTagRender('product')}
            treeCheckable
            treeData={tree}
            value={customChecked}
          />
          {customChecked.length === 0 ? (
            <Typography.Text type="secondary" className="text-xs">
              {t('modules.pages.project.scopeEmptyFallbackHint', {
                defaultValue:
                  '当前未勾选任何项，保存时将按「全部允许」生效；如需限定范围请在上方勾选具体项。',
              })}
            </Typography.Text>
          ) : null}
        </>
      ) : null}
    </Flex>
  )
}

/**
 * 抗震牌号（HRB400E）代取开关：boolean 值。
 *
 * <p>不复用通用 `segmented` 字段：通用控件把选项值 `String()` 化，表单里会变成字符串，
 * 而接口契约要求 boolean（见项目资料新字段 `quoteHrb400eFallback`）。</p>
 */
export function ProjectQuoteHrb400eFallbackField({
  value,
  onChange,
  disabled,
}: {
  value?: boolean
  onChange?: (value: boolean) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  return (
    <Segmented<boolean>
      disabled={disabled}
      onChange={(next) => onChange?.(next)}
      options={[
        {
          label: t('modules.pages.project.quoteHrb400eFallbackOn'),
          value: true,
        },
        {
          label: t('modules.pages.project.quoteHrb400eFallbackOff'),
          value: false,
        },
      ]}
      value={value ?? false}
    />
  )
}
