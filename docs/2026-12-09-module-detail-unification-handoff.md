# 全站布局收敛完工基线与业务模块详情页统一交接文档

**交接日期**：`2026-12-09`  
**涉及仓库**：仅前端 `aries/`（后端 `leo/` 全程零改动）  
**分支与提交基线**：`main...origin/main [ahead 12]`，`HEAD = 76cdbaea`（均为本地 PGP 签名提交，未推送远端）

**上游文档（已入库）**：
- `docs/2026-12-08-ui-layout-settings-handoff.md`
- `docs/2026-12-08-ui-layout-settings-execution-plan.md`
- `docs/2026-12-08-ui-layout-settings-handoff-executed.md`

---

## 一、交接概览与最近提交基线

前端「字体统一 + 导航胶囊与面包屑 + 全站骨架 A/B 收敛 + 系统设置 5 页重构 + 工作台/财务收口 + 复核补强」已全部完成并经全量门禁、定向单测与真机核验落地提交。工作树现已干净收口，下一会话可直接承接**「剩余 8 个业务模块详情页统一」专项**（或顺手清理非阻塞收尾项）。

### 最近 5 笔关键提交（由新到旧）

| Hash | 提交信息 | 核心范围 |
| :--- | :--- | :--- |
| `76cdbaea` | `fix(ui): 修复布局复核发现的角色状态、抽屉断字、期初表与顶栏胶囊无障碍问题` | 7 项复核补强（角色 `STATUS` 键、`AppHeaderUserCapsule` 无障碍与单测、日志抽屉跨列、期初表壳层对齐、交接文档第十节） |
| `e134b295` | `style(ui): 全站布局收敛为骨架 A/B 并重构系统设置 5 页与工作台财务页` | 全站四阶段重构（63 文件：骨架 A/B 基座、系统设置 5 页、工作台、财务 3 页、双模式顶栏） |
| `44eea93a` | `docs(layout): 新增全站布局收敛与系统设置重构交接文档` | 上一轮布局与设置重构交接文档 |
| `38331525` | `style(ui): 全站统一字体字号体系并重构顶部导航胶囊与浅灰面包屑` | 字体变量统一、`typography-consistency-css.spec.ts`、52px 顶栏胶囊与浅灰面包屑 |
| `40060993` | `feat(select): 移除商品选择框最近常用排序并在个人设置新增下拉最近常用开关` | 商品选择器恢复原排序、个人设置下拉开关 |

---

## 二、工作区红线：严禁触碰的既有无关未提交文件（8 个）

以下 8 个文件（7 个 `M` + 1 个 `??`）属于工作区内另一条并行工作线，**严禁修改、暂存、提交或回滚**；提交前后均需用 `sha256sum -c /home/instance/Gemini/tmp/ui-baseline/forbidden.sha256` 校验保持 `OK`：

- `src/styles/row-drag-sort.css`（`M`）
- `src/styles/row-drag-sort-css.spec.ts`（`??`）
- `src/views/price-compare/SheetPanel.tsx`（`M`）
- `src/views/price-compare/collab/useQuoteSheetCollab.ts`（`M`）
- `src/views/price-compare/collab/useQuoteSheetCollab.spec.tsx`（`M`）
- `src/views/price-compare/sheet-snapshot.ts`（`M`）
- `src/views/price-compare/useSheetsStore.ts`（`M`）
- `src/views/price-compare/useSheetsStore.test.ts`（`M`）

---

## 三、已确立且验证通过的视觉与工程基座

### 1. 两套标准页面骨架（新改造严禁另起炉灶）
- **骨架 A（贴边白底分段）**：业务单据、主数据、销售合同、财务 3 页、库存查询（纯白铺满、0 外边距/圆角、无阴影、`1px` 细横线分段）。
- **骨架 B（浅灰画布 + 轻描边纯白卡）**：工作台、系统设置 5 页、行情同步、报单比价、单据详情（定义在 `src/styles/layout-shell.css` 的共享类：`.settings-standard-page`、`.surface-panel`、`.surface-toolbar`、`.surface-toolbar__main`、`.surface-toolbar__actions`、`.surface-panel__body`、`.surface-panel__section-title`）。
- *(注：登录页深色工业科技风属独立入口，维持现状。)*

### 2. 详情页既有视觉基座
- `src/styles/module-detail.css` 已完整定义方案 B 卡片式详情视觉语言：
  - `.module-detail-surface` / `.module-detail-surface--plan-b`（浅灰画布底板，`padding: 16px`，`gap: 16px`）
  - `.module-detail-card`（`1px` 浅描边白卡，`border-radius: 8px`，无重阴影）
  - `.module-detail-header*`（返回/关闭入口、标题、单号、状态小圆点标签、来源单据 chip、元信息、动作组）
  - `.module-detail-field-grid` + `--module-detail-field-label-width: 104px`（信息字段等宽网格）

### 3. 最新门禁基线（截至 `76cdbaea`）
- `node scripts/antd-lint-gate.mjs`：`total=0`（deprecated 0 / a11y 0 / usage 0 / performance 0）
- `./node_modules/.bin/tsc -b`：0 error
- `./node_modules/.bin/biome check .`：0 error（仅既有 baseline 252 warnings）
- `./node_modules/.bin/eslint .`：exit 0
- `node scripts/dead-code-check.mjs`：`孤儿文件 0（基线 0）｜死文案 0（基线 0）`
- 定向单测（`page-chrome-css`、`typography-consistency-css`、`locale-keys`、`layouts/`、`system/`、`finance/`、`dashboard/`）：**42 个文件 / 272 条用例全绿**
- 禁区文件哈希（`/home/instance/Gemini/tmp/ui-baseline/forbidden.sha256`）：**9/9 OK**

---

## 四、下一专项：「业务模块详情页统一」摸底真相（纠正过时口径）

### 1. 纠偏：交易单据已全部完成迁移
代码注释里多处仍写着“*当前仅销售订单使用方案 B，其余 18 个未迁*”，实查配置源码已严重过时。**11 个交易单据模块**实际上已全部配置 `detailLayout: 'inline'`（方案 B）：

| 分组 | 已是方案 B（`detailLayout: 'inline'`）的 11 个模块 |
| :--- | :--- |
| **采购链** | `purchase-order`（`src/config/business-pages/operations/purchase-order-page.ts`）、`purchase-inbound`（`purchase-inbound-page.ts`）、`purchase-return`（`purchase-return-page.ts`） |
| **销售链** | `sales-order`（`sales-order-page.ts`）、`sales-outbound`（`sales-outbound-page.ts`）、`sales-return`（`sales-return-page.ts`） |
| **物流** | `freight-bill`（`freight-operations.ts`） |
| **对账与资金** | `customer-statement`（`customer-statement-page.ts`）、`freight-statement`（`freight-statement-page.ts`）、`receipt`（`receipt-page.ts`）、`payment`（`payment-page.ts`） |

### 2. 真正仍停留在旧版详情的仅剩 8 个业务页面（本专项唯一目标）

1. **目标 A：1 个独立实现弹层 —— 销售合同**
   - 文件：`src/views/sales-contracts/SalesContractDetailOverlay.tsx`（118 行，由 `SalesContractPage.tsx` 挂载）
   - 现有明显缺陷：
     - `<WorkspaceOverlay title={t('modules.detail.titleSuffix')}>` 仅显示「详情」，缺主体模块名与合同名称；
     - 报错仅渲染裸 `<Tag color="red">`，无 `AppResult` 重试入口；
     - 正文直接放裸 `<Descriptions column={2} size="small" bordered>`，没有浅灰底板（`.module-detail-surface--plan-b`）、白卡容器（`.module-detail-card`）与顶栏卡；
     - 核心指标（合同总金额 `totalAmount`、总吨位 `totalTonnage`）混在普通表格单元格里，层级不突出。

2. **目标 B：7 个主数据模块（均走 `ModuleRecordDetailContent` 缺省 `descriptions` 分支）**
   1. `customer` — `src/config/business-pages/master/customer-page.ts`
   2. `supplier` — `src/config/business-pages/master/supplier-page.ts`
   3. `carrier` — `src/config/business-pages/master/carrier-page.ts`
   4. `project` — `src/config/business-pages/master/project-page.ts`（含 `detailExtras` 渲染 `ProjectOpeningBalanceDetailSection`，且有 `project-page.spec.ts` 锁定 `detailFields` 键）
   5. `warehouse` — `src/config/business-pages/master/master-warehouse-pages.ts`
   6. `material` — `src/config/business-pages/master/material-page.ts`
   7. `material-categories` — `src/config/business-pages/master/material-categories-page.ts`

   *(注：`src/config/business-pages/master/master-settlement-company-pages.ts` 仅保留 `company-setting` 兼容配置，实际已由独立页面 `CompanySettingsView` 承载，不走业务网格详情弹层。)*

### 3. 顺带需清理的 4 处过时注释
- `src/styles/module-detail.css:11-12`
- `src/views/modules/components/ModuleRecordDetailContent.tsx:292,350`
- `src/views/modules/components/ModuleRecordDetailInline.tsx:284,311`
- `src/locales/zh-CN.ts:1183`

---

## 五、推荐实施路线与关键架构防坑点

### Step A：升级销售合同详情弹层（低风险，建议先做）
- **改造文件**：`src/views/sales-contracts/SalesContractDetailOverlay.tsx`（及单测 `SalesContractPage.spec.tsx`）
- **要点**：
  1. 修正弹层标题为完整合同详情标题（避免只剩“详情”二字）；
  2. 套用 `.module-detail-surface.module-detail-surface--plan-b` + `.module-detail-card`：
     - 顶部身份卡：合同名称 + 合同编号 + 状态标签 + 客户/项目上下文；
     - 轻量核心指标条：合同总金额、合同总吨位；
     - 信息区：用清晰无重框字段网格（参考 `module-detail.css`）承载签署日期、起止日期、备注；
  3. 加载失败态改用 `<AppResult status="error">` 并接入 `onClick={() => void detailQuery.refetch()}` 重试按钮。

### Step B：统一 7 个主数据模块的卡片式详情（需先确认 3 个架构坑点）
- **视觉定位**：主数据没有订单流金额/开票核销逻辑，不强套交易单据的 4 张 KPI 指标卡；统一做成**「顶栏身份卡（编码 + 名称 + 状态）+ 清晰字段网格信息卡（必要时轻分组）」**，彻底淘汰带边框双列 `Descriptions`。
- **动手前必须先读源码并处理好的 3 个坑点**：
  1. **无明细列时的动作按钮落点**：在 `ModuleRecordDetailContent.tsx:300-339` 的 `if (isPlanB)` 分支里，`detailActions`（如关闭/打印等）只传给了 `ModuleItemsPanel`（有明细行/明细列时才渲染 `itemsContent`）；而 7 个主数据模块均没有明细列（`hasItemColumns === false`、`itemsContent === null`）。切到方案 B 或新主数据卡分支前，必须确认动作按钮不会悄然消失，也不与 `WorkspaceOverlay` 右上角 `×` 重复。
  2. **`ModuleDetailHeader` 对主数据身份字段与隐藏键的处理**：先读取 `ModuleDetailHeader.tsx` 和 `useModuleRecordHelpers.ts`，核实 `customerCode`/`customerName`、`carrierCode`/`carrierName`、`materialCode`/`materialName` 等主数据编码/名称键是否能正确展示到顶栏，并合理设置 `detailInfoHiddenKeys` 防止顶栏和下方字段网格重复。
  3. **`project-page.ts` 附加区与既有单测护栏**：`project-page.ts:301` 通过 `renderDetailExtras` 挂了 `ProjectOpeningBalanceDetailSection`，且 `src/config/business-pages/master/project-page.spec.ts:114` 会校验 `detailFields` 键清单；同时 `src/views/modules/components/ModuleDetailBody.spec.tsx` 锁定了 `buildModuleDetailBodyModel` 对方案 B vs 缺省 `descriptions` 的字段过滤语义。任何分支重构必须同步校验并更新对应断言。

### Step C（可选收尾，来自上一交接文档第七节）
- 如有余力，可顺手处理：`UserAccountWizardModal.tsx` / `RoleWizardModal.tsx` / `role-wizard-model.ts` 文件与导出去 `Wizard` 命名；或在 dev server 真机登录切换服务端个人设置中的侧边导航模式目检 `AppHeaderUserCapsule`。

---

## 六、工程环境、约束与门禁防线

1. **包管理与脚本命令**：默认 PATH 无 `pnpm`，需在 `/home/instance/Gemini/aries` 下直接执行：
   - `./node_modules/.bin/vitest run <paths>`
   - `node scripts/antd-lint-gate.mjs`（脚本内部已带 `XDG_CONFIG_HOME=/tmp`）
   - `./node_modules/.bin/tsc -b`
   - `./node_modules/.bin/biome check .`
   - `./node_modules/.bin/eslint .`
   - `node scripts/dead-code-check.mjs`
2. **antd v6 规范**：手动运行本地 `./node_modules/.bin/antd` 须设 `XDG_CONFIG_HOME=/tmp`；修改任何 antd 组件前必须阅读 `/home/instance/Gemini/.agents/skills/antd/SKILL.md`（使用 `Modal` `destroyOnHidden`、`Space` `orientation`、`Alert` `title` 等 v6 API）。
3. **符号查找必须优先走 Serena LSP**：`mcp__serena-aries__*` 的 `find_symbol` / `find_referencing_symbols` / `find_implementations` 等，不靠文本拼接替代引用分析。
4. **样式与双语防回归门禁**：
   - `src/styles/typography-consistency-css.spec.ts`：禁止新增硬编码 `px` 字号（须使用 `--app-font-size*`）；
   - `src/styles/page-chrome-css.spec.ts`：锁定全局 `.leo-content-inner` 与 `.ant-pro-page-container-children-container` `padding: 0`；
   - `src/i18n/locale-keys.spec.ts` 与 `scripts/dead-code-check.mjs`：新增/删除文案须双侧同步 `zh-CN.ts` / `en-US.ts` 并保持 0 孤儿 / 0 死文案。
5. **工作区纪律**：回复、评审与 commit 说明使用中文（代码/路径/标识符/命令/报错原文保持原样）；固定端口前端 `3100` / 后端 `11211`；正式提交须 PGP 签名（禁止 `--no-gpg-sign` / `--no-verify`），未经明确要求不推送远端；沙盒内 `.gnupg` 只读导致签名失败时，仅对 `git commit` 命令本身用 `BypassSandbox: true` 重试。

---

## 七、下一会话启动提示与验证命令清单

### 推荐下一会话启动提示（可直接复制）
> 请先阅读 `aries/docs/2026-12-09-module-detail-unification-handoff.md`，确认仓库状态（注意不要动那 8 个既有无关未提交文件），先查明 `ModuleDetailHeader.tsx`、`ModuleRecordDetailContent.tsx`（无明细列时的按钮落点）及 `SalesContractDetailOverlay.tsx`，然后给出「Step A（销售合同详情页重构）→ Step B（7 个主数据模块卡片式详情统一 + 清理 4 处过时注释）」的 Plan 并执行。

### 验证命令清单
```bash
cd /home/instance/Gemini/aries

# 1. 受影响的详情/配置/样式/双语单测
./node_modules/.bin/vitest run \
  src/views/modules/components/ModuleDetailBody.spec.tsx \
  src/views/sales-contracts/SalesContractPage.spec.tsx \
  src/config/business-pages/master/project-page.spec.ts \
  src/styles/page-chrome-css.spec.ts \
  src/styles/typography-consistency-css.spec.ts \
  src/i18n/locale-keys.spec.ts

# 2. 全站静态与死代码门禁
node scripts/antd-lint-gate.mjs
./node_modules/.bin/tsc -b
./node_modules/.bin/biome check .
./node_modules/.bin/eslint .
node scripts/dead-code-check.mjs

# 3. 禁区文件与工作区状态核验
sha256sum -c /home/instance/Gemini/tmp/ui-baseline/forbidden.sha256
git status --short --branch
```
