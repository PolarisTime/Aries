import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Empty } from 'antd'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { CompanySettingProfile } from '@/api/system/company-settings'
import { StatusTag } from '@/components/StatusTag'
import { STATUS } from '@/constants/status-constants'
import { buildCompanyStatusMap } from './company-settings-view-utils'

interface CompanySubjectListProps {
  companies: CompanySettingProfile[]
  selectedId: string
  /** 是否处于「新建主体（草稿）」上下文：为 true 时列表顶部固定渲染高亮草稿条目。 */
  isDraft: boolean
  deletingId: string | null
  onCreate: () => void
  onDelete: (id: string) => void
  onSelect: (id: string) => void
}

/**
 * 左侧主体列表（固定 280px 栏）。
 *
 * <p>阶段二重构后不再是 `<Card title extra>` 套框：标题与「新增主体」收进栏内轻量页头，
 * 列表项改为纵向堆叠的扁平条目；点击「新增主体」时顶部立即出现高亮的「新建主体（草稿）」条目，
 * 让用户明确当前处于新建上下文。</p>
 */
export function CompanySubjectList({
  companies,
  selectedId,
  isDraft,
  deletingId,
  onCreate,
  onDelete,
  onSelect,
}: CompanySubjectListProps) {
  const { t } = useTranslation()
  const statusMap = useMemo(() => buildCompanyStatusMap(t), [t])
  const isEmpty = companies.length === 0 && !isDraft

  return (
    <div className="company-subject-list">
      <div className="company-subject-list__header">
        <span className="company-subject-list__title">
          {t('system.company.subjectList')}
        </span>
        <Button
          size="small"
          icon={<PlusOutlined />}
          disabled={isDraft}
          onClick={onCreate}
        >
          {t('system.company.addSubject')}
        </Button>
      </div>
      <div className="company-subject-selector-list">
        {isDraft ? (
          <div
            className="company-subject-selector-item is-active is-draft"
            aria-current="true"
          >
            <div className="company-subject-selector-draft">
              <span className="company-subject-selector-name">
                {t('system.company.draftSubject')}
              </span>
              <span className="company-subject-selector-meta">
                {t('system.company.draftHint')}
              </span>
            </div>
          </div>
        ) : null}
        {companies.map((item) => {
          const active = item.id === selectedId
          return (
            <div
              key={item.id}
              className={`company-subject-selector-item${active ? ' is-active' : ''}`}
            >
              <button
                type="button"
                className="company-subject-selector-main"
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(item.id)}
              >
                <span className="company-subject-selector-row">
                  <span className="company-subject-selector-name">
                    {item.companyName ||
                      t('system.companySubject.pendingCompany')}
                  </span>
                  <StatusTag
                    status={item.status || STATUS.NORMAL}
                    statusMap={statusMap}
                  />
                </span>
                <span className="company-subject-selector-meta">
                  {item.taxNo || t('system.companySubject.pendingTaxNo')}
                </span>
              </button>
              <Button
                danger
                type="text"
                size="small"
                loading={deletingId === item.id}
                icon={<DeleteOutlined />}
                aria-label={t('system.company.deleteSubject')}
                onClick={(event) => {
                  event.stopPropagation()
                  onDelete(item.id)
                }}
              />
            </div>
          )
        })}
        {isEmpty ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={t('system.company.noSubjects')}
          />
        ) : null}
      </div>
    </div>
  )
}
