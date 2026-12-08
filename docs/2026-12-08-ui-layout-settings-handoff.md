# 前端布局统一与设置 5 页 UI/交互重构交接文档

**交接日期**：`2026-12-08`  
**涉及仓库**：仅前端 `aries/`（后端 `leo/` 未改动，也无需修改）  
**当前分支状态**：`main...origin/main [ahead 7]`（`HEAD = af5e1a80`）

---

## 一、交接概览与仓库现场

本会话围绕 `aries/` 的字体字号统一、顶部导航与面包屑改造、全站页面布局审美审查以及「系统设置」5 页 UI/交互审查完成了前半程改动与全套设计收敛方案。当前所有已完成改动**均留在 `aries/` 工作树中（尚未 `git commit`）**，待新会话决定直接提交前序改动或继续实施全站布局收口。

### 严禁触碰或回滚的既有无关未提交文件（8 + 1 个）

以下文件在本次会话开始前即已存在未提交修改，不属于本轮字体/导航/布局任务，后续任何重构或清理操作**禁止回滚、覆盖或修改**：

- `src/styles/row-drag-sort.css`
- `src/styles/row-drag-sort-css.spec.ts`（untracked）
- `src/views/price-compare/SheetPanel.tsx`
- `src/views/price-compare/collab/useQuoteSheetCollab.ts`
- `src/views/price-compare/collab/useQuoteSheetCollab.spec.tsx`
- `src/views/price-compare/sheet-snapshot.ts`
- `src/views/price-compare/useSheetsStore.ts`
- `src/views/price-compare/useSheetsStore.test.ts`

---

## 二、本会话已完成且验证通过的工作（工作树中，未提交）

### 1. 移除商品选择框「最近常用」恢复原排序 + 个人设置增加「下拉最近常用」开关
- **改动文件**：
  - 核心逻辑与 Hook：`src/module-system/editor/module-editor-material-select.tsx`、`src/module-system/core/smart-select-domain-tag.ts`、`src/utils/smart-select-sort.ts`、`src/stores/uiSettingsStore.ts`、`src/services/select-usage-store.ts`、`src/hooks/useSmartSelect.ts`
  - 个人设置 UI 与壳层：`src/layouts/usePersonalSettings.ts`、`src/layouts/PersonalSettingsDisplayTab.tsx`、`src/layouts/PersonalSettingsModal.tsx`、`src/layouts/LazyPersonalSettingsModal.tsx`、`src/layouts/AppLayout.tsx`
  - 双语文案：`src/locales/zh-CN.ts`、`src/locales/en-US.ts`
  - 单元测试：`src/module-system/editor/module-editor-material-select.spec.tsx`、`src/utils/smart-select-sort.test.ts`、`src/utils/select-usage-model.test.ts`、`src/hooks/useSmartSelect.spec.tsx`、`src/layouts/personal-settings-context-menu.spec.tsx`、`src/services/user-settings-bindings.spec.ts`
- **验证状态**：已通过 `antd-lint-gate`（`total=0`）、`tsc -b`、`biome check .`、`eslint .`、`dead-code-check.mjs`、9 个测试文件 48 条单测全绿。

### 2. 全局字体与字号体系全站统一
- **改动内容与文件**：
  - 字号变量与 Token 统一：`src/styles/variables.css`（补齐 `--app-font-size-md/xl/2xl/3xl`）、`src/styles/tokens.css`（`--font-size-*` 桥接到 `--app-font-size*`）、`src/styles/utilities.css`、`src/styles/antd-theme.ts`（导出 `ANT_DESIGN_FONT_FAMILY`）、`src/views/price-compare/PriceCompareView.tsx`（`Watermark` 补齐 `fontFamily`）。
  - 全局样式收敛：`src/styles/layout-shell.css`（全局表单/弹层字体兜底不再局限于 `.app-shell`、移除 `.app-shell .ant-tag` 壳内外分叉、筛选区统一 `var(--app-font-size)`）、`src/styles/module-detail.css`（移除 `.module-detail-header__source-no` 的 `ui-monospace` 回退），并迁移了 11 个 CSS 文件共 122 处硬编码 `px` 字号与 4 处 TSX 硬编码字号。
  - 测试与门禁：`src/views/modules/components/module-row-identity-css.spec.ts`、新增全站门禁 `src/styles/typography-consistency-css.spec.ts`。
- **验证状态**：已通过全部静态门禁与 12 个样式/主题测试文件 62 条用例。

### 3. 顶部导航圆角浅蓝胶囊 + 轻量浅灰面包屑过渡带
- **改动文件**：
  - `src/styles/variables.css`（`--app-header-height: 52px`）
  - `src/styles/pages.css`（移除小屏 56px 倒挂）
  - `src/styles/layout.css`（移除冲突的 `.leo-top-menu` / `.app-top-menu-shell` 规则）
  - `src/styles/layout-shell.css`（52px 去阴影顶栏、胶囊菜单、30px `--theme-shell-bg` 浅灰面包屑）
  - `src/layouts/AppBreadcrumb.tsx`（`/` 分隔符）、`src/views/master-data/master-host-tabs.css`
  - `src/styles/page-chrome-css.spec.ts`、`src/layouts/AppBreadcrumb.spec.tsx`
- **验证状态**：已全部通过验证（`antd-lint-gate` `total=0`、`tsc -b`、3 个单测文件 14 条用例全绿、`biome check .` 仅既有警告、`eslint .`、`dead-code-check.mjs` 0 孤儿 0 死文案）。

---

## 三、全站审美诊断与设计收敛定位（已形成共识，待执行）

### 当前混杂的 5 种视觉风格
1. **贴边扁平「高频业务网格」风**（标准业务列表、`SalesContractFilterToolbar`、`QuoteRegionPage` 等）：白底铺满、`0px` 边距/圆角/阴影，靠 `1px` 细横线分段。
2. **现代「浅灰底 + 轻描边分层白卡」风**（`MarketSyncView`、销售订单新版详情 `module-detail.css`、`price-compare.css`、`document-flow.css` 及新版顶栏/面包屑）：浅灰底衬白卡或单块综合面板、无重阴影。
3. **传统「浮卡 + 重阴影 + 渐变装饰」风**（`DashboardView`、`CompanySettingsForm` 及全局 `.ant-card` 覆盖的 `box-shadow: var(--ant-box-shadow)`）。
4. **「ProPage 混血半贴边」风**（`FinanceOverviewView`、`ProjectOpeningBalanceView`、`CashLedgerView`、`InventoryView`：顶部飘着孤立 `.app-pro-page-extra` 按钮或贴边 Tabs）。
5. **「原生组件裸排」风**（用户/角色/打印模板/操作日志及旧详情页虚线表格 `1px dashed`）。

*(注：登录页 `src/styles/pages.css:264-410` 的深色工业科技风属于独立入口场景，与内部工作区不冲突，保持现状。)*

### 统一收敛目标：仅保留「骨架 A + 骨架 B」
淘汰第 3 / 4 / 5 种风格，全站页面收拢为两套标准骨架：

| 骨架类型 | 适用页面 | 视觉规范 |
| :--- | :--- | :--- |
| **骨架 A：贴边白底分段** | 业务单据、主数据、销售合同、财务概览、项目期初余额、资金台账、库存查询 | 纯白底满铺、`0px` 外边距、`0px` 圆角、**无阴影**；以 `1px` 细横线切分「筛选区 → 命令/指标条 → 表格 → 底栏」，消除顶部孤立按钮条 |
| **骨架 B：浅灰画布 + 轻描边纯白卡** | 工作台、系统设置 5 页（公司设置/用户账号/角色管理/打印模板/操作日志）、行情同步、报单比价、单据详情 | `--theme-shell-bg` 浅灰画布、统一 `16px` 外边距（大屏工作台可 `16px 20px`）、纯白卡片 + `1px` 浅描边 + 圆角、**彻底移除弹窗级重阴影与渐变光晕** |

---

## 四、待执行的 4 阶段详细改造方案

### 阶段一（P0）：全站基础去噪 & 止血

1. **移除全局 `.ant-card` 弹窗级重阴影 & 清理详情明细表虚线噪点**
   - `src/styles/layout-shell.css:1492-1495`：将 `.ant-card` 的 `box-shadow: var(--ant-box-shadow)` 改为 `box-shadow: none`（依赖卡片自身 `1px` 细描边，仅保留可交互 `hoverable` 卡片 hover 态轻投影）。
   - `src/styles/pages.css:57-80`：将 `.module-detail-table` 单元格边框从 `1px dashed var(--theme-card-border)` 改为 `1px solid var(--theme-border-subtle)`。
2. **侧边栏品牌区高度与顶栏拉齐（`68px` → `52px`）**
   - `src/styles/layout-shell.css:96-146`：`.leo-brand` 高度改为 `var(--app-header-height)`（`52px`），补充 `border-bottom: 1px solid var(--theme-border-subtle)` 与右侧 `.leo-header` 底线齐平；`.leo-brand-mark` 收敛为 `32px × 32px`；`.leo-menu` 高度同步改为 `calc(100dvh - var(--app-header-height))`。
3. **修复 4 个页面筛选区贴边零留白**
   - `src/styles/layout-shell.css:1373-1377`：为直接放 `<Space>` 的 `.module-grid-filter-region > .ant-space` 统一补齐 `padding: var(--space-sm) var(--space-md); width: 100%;`（不影响内部使用 `.module-filter-top` 的标准业务列表页）。
   - 一次修复：`src/views/sales-contracts/SalesContractFilterToolbar.tsx:112-167`、`src/views/master-data/QuoteRegionPage.tsx:176-203`、`src/views/master-data/LengthPremiumPage.tsx:187-214`、`src/views/master-data/ValueAliasPage.tsx:175-202`，与下方 `.module-grid-command-region` 的 `16px` 左缘齐平。
4. **修复项目期初余额 5 张指标卡孤儿换行 & 财务指标卡双层内边距**
   - `src/views/finance/ProjectOpeningBalanceToolbar.tsx:184-225` 与 `src/styles/layout-shell.css:1221-1237`：
     - 为 5 卡容器增加修饰类 `.finance-overview-summary--five`（`grid-template-columns: repeat(5, minmax(0, 1fr))`，窄屏响应式回落为 `repeat(auto-fit, minmax(180px, 1fr))`）；
     - 去掉 `.finance-overview-metric` 叠加在 `<Card size="small">` 外层的冗余 `padding: var(--space-sm) var(--space-md)`，消除卡片虚胖。
5. **修复库存查询 `<Tabs>` 贴边**
   - `src/views/inventory/InventoryView.tsx:494-508` 与 `src/styles/layout-shell.css:1304-1339`：为 `.inventory-page > .ant-tabs > .ant-tabs-nav` 补齐 `padding: 0 var(--space-md); margin-bottom: 0; background: var(--theme-surface);`，使页签与下方筛选栏 `16px` 左缘齐平。

---

### 阶段二（系统设置 5 页 UI + 交互全面重构）

#### 5 页统一设计规范
- **页面骨架**：统一使用**骨架 B**（`--theme-shell-bg` 底、`padding: var(--space-md)`、白底 `1px` 细描边圆角面板、无重阴影）。
- **页面标题原则**：面包屑已展示当前页名，5 页统一**不重复渲染可见 `h4` 大标题**（通过 `AppProPage` 等保留无障碍 `h1` 即可）。
- **工具栏规范**：统一「左侧筛选/搜索，右侧主操作按钮（主按钮置最右）」单行工具栏。
- **操作列与 loading**：表格行内操作收敛为**最多 2~3 个干净文字链接 + `更多 ▾` 下拉**，并改为**行级 loading（按当前 `mutatingId`）**，不再点击一行令整表按钮转圈。
- **弹窗规范**：按钮顺序统一**「取消在左、主按钮在右」**；能一屏或 Tab 切换完成的场景不再强迫用户走线性向导。

#### 逐页改造方案

1. **公司设置**
   - **涉及文件**：`src/views/system/CompanySettingsView.tsx`、`src/views/system/CompanySettingsForm.tsx`、`src/views/system/company-settings-page-shell.tsx`、`src/views/system/company-subject-list.tsx`、`src/views/system/company-settings-form-fields.tsx`、`src/styles/layout-shell.css:1020-1146`
   - **现状问题**：0 边距贴边；右侧「Card → Collapse → bordered Table → Input」四层套框；「刷新/保存」孤悬页面右上角与编辑区脱节；基础字段 3 项呈“2+1 缺角”；新增主体后无草稿条目与高亮反馈；脏状态仅依赖 `isDirtyRef` 切页时才弹窗打断；银行表空态与非空态「新增银行」按钮位置来回跳动。
   - **改造方案**：
     - 合并为**单块左右分栏白底工作台**（左侧固定 `280px` 主体列表 + `1px` 竖线 + 右侧自适应编辑区），拆除多层级套框；
     - 右侧顶部增加固定页头，显示当前主体名称 + 状态标签 +「未保存更改」实时轻提示（`isDirty` 改用 React state），并将**「刷新」「保存」直接放在右侧页头最右端**（注意同步检查/适配 `company-settings-page-shell.spec.tsx` 契约）；
     - 编辑区改为无折叠扁平分段（小标题 + `1px` 分割线）：基础资料 3 个字段改 `span={8}` 单行 3 列；结算银行账户顶部固定放「+ 添加银行账户」；
     - 点击「新增主体」时，左侧列表顶部立即呈现高亮的「新建主体（草稿）」条目，明确处于新建上下文。

2. **用户账号**
   - **涉及文件**：`src/views/system/UserAccountManagementView.tsx`、`src/views/system/UserAccountTableCard.tsx`、`src/views/system/UserAccountWizardModal.tsx`、`src/views/system/UserRoleAssignmentModal.tsx`、`src/views/system/wizard-footer-actions.tsx`、`src/views/system/useUserAccountManagement.ts`
   - **现状问题**：0 边距裸排；操作列 5 个异形按钮混拼；仅 5 个表单字段 + 1 个角色选择器却强拆 2 步向导（改手机号也要点“下一步”才能保存）；`WizardFooterActions` 按钮反序（主按钮在「取消」左侧）；`statusPending`/`deletePending` 全局共用导致单行操作整表转圈；独立「分配角色」弹窗缺有效权限预览。
   - **改造方案**：
     - 列表放进统一圆角白底单面板（左：搜索框 + 状态筛选；右：刷新 + 主按钮「新建用户」），下方接表格与分页；
     - 行内操作收敛为 `编辑 · 分配角色 · 更多 ▾`（重置密码 / 启用·禁用 / 删除），配合行级 `mutatingId` 控制单行 loading；
     - 废弃笨重的 2 步向导，改为**单屏分段 Modal 或 Drawer**：上方「基本信息（2 列紧凑表单）」，下方「角色分配 + 折叠式有效权限预览」，随时可直接保存；
     - 独立「分配角色」弹窗复用同一套角色选择 + 权限预览子块；修正 `WizardFooterActions` 按钮顺序为「取消在左、主按钮在右」（若废弃向导组件或函数，须同步清理死文件/死导出）。

3. **角色管理**
   - **涉及文件**：`src/views/system/RoleManagementView.tsx`、`src/views/system/RoleTableCard.tsx`、`src/views/system/RoleWizardModal.tsx`、`src/views/system/RolePermissionMatrixModal.tsx`、`src/views/system/RolePermissionMatrixEditor.tsx`、`src/views/system/useRoleManagement.ts`
   - **现状问题**：与用户页同样 0 边距裸排、5 按钮混搭及全表转圈；`RoleWizardModal` 宽 `1280px` 却在第一步只放 3 个输入框，拉出超长表单极度空洞；必须点完第二步才可保存；独立 `RolePermissionMatrixModal` 缺少模板快捷套用条。
   - **改造方案**：
     - 与用户账号完全同构的圆角白底单面板，行内操作收敛为 `配置权限 · 编辑 · 更多 ▾`（克隆 / 启用·禁用 / 删除）+ 行级 loading；
     - 将新建/编辑/克隆弹窗改造为**双 Tab 统一弹层（基本信息 | 权限配置）**：「基本信息」内容区限制 `max-width: 560px` 不再被 1280px 拉变形，**任意 Tab 下右下角均可直接点「保存」**；
     - 把「角色模板选择条 + 差异提示」抽离为共享子组件，同时接入编辑弹层与独立 `RolePermissionMatrixModal`；底部按钮统一「取消在左、保存在右」。

4. **打印模板**
   - **涉及文件**：`src/views/system/PrintTemplateView.tsx`、`src/views/system/PrintTemplateTableCard.tsx`、`src/views/system/PrintTemplateEditorModal.tsx`、`src/views/system/PrintTemplateBasicInfoCard.tsx`、`src/views/system/PrintTemplateContentCard.tsx`、`src/views/system/PrintTemplateHelpPanel.tsx`、`src/styles/pages.css:516-580`
   - **现状问题**：筛选控件被劈在右上（单据类型）和左上（搜索框）；左侧列表每项贴 4 个 Tag + 3 个图标，密度极低；右侧被 520px 高 `<pre>` 源码撑满；编辑视图全页替换后无页面标题且同时存在「返回」与「取消」两个重复按钮；帮助面板可用字段 Tag 不能点击复制。
   - **改造方案**：
     - 收拢为圆角白底单面板，**顶部统一工具栏**（左：单据类型选择器 + 搜索框；右：刷新 + 新建模板）；
     - **瘦身左侧模板列表项**：首行「模板名称 + 状态小圆点」，次行「`templateCode` · 引擎 · 同步方式」极简灰字元数据，移除每项 4 个彩色 Tag 与散落操作图标，行尾保留简洁激活/悬停操作；
     - **重构右侧详情区**：顶部放标题、状态与动作组（含 `PDF_FORM` 专用上传 JSON），下方用 `Segmented` / `Tabs` 切换「基础配置（3×3 无重框 `Descriptions` 网格）」与「模板源码」；
     - **优化全页编辑视图**：顶部栏统一为 `← 返回列表 | 新建/编辑打印模板（当前模板名）` + 右侧「保存」（去掉重复「取消」）；`PrintTemplateHelpPanel` 的字段 Tag 支持**一键点击复制**并提示已复制字段表达式。

5. **操作日志**
   - **涉及文件**：`src/views/system/OperationLogPage.tsx`、`src/views/system/operation-log-filters.tsx`、`src/views/system/operation-log-summary.tsx`、`src/views/system/operation-log-detail-drawer.tsx`、`src/views/system/operation-log-page.css`
   - **现状问题**：5 页中唯一重复画可见 `h4` 大标题；`.oplog-page` 无 `padding` 且缺 `overflow-y: auto` 导致超屏底部被截断无法滚动；8 个自由宽度筛选控件 + 2 按钮 + `Segmented` 折成 3 行；文本输入敲击键盘即实时触发双请求，右侧「查询」按钮形同虚设；6 张概览卡 `flex-start` 造成高度参差锯齿；表格左/右固定列过宽，并多出一列可被整行点击替代的固定「详情」按钮；抽屉同单据列表视觉平铺。
   - **改造方案**：
     - 去掉重复可见 `h4` 页面大标题；`.oplog-page` 补齐 `padding: var(--space-md); height: 100%; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable;`；
     - **重构筛选条**：默认仅占 1 行（左：`Segmented` 快捷筛选；中：关键词/单号 + 日期 + 「展开筛选 ▾」；右：查询 / 重置 / 导出 CSV / 刷新）；展开后为 4 列等宽高级筛选；**文本输入改草稿态，仅回车或点「查询」才提交请求**；
     - **概览带紧凑化**：改为单块等高横向白底条（左：4 项 KPI 竖线分隔；中：近 7 天迷你柱状图；右：Top 失败模块，统一约 `96px` 高，消除参差锯齿）；
     - 表格移除右侧冗余的固定 `详情` 操作列（整行可点击，行 hover 轻提示查看详情），仅保留时间左固定与结果右固定；
     - 抽屉内失败原因改为 `<Alert type="error" showIcon>` 高亮，同单据记录升级为可点击直接切换日志详情的竖向时间线。

---

### 阶段三（工作台 Dashboard 收敛为骨架 B）

- **涉及文件**：`src/views/dashboard/DashboardView.tsx`、`src/views/dashboard/DashboardGreetingHeader.tsx`、`src/views/dashboard/DashboardPendingMetrics.tsx`、`src/views/dashboard/DashboardModuleGrid.tsx`、`src/views/dashboard/DashboardFlowCard.tsx`、`src/styles/layout-shell.css:1497-2130`
- **具体改造**：
  1. **问候条去装饰 & 修复按钮悬空**：`.dashboard-greeting` 补 `flex: 1 1 auto; width: 100%;` 让「强制刷新」真正靠右对齐；移除 `.dashboard-header-band` 的 `120deg` 渐变底与 `.dashboard-greeting-avatar` 的 `6px` 外光晕，改纯白 `1px` 细描边卡片（内边距收敛为 `16px 20px`）。
  2. **7 张指标卡分组齐高 + 补色 + 对比度修复**：将 7 张卡按业务拆成两行满宽网格——**待处理（4 列等宽）**与**本月经营（3 列等宽）**；`.dashboard-metric-hint` 设固定 `min-height: 16px` 齐高；补齐 `.severity-month .dashboard-metric-icon` 柔和语义色；将 `.dashboard-recent-badge.is-pending / .is-done`（`layout-shell.css:1744-1752`）文字改用高对比语义色 `--color-warning-active` / `--color-success-active`。
  3. **右侧「全部模块」去孤儿行 & 防截字**：`.dashboard-workplace-layout` 右侧边栏调整为 `minmax(280px, 360px)`，`.dashboard-module-grid` 改为固定 **2 列横向紧凑磁贴**（左侧 icon + 右侧文字省略保护），消除采购链/销售链 4 项分组出现的“3+1 孤儿行”。
  4. **拆除流程弹窗双重套框**：`DashboardModuleGrid.tsx:219-227` 的 `<Modal>` 内直接渲染无 `<Card>` 外框、无重复标题和折叠按钮的 `.dashboard-flow-lanes`（`DashboardFlowCard` 可保留用于卡片场景或接受 `bare` 模式）。

---

### 阶段四（财务页去孤儿按钮条 & 双模式顶栏统一）

1. **消灭财务 3 页顶部的孤立 `.app-pro-page-extra` 灰条**
   - `src/views/finance/FinanceOverviewView.tsx:170-191` + `src/views/finance/finance-overview-filters.tsx:155-171`：把右上角孤立「刷新」按钮收入 `.finance-filter-actions`。
   - `src/views/finance/ProjectOpeningBalanceView.tsx:19-72` + `src/views/finance/CashLedgerView.tsx:290-413`：把「新建 / 导出 / 刷新」收进白底工具/筛选动作区，并移除 `src/styles/layout-shell.css:1271-1274` 中 `.cash-ledger-filters` 的 `max-height: min(38dvh, 280px); overflow-y: auto;`，避免筛选区内部出滚动条。
   - `src/styles/pro-components.css:22-28`：规范 `.app-pro-page-extra` 内边距，防止残留场景贴边。
2. **统一顶部导航与侧边导航的顶栏右侧造型**
   - `src/layouts/AppTopNavigationHeader.tsx:99-129`、`src/layouts/AppSideNavigationHeader.tsx:60-101`、`src/layouts/AppLayout.tsx`、`src/styles/layout-shell.css:674-805`：
   - 抽离共享的「时钟 + 头像双行用户胶囊」组件，侧边导航头部复用同一用户胶囊，去掉侧栏中与顶部不搭的两枚 `Tag` 徽标与独立齿轮图标按钮；后端在线/离线状态改为极简圆点/微标指示，传入 `currentUserLoginName` 并保留完整无障碍 `aria-label`。

---

### 明确暂不纳入本轮范围
- 其余 18 个业务模块的单据详情页迁移至销售订单「方案 B」卡片式布局（需逐模块整理字段，另立专项）；
- 财务/库存筛选器由顶对齐标签改造为标准 4 列 104px 左对齐网格；
- 登录页视觉风格改造。

---

## 五、关键技术约束与防踩坑清单

1. **工具命令路径**：默认 PATH 无 `pnpm`，需在 `/home/instance/Gemini/aries` 下直接运行：
   - `./node_modules/.bin/vitest run ...`
   - `node scripts/antd-lint-gate.mjs`（内部已设 `XDG_CONFIG_HOME=/tmp`）
   - `./node_modules/.bin/tsc -b`
   - `./node_modules/.bin/biome check .`
   - `./node_modules/.bin/eslint .`
   - `node scripts/dead-code-check.mjs`
2. **局部运行 antd CLI**：手动执行 `./node_modules/.bin/antd` 时必须带环境变量 `XDG_CONFIG_HOME=/tmp`。
3. **Ant Design v6 规范**：修改任何 antd 组件前必须先阅读 `/home/instance/Gemini/.agents/skills/antd/SKILL.md` 遵循 antd v6 API 规范（如 `Modal` `destroyOnHidden`、`Space` `orientation`、v6 语义化 token）。
4. **不可破坏的现有测试契约**：
   - `src/styles/page-chrome-css.spec.ts` 锁定了 `.leo-content-inner` 与 `.leo-content-inner .ant-pro-page-container-children-container` 的 `padding: 0;`（禁止回改全局内容区 padding，必须在页面级容器中补留白）；
   - `src/styles/typography-consistency-css.spec.ts` 禁止在受检样式与组件中引入硬编码 `px` 字号（所有新增字号必须使用 `--app-font-size*` CSS 变量）；
   - `src/views/system/company-settings-page-shell.spec.tsx` 等现有组件单测若因结构重构而变更 DOM，须同步更新对应断言。
5. **死代码与双语门禁**：`scripts/dead-code-check.mjs` 会拦截**任何新增的零引用文件（孤儿文件）与零引用 i18n key（死文案）**；删除/替换向导组件或精简文案时，必须同步移除废弃文件与未使用的双语 key（`src/locales/zh-CN.ts` 与 `src/locales/en-US.ts` 保持严格对齐），并运行 `locale-keys.spec.ts`。
6. **工作区安全规则**：
   - 回复、评审与提交说明使用中文，代码/路径/标识符/命令/报错原文保持原样；
   - 固定端口：前端 `3100`、后端 `11211`；
   - 正式提交须使用 PGP 签名（禁止 `--no-gpg-sign`），未经用户明确指示不提交、不推送远端。

---

## 六、下一会话启动提示与每阶段验证命令

### 推荐下一会话启动提示（可直接复制）
> 请先阅读交接文档 `aries/docs/2026-12-08-ui-layout-settings-handoff.md`，确认仓库状态（注意不要动那 8+1 个既有无关未提交文件），然后按文档中的「阶段一（基础去噪止血）→ 阶段二（系统设置 5 页 UI/交互重构）→ 阶段三（工作台收敛）→ 阶段四（财务去孤儿条与顶栏统一）」先整理 Plan 并按步骤实施，每完成一阶段跑全套门禁验证。

*(若想先只改前面两步，把后半句改为“先执行阶段一 + 阶段二”。)*

### 每阶段完成后的验证命令清单
```bash
cd /home/instance/Gemini/aries

# 1. 定向跑受影响的样式与视图单测（示例，按阶段增删具体 spec）
./node_modules/.bin/vitest run \
  src/styles/page-chrome-css.spec.ts \
  src/styles/typography-consistency-css.spec.ts \
  src/views/system/OperationLogPage.spec.tsx \
  src/views/system/company-settings-page-shell.spec.tsx \
  src/views/system/CompanySettingsForm.spec.tsx \
  src/views/system/RolePermissionMatrixEditor.spec.tsx \
  src/views/master-data/QuoteRegionPage.spec.tsx \
  src/views/master-data/LengthPremiumPage.spec.tsx \
  src/views/master-data/ValueAliasPage.spec.tsx

# 2. 全站静态与基线门禁（必须全部通过）
node scripts/antd-lint-gate.mjs
./node_modules/.bin/tsc -b
./node_modules/.bin/biome check .
./node_modules/.bin/eslint .
node scripts/dead-code-check.mjs
git status --short --branch
```
