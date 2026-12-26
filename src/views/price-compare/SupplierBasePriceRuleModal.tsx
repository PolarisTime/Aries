import { SearchOutlined } from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  Empty,
  Flex,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Segmented,
  Spin,
  Table,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { TFunction } from 'i18next'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { readRequestError } from '@/api/core/request-errors'
import {
  type BasePriceRef,
  type BasePriceRuleItem,
  basePriceRulesQueryKey,
  fetchSupplierBasePriceRules,
  type SupplierBasePriceRules,
  saveSupplierBasePriceRules,
} from '@/api/market/supplier-base-price-rules'
import { normalizeSupplierPriceLength } from '@/api/market/supplier-price-lists'
import type { EntityId } from '@/types/entity-id'
import { message, modal } from '@/utils/antd-app'
import {
  matchesBaseRuleRef,
  ruleKeyOfRef,
  type SpecRow,
} from './supplier-quote-grid'

type EditorRow = {
  key: string
  ref: BasePriceRef
}

type Props = {
  open: boolean
  supplierId: EntityId | undefined
  brandName: string
  rows: readonly SpecRow[]
  onClose: () => void
  /** 保存成功后回传最新规则，调用方可在网格里立即用于自动带价。 */
  onSaved: (rules: SupplierBasePriceRules) => void
}

const ALL_MATERIAL_FILTER = '__ALL__'

function buildEditorRows(rows: readonly SpecRow[]): EditorRow[] {
  const seen = new Set<string>()
  const list: EditorRow[] = []
  for (const row of rows) {
    const category = row.category.trim()
    for (const rawLength of row.lengths) {
      const length = normalizeSupplierPriceLength(category, rawLength)
      const ref: BasePriceRef = {
        ...(category ? { category } : {}),
        material: row.material,
        spec: row.spec,
        length,
      }
      const key = ruleKeyOfRef(ref)
      if (seen.has(key)) continue
      seen.add(key)
      list.push({ key, ref })
    }
  }
  return list
}

function resolveInitialBaseKey(
  initialRules: SupplierBasePriceRules,
  editorRows: readonly EditorRow[],
): string | undefined {
  const base = initialRules.base
  if (!base) return undefined
  const matched = editorRows.find((row) => matchesBaseRuleRef(base, row.ref))
  return matched?.key ?? ruleKeyOfRef(base)
}

function initialDeltasOf(
  initialRules: SupplierBasePriceRules,
  editorRows: readonly EditorRow[],
  initialBaseKey: string | undefined,
): Record<string, number | null> {
  const next: Record<string, number | null> = {}
  for (const item of initialRules.items) {
    const matchedRows = editorRows.filter((row) =>
      matchesBaseRuleRef(item, row.ref),
    )
    if (matchedRows.length === 0) {
      const fallbackKey = ruleKeyOfRef(item)
      if (fallbackKey !== initialBaseKey) {
        next[fallbackKey] = item.delta
      }
      continue
    }
    for (const row of matchedRows) {
      if (row.key === initialBaseKey) continue
      // 保留 delta === 0（平价规格如 Φ18/20/22/25 与基价同价），仅 null/undefined 表示不联动
      next[row.key] = item.delta
    }
  }
  return next
}

function hasRuleChanges(
  initialRules: SupplierBasePriceRules,
  editorRows: readonly EditorRow[],
  baseKey: string | undefined,
  deltas: Record<string, number | null>,
): boolean {
  const initialBaseKey = resolveInitialBaseKey(initialRules, editorRows)
  if (baseKey !== initialBaseKey) return true
  const initialDeltas = initialDeltasOf(
    initialRules,
    editorRows,
    initialBaseKey,
  )
  const keys = new Set([...Object.keys(initialDeltas), ...Object.keys(deltas)])
  for (const key of keys) {
    if (key === baseKey) continue
    const before = initialDeltas[key] ?? null
    const after = deltas[key] ?? null
    if (before !== after) return true
  }
  return false
}

/**
 * 基价加价规则配置（按 供应商 + 品牌）——**加载器**：取回规则后再挂载表单。
 *
 * <p>表单用 `key` 按版本重挂载，表单内部用 `useState` 初始化即可；避免用 effect 把 props
 * 回填进 state（那会带来一次额外渲染，也容易和用户输入打架）。</p>
 */
export function SupplierBasePriceRuleModal({
  open,
  supplierId,
  brandName,
  rows,
  onClose,
  onSaved,
}: Props) {
  const { t } = useTranslation()
  const rulesQuery = useQuery({
    queryKey: basePriceRulesQueryKey(supplierId, brandName),
    queryFn: ({ signal }) =>
      fetchSupplierBasePriceRules(supplierId ?? '', brandName, signal),
    enabled: open && Boolean(supplierId),
    staleTime: 0,
  })
  const title = `${t('priceCompare.supplierPrice.basePriceRuleTitle')} · ${brandName}`

  if (rulesQuery.data) {
    return (
      <RuleEditorOverlay
        key={`${brandName}:${rulesQuery.data.version}`}
        brandName={brandName}
        initialRules={rulesQuery.data}
        onClose={onClose}
        onSaved={onSaved}
        open={open}
        rows={rows}
        supplierId={supplierId}
        title={title}
      />
    )
  }

  return (
    <Modal
      centered
      destroyOnHidden
      footer={null}
      mask={{ blur: true }}
      onCancel={onClose}
      open={open}
      title={title}
      width={760}
      styles={{ body: { paddingTop: 12 } }}
    >
      {rulesQuery.isError ? (
        <Typography.Text type="danger">
          {t('priceCompare.supplierPrice.rulesLoadFailed')}
        </Typography.Text>
      ) : (
        <Flex justify="center" style={{ padding: '32px 0' }}>
          <Spin />
        </Flex>
      )}
    </Modal>
  )
}

function buildRuleEditorColumns({
  showCategory,
  baseKey,
  deltas,
  onSelectBase,
  onChangeDelta,
  t,
}: {
  showCategory: boolean
  baseKey: string | undefined
  deltas: Record<string, number | null>
  onSelectBase: (key: string) => void
  onChangeDelta: (key: string, value: number | null) => void
  t: TFunction
}): ColumnsType<EditorRow> {
  return [
    ...(showCategory
      ? [
          {
            title: t('priceCompare.supplierPrice.categoryColumn'),
            key: 'category',
            width: 84,
            render: (_value: unknown, row: EditorRow) =>
              row.ref.category || '—',
          },
        ]
      : []),
    {
      title: t('priceCompare.supplierPrice.material'),
      key: 'material',
      width: 120,
      render: (_value, row) => row.ref.material,
    },
    {
      title: t('priceCompare.supplierPrice.specNo'),
      key: 'spec',
      width: 90,
      align: 'center',
      render: (_value, row) => `Φ${row.ref.spec}`,
    },
    {
      title: t('priceCompare.supplierPrice.length'),
      key: 'length',
      width: 90,
      align: 'center',
      render: (_value, row) => row.ref.length || '—',
    },
    {
      title: t('priceCompare.supplierPrice.basePriceColumn'),
      key: 'base',
      width: 90,
      align: 'center',
      render: (_value, row) => (
        <Radio
          aria-label={t('priceCompare.supplierPrice.basePriceA11y', {
            material: row.ref.material,
            spec: row.ref.spec,
            length: row.ref.length || '—',
          })}
          checked={baseKey === row.key}
          onChange={() => onSelectBase(row.key)}
        />
      ),
    },
    {
      title: t('priceCompare.supplierPrice.deltaColumn'),
      key: 'delta',
      width: 170,
      align: 'right',
      render: (_value, row) => (
        <InputNumber
          aria-label={t('priceCompare.supplierPrice.deltaA11y', {
            material: row.ref.material,
            spec: row.ref.spec,
            length: row.ref.length || '—',
          })}
          disabled={baseKey === row.key}
          placeholder={
            baseKey === row.key
              ? undefined
              : t('priceCompare.supplierPrice.deltaEqualPlaceholder')
          }
          precision={2}
          size="small"
          style={{ width: '100%' }}
          value={baseKey === row.key ? 0 : (deltas[row.key] ?? null)}
          onChange={(value) =>
            onChangeDelta(row.key, typeof value === 'number' ? value : null)
          }
        />
      ),
    },
  ]
}

function RuleFilterBar({
  materials,
  materialFilter,
  keyword,
  onMaterialChange,
  onKeywordChange,
}: {
  materials: readonly string[]
  materialFilter: string
  keyword: string
  onMaterialChange: (value: string) => void
  onKeywordChange: (value: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Flex
      align="center"
      className="supplier-price-rules-filter"
      gap={8}
      justify="space-between"
      wrap="wrap"
    >
      {materials.length > 1 ? (
        <Segmented
          options={[
            {
              label: t('priceCompare.supplierPrice.rulesFilterAll'),
              value: ALL_MATERIAL_FILTER,
            },
            ...materials.map((material) => ({
              label: material,
              value: material,
            })),
          ]}
          size="small"
          value={materialFilter}
          onChange={(value) => onMaterialChange(String(value))}
        />
      ) : (
        <span />
      )}
      <Input
        allowClear
        aria-label={t('priceCompare.supplierPrice.rulesSearchPlaceholder')}
        placeholder={t('priceCompare.supplierPrice.rulesSearchPlaceholder')}
        prefix={<SearchOutlined />}
        size="small"
        style={{ width: 200 }}
        value={keyword}
        onChange={(event) => onKeywordChange(event.target.value)}
      />
    </Flex>
  )
}

function RuleEditorFooter({
  clearDisabled,
  saveDisabled,
  saving,
  onCancel,
  onClear,
  onSave,
}: {
  clearDisabled: boolean
  saveDisabled: boolean
  saving: boolean
  onCancel: () => void
  onClear: () => void
  onSave: () => void
}) {
  const { t } = useTranslation()
  return (
    <Flex align="center" gap={8} justify="flex-end">
      <Button onClick={onCancel}>{t('common.cancel')}</Button>
      <Popconfirm
        cancelText={t('common.cancel')}
        description={t('priceCompare.supplierPrice.clearRulesConfirmDesc')}
        disabled={clearDisabled}
        okButtonProps={{ danger: true }}
        okText={t('priceCompare.supplierPrice.clearRules')}
        title={t('priceCompare.supplierPrice.clearRulesConfirmTitle')}
        onConfirm={onClear}
      >
        <Button danger disabled={clearDisabled}>
          {t('priceCompare.supplierPrice.clearRules')}
        </Button>
      </Popconfirm>
      <Button
        disabled={saveDisabled}
        loading={saving}
        type="primary"
        onClick={onSave}
      >
        {t('priceCompare.supplierPrice.basePriceRuleSave')}
      </Button>
    </Flex>
  )
}

/** 规则表单浮层：操作栏落到 WorkspaceOverlay footer 槽位，支持材质/规格筛选与未保存离开保护。 */
function RuleEditorOverlay({
  open,
  title,
  supplierId,
  brandName,
  rows,
  initialRules,
  onClose,
  onSaved,
}: {
  open: boolean
  title: string
  supplierId: EntityId | undefined
  brandName: string
  rows: readonly SpecRow[]
  initialRules: SupplierBasePriceRules
  onClose: () => void
  onSaved: (rules: SupplierBasePriceRules) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  /** 编辑行 = 每个规格 × 每个定尺（含类别以消除跨品类同键 422 冲突）。 */
  const editorRows = useMemo<EditorRow[]>(() => buildEditorRows(rows), [rows])

  const [baseKey, setBaseKey] = useState<string | undefined>(() =>
    resolveInitialBaseKey(initialRules, editorRows),
  )
  const [deltas, setDeltas] = useState<Record<string, number | null>>(() =>
    initialDeltasOf(
      initialRules,
      editorRows,
      resolveInitialBaseKey(initialRules, editorRows),
    ),
  )
  const [materialFilter, setMaterialFilter] =
    useState<string>(ALL_MATERIAL_FILTER)
  const [keyword, setKeyword] = useState('')

  const showCategory = useMemo(() => {
    const categories = new Set(
      editorRows.map((row) => row.ref.category?.trim() ?? '').filter(Boolean),
    )
    return categories.size > 1
  }, [editorRows])

  const materials = useMemo(
    () => [...new Set(editorRows.map((row) => row.ref.material))],
    [editorRows],
  )

  const filteredRows = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return editorRows.filter((row) => {
      if (
        materialFilter !== ALL_MATERIAL_FILTER &&
        row.ref.material !== materialFilter
      ) {
        return false
      }
      if (!query) return true
      const haystack =
        `${row.ref.category ?? ''} ${row.ref.material} Φ${row.ref.spec} ${row.ref.spec} ${row.ref.length}`.toLowerCase()
      return haystack.includes(query)
    })
  }, [editorRows, keyword, materialFilter])

  const dirty = hasRuleChanges(initialRules, editorRows, baseKey, deltas)

  const saveMutation = useMutation({
    mutationFn: async (mode: 'save' | 'clear') => {
      if (!supplierId) throw new Error('missing supplier')
      if (mode === 'clear') {
        return saveSupplierBasePriceRules(
          { supplierId, brandName, base: null, items: [] },
          initialRules.version,
        )
      }
      const base = baseKey
        ? (editorRows.find((row) => row.key === baseKey)?.ref ?? null)
        : null
      if (baseKey && !base) throw new Error('base not found')
      const items: BasePriceRuleItem[] = []
      if (base) items.push({ ...base, delta: 0 })
      // 提交全量 editorRows 而非筛选视图，避免筛选状态下保存误清空其它材质规则；
      // 显式保留 delta === 0（同价规格组），仅 null/undefined 表示不联动基价。
      for (const row of editorRows) {
        if (row.key === baseKey) continue
        const delta = deltas[row.key]
        if (delta === undefined || delta === null) continue
        items.push({ ...row.ref, delta })
      }
      return saveSupplierBasePriceRules(
        { supplierId, brandName, base, items },
        initialRules.version,
      )
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({
        queryKey: basePriceRulesQueryKey(supplierId, brandName),
      })
      onSaved(saved)
      message.success(
        saved.base
          ? t('priceCompare.supplierPrice.rulesSaved')
          : t('priceCompare.supplierPrice.rulesCleared'),
      )
      onClose()
    },
    onError: (error) => {
      const reqError = readRequestError(error)
      const isConflict = reqError.status === 412 || reqError.code === 4120
      if (isConflict) {
        message.error(t('priceCompare.supplierPrice.rulesConflict'))
        // 412 表示版本已变：刷新后弹层会按新版本重挂载，用户可直接改完再存
        void queryClient.invalidateQueries({
          queryKey: basePriceRulesQueryKey(supplierId, brandName),
        })
        return
      }
      if (!reqError.handled) {
        const detail =
          error instanceof Error && error.message.trim()
            ? error.message.trim()
            : t('common.saveFailed')
        message.error(detail)
      }
    },
  })

  const handleRequestClose = () => {
    if (saveMutation.isPending) return
    if (!dirty) {
      onClose()
      return
    }
    modal.confirm({
      title: t('priceCompare.supplierPrice.rulesDiscardTitle'),
      content: t('priceCompare.supplierPrice.rulesDiscardContent'),
      okText: t('priceCompare.supplierPrice.rulesDiscardOk'),
      okButtonProps: { danger: true },
      cancelText: t('common.cancel'),
      onOk: onClose,
    })
  }

  const columns = buildRuleEditorColumns({
    showCategory,
    baseKey,
    deltas,
    onSelectBase: setBaseKey,
    onChangeDelta: (key, value) =>
      setDeltas((current) => ({ ...current, [key]: value })),
    t,
  })

  const clearDisabled =
    saveMutation.isPending ||
    (initialRules.base === null && initialRules.items.length === 0)

  return (
    <Modal
      centered
      destroyOnHidden
      footer={
        <RuleEditorFooter
          clearDisabled={clearDisabled}
          saveDisabled={!supplierId}
          saving={saveMutation.isPending}
          onCancel={handleRequestClose}
          onClear={() => {
            setBaseKey(undefined)
            setDeltas({})
            saveMutation.mutate('clear')
          }}
          onSave={() => saveMutation.mutate('save')}
        />
      }
      mask={{ blur: true }}
      onCancel={handleRequestClose}
      open={open}
      title={title}
      width={760}
      styles={{ body: { paddingTop: 8 } }}
    >
      <Flex vertical gap={12}>
        <Typography.Text type="secondary">
          {t('priceCompare.supplierPrice.basePriceRuleHint')}
        </Typography.Text>
        {editorRows.length > 0 ? (
          <RuleFilterBar
            keyword={keyword}
            materialFilter={materialFilter}
            materials={materials}
            onKeywordChange={setKeyword}
            onMaterialChange={setMaterialFilter}
          />
        ) : null}
        {editorRows.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={t('priceCompare.supplierPrice.empty')}
          />
        ) : (
          <Table<EditorRow>
            bordered
            columns={columns}
            dataSource={filteredRows}
            pagination={false}
            rowKey="key"
            scroll={{ y: 420 }}
            size="small"
          />
        )}
      </Flex>
    </Modal>
  )
}
