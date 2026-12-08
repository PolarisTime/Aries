import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import type { MenuProps } from 'antd'
import {
  Button,
  Descriptions,
  Dropdown,
  Empty,
  Input,
  Segmented,
  Select,
  Spin,
  Tooltip,
  Typography,
  Upload,
} from 'antd'
import type { RcFile } from 'antd/es/upload/interface'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildPrintTemplateTargetOptions } from '@/config/print-template-targets'
import type { PrintTemplateRecord } from '@/shared/schemas'
import { formatDateTime } from '@/utils/formatters'
import { pickDefaultPrintTemplate } from '@/utils/print-template'
import { getPrintTemplateBillTypeLabel } from '@/views/system/print-template-view-utils'

interface Props {
  selectedBillType: string
  activeTemplateId?: string
  templates: PrintTemplateRecord[]
  loading: boolean
  refreshing: boolean
  uploadPending: boolean
  onBillTypeChange: (value: string) => void
  onRefresh: () => void
  onCreate: () => void
  onPreview: (record: PrintTemplateRecord) => void
  onEdit: (record: PrintTemplateRecord) => void
  onCopy: (record: PrintTemplateRecord) => void
  onUploadJson: (record: PrintTemplateRecord, file: File) => void
  onDelete: (record: PrintTemplateRecord) => void
  onActiveChange: (id: string) => void
}

type DetailTab = 'basic' | 'source'

/** 下拉菜单项类型（与 antd `Dropdown` 的 `menu.items` 同一口径）。 */
type MenuItem = Required<MenuProps>['items'][number]

function templateTypeLabel(record: PrintTemplateRecord) {
  return record.templateType === 'PDF_FORM' ? 'PDF_FORM' : 'COORD'
}

function settlementCompanyLabel(
  record: PrintTemplateRecord,
  unassignedLabel: string,
) {
  return record.settlementCompanyName?.trim() || unassignedLabel
}

function canEditRecord(record: PrintTemplateRecord) {
  return record.syncMode !== 'FILE'
}

/** 状态小圆点：读屏有人工名，鼠标悬停给完整状态文案。 */
function PrintTemplateStatusDot({
  record,
  activeLabel,
  disabledLabel,
}: {
  record: PrintTemplateRecord
  activeLabel: string
  disabledLabel: string
}) {
  const enabled = record.status !== 'DISABLED'
  const label = enabled ? activeLabel : disabledLabel
  return (
    <Tooltip title={label}>
      <span
        aria-label={label}
        className={`print-template-status-dot ${
          enabled ? 'is-active' : 'is-disabled'
        }`}
        role="img"
      />
    </Tooltip>
  )
}

/** 上传 JSON 入口（仅 PDF_FORM + 手动维护；文件托管模板给出禁用原因）。 */
function PrintTemplateUploadJson({
  record,
  uploadPending,
  label,
  disabledHint,
  onUploadJson,
  asMenuItem,
}: {
  record: PrintTemplateRecord
  uploadPending: boolean
  label: string
  disabledHint: string
  onUploadJson: (record: PrintTemplateRecord, file: File) => void
  asMenuItem?: boolean
}) {
  const enabled =
    record.templateType === 'PDF_FORM' && record.syncMode !== 'FILE'
  const disabledHintVisible =
    record.templateType === 'PDF_FORM' && record.syncMode === 'FILE'

  if (!enabled) {
    if (!disabledHintVisible) return null
    return asMenuItem ? (
      <Tooltip title={disabledHint}>
        <span className="print-template-menu-item">
          <UploadOutlined /> {label}
        </span>
      </Tooltip>
    ) : (
      <Tooltip title={disabledHint}>
        <Button disabled icon={<UploadOutlined />}>
          {label}
        </Button>
      </Tooltip>
    )
  }

  return (
    <Upload
      accept=".json,application/json"
      beforeUpload={(file: RcFile) => {
        if (uploadPending) return false
        onUploadJson(record, file)
        return false
      }}
      showUploadList={false}
    >
      {asMenuItem ? (
        <span className="print-template-menu-item">
          <UploadOutlined /> {label}
        </span>
      ) : (
        <Button icon={<UploadOutlined />} loading={uploadPending}>
          {label}
        </Button>
      )}
    </Upload>
  )
}

/** 行尾 / 详情区共用的「更多」菜单（复制 + 上传 JSON + 删除）。 */
function PrintTemplateMoreMenu({
  record,
  uploadPending,
  labels,
  onCopy,
  onDelete,
  onUploadJson,
}: {
  record: PrintTemplateRecord
  uploadPending: boolean
  labels: {
    copy: string
    delete: string
    more: string
    uploadJson: string
    uploadJsonHint: string
  }
  onCopy: (record: PrintTemplateRecord) => void
  onDelete: (record: PrintTemplateRecord) => void
  onUploadJson: (record: PrintTemplateRecord, file: File) => void
}) {
  /*
   * 「上传 JSON」只对 PDF_FORM 有意义：非 PDF_FORM 模板连菜单项都不进数组，
   * 否则 antd 会渲染出一条空行（menu item 的 label 无条件渲染）。
   */
  const uploadItem: MenuItem =
    record.templateType === 'PDF_FORM'
      ? {
          key: 'upload',
          label: (
            <PrintTemplateUploadJson
              asMenuItem
              disabledHint={labels.uploadJsonHint}
              label={labels.uploadJson}
              record={record}
              uploadPending={uploadPending}
              onUploadJson={onUploadJson}
            />
          ),
        }
      : null

  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          {
            key: 'copy',
            icon: <CopyOutlined />,
            label: labels.copy,
            onClick: () => onCopy(record),
          },
          uploadItem,
          {
            key: 'delete',
            danger: true,
            icon: <DeleteOutlined />,
            label: labels.delete,
            onClick: () => onDelete(record),
          },
        ].filter(Boolean),
      }}
    >
      <Button
        aria-label={labels.more}
        icon={<MoreOutlined />}
        size="small"
        type="text"
        onClick={(event) => event.stopPropagation()}
      />
    </Dropdown>
  )
}

/**
 * 打印模板工作台：**顶部统一工具栏 + 左列表 + 右详情**，整块收在单张白底圆角面板里。
 *
 * <p>改造要点：筛选控件不再被劈在右上（单据类型）和左上（搜索框）两处；左侧列表项从
 * 「4 个彩色 Tag + 3 个图标」瘦成「名称 + 状态圆点 / 编码 · 引擎 · 同步方式」两行；
 * 右侧详情不再被 520px 高的 `<pre>` 撑满，改为 Segmented 切换「基础配置 / 模板源码」。</p>
 */
export function PrintTemplateTableCard({
  selectedBillType,
  activeTemplateId,
  templates,
  loading,
  refreshing,
  uploadPending,
  onBillTypeChange,
  onRefresh,
  onCreate,
  onPreview,
  onEdit,
  onCopy,
  onUploadJson,
  onDelete,
  onActiveChange,
}: Props) {
  const { t } = useTranslation()
  const [keyword, setKeyword] = useState('')
  const [detailTab, setDetailTab] = useState<DetailTab>('basic')
  const activeTemplate =
    templates.find((template) => template.id === activeTemplateId) ??
    pickDefaultPrintTemplate(templates) ??
    null
  const filteredTemplates = (() => {
    const normalizedKeyword = keyword.trim().toLowerCase()
    if (!normalizedKeyword) return templates
    return templates.filter((template) =>
      [
        template.templateName,
        template.templateCode,
        template.templateType,
        template.engine,
        template.sourceRef,
        template.settlementCompanyName,
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(normalizedKeyword),
        ),
    )
  })()

  const menuLabels = {
    copy: t('system.printTemplate.copy'),
    delete: t('common.delete'),
    more: t('common.more'),
    uploadJson: t('system.printTemplate.uploadJson'),
    uploadJsonHint: t('system.printTemplate.uploadJsonHint'),
  }
  const syncLabel = (record: PrintTemplateRecord) =>
    record.syncMode === 'FILE'
      ? t('system.printTemplate.syncModeFile')
      : t('system.printTemplate.syncModeManual')

  return (
    <div className="surface-panel print-template-workbench">
      <div className="surface-toolbar print-template-toolbar">
        <div className="surface-toolbar__main">
          <Select
            aria-label={t('system.printTemplate.billType')}
            className="print-template-bill-type"
            options={buildPrintTemplateTargetOptions(t)}
            value={selectedBillType}
            onChange={onBillTypeChange}
          />
          <Input
            allowClear
            aria-label={t('system.printTemplate.searchPlaceholder')}
            className="print-template-search"
            id="print-template-search"
            name="print-template-search"
            placeholder={t('system.printTemplate.searchPlaceholder')}
            prefix={<SearchOutlined />}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>
        <div className="surface-toolbar__actions">
          <Button
            icon={<ReloadOutlined />}
            loading={refreshing}
            onClick={onRefresh}
          >
            {t('common.refresh')}
          </Button>
          <Button icon={<PlusOutlined />} type="primary" onClick={onCreate}>
            {t('system.printTemplate.newTemplate')}
          </Button>
        </div>
      </div>

      <div className="surface-panel__body print-template-workbench__body">
        <aside className="print-template-list-pane">
          <Spin spinning={loading}>
            <div className="print-template-list">
              {filteredTemplates.length > 0 ? (
                filteredTemplates.map((record) => {
                  const active = activeTemplate?.id === record.id
                  const meta = [
                    record.templateCode,
                    record.engine,
                    syncLabel(record),
                  ].filter(Boolean)
                  return (
                    <div
                      key={record.id}
                      className={`print-template-list-item ${
                        active ? 'is-active' : ''
                      }`}
                    >
                      <button
                        aria-pressed={active}
                        className="print-template-list-main"
                        type="button"
                        onClick={() => onActiveChange(record.id)}
                      >
                        <span className="print-template-list-title-row">
                          <Typography.Text
                            className="print-template-list-name"
                            strong
                          >
                            {record.templateName}
                          </Typography.Text>
                          <PrintTemplateStatusDot
                            activeLabel={t('system.printTemplate.statusActive')}
                            disabledLabel={t(
                              'system.printTemplate.statusDisabled',
                            )}
                            record={record}
                          />
                        </span>
                        <span className="print-template-list-meta">
                          {meta.join(' · ') || t('common.noData')}
                        </span>
                      </button>
                      <div className="print-template-list-actions">
                        <PrintTemplateMoreMenu
                          labels={menuLabels}
                          record={record}
                          uploadPending={uploadPending}
                          onCopy={onCopy}
                          onDelete={onDelete}
                          onUploadJson={onUploadJson}
                        />
                      </div>
                    </div>
                  )
                })
              ) : (
                <Empty description={t('system.printTemplate.emptyList')} />
              )}
            </div>
          </Spin>
        </aside>

        <section className="print-template-detail-pane">
          {activeTemplate ? (
            <>
              <header className="print-template-detail-header">
                <div className="print-template-detail-heading">
                  <Typography.Text className="print-template-detail-title">
                    {activeTemplate.templateName}
                  </Typography.Text>
                  <PrintTemplateStatusDot
                    activeLabel={t('system.printTemplate.statusActive')}
                    disabledLabel={t('system.printTemplate.statusDisabled')}
                    record={activeTemplate}
                  />
                  <Typography.Text
                    className="print-template-detail-code"
                    type="secondary"
                  >
                    {activeTemplate.templateCode || '—'}
                  </Typography.Text>
                </div>
                <div className="print-template-detail-actions">
                  <Button
                    icon={<EyeOutlined />}
                    size="small"
                    onClick={() => onPreview(activeTemplate)}
                  >
                    {t('system.printTemplate.preview')}
                  </Button>
                  <Button
                    disabled={!canEditRecord(activeTemplate)}
                    icon={<EditOutlined />}
                    size="small"
                    onClick={() => onEdit(activeTemplate)}
                  >
                    {t('common.edit')}
                  </Button>
                  <PrintTemplateUploadJson
                    disabledHint={menuLabels.uploadJsonHint}
                    label={t('system.printTemplate.uploadJson')}
                    record={activeTemplate}
                    uploadPending={uploadPending}
                    onUploadJson={onUploadJson}
                  />
                  <PrintTemplateMoreMenu
                    labels={menuLabels}
                    record={activeTemplate}
                    uploadPending={uploadPending}
                    onCopy={onCopy}
                    onDelete={onDelete}
                    onUploadJson={onUploadJson}
                  />
                </div>
              </header>

              <Segmented<DetailTab>
                className="print-template-detail-tabs"
                options={[
                  {
                    label: t('system.printTemplate.detailTabBasic'),
                    value: 'basic',
                  },
                  {
                    label: t('system.printTemplate.detailTabSource'),
                    value: 'source',
                  },
                ]}
                value={detailTab}
                onChange={setDetailTab}
              />

              {detailTab === 'basic' ? (
                <Descriptions
                  className="print-template-detail-descriptions"
                  column={3}
                  items={[
                    {
                      key: 'billType',
                      label: t('system.printTemplate.billType'),
                      children: getPrintTemplateBillTypeLabel(
                        activeTemplate.billType || selectedBillType,
                        t,
                      ),
                    },
                    {
                      key: 'templateCode',
                      label: t('system.printTemplateEditor.templateCode'),
                      children: activeTemplate.templateCode || '—',
                    },
                    {
                      key: 'templateType',
                      label: t('system.printTemplate.templateType'),
                      children: templateTypeLabel(activeTemplate),
                    },
                    {
                      key: 'engine',
                      label: t('system.printTemplate.engine'),
                      children: activeTemplate.engine || '—',
                    },
                    {
                      key: 'syncMode',
                      label: t('system.printTemplate.syncMode'),
                      children: (
                        <Typography.Text
                          title={activeTemplate.sourceRef || undefined}
                        >
                          {syncLabel(activeTemplate)}
                          {activeTemplate.sourceRef
                            ? ` · ${activeTemplate.sourceRef}`
                            : ''}
                        </Typography.Text>
                      ),
                    },
                    {
                      key: 'settlementCompany',
                      label: t('system.printTemplate.settlementCompany'),
                      children: settlementCompanyLabel(
                        activeTemplate,
                        t('system.printTemplate.unassignedCompany'),
                      ),
                    },
                    {
                      key: 'assetRef',
                      label: t('system.printTemplate.assetRef'),
                      children: activeTemplate.assetRef || '—',
                    },
                    {
                      key: 'versionNo',
                      label: t('system.printTemplateEditor.versionNo'),
                      children: activeTemplate.versionNo ?? '—',
                    },
                    {
                      key: 'updatedAt',
                      label: t('common.updatedAt'),
                      children: formatDateTime(activeTemplate.updateTime, '—'),
                    },
                  ]}
                  size="small"
                />
              ) : (
                <section
                  aria-label={t('system.printTemplate.templateContent')}
                  className="print-template-source-region"
                >
                  <pre className="print-template-preview-code">
                    {activeTemplate.templateHtml ||
                      t('system.printTemplatePreview.emptyTemplate')}
                  </pre>
                </section>
              )}
            </>
          ) : (
            <Empty description={t('system.printTemplate.emptyList')} />
          )}
        </section>
      </div>
    </div>
  )
}
