import { ImportOutlined } from '@ant-design/icons'
import { useQueries, useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Typography,
} from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listBusinessModule } from '@/api/business/business-listing'
import {
  createPurchaseReturnFromSource,
  getPurchaseReturnCandidates,
} from '@/api/purchase/purchase-returns'
import { buildPurchaseReturnSaveRequestFromCandidates } from '@/config/business-pages/operations/purchase-return-rules'
import { QUERY_KEYS } from '@/constants/query-keys'
import { DOCUMENT_STATUS } from '@/constants/status-constants'
import { message } from '@/utils/antd-app'
import { DATE_PICKER_FORMATS } from '@/utils/formatters'
import { asString } from '@/utils/type-narrowing'
import { PurchaseReturnSourceImportActionTable } from './PurchaseReturnSourceImportActionTable'
import {
  buildDefaultPurchaseReturnSelection,
  buildSelectedRows,
  hasInvalidSelectionRows,
  isSelectionDraftForSource,
  type PurchaseReturnSelectionDraft,
  type PurchaseReturnSelectionState,
  withRowOverride,
} from './purchase-return-source-import-utils'

interface Props {
  refreshModuleQueries: () => Promise<void>
  /**
   * 采购入库「下推采购退货」入口：传入该入库单 ID 后按钮文案变为「下推采购退货」，
   * 打开弹窗即预选这张入库单（仍可在弹窗里改选）。
   */
  pushDownInboundId?: string
}

/** 可退来源的两种入库状态：已审核、入库完成。 */
const POSTED_INBOUND_STATUSES = [
  DOCUMENT_STATUS.AUDITED,
  DOCUMENT_STATUS.INBOUND_COMPLETED,
] as const

const INBOUND_SEARCH_PAGE_SIZE = 30
const INBOUND_SEARCH_DEBOUNCE_MS = 300

/**
 * 采购退货来源导入弹窗：从一张已审核/已完成的采购入库单生成退货单。
 *
 * <p>两个入口复用同一个弹窗：采购退货列表工具栏的「从采购入库创建退货」，
 * 以及采购入库列表勾选单条后「下推采购退货」（预选该入库单）。</p>
 *
 * <p>可退口径（入库件数 − 已退件数 − 销售占货）全由后端算好；本组件只负责
 * 勾选、件数/磅重/单价录入与提交，吨位与金额由 `purchase-return-rules` 口径函数产出。</p>
 */
export function PurchaseReturnSourceImportAction({
  refreshModuleQueries,
  pushDownInboundId,
}: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [inboundId, setInboundId] = useState('')
  const [inboundKeyword, setInboundKeyword] = useState('')
  const [debouncedInboundKeyword, setDebouncedInboundKeyword] = useState('')
  // 惰性初始化：dayjs() 每次渲染都新建会被丢弃
  const [returnDate, setReturnDate] = useState<Dayjs>(() => dayjs())
  const [reason, setReason] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedInboundKeyword(inboundKeyword),
      INBOUND_SEARCH_DEBOUNCE_MS,
    )
    return () => window.clearTimeout(timer)
  }, [inboundKeyword])

  /*
   * 两种单据状态各取一页再合并：`purchaseInboundPostedList` 的缓存键按 status 区分，
   * 一次空 status 查询会把草稿单也带进来，靠前端过滤既不准也浪费配额。
   */
  const inboundQueries = useQueries({
    queries: POSTED_INBOUND_STATUSES.map((status) => ({
      queryKey: QUERY_KEYS.purchaseInboundPostedList(
        0,
        INBOUND_SEARCH_PAGE_SIZE,
        debouncedInboundKeyword,
        status,
      ),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        listBusinessModule(
          'purchase-inbound',
          debouncedInboundKeyword
            ? { status, keyword: debouncedInboundKeyword }
            : { status },
          { currentPage: 0, pageSize: INBOUND_SEARCH_PAGE_SIZE },
          { signal },
        ),
      enabled: open,
      staleTime: 30_000,
    })),
  })
  const inboundLoading = inboundQueries.some(
    (query) => query.isPending || query.isFetching,
  )
  const inboundFailed = inboundQueries.some((query) => query.isError)

  const candidatesQuery = useQuery({
    queryKey: QUERY_KEYS.purchaseReturnCandidates(inboundId),
    queryFn: ({ signal }) => getPurchaseReturnCandidates(inboundId, signal),
    enabled: open && Boolean(inboundId),
    staleTime: 0,
  })

  const candidates = candidatesQuery.data
  const returnableItems = useMemo(
    () =>
      (candidates?.items ?? []).filter((item) => item.returnableQuantity > 0),
    [candidates],
  )

  const [draft, setDraft] = useState<PurchaseReturnSelectionDraft | null>(null)

  const defaultSelection = useMemo(
    () => buildDefaultPurchaseReturnSelection(returnableItems),
    [returnableItems],
  )
  const state: PurchaseReturnSelectionState = isSelectionDraftForSource(
    draft,
    candidates,
  )
    ? draft
    : defaultSelection

  const patchDraft = (patch: Partial<PurchaseReturnSelectionState>) => {
    setDraft({ source: candidates, ...state, ...patch })
  }

  const hasInvalidRows = hasInvalidSelectionRows(returnableItems, state)

  const inboundOptions = useMemo(() => {
    const seen = new Set<string>()
    const options = inboundQueries
      .flatMap((query) => query.data?.data?.rows ?? [])
      .flatMap((record) => {
        const id = asString(record.id)
        if (!id || seen.has(id)) return []
        seen.add(id)
        const parts = [record.inboundNo, record.supplierName]
          .map((value) => String(value ?? '').trim())
          .filter(Boolean)
        return [{ value: id, label: parts.join(' · ') || id }]
      })
    /*
     * 兜底：从历史入库单「下推采购退货」时，该单可能不在首屏 30 条（也不在已审核/完成
     * 两页里），下拉只能拿到 id —— 用户会看到一串 19 位雪花 ID。用候选响应里的
     * `purchaseInboundNo` 补一个选项，保证回显的是入库单号。
     */
    const fallbackId = asString(candidates?.purchaseInboundId).trim()
    const fallbackNo = asString(candidates?.purchaseInboundNo).trim()
    if (fallbackId && !seen.has(fallbackId)) {
      options.push({ value: fallbackId, label: fallbackNo || fallbackId })
    }
    return options
  }, [inboundQueries, candidates])

  const resetState = () => {
    setInboundId('')
    setInboundKeyword('')
    setDebouncedInboundKeyword('')
    setReturnDate(dayjs())
    setReason('')
    setDraft(null)
    setCreating(false)
  }

  const handleOpen = () => {
    // 「下推采购退货」入口：打开即预选来源入库单。
    setInboundId(pushDownInboundId ?? '')
    setOpen(true)
  }

  const handleClose = () => {
    setOpen(false)
    resetState()
  }

  const handleConfirm = async () => {
    if (!candidates) return
    const selections = buildSelectedRows(returnableItems, state)
    if (!selections.length) {
      message.warning(
        t('modules.pages.purchaseReturn.sourceImport.quantityRequired'),
      )
      return
    }

    setCreating(true)
    try {
      const payload = buildPurchaseReturnSaveRequestFromCandidates(candidates, {
        returnDate: returnDate.format('YYYY-MM-DD'),
        selections,
        reason,
      })
      await createPurchaseReturnFromSource(payload)
      await refreshModuleQueries()
      message.success(
        t('modules.pages.purchaseReturn.sourceImport.createSuccess'),
      )
      handleClose()
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : t('modules.pages.purchaseReturn.sourceImport.createFailed'),
      )
      setCreating(false)
    }
  }

  return (
    <>
      <Button icon={<ImportOutlined />} onClick={handleOpen}>
        {t(
          pushDownInboundId
            ? 'modules.pages.purchaseReturn.sourceImport.pushDownAction'
            : 'modules.pages.purchaseReturn.sourceImport.action',
        )}
      </Button>
      <Modal
        centered
        open={open}
        title={t('modules.pages.purchaseReturn.sourceImport.title')}
        width="min(1080px, calc(100vw - 32px))"
        styles={{ body: { maxHeight: 'min(72dvh, 640px)', overflowY: 'auto' } }}
        onCancel={handleClose}
        onOk={() => {
          void handleConfirm()
        }}
        okText={t('modules.pages.purchaseReturn.sourceImport.confirm')}
        confirmLoading={creating}
        okButtonProps={{
          disabled:
            !inboundId || returnableItems.length === 0 || hasInvalidRows,
        }}
        destroyOnHidden
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Space wrap size="small">
            <Select
              showSearch={{
                filterOption: false,
                onSearch: setInboundKeyword,
              }}
              style={{ width: 380 }}
              aria-label={t(
                'modules.pages.purchaseReturn.sourceImport.inboundPlaceholder',
              )}
              placeholder={t(
                'modules.pages.purchaseReturn.sourceImport.inboundPlaceholder',
              )}
              value={inboundId || undefined}
              loading={inboundLoading}
              options={inboundOptions}
              notFoundContent={
                inboundLoading ? (
                  <Spin size="small" />
                ) : (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={t(
                      'modules.pages.purchaseReturn.sourceImport.noInbound',
                    )}
                  />
                )
              }
              onChange={(value) => {
                setInboundId(String(value))
                setInboundKeyword('')
              }}
            />
            <DatePicker
              aria-label={t(
                'modules.pages.purchaseReturn.sourceImport.returnDateLabel',
              )}
              format={DATE_PICKER_FORMATS}
              value={returnDate}
              onChange={(value) => setReturnDate(value ?? dayjs())}
            />
            <Input
              style={{ width: 260 }}
              aria-label={t('modules.pages.purchaseReturn.colReason')}
              placeholder={t('modules.pages.purchaseReturn.colReason')}
              value={reason}
              maxLength={200}
              onChange={(event) => setReason(event.target.value)}
            />
          </Space>
          {inboundFailed ? (
            <Alert
              type="error"
              showIcon
              title={t(
                'modules.pages.purchaseReturn.sourceImport.loadInboundFailed',
              )}
            />
          ) : null}
          {candidatesQuery.isError ? (
            <Alert
              type="error"
              showIcon
              title={t(
                'modules.pages.purchaseReturn.sourceImport.loadCandidatesFailed',
              )}
            />
          ) : null}
          {candidates && returnableItems.length === 0 ? (
            <Empty
              description={t(
                'modules.pages.purchaseReturn.sourceImport.noReturnableItems',
              )}
            />
          ) : null}
          {returnableItems.length > 0 ? (
            <>
              <Typography.Text type="secondary">
                {[candidates?.purchaseInboundNo, candidates?.purchaseOrderNo]
                  .map((value) => String(value ?? '').trim())
                  .filter(Boolean)
                  .join(' · ')}
              </Typography.Text>
              <PurchaseReturnSourceImportActionTable
                items={returnableItems}
                state={state}
                onSelectedIdsChange={(ids) => patchDraft({ selectedIds: ids })}
                onQuantityChange={(itemId, quantity) =>
                  patchDraft({
                    quantityById: {
                      ...state.quantityById,
                      [itemId]: quantity ?? 0,
                    },
                  })
                }
                onWeightTonChange={(itemId, weightTon) =>
                  patchDraft({
                    weightTonById: withRowOverride(
                      state.weightTonById,
                      itemId,
                      weightTon,
                    ),
                  })
                }
                onUnitPriceChange={(itemId, unitPrice) =>
                  patchDraft({
                    unitPriceById: withRowOverride(
                      state.unitPriceById,
                      itemId,
                      unitPrice,
                    ),
                  })
                }
              />
            </>
          ) : null}
        </Space>
      </Modal>
    </>
  )
}
