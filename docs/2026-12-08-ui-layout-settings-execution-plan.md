# UI 布局统一与设置 5 页重构 — 执行 Plan（团队并行版）

**制定日期**：`2026-12-08`
**上游交接文档**：`aries/docs/2026-12-08-ui-layout-settings-handoff.md`
**涉及仓库**：仅前端 `aries/`（`leo/` 不改动）

---

## 零、基线（Lead 已实测，2026-12-08 22:59）

| 门禁 | 基线状态 |
| :--- | :--- |
| `node scripts/antd-lint-gate.mjs` | `total=0` ✅ |
| `./node_modules/.bin/tsc -b` | 无错误 ✅ |
| `node scripts/dead-code-check.mjs` | 孤儿文件 0 / 死文案 0 ✅ |
| `./node_modules/.bin/eslint .` | exit 0 ✅ |
| `./node_modules/.bin/biome check .` | 252 条**既有** warning（无 error）✅ |
| `vitest run src/styles/ src/views/system/` | 28 files / 187 tests 全绿 ✅ |

**git 现场**：`main...origin/main [ahead 7]`，`HEAD = af5e1a80`。

### 严禁触碰的 8 + 1 个既有无关未提交文件

> 任何阶段、任何成员都不得修改、覆盖、回滚这 9 个路径。改到即视为破坏交付。

1. `src/styles/row-drag-sort.css`
2. `src/styles/row-drag-sort-css.spec.ts`（untracked）
3. `src/views/price-compare/SheetPanel.tsx`
4. `src/views/price-compare/collab/useQuoteSheetCollab.ts`
5. `src/views/price-compare/collab/useQuoteSheetCollab.spec.tsx`
6. `src/views/price-compare/sheet-snapshot.ts`
7. `src/views/price-compare/useSheetsStore.ts`
8. `src/views/price-compare/useSheetsStore.test.ts`
9. `docs/2026-12-08-ui-layout-settings-handoff.md`（untracked，交接文档本体）

---

## 一、并行策略与写域划分

`layout-shell.css`（3068 行）被阶段一 / 阶段二(公司设置) / 阶段三(工作台) / 阶段四(财务+顶栏) 同时需要，
**它同一时刻只允许一个所有者**。因此采用「单文件时间片串行 + 其余文件并行」：

```
时间轴 ──────────────────────────────────────────────────────────►

Lead        ├─ 阶段一（layout-shell.css / pages.css / pro-components.css / 4 个筛选区页面）
            ├─ i18n 唯一所有者（src/locales/*.ts，全程独占）
            └─ 每阶段全套门禁 + 最终复核

sys-company    ├─[立刻] recon + i18n 清单 + 公司设置 TSX 重构
               └─[阶段一交付后] layout-shell.css §company-settings 段（此期间唯一所有者）

sys-users-roles ├─[立刻] recon + i18n 清单 + 用户账号 / 角色管理 TSX + 新建页面级 CSS
                └─ 全程不碰 layout-shell.css / pages.css

sys-print-oplog ├─[立刻] recon + i18n 清单 + 打印模板 / 操作日志 TSX + operation-log-page.css
                └─[Lead 的 pages.css 改动落地后] pages.css §print-template 段

dashboard-finance ├─[立刻] recon + i18n 清单 + dashboard / finance / 顶栏 TSX
                  └─[sys-company 交付后] layout-shell.css §dashboard / §finance / §header 段（此期间唯一所有者）
```

### 写域矩阵（互斥，唯一）

| 成员 | 独占写域 | 绝对禁区 |
| :--- | :--- | :--- |
| `lead` | `src/styles/layout-shell.css`（阶段一期间）、`src/styles/pages.css`（阶段一期间）、`src/styles/pro-components.css`、`src/locales/zh-CN.ts`、`src/locales/en-US.ts`、4 个筛选区页面文件、本文档 | 其余成员写域 |
| `sys-company` | `src/views/system/CompanySettingsView.tsx`、`CompanySettingsForm.tsx`、`company-settings-*`、`company-subject-list*`、`use-company-settings-mutations.ts`、`company-settings-view-utils.ts`；**阶段二期间** `layout-shell.css` §company-settings 段 | `src/locales/*`、其他页面文件 |
| `sys-users-roles` | `src/views/system/UserAccount*.tsx`、`Role*.tsx`、`wizard-footer-actions.tsx`、`account-panels.tsx`、`EffectivePermissionsPreview.tsx`、`useUserAccountManagement.ts`、`useRoleManagement.ts`、`role-form-utils.ts`、`role-permission-utils.ts`、`permission-domains.ts`、`permission-templates.ts`、新建 `src/views/system/user-role-page.css` | `layout-shell.css`、`pages.css`、`src/locales/*` |
| `sys-print-oplog` | `src/views/system/PrintTemplate*.tsx`、`print-template-*.ts(x)`、`usePrintTemplateView.ts`、`OperationLogPage*`、`operation-log-*`、`operation-log-page.css`；**阶段二期间** `pages.css` §print-template 段 | `layout-shell.css`、`src/locales/*` |
| `dashboard-finance` | `src/views/dashboard/*`、`src/views/finance/*`、`src/layouts/AppTopNavigationHeader.tsx`、`AppSideNavigationHeader.tsx`、`AppHeaderUserCapsule.tsx`(新建)；**阶段三/四期间** `layout-shell.css` §dashboard/§finance/§header 段 | `src/locales/*`、`pro-components.css` |

### i18n 铁律

- **只有 Lead 能改 `src/locales/zh-CN.ts` / `en-US.ts`**（两个文件必须严格同构，`locale-keys.spec.ts` 校验）。
- 成员在动手前把「需要新增的 key 清单」（`命名空间.键名` + zh 文案 + en 文案）发给 Lead；Lead 添加并回执后才可用。
- 优先复用既有 key（`common.*` 已有 `more / expand / collapse / save / cancel / confirm / reset / refresh / actions / status / keyword …`）。
- 成员删掉不再使用的文案时，必须在交付报告里列出「变成死文案的 key」，由 Lead 同步删除，否则 `dead-code-check.mjs` 会红。

---

## 二、阶段一（P0）：全站基础去噪 & 止血 — 所有者 `lead`

1. **`.ant-card` 去弹窗级重阴影** — `layout-shell.css`：`box-shadow: var(--ant-box-shadow)` → `none`，仅保留 `hoverable` 卡片 hover 轻投影。
2. **明细表虚线噪点清理** — `pages.css`：`.module-detail-table` 单元格 `1px dashed` → `1px solid var(--theme-border-subtle)`。
3. **侧边栏品牌区 68px → 52px** — `.leo-brand` 高 `var(--app-header-height)` + `border-bottom`；`.leo-brand-mark` 32×32；`.leo-menu` 高度 `calc(100dvh - var(--app-header-height))`。
4. **筛选区贴边零留白** — `.module-grid-filter-region > .ant-space` 补 `padding` + `width: 100%`；并修 4 页：`SalesContractFilterToolbar.tsx`、`QuoteRegionPage.tsx`、`LengthPremiumPage.tsx`、`ValueAliasPage.tsx`。
5. **项目期初余额 5 卡孤儿换行 + 指标卡双层内边距** — `.finance-overview-summary--five` + `.finance-overview-metric` 去冗余 padding。
6. **库存查询 `<Tabs>` 贴边** — `.inventory-page > .ant-tabs > .ant-tabs-nav` 补 `padding: 0 var(--space-md); margin-bottom: 0; background: var(--theme-surface);`。
7. **【Lead 追加】骨架 B / 骨架 A 公共基座**（供阶段二/三/四直接消费，避免后续成员改全局文件）：
   - `.settings-standard-page` → 补 `padding: var(--space-md); background: var(--theme-shell-bg);`
   - 新增共享类 `.surface-panel`（白底 + `1px var(--theme-card-border)` + 圆角 + 无阴影）、`.surface-toolbar` + `.surface-toolbar__main` / `.surface-toolbar__actions`（单行工具栏：左筛右操作）。
   - `.app-pro-page-extra`（`pro-components.css`）补内边距规范化，防止残留场景贴边。
8. **【Lead 追加】`.module-page-stack` 与页面级留白规范化**，供财务页复用。

**阶段一验收**：`antd-lint-gate` / `tsc -b` / `biome` / `eslint` / `dead-code` / `vitest src/styles` 全绿；`page-chrome-css.spec.ts`、`filter-toolbar-spacing-css.spec.ts`、`typography-consistency-css.spec.ts` 必须保持通过。

---

## 三、阶段二：系统设置 5 页 UI + 交互重构

### 5 页统一规范（全员一致）

- **骨架 B**：`--theme-shell-bg` 画布 + `padding: var(--space-md)`，内容装进**白底 `1px` 细描边圆角单面板**（`.surface-panel`），无重阴影。
- **不重复可见大标题**：面包屑已展示页名；`AppProPage` 的 `title`/`description` 已被 `.app-pro-page-accessible-header` 视觉隐藏（仅留无障碍 `h1`），页面内**不再渲染可见 `<Typography.Title>`**。
- **工具栏**：统一单行「左侧筛选/搜索 → 右侧操作，主按钮置最右」。
- **行内操作**：最多 2~3 个文字链接 + `更多 ▾` 下拉；**行级 loading**（按当前 `mutatingId`），禁止整表转圈。
- **弹窗**：按钮顺序统一「取消在左、主按钮在右」；能一屏/Tab 完成的场景不再走线性向导。

### 逐页负责人

| 页 | 负责人 | 关键改造 |
| :--- | :--- | :--- |
| 公司设置 | `sys-company` | 单块左右分栏白底工作台（左 280px 主体列表 + 1px 竖线 + 右编辑区）；右侧固定页头（主体名 + 状态 + 「未保存更改」+ 刷新/保存）；编辑区无折叠扁平分段；基础 3 字段 `span={8}` 单行；银行账户顶部固定「+ 添加银行账户」；新增主体立即出现「新建主体（草稿）」高亮条目 |
| 用户账号 | `sys-users-roles` | 统一圆角白底单面板；行内 `编辑 · 分配角色 · 更多 ▾`（重置密码/启用·禁用/删除）+ 行级 `mutatingId`；废弃 2 步向导 → 单屏分段 Modal/Drawer（基本信息 2 列 + 角色分配 + 折叠有效权限预览）；`WizardFooterActions` 按钮反序修正（或废弃并清理死文件/死导出） |
| 角色管理 | `sys-users-roles` | 与用户页同构单面板；行内 `配置权限 · 编辑 · 更多 ▾`（克隆/启用·禁用/删除）+ 行级 loading；新建/编辑/克隆弹窗 → 双 Tab（基本信息 \| 权限配置），基本信息 `max-width: 560px`，任意 Tab 右下角可直接保存；「角色模板选择条 + 差异提示」抽为共享子组件，同时接入编辑弹层与 `RolePermissionMatrixModal`；底部「取消在左、保存在右」 |
| 打印模板 | `sys-print-oplog` | 圆角白底单面板 + 顶部统一工具栏（左：单据类型 + 搜索；右：刷新 + 新建模板）；左列表项瘦身（首行名称 + 状态圆点，次行 `templateCode · 引擎 · 同步方式` 灰字，去掉 4 个 Tag 与散落图标）；右详情区顶部标题/状态/动作组，下方 `Segmented`/`Tabs` 切「基础配置（3×3 无重框 Descriptions）」与「模板源码」；全页编辑视图顶栏统一 `← 返回列表 \| 新建/编辑打印模板（模板名）` + 右侧「保存」（去重复「取消」）；帮助面板字段 Tag 支持一键复制并提示 |
| 操作日志 | `sys-print-oplog` | 去掉重复可见 `h4`；`.oplog-page` 补 `padding: var(--space-md); height: 100%; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable;`；筛选条默认 1 行（左 Segmented；中 关键词/单号 + 日期 + 展开筛选；右 查询/重置/导出 CSV/刷新），展开为 4 列等宽；**文本输入改草稿态，仅回车或点「查询」提交**；概览带紧凑化（单块等高 ~96px：4 项 KPI 竖线分隔 + 近 7 天迷你柱状图 + Top 失败模块）；表格去掉右侧固定「详情」列（整行可点，hover 轻提示）；抽屉失败原因改 `<Alert type="error" showIcon>`，同单据记录改可点击竖向时间线 |

---

## 四、阶段三：工作台收敛为骨架 B — 所有者 `dashboard-finance`

1. 问候条去装饰 & 修按钮悬空：`.dashboard-greeting` 补 `flex: 1 1 auto; width: 100%`；移除 `.dashboard-header-band` 的 `120deg` 渐变与 `.dashboard-greeting-avatar` 的 `6px` 光晕，改纯白 `1px` 细描边卡（内边距 `16px 20px`）。
2. 7 张指标卡分组齐高 + 补色 + 对比度：拆成 `待处理（4 列等宽）` 与 `本月经营（3 列等宽）` 两行满宽网格；`.dashboard-metric-hint` 固定 `min-height: 16px`；补 `.severity-month .dashboard-metric-icon` 柔和语义色；`.dashboard-recent-badge.is-pending / .is-done` 文字改高对比语义色 `--color-warning-active` / `--color-success-active`。
3. 右侧「全部模块」去孤儿行：`.dashboard-workplace-layout` 右栏 `minmax(280px, 360px)`；`.dashboard-module-grid` 固定 2 列横向紧凑磁贴（左 icon + 右文字省略保护），消除「3+1 孤儿行」。
4. 拆除流程弹窗双重套框：`DashboardModuleGrid.tsx` 的 `<Modal>` 内直接渲染无 `<Card>` 外框、无重复标题、无折叠按钮的 `.dashboard-flow-lanes`（`DashboardFlowCard` 保留卡片场景或接受 `bare` 模式）。

---

## 五、阶段四：财务去孤儿条 & 顶栏统一 — 所有者 `dashboard-finance`（Lead 复核）

1. 消灭财务 3 页顶部孤立 `.app-pro-page-extra` 灰条：
   - `FinanceOverviewView.tsx` + `finance-overview-filters.tsx`：右上角「刷新」收入 `.finance-filter-actions`。
   - `ProjectOpeningBalanceView.tsx` + `CashLedgerView.tsx`：「新建/导出/刷新」收进白底工具/筛选动作区；移除 `.cash-ledger-filters` 的 `max-height` + `overflow-y`。
2. 统一顶部导航与侧边导航的顶栏右侧造型：抽离共享「时钟 + 头像双行用户胶囊」组件，侧边导航头部复用同一胶囊；去掉侧栏两枚 `Tag` 徽标与独立齿轮按钮；后端在线/离线改极简圆点/微标；传入 `currentUserLoginName` 并保留完整 `aria-label`。

---

## 六、每阶段验收命令

```bash
cd /home/instance/Gemini/aries

# 定向单测（按阶段增删）
./node_modules/.bin/vitest run \
  src/styles/ \
  src/views/system/ \
  src/views/dashboard/ \
  src/views/finance/ \
  src/layouts/ \
  src/views/master-data/

# 全站静态与基线门禁（必须全部通过）
node scripts/antd-lint-gate.mjs
./node_modules/.bin/tsc -b
./node_modules/.bin/biome check .
./node_modules/.bin/eslint .
node scripts/dead-code-check.mjs
git status --short --branch
```

### 阶段末必须人工复核的红线

- `git status` 中那 9 个禁区路径**内容零变化**（`git diff --stat` 对比基线快照）。
- `src/locales/zh-CN.ts` 与 `en-US.ts` **键集合完全一致**。
- 无新增硬编码 `px` 字号（`typography-consistency-css.spec.ts`）。
- `.leo-content-inner` 与 `.ant-pro-page-container-children-container` 仍为 `padding: 0`（`page-chrome-css.spec.ts`）。
