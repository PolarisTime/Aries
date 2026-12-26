import { CopyOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Divider,
  Empty,
  Flex,
  Modal,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
} from 'antd'
import { useTranslation } from 'react-i18next'
import {
  fetchOperationLogs,
  type OperationLogRecord,
} from '@/api/system/operation-logs'
import { message } from '@/utils/antd-app'
import { ModuleDetailFieldRows } from '@/views/modules/components/ModuleDetailFieldGrid'
import {
  categoryOf,
  failureSummary,
  formatDuration,
  isFailure,
} from './operation-log-view-model'

const pretty = (value: unknown): string => {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

type Props = {
  open: boolean
  record: OperationLogRecord | null
  onClose: () => void
  /** 同单据时间线点击其它记录时，直接把弹窗切到那一条（不必关掉再点行）。 */
  onSelectRecord: (record: OperationLogRecord) => void
}

/** 详情居中弹窗：概要 / 请求（含脱敏请求体）/ 失败原因 Alert / 同单据操作时间线。 */
export function OperationLogDetailModal({
  open,
  record,
  onClose,
  onSelectRecord,
}: Props) {
  const { t } = useTranslation()

  const relatedQuery = useQuery({
    queryKey: ['operation-logs', 'related', record?.businessNo ?? ''],
    queryFn: ({ signal }) =>
      fetchOperationLogs(
        { businessNo: record?.businessNo ?? '', page: 0, size: 10 },
        signal,
      ),
    enabled: open && Boolean(record?.businessNo),
    staleTime: 0,
  })

  const copy = async (text: string) => {
    const ok = await copyText(text)
    if (ok) message.success(t('modules.pages.operationLog.copied'))
    else message.error(t('modules.pages.operationLog.copyFailed'))
  }

  const failed = record ? isFailure(record) : false
  const category = record ? categoryOf(record) : 'BUSINESS'
  const failure = record ? failureSummary(record) : null
  const duration = formatDuration(record?.durationMs)

  const payload = record
    ? {
        logNo: record.logNo,
        operationTime: record.operationTime,
        operator: record.operatorName,
        loginName: record.loginName,
        moduleName: record.moduleName,
        actionType: record.actionType,
        businessNo: record.businessNo,
        resultStatus: record.resultStatus,
        statusCode: record.statusCode,
        durationMs: record.durationMs,
        clientIp: record.clientIp,
        requestMethod: record.requestMethod,
        requestPath: record.requestPath,
        errorCode: record.errorCode,
        errorMessage: record.errorMessage,
        requestBody: record.requestBody,
        traceId: record.traceId,
      }
    : {}

  const relatedRecords = relatedQuery.data?.content ?? []

  return (
    <Modal
      centered
      className="oplog-detail-modal"
      destroyOnHidden
      footer={
        record ? (
          <Flex align="center" justify="space-between" gap={8} wrap>
            <Space size={8}>
              <Button
                icon={<CopyOutlined />}
                onClick={() => void copy(record.logNo)}
              >
                {t('modules.pages.operationLog.copyLogNo')}
              </Button>
              <Button onClick={() => void copy(pretty(payload))}>
                {t('modules.pages.operationLog.copyJson')}
              </Button>
            </Space>
            <Button onClick={onClose}>{t('common.close')}</Button>
          </Flex>
        ) : null
      }
      mask={{ blur: true }}
      onCancel={onClose}
      open={open}
      rootClassName="oplog-detail-modal"
      styles={{
        body: {
          maxHeight: 'min(74dvh, 680px)',
          overflowY: 'auto',
        },
      }}
      title={t('modules.pages.operationLog.detailTitle')}
      width="min(760px, calc(100vw - 32px))"
    >
      {!record ? null : (
        <Flex vertical gap={12}>
          <Flex align="center" gap={8} wrap>
            <Tag variant="filled" color={failed ? 'error' : 'success'}>
              {failed
                ? t('modules.pages.operationLog.failed')
                : t('modules.pages.operationLog.success')}
            </Tag>
            <Typography.Text strong>{record.actionType}</Typography.Text>
            <Typography.Text type="secondary">
              {record.operatorName}
              {record.loginName ? ` · ${record.loginName}` : ''}
            </Typography.Text>
            <Tag variant="filled">
              {t(
                `modules.pages.operationLog.category${category === 'SESSION' ? 'Session' : category === 'SYSTEM' ? 'System' : 'Business'}`,
              )}
            </Tag>
            {duration ? (
              <Typography.Text type="secondary" className="tabular-nums">
                {duration}
              </Typography.Text>
            ) : null}
            {record.statusCode !== undefined ? (
              <Typography.Text type="secondary" className="tabular-nums">
                HTTP {record.statusCode}
              </Typography.Text>
            ) : null}
          </Flex>

          <ModuleDetailFieldRows
            compact
            rows={[
              {
                key: 'time',
                label: t('modules.pages.operationLog.operationTime'),
                value:
                  record.operationTime?.replace('T', ' ').slice(0, 19) || '—',
              },
              {
                key: 'module',
                label: t('modules.pages.operationLog.module'),
                value: record.moduleName,
              },
              {
                key: 'business',
                label: t('modules.pages.operationLog.businessNo'),
                value: record.businessNo || '—',
              },
              {
                key: 'logNo',
                label: t('modules.pages.operationLog.logNo'),
                value: record.logNo,
              },
              {
                key: 'ip',
                label: t('modules.pages.operationLog.clientIp'),
                value: record.clientIp || '—',
              },
              {
                key: 'method',
                label: t('modules.pages.operationLog.requestMethod'),
                value: record.requestMethod,
              },
              {
                key: 'path',
                label: t('modules.pages.operationLog.requestPath'),
                wide: true,
                value: record.requestPath,
              },
              {
                key: 'ua',
                label: t('modules.pages.operationLog.userAgent'),
                wide: true,
                value: record.userAgent || '—',
              },
              {
                key: 'trace',
                label: t('modules.pages.operationLog.traceId'),
                wide: true,
                value: record.traceId || '—',
              },
              {
                key: 'remark',
                label: t('modules.pages.operationLog.remark'),
                wide: true,
                value: record.remark || '—',
              },
            ]}
          />

          {failed ? (
            <Alert
              className="oplog-failure-alert"
              description={
                failure ?? t('modules.pages.operationLog.unknownError')
              }
              showIcon
              title={t('modules.pages.operationLog.failureReason')}
              type="error"
            />
          ) : null}

          <Divider plain styles={{ content: { margin: 0 } }}>
            {t('modules.pages.operationLog.sectionRequest')}
          </Divider>
          {record.requestBody === undefined ? (
            <Typography.Text type="secondary">
              {t('modules.pages.operationLog.noRequestBody')}
            </Typography.Text>
          ) : (
            <Flex vertical gap={4}>
              <pre className="oplog-json">{pretty(record.requestBody)}</pre>
              <Flex justify="flex-end">
                <Button
                  icon={<CopyOutlined />}
                  size="small"
                  onClick={() => void copy(pretty(record.requestBody))}
                >
                  {t('modules.pages.operationLog.copyRequestBody')}
                </Button>
              </Flex>
            </Flex>
          )}

          <Divider plain styles={{ content: { margin: 0 } }}>
            {t('modules.pages.operationLog.sectionRelated')}
          </Divider>
          {!record.businessNo ? (
            <Typography.Text type="secondary">
              {t('modules.pages.operationLog.relatedNoBusinessNo')}
            </Typography.Text>
          ) : relatedQuery.isPending ? (
            <Spin />
          ) : relatedRecords.length ? (
            <Timeline
              className="oplog-related-timeline"
              items={relatedRecords.map((item) => {
                const current = item.id === record.id
                const failedItem = isFailure(item)
                const time = item.operationTime?.replace('T', ' ').slice(0, 19)
                return {
                  key: String(item.id),
                  color: failedItem ? 'red' : 'green',
                  content: current ? (
                    <Flex
                      align="center"
                      className="oplog-timeline-current"
                      gap={8}
                      wrap
                    >
                      <Typography.Text
                        type="secondary"
                        className="tabular-nums"
                      >
                        {time}
                      </Typography.Text>
                      <Typography.Text strong>
                        {item.actionType}
                      </Typography.Text>
                      <Typography.Text type="secondary">
                        {item.operatorName}
                      </Typography.Text>
                      <Tag
                        variant="filled"
                        color={failedItem ? 'error' : 'success'}
                      >
                        {failedItem
                          ? t('modules.pages.operationLog.failed')
                          : t('modules.pages.operationLog.success')}
                      </Tag>
                    </Flex>
                  ) : (
                    <button
                      aria-label={t(
                        'modules.pages.operationLog.relatedSwitchA11y',
                        { time },
                      )}
                      className="oplog-timeline-link"
                      type="button"
                      onClick={() => onSelectRecord(item)}
                    >
                      <Typography.Text
                        type="secondary"
                        className="tabular-nums"
                        style={{ flex: 'none' }}
                      >
                        {time}
                      </Typography.Text>
                      <Typography.Text style={{ flex: 'none' }}>
                        {item.actionType}
                      </Typography.Text>
                      <Typography.Text
                        ellipsis
                        type="secondary"
                        style={{ flex: '1 1 auto', minWidth: 0 }}
                      >
                        {item.operatorName}
                      </Typography.Text>
                      <Tag
                        variant="filled"
                        color={failedItem ? 'error' : 'success'}
                        style={{ marginInlineEnd: 0, flex: 'none' }}
                      >
                        {failedItem
                          ? t('modules.pages.operationLog.failed')
                          : t('modules.pages.operationLog.success')}
                      </Tag>
                    </button>
                  ),
                }
              })}
            />
          ) : (
            <Empty description={t('modules.pages.operationLog.relatedEmpty')} />
          )}
        </Flex>
      )}
    </Modal>
  )
}
