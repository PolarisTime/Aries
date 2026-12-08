# 全站布局收敛与系统设置 5 页重构 — 交接文档（阶段一~四已完成）

**交接日期**：`2026-12-08`
**涉及仓库**：仅前端 `aries/`（后端 `leo/` 本轮零改动）
**上游文档**：
- `docs/2026-12-08-ui-layout-settings-handoff.md`（上一会话的交接文档，已由用户提交为 `44eea93a`）
- `docs/2026-12-08-ui-layout-settings-execution-plan.md`（本轮执行 Plan，含团队写域矩阵）

**当前分支状态**：`main...origin/main [ahead 11]`，`HEAD` = 本轮提交（见 `git log -1`，subject `style(ui): 全站布局收敛为骨架 A/B 并重构系统设置 5 页与工作台财务页`）
**本轮改动已合并为一个 PGP 签名提交（63 个文件，`+5685 / −2592`），已提交、未推送远端。**
工作树中仅剩 8 个属于另一条并行工作线的既有改动（见第二节）。

---

## 一、交接概览

上一会话完成了「字体字号统一、顶部导航胶囊 + 浅灰面包屑、商品选择框排序」三批工作，并留下了一份「全站审美诊断 + 四阶段改造方案」。本轮把这四个阶段**全部实施完毕**，并额外补齐了一套可复用的「骨架 A / 骨架 B」样式基座，使后续页面改造不必再动全局 CSS。

**核心成果**：全站视觉从「5 种混杂风格」收敛为 **2 套标准骨架**；系统设置 5 页从「0 边距裸排 + 4 层套框 + 线性向导」改造为「骨架 B 白卡 + 单行工具栏 + 行级 loading + Tab/分段弹层」；工作台与财务页的装饰性渐变、孤立按钮条、参差指标卡全部消除。

**本轮采用团队并行**（1 名 Lead + 4 名成员，写域互斥，单文件按时间片串行）：

| 成员 | 写域 | 时间片 |
| :--- | :--- | :--- |
| Lead | 阶段一全部；`layout-shell.css` / `pages.css` / `pro-components.css` / `src/locales/*` 全程独占 | 阶段一 |
| `sys-company` | 公司设置 9 个 TS/TSX + `layout-shell.css` §company-settings（共 10 个文件） | 阶段二 |
| `sys-users-roles` | 用户账号 / 角色管理 13 改 + 5 新建 + 1 删除（共 19 个文件） | 阶段二 |
| `sys-print-oplog` | 打印模板 / 操作日志 13 个文件 + `pages.css` §print-template（共 14 个文件） | 阶段二 |
| `dashboard-finance` | 4 个 dashboard + 6 个 finance + 4 个 layouts 改 + 1 个新建 + `layout-shell.css` §dashboard/§finance/§header（共 16 个文件） | 阶段三~四 |

> **i18n 铁律**：`src/locales/zh-CN.ts` 与 `en-US.ts` **只能由 Lead 修改**。成员在动手前报「需要新增的 key 清单」，Lead 加入后回执；成员交付时回收「变死的 key」，Lead 统一删除。本轮新增 18 个 key、删除 10 个死文案，`src/i18n/locale-keys.spec.ts` 全程绿。

---

## 二、仓库现场：严禁触碰的既有无关未提交文件（8 + 1 个）

这些文件在本轮开工前即已存在未提交修改，属于**另一条并行工作线**，与本轮任务无关。本轮**逐字节未改动**（已用 sha256 前后比对确认）。提交时也**刻意排除**在暂存区之外，因此本轮提交后它们仍以未提交状态留在工作树中。

| # | 路径 | git 状态 |
| :--- | :--- | :--- |
| 1 | `src/styles/row-drag-sort.css` | `M` |
| 2 | `src/styles/row-drag-sort-css.spec.ts` | `??`（untracked） |
| 3 | `src/views/price-compare/SheetPanel.tsx` | `M` |
| 4 | `src/views/price-compare/collab/useQuoteSheetCollab.ts` | `M` |
| 5 | `src/views/price-compare/collab/useQuoteSheetCollab.spec.tsx` | `M` |
| 6 | `src/views/price-compare/sheet-snapshot.ts` | `M` |
| 7 | `src/views/price-compare/useSheetsStore.ts` | `M` |
| 8 | `src/views/price-compare/useSheetsStore.test.ts` | `M` |
| 9 | `docs/2026-12-08-ui-layout-settings-handoff.md` | 已随 `44eea93a` 提交，**内容未改动** |

> 用户曾在会话中表示「9 个文件允许修改」，但本轮四阶段的任务范围**完全不需要**它们，故此项许可**未使用**，9 个路径保持开工时状态。下一会话若无关任务同样不需要它们，建议继续不动。

---

## 三、本轮完成内容（四个阶段）

### 阶段一（P0）：全站基础去噪 & 止血 —— 全部完成

| # | 改动 | 落地位置 | 实测验证 |
| :--- | :--- | :--- | :--- |
| 1 | 全局卡片去弹窗级重阴影：`.ant-card { box-shadow: none }`，仅 `.ant-card-hoverable:hover` 保留 `--ant-box-shadow-tertiary` 轻投影 | `layout-shell.css`（原 1492 行处） | 实机 `.ant-card` `box-shadow: none` ✅ |
| 2 | 明细表网格线 `1px dashed` → `1px solid var(--theme-border-subtle)` | `pages.css`（约 57–88 行） | — |
| 3 | 侧栏品牌区与顶栏拉齐：`.leo-brand` 高 `var(--app-header-height)` + `border-bottom`；`.leo-brand-mark` 40→32px（字号 `+6px`→`+2px`）；`.leo-menu` 高 `calc(100dvh - var(--app-header-height))` | `layout-shell.css`（约 96–150 行） | 与 `.leo-header`（52px、`border-bottom: 1px #f0f0f0`）构造对齐 |
| 4 | 筛选区贴边零留白：**新增一条 CSS 解决 4 个页面**，未改任何页面文件 | `layout-shell.css` `.module-grid-filter-region > .ant-space` | 实机 `padding: 12px 16px; width: 100%`，与下方命令区 16px 左缘齐平 ✅ |
| 5 | 项目期初 5 卡孤儿换行：新增 `.finance-overview-summary--five`（`repeat(5, minmax(0,1fr))`，≤1280px 回落 `auto-fit minmax(180px,1fr)`）；`.finance-overview-metric` 去掉叠加在 `<Card>` 上的冗余 padding | `layout-shell.css` + 阶段四挂类 | 实机指标条 192px（2 行）→ **100px（单行）**，5 卡各 307px ✅ |
| 6 | 库存查询 `<Tabs>` 贴边：`.inventory-page > .ant-tabs > .ant-tabs-nav` 补 `margin-bottom: 0; padding: 0 var(--space-md); background: var(--theme-surface)` | `layout-shell.css` | 实机 `padding: 0 16px`、白底、46px 高 ✅ |
| 7 | **骨架 A/B 公共基座（Lead 追加）**：`.settings-standard-page` 补浅灰画布 + 16px 内边距；新增 `.surface-panel` / `.surface-toolbar(__main/__actions)` / `.surface-panel__body` / `.surface-panel__section-title` | `layout-shell.css` | 实机白卡 `bg #fff` / `radius 8px` / `shadow none` / `x=16` ✅ |
| 8 | `.app-pro-page-extra` 补 `padding: 0 var(--space-md)`，兜底残留场景贴边 | `pro-components.css` | 实机 `0px 16px` ✅ |

> **偏差说明（有意为之）**：交接文档原方案要求「一次修复」4 个页面文件（`SalesContractFilterToolbar.tsx` / `QuoteRegionPage.tsx` / `LengthPremiumPage.tsx` / `ValueAliasPage.tsx`）。实际这 4 页的筛选控件都以 `<Space>` 直接挂在 `.module-grid-filter-region` 下，因此用一条 `> .ant-space` 规则统一兜底即可，**4 个页面文件一行未改**，风险面更小。

### 阶段二：系统设置 5 页 UI + 交互重构 —— 全部完成

**5 页统一规范（已落地）**
- 骨架 B：`AppProPage` → `<div className="page-stack settings-standard-page">` → 单块 `.surface-panel` 白卡。
- **不再渲染可见 h1~h4 大标题**（`AppProPage` 的 `title`/`description` 已渲染为 sr-only 无障碍 h1，样式类 `.app-pro-page-accessible-header`）。
- 工具栏统一单行：左筛选/搜索，右操作，**主按钮置最右**（`.surface-toolbar__actions` 自带 `margin-inline-start: auto`）。
- 行内操作收敛为「2 个文字链接 + `更多 ▾`」，`更多` 一律 `Dropdown trigger={['click']}` + `aria-haspopup="menu"` + 行内唯一 `aria-label`。
- 行级 loading：`statusPending`/`deletePending` 全局共用 → 单一 `mutatingId`（只转当前行，同一行内按钮互斥）。
- 弹窗底栏统一「取消在左、主按钮在右」，由共享组件 `ModalFooterActions` 写死顺序。

**逐页结果**

1. **公司设置**（`sys-company`）
   - 单块左右分栏白底工作台：左 `.company-settings-sidebar` 固定 **280px**（≤1280px 回落 240px）+ `1px` 竖线 + 右 `.company-settings-editor` 自适应；拆掉原 `Card → Collapse → bordered Table → Input` 四层套框。
   - 右侧固定页头：主体名（`Form.useWatch('companyName')` 实时跟随）+ 状态 `Tag`（实时）+「未保存更改」轻提示（`role="status" aria-live="polite"`）+ 最右端「刷新/保存」。**`isDirtyRef` 已改为 React state `isDirty`**（这是「实时」的前提）。
   - 编辑区改无折叠扁平分段（小标题 + `1px` 分割线，复用 `.surface-panel__section-title`）；基础资料 3 字段 `span={12}` → **`span={8}` 单行 3 列**。
   - 结算银行账户标题行**最右端固定「+ 新增银行」**，空态/非空态按钮不再跳动；表格去 `bordered`。
   - 点「新增主体」→ 左侧列表**首项**立即出现虚线高亮 `.is-draft` 条目（主标题「新建主体（草稿）」+ 副标题「尚未保存」），页头同步显示草稿名。
   - **重命名**：`CompanySettingsPageActions` → `CompanySettingsHeaderActions`；`CompanySettingsPageShell` **去掉 `extra` prop**（不再产生孤立 `.app-pro-page-extra` 条）。spec 契约同步适配、未删测试。

2. **用户账号 + 角色管理**（`sys-users-roles`）
   - 两页同构 `.surface-panel` 单面板；行内分别收敛为 `编辑 · 分配角色 · 更多 ▾` / `配置权限 · 编辑 · 更多 ▾`（重置密码 / 启用·停用 / 克隆 / 删除）。
   - 用户页：**废弃 2 步向导** → 单屏分段弹层（基本信息 2 列 + 角色分配 + 折叠式有效权限预览），随时可保存。
   - 角色页：**线性向导 → 双 Tab 弹层**（基本信息 | 权限配置），基本信息内容区 `.role-form-basic-section { max-width: 560px }`（Modal 本身仍 1280px），**任意页签右下角均可保存**；`forceRender: true` 保证跨页签校验；校验失败自动切回基本信息页签并聚焦首个非法字段。
   - 新建 4 个共享文件：`modal-footer-actions.tsx`（原 `wizard-footer-actions.tsx` 已删）、`user-role-selection.tsx`、`role-template-bar.tsx`、`user-role-page.css`；另加 `user-role-page.spec.tsx`（11 条回归契约，全部走 `i18n.t()` + 可访问名查询，不绑 `data-testid`）。
   - **顺手修掉两个隐患**：① 角色权限查询失败时原逻辑会以空集覆盖该角色授权 → 改为禁用保存 + `Alert` 报错；② `validateFields` 拒绝造成未处理 Promise rejection 且无任何用户反馈 → 捕获后切回页签 + 聚焦。

3. **打印模板**（`sys-print-oplog`）
   - 单块 `.surface-panel` 工作台 + **顶部统一工具栏**（左 单据类型 Select + 搜索框；右 刷新 + 新建模板），消除原来「右上单据类型 / 左上搜索」的劈裂。
   - 左侧列表项瘦身：首行「名称 + 状态小圆点（`role="img"` + aria-label + Tooltip）」，次行「`templateCode` · 引擎 · 同步方式」灰字；移除每项 4 个彩色 `Tag` 与 3 个散落图标，行尾只留 hover/focus-within 淡入的「更多 ▾」。
   - 右侧详情区：标题 + 状态圆点 + 编码 + 动作组（预览 / 编辑 / **PDF_FORM 专用上传 JSON** / 更多），下方 `Segmented` 切「基础配置（**3×3 无重框 Descriptions**）」与「模板源码」。
   - 全页编辑视图顶栏统一 `← 返回列表 | 新建/编辑打印模板（模板名）` + 右侧「保存」，**删除重复的「取消」**。
   - `PrintTemplateHelpPanel` 字段 Tag 改**一键复制** `{{field}}`，剪贴板不可用时优雅降级为报错提示（不抛异常）。

4. **操作日志**（`sys-print-oplog`）
   - 去掉重复可见 `h4`，迁到 `AppProPage`；`.oplog-page` 补 `padding: var(--space-md); height: 100%; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable`（原来缺 `overflow-y`，超屏底部被截断且无法滚动）。
   - 筛选条折 3 行 → **默认 1 行**（左 `Segmented` 快捷筛选；中 关键词 + 日期 + 「展开筛选 ▾」；右 查询/重置/导出 CSV/刷新），展开为 4 列等宽高级筛选。
   - **文本输入改草稿态**：原来每敲一键触发双请求、「查询」按钮形同虚设 → 改为本地 draft，仅回车或点「查询」提交；切快捷档时带上当前草稿。
   - 概览 6 张参差卡 → 单块**等高约 96px** 横向条（左 4 项 KPI 竖线分隔 / 中 近 7 天迷你柱 / 右 Top 失败模块最多 3 行）。
   - 表格删掉右侧固定「详情」列 → **整行可点**（`tabIndex=0` + `aria-keyshortcuts="Enter Space"` + `aria-label` + hover `title`），只留时间左固定与结果右固定。
   - 抽屉：失败原因改 `<Alert type="error" showIcon>`；同单据记录改可点击竖向 `Timeline`，点一下直接切换详情。

### 阶段三：工作台收敛为骨架 B —— 全部完成（含 4 档真机核对）

| 项 | 落地 |
| :--- | :--- |
| 问候条去装饰 | `.dashboard-header-band` 删 `120deg` 渐变底 + `--ant-box-shadow-tertiary`；`padding: 20px 28px` → `16px 20px`；`.dashboard-greeting-avatar` 删 `0 0 0 6px` 光晕 |
| 修按钮悬空 | `.dashboard-greeting` 补 `flex: 1 1 auto; width: 100%`。**实测「强制刷新」右缘距卡右缘恒 21px（= 20px 内边距 + 1px 描边），1600/1440/1280/1024 四档一致** |
| 7 卡分组齐高 | 拆 `<section aria-label>` 两组：**待处理 4 列**（3 个接口指标 + 待入库采购固定卡）、**本月经营 3 列**；定值列模板 `--pending: repeat(4, …)` / `--month: repeat(3, …)`，≤1280px 回落 `auto-fit minmax(180px,1fr)`；`.dashboard-metric-hint` 固定 `min-height: 16px` 齐高；新增 `.severity-month .dashboard-metric-icon` 柔和语义色 |
| 徽标对比度 | `.dashboard-recent-badge.is-pending` 文字 `--ant-color-warning`(#faad14) → **`--color-warning-active`**(#d48806)；`.is-done` → **`--color-success-active`**(#389e0d)。对比度约 1.9:1 / 2.4:1 → **4.6:1 / 4.9:1** |
| 右栏去孤儿行 | `.dashboard-workplace-layout` 右列 `minmax(220px, 7fr)` → **`minmax(280px, 360px)`**；`.dashboard-module-grid` → `repeat(2, minmax(0,1fr))`（实机 2 列 × 163px、磁贴 46px 高横排）；3 项分组用 `.dashboard-module-tile-wrap:last-child:nth-child(odd) { grid-column: 1 / -1 }` 让末位铺满整行 |
| 「＋」可达性修复 | 原 `display:none → hover:inline-flex` 让这个「直达新建」入口**完全不在 tab 序列里**；改 `opacity`/`pointer-events` 控制 + `:focus-within` 显形 |
| 拆弹窗双重套框 | `DashboardFlowCard` 新增 `bare?: boolean`，`<Modal>` 内直接渲染 `.dashboard-flow-lanes`（无 `<Card>` 外框、无第二遍标题、无折叠按钮）；`Modal` 补 `destroyOnHidden`（**antd v6 属性**） |
| 清理 | 删除随旧骨架失效的 `.dashboard-skeleton-flow-title` / `-chip-row` / `-chip`；骨架屏与最终结构逐段对齐（含删掉底部整块「业务链路」骨架，避免数据到位后高度跳变） |

### 阶段四：财务去孤儿条 & 顶栏统一 —— 全部完成

**A. 消灭财务 3 页顶部孤立 `.app-pro-page-extra`**

| 页面 | 做法 |
| :--- | :--- |
| `FinanceOverviewView` + `finance-overview-filters` | 删 `AppProPage` 的 `extra`；新增必传 props `onRefresh` / `refreshLoading` / `refreshDisabled`，刷新按钮进 `.finance-filter-actions`（`[重置][高级筛选][刷新]`）。补 2 条 spec 用例 |
| `ProjectOpeningBalanceView` + `ProjectOpeningBalanceToolbar` | 删 `extra`；筛选区 `<Space wrap>` → `.finance-filter-shell` + `.opening-balance-filter-row`（可换行 flex），**删掉每个 Select 上硬编码的 `style={{ width: 220/180/130/200 }}`**（窄屏横向滚动条根因）；动作组 `[搜索][重置][刷新(图标)][新增期初往来(primary，整行最右)]`；指标条挂 `--five`；补 `RangePicker` 的 `aria-label` |
| `CashLedgerView` | 删 `extra`；动作并入 `.finance-filter-actions`（`[重置][高级筛选][导出][刷新]`）；移除 `cash-ledger-filters` 类 |

- `.cash-ledger-filters` **整条规则删除**（不是改 `overflow-y: visible`）。原因：该元素同时挂 `.finance-filter-shell`（有 `overflow-x: auto`），按 CSS overflow 计算规则「一轴非 `visible` 时另一轴 `visible` 会算成 `auto`」，只改 `overflow-y` 会把纵向滚动条**又算回来**。原位置留了注释讲这个坑。
- **实机核验**：财务 3 页 `.app-pro-page-extra` 全部 `null`；期初余额指标条 100px 单行。

**B. 顶栏右侧造型统一**

- 新建 `src/layouts/AppHeaderUserCapsule.tsx`：共享「时钟 + 头像双行」用户胶囊 = `[后端状态圆点(可选)] [日期/时间两行] [头像 + 姓名/账号两行 + caret 的下拉按钮]`。
  - `backendOnline?: boolean` 不传 = 该布局不展示在线状态（顶部导航现状），传了渲染 8×8 圆点。
  - 无障碍：胶囊按钮 `aria-label = t('layouts.userMenu.openFor', { name })`（带姓名，比原「打开用户菜单」信息更完整）；状态圆点 `role="img"` + `aria-label` + `title`，语义由文案承载、颜色只是冗余提示。
  - 姓名/账号 `max-width: 150px` + 省略号；`userName` 空 → 回落 `loginName` → `'U'`。
- `AppTopNavigationHeader` 改渲染该胶囊（`className="user-wrapper-top"`），删内联胶囊 JSX 与 `Dropdown` / `DownOutlined` import。
- `AppSideNavigationHeader`：**删两枚 `Tag`（API 正常/离线、时间）+ 纯文字姓名 + 独立齿轮按钮**，改复用同一胶囊 + `backendOnline`；新增 `currentUserLoginName` prop。
- `AppLayoutHeader`：`currentUserLoginName` 从 `TopNavigationHeaderProps` 上提到 `SharedHeaderProps`；`AppLayoutHeaderArea` 侧边分支补传一行。**`AppLayout.tsx` 无需改动**（改造前已把该 prop 传给 `AppLayoutHeaderArea`）。
- **类名有意保留 `app-top-user-*` / `app-top-header-*` / `user-wrapper`**（现在由顶栏与侧栏共用，名字里的 `top` 已名不副实）。理由：改名要同步 `pages.css` 里 `@media (max-width: 1280px) .app-top-user-copy small { display: none }`，跨写域且收益只是命名洁癖。**已在 `AppHeaderUserCapsule.tsx` 文件头写了警示注释**，后人勿按 `top` 语义理解或复用。
- 删除随之失效的 `.user-wrapper .action` / `.action-tag` / `.user-name` / `.app-user-settings-trigger*` 规则（`layout-shell.css` 与 `pages.css` 各清一遍，共 4 处）。

---

## 四、本轮确立、后续必须复用的契约

### 1. 两套标准骨架

| 骨架 | 适用页面 | 视觉规范 |
| :--- | :--- | :--- |
| **骨架 A：贴边白底分段** | 业务单据、主数据、销售合同、财务概览、项目期初余额、资金台账、库存查询 | 纯白铺满、`0` 外边距/圆角、**无阴影**；`1px` 细横线切「筛选区 → 命令/指标条 → 表格 → 底栏」；**禁止页面顶部出现孤立 `.app-pro-page-extra` 按钮条** |
| **骨架 B：浅灰画布 + 轻描边白卡** | 工作台、系统设置 5 页、行情同步、报单比价、单据详情 | `--theme-shell-bg` 画布 + 统一 `16px` 外边距 + 纯白卡 + `1px` 浅描边 + 圆角 + **彻底无重阴影/渐变光晕** |

> 登录页 `src/styles/pages.css` 的深色工业科技风属独立入口场景，**保持现状**，不要套骨架。

### 2. 骨架 B 共享类（定义在 `src/styles/layout-shell.css`，**页面不要再自己定义**）

| 类名 | 用途 |
| :--- | :--- |
| `.settings-standard-page` | 浅灰画布 + `padding: var(--space-md)` + 自滚动（`overflow: auto` / `overscroll-behavior: contain` / `scrollbar-gutter: stable`） |
| `.surface-panel` | 白卡：`--theme-surface` + `1px var(--theme-card-border)` + `var(--app-border-radius)` + `box-shadow: none` + flex 纵向 + `min-height: 0` |
| `.surface-toolbar` | 卡顶单行工具栏，`padding: var(--space-sm) var(--space-md)`、底部 1px 分隔线 |
| `.surface-toolbar__main` / `.surface-toolbar__actions` | 左筛选 / 右操作；`__actions` 自带 `margin-inline-start: auto`（只有一侧内容时不会被推到错的一端） |
| `.surface-panel__body` | 吃掉剩余高度 + 自滚动（防「画布 + 卡内」双滚动条） |
| `.surface-panel__section-title` | 卡内分段小标题 + `1px` 底线（公司设置编辑区在用） |

### 3. 全局配套规则

- `.ant-card { box-shadow: none }`；仅 `.ant-card-hoverable:hover { box-shadow: var(--ant-box-shadow-tertiary) }`。
- 页面内**一律不渲染可见 h1~h4**：`AppProPage` 的 `title` / `description` 已输出到 `.app-pro-page-accessible-header`（sr-only）。
- `.leo-content-inner` 与 `.leo-content-inner .ant-pro-page-container-children-container` 的 `padding: 0` 被 `page-chrome-css.spec.ts` 锁死 → **留白只能在页面级容器补**，不要回改全局。
- 新增字号一律用 `--app-font-size*` 变量，**禁止硬编码 `px` 字号**（`typography-consistency-css.spec.ts` 整仓扫描）。

---

## 五、关键技术约束与防踩坑清单

### 1. 工具与命令路径（默认 PATH 无 `pnpm`）

```bash
cd /home/instance/Gemini/aries
./node_modules/.bin/vitest run <paths>
node scripts/antd-lint-gate.mjs
./node_modules/.bin/tsc -b
./node_modules/.bin/biome check .
./node_modules/.bin/eslint .
node scripts/dead-code-check.mjs
```

- 手动跑 antd CLI 必须带 `XDG_CONFIG_HOME=/tmp`：`XDG_CONFIG_HOME=/tmp ./node_modules/.bin/antd info Modal --format json`
- **antd 版本为 v6.6.4**，以下属性已被 v6 标记 deprecated，必须用新写法（`antd info <Component> --detail` 可查 deprecation 状态）：
  - `Modal`：`destroyOnClose` → **`destroyOnHidden`**
  - `Space`：`direction` → **`orientation`**（旧属性仍存在但 deprecated）
  - `Alert`：`message` → **`title`**（`description` 保留）
  改任何 antd 组件前先读 `/home/instance/Gemini/.agents/skills/antd/SKILL.md` 并 `antd info <Component>` 核对。

### 2. 符号查询必须走 Serena LSP（用户硬性要求）

「在哪定义 / 谁引用 / 改它影响哪些文件 / 有哪些实现」→ `mcp__serena-aries__*` 的 `find_symbol` / `find_referencing_symbols` / `find_implementations` / `get_symbols_overview` / `find_declaration`；跨文件改名用 `rename_symbol`；批量替换用 `replace_in_files`（先 `dry_run`）；单点用 `edit`；函数体用 `replace_symbol_body`。
**禁止** grep/rg 拼引用清单，**禁止** `sed -i` / `perl -i` / python 脚本做结构性改写。grep 只允许查非代码实体（i18n 文案值、CSS 选择器、日志、配置）。LSP 不可用时必须在答复里明说「该结论未经 LSP 验证」。

### 3. 样式测试契约（改前必读，`blockOf()` 有首匹配陷阱）

这些 spec 用「扁平化后**第一次出现**的选择器」取声明块，**在首个同名规则之前插入同名选择器会读到错的块**：

- `src/styles/page-chrome-css.spec.ts` 锁定：`.leo-breadcrumb`（`--theme-shell-bg` 底 / `1px` 底线 / `--app-font-size-xs` / `padding: var(--space-xxs) var(--space-md)` / 末项 500 权重）、`.module-grid-workspace`（`border: 0` + `border-radius: 0`）、`.leo-content-inner` 与 children-container 的 `padding: 0`、`.app-header-bar-top { padding: 0 var(--space-md) }`、`--app-header-height: 52px`、`.leo-header { box-shadow: none }`、`.leo-top-menu` 胶囊（`height: var(--app-control-height)` + `border-radius: var(--ant-border-radius, 6px)`）与 `::after { display: none !important; border-bottom: none !important }`。
- `src/styles/filter-toolbar-spacing-css.spec.ts`：纵向留白**只由** `.module-filter-form-row` 的 `padding` 给出；`.module-filter-toolbar` 不得再叠 `padding-bottom`；`.module-filter-field` 不得自带 `margin`。
- `src/styles/typography-consistency-css.spec.ts`：整仓禁硬编码 `px` 字号（`variables.css` 除外）。
- `src/styles/table-grid-lines-css.spec.ts`：网格线只在 `.ant-table-bordered` 作用域恢复，线色用 `--ant-color-border`。
- `src/styles/ui-layout-contract.spec.ts`：主数据弹层 `<Col span>` 只允许 6/12/24；**禁止绕过 `<ContextMenu>` 裸用 `Dropdown trigger={['contextMenu']}`**（行内「更多」要用 `trigger={['click']}`）。
- `src/views/system/company-settings-page-shell.spec.tsx` 等组件 spec 若因结构重构失效，**必须同步更新断言，不能删测试**。

### 4. CSS 三个真实踩坑（本轮踩过）

1. **同一个元素挂两个 padding 类只会算一份，拆到不同层级就变双份**：`.oplog-page` 与 `.settings-standard-page` 挂在**同一个** div 上（都写 `padding: var(--space-md)`），计算值仍是 16px —— 因为只有一个元素、一份 padding。但**若把它们分到父子两层就会变 32px**。给页面加留白前先确认 DOM 层级。
2. **`overflow` 单轴设置会污染另一轴**：给已有 `overflow-x: auto` 的容器写 `overflow-y: visible`，浏览器会把 `visible` 算成 `auto`，滚动条会「删了又回来」。要消除纵向滚动条必须**删掉整条规则的纵向声明**，或把 x 轴也改成可见。
3. **`display: none → hover: inline-flex` 会把入口踢出 tab 序列**：需要「hover 才显形」时用 `opacity` + `pointer-events` + `:focus-within`，不要用 `display`。

### 5. 死代码与双语门禁

`node scripts/dead-code-check.mjs` 会拦截**任何新增的零引用文件（孤儿文件）与零引用 i18n key（死文案）**，基线为「孤儿 0 / 死文案 0」。因此：

- 新建的 `.tsx` / `.css` 必须**立刻**有消费方 import；
- 删掉某段 UI 后，其专属文案必须同步从 `zh-CN.ts` 与 `en-US.ts` **两侧一起**删除（`src/i18n/locale-keys.spec.ts` 校验键集合严格一致）；
- 若判断某个 key 仍应保留（例如留作 Tooltip 说明），必须真的挂上引用。

### 6. 工作区安全规则

- 回复/评审/提交说明用中文；代码、路径、标识符、命令、报错原文保持原样。
- 固定端口：前端 `3100`、后端 `11211`。
- 正式提交须 **PGP 签名**（禁止 `--no-gpg-sign`）；**未经用户明确指示不提交、不推送远端**。
- 改代码前先 `git status --short --branch`；落后上游且干净时 `git pull --ff-only`。

### 7. 工作区内的验证工具（不属于任何 Git 仓库，可复用）

| 路径 | 用途 |
| :--- | :--- |
| `tmp/ui-shots.mjs` | Playwright 登录 + 逐页截图 + 采集关键选择器计算样式。用法 `node tmp/ui-shots.mjs --prefix=p1 --only=company,users` |
| `tmp/ui-modals.mjs` | 打开各弹层/抽屉并截图（用户新建、角色双 Tab、权限弹窗、操作日志抽屉） |
| `tmp/ui-dashboard-widths.mjs` | 工作台 1600/1440/1280/1024 四档截图 + 度量（问候条按钮右缘、磁贴宽度等） |
| `tmp/ui-sidenav-check.mjs` / `ui-topbar-check.mjs` | 顶栏/侧栏胶囊度量与 aria 核对 |

> 截图输出目录 `tmp/ui-shots/`。**注意 `layoutMode`（顶部导航 / 侧边导航）存在服务端个人设置里，注入 `localStorage['aries-personal-settings']` 无效** —— 侧栏形态取不到真机截图，只能靠代码审查 + `vitest src/layouts/`。

---

## 六、验收结果（本轮最终实测，整仓口径）

| 门禁 | 结果 |
| :--- | :--- |
| `node scripts/antd-lint-gate.mjs` | `total=0`（deprecated 0 / a11y 0 / usage 0 / performance 0）✅ |
| `./node_modules/.bin/tsc -b` | 全仓 **0 error** ✅ |
| `./node_modules/.bin/biome check .` | **252 warnings，与开工基线逐项一致（零新增）** ✅ |
| `./node_modules/.bin/eslint .` | exit 0，无输出 ✅ |
| `node scripts/dead-code-check.mjs` | **孤儿文件 0 ｜ 死文案 0**（基线 0/0）✅ |
| `./node_modules/.bin/vitest run`（**全量**） | **440 files / 3948 tests 全绿** ✅ |
| 定向复跑（`src/styles + src/i18n + src/views/system + src/views/finance + src/views/dashboard + src/layouts`） | **54 files / 314 tests 全绿** ✅ |

**改动规模**：本轮实际改动 **63 个文件**（54 个 `M` + 1 个 `D` + 8 个新建，其中新建项含本交接文档），跟踪文件 diff 为 `+4276 / −2643`（该数字含 7 个禁区 `M` 文件的既有改动，非本轮）。
**9 个禁区文件**：sha256 逐一比对，**逐字节未改动**。

### 本轮新增的 i18n key（18 个）

```
dashboard.metrics.pendingGroupTitle / monthGroupTitle
modules.pages.operationLog.rowDetailHint / advancedFilters / collapseFilters / relatedSwitchA11y
system.company.draftSubject / draftHint / unsavedChanges
system.printTemplate.detailTabBasic / detailTabSource
system.role.configurePermissions
system.printTemplateEditor.backToList / createTitleFull / editTitleWithName / copyFieldAria / fieldCopied / copyFieldFailed
```

### 本轮删除的死文案（10 个，zh/en 双删）

```
layouts.userMenu.open
modules.pages.operationLog.actions / openDetail / sectionError
system.printTemplate.status / sourceRef
system.role.wizardNext / wizardPrevious
system.userAccount.wizardNext / wizardPrevious
```

---

## 七、明确未纳入本轮范围（沿用上游文档的口径）

1. 其余 18 个业务模块的单据详情页迁移至销售订单「方案 B」卡片式布局（需逐模块整理字段，另立专项）。
2. 财务 / 库存筛选器由顶对齐标签改造为标准 4 列 104px 左对齐网格。
3. 登录页视觉风格改造。

**本轮遗留的小项（非阻塞）**：

- 共享用户胶囊的触发按钮缺少 `aria-haspopup="menu"`（antd `Dropdown` 不会给自定义 child 自动补）。**改造前就存在，非本轮回归**。补齐需要把 `Dropdown` 改受控 `open` + `onOpenChange`（当前是非受控 `trigger={['click']}`，读不到展开态），建议并入无障碍专项。
- `UserAccountWizardModal.tsx` / `RoleWizardModal.tsx` / `role-wizard-model.ts` 保留 `wizard` 命名与导出名（交互已改「单屏分段 / 双 Tab」，文件头注释已写明「历史命名保留」）。彻底改名会跨 4 个文件重命名导出，建议单独一轮做。
- `DashboardFlowCard` 的卡片形态目前无调用点（弹窗走 `bare`）。按交接文档允许「保留卡片场景或接受 `bare` 模式」，有意保留，`dashboard.alerts.title` 因此未变死文案。
- `role-template-bar` 的「已套用：X」仅体现为 chip 高亮 + toast，未加文字化差异总结（避免新增 key）。

---

## 八、下一步建议

1. **本轮改动已提交为单个 PGP 签名提交**（63 个文件，`+5685 / −2592`），只提交了本轮 63 个文件，**8 个禁区文件被刻意排除**、仍留在工作树。提交 hash 用 `git log -1` 查（不写进本文档，因为文档本身在该提交内，写死会自指）。
   - 说明：为什么是一个提交而不是按阶段拆 4 个 —— `layout-shell.css` / `pages.css` / `src/locales/*` 被四个阶段同时修改，文件级无法拆开；而 `src/locales/*` 新增的 key 要到阶段二才被消费，若强行分段提交会让中间提交挂掉 `dead-code-check`。若后续仍需分阶段历史，只能在提交后重写。
   - `wizard-footer-actions.tsx` 因内容整体重写（相似度低），git 记为 `A modal-footer-actions.tsx` + `D wizard-footer-actions.tsx`，**不是 rename**，属预期。
2. **推送前确认**：`git push` 会把 `HEAD` 之前那 3 个前序会话提交（`40060993` / `38331525` / `44eea93a`）一并推上去。按项目约定**未经明确指示不推送**。
3. 在真机上把**侧边导航布局**切出来过一眼顶栏胶囊（本轮因 `layoutMode` 存服务端个人设置未能截图，只做了代码审查 + `vitest src/layouts/`）。
4. 若继续做「其余 18 个业务模块单据详情页」专项，可直接复用骨架 B 的 `.surface-panel` / `.surface-toolbar*` 与 `.settings-standard-page`，不要新建平行类。
5. 提交后每次改动完仍须跑 `node scripts/dead-code-check.mjs`（读 `scripts/dead-code-baseline.json` 基线）。

---

## 九、推荐下一会话启动提示（可直接复制）

> 请先读 `aries/docs/2026-12-08-ui-layout-settings-handoff-executed.md`（本轮交接）与 `aries/docs/2026-12-08-ui-layout-settings-handoff.md`（上游交接），确认仓库状态：`main...origin/main [ahead 11]`、`HEAD` = 本轮提交（已提交未推送），工作树中仅剩 **8 个路径属于另一条并行工作线，严禁触碰**（清单见交接文档第二节）。全站已按「骨架 A + 骨架 B」收敛，骨架 B 的共享类在 `src/styles/layout-shell.css`，不要重复定义。本轮改动已提交（未推送），下一步按第八节决定是否推送、以及是否启动单据详情页专项。

### 每阶段完成后的验证命令

```bash
cd /home/instance/Gemini/aries

# 1. 定向跑受影响的单测（按改动范围增删目录）
./node_modules/.bin/vitest run \
  src/styles/ src/i18n/ \
  src/views/system/ src/views/dashboard/ src/views/finance/ src/layouts/

# 2. 全站静态与基线门禁（必须全部通过）
node scripts/antd-lint-gate.mjs
./node_modules/.bin/tsc -b
./node_modules/.bin/biome check .      # 期望 252 warnings（既有），无 error
./node_modules/.bin/eslint .
node scripts/dead-code-check.mjs       # 期望 孤儿 0 / 死文案 0

# 3. 真机核对（可选，dev server 需在 3100 运行）
node /home/instance/Gemini/tmp/ui-shots.mjs --prefix=after
node /home/instance/Gemini/tmp/ui-dashboard-widths.mjs

# 4. 确认禁区文件未被动过（基线哈希见工作区 tmp/ui-baseline/forbidden.sha256）
sha256sum -c /home/instance/Gemini/tmp/ui-baseline/forbidden.sha256
git status --short --branch
```

---

## 十、复核补强记录（7 项已收口）

1. **角色状态 Tag 变灰 Bug 修复**：`src/views/system/RoleTableCard.tsx` 的 `statusMap` 由中文旧键改用 `[STATUS.NORMAL]` / `[STATUS.DISABLED]`，并在 `user-role-page.spec.tsx` 补齐绿色状态标签断言。
2. **工作台磁贴对齐修正**：`src/styles/layout-shell.css` 移除 `.dashboard-module-tile-wrap:last-child:nth-child(odd)` 末项通栏拉伸，并为 `.dashboard-module-tile` 增加 `text-align: left`。
3. **操作日志抽屉与结果文案修正**：`operation-log-detail-drawer.tsx` 截断时间为 `YYYY-MM-DD HH:mm:ss` 且长字段（路径/UA/Trace ID/备注）跨 2 列整行显示；`OperationLogPage.tsx` 结果列 `<Tag>` 改为中文语义文案。
4. **项目期初往来表格齐平与列宽调整**：`ProjectOpeningBalanceTable.tsx` 将 `cutoffDate` 列宽调至 `130` 防止表头折行，使用 `useTableBodyScrollY()` + `.finance-overview-table > .module-table-shell` 对齐边距并消除右侧固定列白影。
5. **分页留白与列表删除按钮弱化**：`layout-shell.css` 补充 `.surface-panel__body .ant-table-pagination` 与 `.module-table-shell .ant-table-pagination` 内边距；`.company-subject-selector-item > .ant-btn` 设为默认 `opacity: 0.35`、悬停/激活/聚焦态 `opacity: 1`。
6. **共享用户胶囊无障碍补强与单测**：`AppHeaderUserCapsule.tsx` 将 `Dropdown` 改为受控并补全 `aria-haspopup="menu"` + `aria-expanded`；新增 `src/layouts/AppHeaderUserCapsule.spec.tsx`（4 条用例）。
7. **禁区文件核验**：9 项 `sha256sum -c` 全 `OK`，工作区既有的 8 个无关未提交文件逐字节未动。
