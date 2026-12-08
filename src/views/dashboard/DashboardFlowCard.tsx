import { DownOutlined, UpOutlined } from '@ant-design/icons'
import { Button, Card } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTabOpen } from '@/layouts/tabs/use-tab-open'
import { buildWorkflowSections } from '@/views/dashboard/dashboard-flow-utils'

interface DashboardFlowCardProps {
  /**
   * 裸模式：只渲染 4 条链路本身，不再套 `<Card>` 外框、不再画第二遍标题、不再给折叠按钮。
   *
   * <p>背景：「按业务流程查看」弹窗已经把标题写在 `<Modal title>` 上，里面再套一张带同名标题
   * 和折叠按钮的 Card 就是双重套框 —— 弹窗标题、卡片标题、折叠按钮三层抢同一块视觉空间，
   * 而弹窗里的内容本来就该是展开的。裸模式让弹窗内直接落 `.dashboard-flow-lanes`。</p>
   */
  bare?: boolean
}

/** 业务链路导航：4 条链路流式节点，可折叠；点击直达对应模块标签页 */
export function DashboardFlowCard({ bare = false }: DashboardFlowCardProps) {
  const { t } = useTranslation()
  const openTab = useTabOpen()
  const [collapsed, setCollapsed] = useState(false)
  const workflowSections = buildWorkflowSections(t)

  const lanes = (
    <div className="dashboard-flow-lanes">
      {workflowSections.map((section) => (
        <section key={section.key} className="dashboard-flow-lane">
          <div className="dashboard-flow-lane-head">
            <div className="dashboard-flow-lane-title">{section.title}</div>
            <div className="dashboard-flow-lane-desc">
              {section.description}
            </div>
          </div>

          <div className="dashboard-flow-chain">
            {section.nodes.map((node, index) => {
              const Icon = node.icon
              return (
                <div key={node.key} className="dashboard-flow-step">
                  <button
                    type="button"
                    className="dashboard-flow-node"
                    onClick={() => openTab({ pathname: node.path })}
                  >
                    <span className="dashboard-flow-node-icon">
                      <Icon />
                    </span>
                    <span className="dashboard-flow-node-copy">
                      <strong>{node.title}</strong>
                      <small>{node.hint}</small>
                    </span>
                  </button>
                  {index < section.nodes.length - 1 ? (
                    <span className="dashboard-flow-arrow" aria-hidden>
                      →
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )

  if (bare) {
    return lanes
  }

  return (
    <Card
      title={
        <div className="dashboard-flow-card-heading">
          <span>{t('dashboard.sections.businessFlow')}</span>
          <small>{t('dashboard.alerts.title')}</small>
        </div>
      }
      extra={
        <Button
          type="text"
          size="small"
          icon={collapsed ? <DownOutlined /> : <UpOutlined />}
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? t('common.expand') : t('common.collapse')}
        </Button>
      }
      className="dashboard-flow-card"
    >
      {collapsed ? null : lanes}
    </Card>
  )
}
