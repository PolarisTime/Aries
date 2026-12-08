/**
 * 工作台加载骨架。
 *
 * <p>结构与 `DashboardView` 的最终骨架逐段对齐：问候条（header-band）→ 待处理 4 卡 + 本月经营
 * 3 卡两行 → 待办/最近单据工作区。**不再**在底部画「业务链路」骨架 —— 链路已经收进
 * 「按业务流程查看」弹窗，首屏不会出现这一块，画出来只会在数据到位后造成一次高度跳变。</p>
 */
export function DashboardSkeleton() {
  return (
    <div className="page-stack dashboard-root dashboard-skeleton">
      <section className="dashboard-header-band dashboard-workplace-skeleton">
        <div className="dashboard-greeting">
          <div className="dashboard-skeleton-avatar" />
          <div className="dashboard-greeting-copy">
            <div className="dashboard-skeleton-block dashboard-skeleton-status-title" />
            <div className="dashboard-skeleton-block dashboard-skeleton-time" />
          </div>
        </div>
      </section>

      <div className="dashboard-metric-rows">
        <div className="dashboard-metric-grid dashboard-metric-grid--pending">
          {['a', 'b', 'c', 'd'].map((key) => (
            <div
              key={`skeleton-metric-pending-${key}`}
              className="dashboard-skeleton-panel dashboard-metric-card"
            >
              <div className="dashboard-skeleton-block dashboard-skeleton-line" />
              <div className="dashboard-skeleton-block dashboard-skeleton-stat" />
            </div>
          ))}
        </div>
        <div className="dashboard-metric-grid dashboard-metric-grid--month">
          {['a', 'b', 'c'].map((key) => (
            <div
              key={`skeleton-metric-month-${key}`}
              className="dashboard-skeleton-panel dashboard-metric-card"
            >
              <div className="dashboard-skeleton-block dashboard-skeleton-line" />
              <div className="dashboard-skeleton-block dashboard-skeleton-stat" />
            </div>
          ))}
        </div>
      </div>

      <div className="dashboard-workplace-layout">
        <main className="dashboard-workplace-main">
          <section className="dashboard-todo-panel dashboard-skeleton-panel">
            <div className="dashboard-skeleton-block dashboard-skeleton-card-title" />
            <div className="dashboard-skeleton-list">
              {['1', '2', '3', '4'].map((key) => (
                <div
                  key={`skeleton-row-${key}`}
                  className="dashboard-skeleton-block dashboard-skeleton-line"
                />
              ))}
            </div>
          </section>
        </main>

        <aside className="dashboard-workplace-sidebar">
          <div className="dashboard-sidebar-panels">
            {['account'].map((key) => (
              <section
                key={`skeleton-side-${key}`}
                className="dashboard-skeleton-panel"
              >
                <div className="dashboard-skeleton-block dashboard-skeleton-card-title" />
                <div className="dashboard-skeleton-list">
                  <div className="dashboard-skeleton-block dashboard-skeleton-line" />
                  <div className="dashboard-skeleton-block dashboard-skeleton-line" />
                </div>
              </section>
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}
