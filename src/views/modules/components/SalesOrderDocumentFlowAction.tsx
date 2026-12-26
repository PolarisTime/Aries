import { ApartmentOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Listy,
  Modal,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import { useMemo, useState } from 'react'
import '@/styles/sales-doc-flow.css'
import { useTranslation } from 'react-i18next'
import { getSalesOrderDocumentFlow } from '@/api/sales/sales-order-document-flow'
import {
  documentFlowLinkTypeLabel,
  documentFlowTypeLabel,
  formatDocumentFlowAmount,
  formatDocumentFlowWeight,
} from '@/components/document-flow/document-flow-meta'
import { EmptyState } from '@/components/EmptyState'
import { getPageDefinition, getPageRoutePath } from '@/config/page-registry'
import { getStatusText } from '@/constants/document-status'
import { QUERY_KEYS } from '@/constants/query-keys'
import { useTabOpen } from '@/layouts/tabs/use-tab-open'
import type {
  SalesOrderDocumentFlow,
  SalesOrderDocumentFlowLink,
  SalesOrderDocumentFlowNode,
} from '@/shared/schemas/sales-order-document-flow'
import type { ModuleRecord } from '@/types/module-page'
import { message } from '@/utils/antd-app'

interface Props {
  selectedRows: ModuleRecord[]
}

interface NodeGroup {
  type: string
  nodes: SalesOrderDocumentFlowNode[]
}

function groupNodesByType(nodes: SalesOrderDocumentFlowNode[]): NodeGroup[] {
  const groups = new Map<string, SalesOrderDocumentFlowNode[]>()
  for (const node of nodes) {
    const existing = groups.get(node.type)
    if (existing) {
      existing.push(node)
    } else {
      groups.set(node.type, [node])
    }
  }
  return Array.from(groups, ([type, groupedNodes]) => ({
    type,
    nodes: groupedNodes,
  }))
}

/** 关系端点标签：优先使用节点单据号，节点缺失时回退到原始 id。 */
function resolveLinkNodeLabel(
  nodeId: string | undefined,
  nodeById: Map<string, SalesOrderDocumentFlowNode>,
): string {
  if (!nodeId) {
    return '--'
  }
  const key = String(nodeId)
  return nodeById.get(key)?.no || key
}

/** 弹窗内容: 负责加载态、错误态、空态与分组/关系两段列表的组装。 */
function DocumentFlowModalBody({
  data,
  error,
  isError,
  isFetching,
  isPending,
  onOpenNode,
  onRetry,
}: {
  data: SalesOrderDocumentFlow | undefined
  error: unknown
  isError: boolean
  isFetching: boolean
  isPending: boolean
  onOpenNode: (node: SalesOrderDocumentFlowNode) => void
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const nodes = data?.nodes ?? []
  const links = data?.links ?? []
  // 依赖 data 而不是 nodes/links: 后两者每次渲染都是新数组, 会让 memo 形同虚设
  // (react-doctor exhaustive-deps: "nodes is rebuilt every render")。
  const nodeGroups = useMemo(() => groupNodesByType(data?.nodes ?? []), [data])
  const nodeById = useMemo(
    () =>
      new Map(
        (data?.nodes ?? []).map((node) => [String(node.id), node] as const),
      ),
    [data],
  )
  const hasContent = nodes.length > 0 || links.length > 0
  return (
    <Spin spinning={isPending || isFetching}>
      {isError ? (
        <Alert
          action={
            <Button size="small" onClick={onRetry}>
              {t('errorBoundary.retry')}
            </Button>
          }
          title={
            error instanceof Error
              ? error.message
              : t('modules.pages.salesOrder.documentFlow.loadFailed')
          }
          showIcon
          type="error"
        />
      ) : null}
      {!isPending && !isError && nodes.length === 0 ? (
        <EmptyState
          type="no-data"
          title={t('modules.pages.salesOrder.documentFlow.empty')}
        />
      ) : null}
      {nodeGroups.map((group) => (
        <DocumentFlowNodeGroup
          key={group.type}
          group={group}
          onOpenNode={onOpenNode}
        />
      ))}
      {!isPending && hasContent ? (
        <div>
          <Typography.Title level={5}>
            {t('modules.pages.salesOrder.documentFlow.relationsTitle')}
          </Typography.Title>
          <DocumentFlowRelations links={links} nodeById={nodeById} />
        </div>
      ) : null}
    </Spin>
  )
}

/** 单据分组列表: 一组单据(同类型)的明细行。 */
function DocumentFlowNodeGroup({
  group,
  onOpenNode,
}: {
  group: NodeGroup
  onOpenNode: (node: SalesOrderDocumentFlowNode) => void
}) {
  const { t } = useTranslation()
  if (group.nodes.length === 0) {
    return (
      <div>
        <Typography.Title level={5}>
          {documentFlowTypeLabel(t, group.type)}
        </Typography.Title>
        <Typography.Text type="secondary">
          {t('modules.pages.salesOrder.documentFlow.emptySection')}
        </Typography.Text>
      </div>
    )
  }
  return (
    <div>
      <Typography.Title level={5}>
        {documentFlowTypeLabel(t, group.type)}
      </Typography.Title>
      {/* List 已废弃, 按官方说明迁到 Listy: dataSource→items、renderItem→itemRender,
          预设的 List.Item.Meta 用普通标记在 itemRender 内重组。 */}
      <Listy<SalesOrderDocumentFlowNode>
        classNames={{ root: 'sales-doc-flow-list' }}
        items={group.nodes}
        rowKey="id"
        itemRender={(node) => {
          const weightText = formatDocumentFlowWeight(node.weight)
          const amountText = formatDocumentFlowAmount(node.amount)
          const canNavigate = Boolean(getPageDefinition(node.type))
          const label = node.no || String(node.id)
          return (
            <div className="sales-doc-flow-row">
              <div className="sales-doc-flow-row-meta">
                <div className="sales-doc-flow-row-title">
                  {canNavigate ? (
                    <Button
                      type="link"
                      size="small"
                      style={{ paddingInline: 0, height: 'auto' }}
                      onClick={() => onOpenNode(node)}
                    >
                      {label}
                    </Button>
                  ) : (
                    label
                  )}
                </div>
                <div className="sales-doc-flow-row-desc">{node.date || ''}</div>
              </div>
              {/* 状态值是 code：展示转中文 */}
              {node.status ? <Tag>{getStatusText(node.status, t)}</Tag> : null}
              {weightText ? (
                <Typography.Text className="tabular-nums" type="secondary">
                  {t('documentFlow.weight')}: {weightText}
                </Typography.Text>
              ) : null}
              {amountText ? (
                <Typography.Text className="tabular-nums" type="secondary">
                  {t('documentFlow.amount')}: {amountText}
                </Typography.Text>
              ) : null}
            </div>
          )
        }}
      />
    </div>
  )
}

/** 单据关系列表: 关系行没有自有 id, 用两端 + 关系类型组合成稳定 key。 */
function DocumentFlowRelations({
  links,
  nodeById,
}: {
  links: SalesOrderDocumentFlowLink[]
  nodeById: Map<string, SalesOrderDocumentFlowNode>
}) {
  const { t } = useTranslation()
  if (links.length === 0) {
    return (
      <Typography.Text type="secondary">
        {t('modules.pages.salesOrder.documentFlow.relationsEmpty')}
      </Typography.Text>
    )
  }
  return (
    <Listy<SalesOrderDocumentFlowLink>
      classNames={{ root: 'sales-doc-flow-list' }}
      items={links}
      rowKey={(link) =>
        `${link.fromId ?? ''}-${link.toId ?? ''}-${link.linkType ?? ''}`
      }
      styles={{ item: { paddingBlock: 'var(--space-xs)' } }}
      itemRender={(link) => {
        const fromLabel = resolveLinkNodeLabel(link.fromId, nodeById)
        const toLabel = resolveLinkNodeLabel(link.toId, nodeById)
        return (
          <Space size="small" wrap>
            {link.fromType ? (
              <Tag>{documentFlowTypeLabel(t, link.fromType)}</Tag>
            ) : null}
            <Typography.Text>{fromLabel}</Typography.Text>
            <span className="aries-sr-only">
              {t('modules.pages.salesOrder.documentFlow.relationArrow')}
            </span>
            <ArrowRightOutlined aria-hidden="true" />
            {link.toType ? (
              <Tag>{documentFlowTypeLabel(t, link.toType)}</Tag>
            ) : null}
            <Typography.Text>{toLabel}</Typography.Text>
            {link.linkType ? (
              <Tag color="blue">
                {documentFlowLinkTypeLabel(t, link.linkType)}
              </Tag>
            ) : null}
          </Space>
        )
      }}
    />
  )
}

export function SalesOrderDocumentFlowAction({ selectedRows }: Props) {
  const { t } = useTranslation()
  const openTab = useTabOpen()
  const [open, setOpen] = useState(false)
  const target = selectedRows.length === 1 ? selectedRows[0] : null
  const targetId = target ? String(target.id ?? '') : ''

  const { data, error, isError, isFetching, isPending, refetch } = useQuery({
    queryKey: QUERY_KEYS.salesOrderDocumentFlow(targetId),
    queryFn: ({ signal }) => getSalesOrderDocumentFlow(targetId, signal),
    enabled: open && Boolean(targetId),
    staleTime: 0,
  })

  const documentNo = String(target?.orderNo ?? '')
  const canOpen = selectedRows.length === 1

  /*
   * 无勾选时不渲染（放在所有 hook 之后, 保持 hook 调用顺序稳定）。
   * 单据流只对"某一张单"有意义: 常驻一个灰按钮既占位置, 又要用户点了才知道要先选行。
   * 勾选多行时仍保留按钮但置灰说明"只能选一条", 避免选择过程中按钮忽隐忽现。
   */
  if (selectedRows.length === 0) return null
  const disabledReason = canOpen
    ? undefined
    : t('modules.pages.salesOrder.documentFlow.selectSingle')

  const handleOpen = () => {
    if (!targetId) {
      return
    }
    setOpen(true)
  }

  const handleOpenNode = (node: SalesOrderDocumentFlowNode) => {
    const targetPage = getPageDefinition(node.type)
    if (!targetPage) {
      message.warning(t('layouts.routePage.businessPageNotFound'))
      return
    }
    const query = new URLSearchParams({ docNo: node.no ?? '', openDetail: '1' })
    if (node.id) {
      query.set('trackId', String(node.id))
    }
    openTab({
      pathname: `/${getPageRoutePath(targetPage)}`,
      search: query.toString(),
      forceSearch: true,
    })
    setOpen(false)
  }

  return (
    <>
      <Tooltip title={disabledReason}>
        <Button
          aria-disabled={!canOpen}
          icon={<ApartmentOutlined />}
          onClick={handleOpen}
          style={canOpen ? undefined : { opacity: 0.5, cursor: 'not-allowed' }}
        >
          {t('modules.pages.salesOrder.documentFlow.action')}
        </Button>
      </Tooltip>
      <Modal
        open={open}
        centered
        destroyOnHidden
        footer={null}
        width={680}
        mask={{ closable: true, blur: true }}
        title={t('modules.pages.salesOrder.documentFlow.title', {
          no: documentNo || '--',
        })}
        styles={{
          body: {
            maxHeight: 'min(74dvh, 720px)',
            overflowY: 'auto',
          },
        }}
        onCancel={() => setOpen(false)}
      >
        <DocumentFlowModalBody
          data={data}
          error={error}
          isError={isError}
          isFetching={isFetching}
          isPending={isPending}
          onOpenNode={handleOpenNode}
          onRetry={() => void refetch()}
        />
      </Modal>
    </>
  )
}
