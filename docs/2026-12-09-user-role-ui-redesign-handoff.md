# 系统设置「用户账号 / 角色管理」及二级页面 UI/交互重设计交接文档

**交接日期**：`2026-12-09`  
**涉及仓库**：仅前端 `/home/instance/Gemini/aries`（**零后端接口改动**，严禁触碰 `/home/instance/Gemini/leo` 及其既有未提交文件）  
**分支与提交基线**：`## main...origin/main`（已同步），`HEAD = e0261764`

---

## 一、交接概览与仓库基线

### 1.1 最近 4 笔提交基线（由新到旧）

| Hash | 签名 | 提交信息 | 说明 |
| :--- | :--- | :--- | :--- |
| `e0261764` | `E` | `fix(price-compare): 修复规格数量锁定时的协同回灌与表头行保存顺序冲突` | 报单比价协同与表头保存修复（已 rebase 并推送） |
| `9e1111a0` | `E` | `fix(ui): 修复表格行拖动落位线在 Chromium 下的偏移变形并补齐样式契约测试` | 拖动落位线样式修复（已 rebase 并推送） |
| `3c416e93` | `N` | `chore(release): 16.10.0` | `semantic-release-bot` 自动发版提交 |
| `a9d45412` | `E` | `refactor(system): 去除历史 Wizard 命名并增强角色模板套用结果摘要提示` | 上一轮用户/角色代码命名与模板摘要重构 |

### 1.2 实机诊断依据与全站视觉标杆

本次设计方案基于对现有实机截图（`/home/instance/Gemini/tmp/ui-shots/`）与对应源码的逐一核验得出：

- **待改造页面现状截图**：
  - `p2b-users.png`（用户账号列表页）
  - `p2b-roles.png`（角色管理列表页）
  - `modal-user-create.png`（新建用户弹层）
  - `modal-role-create.png`（新建角色「基本信息」Tab）
  - `modal-role-create-perm.png`（新建角色「权限配置」Tab）
  - `modal-role-perm-modal.png`（独立「配置权限」弹层）
- **全站已验收标杆参照**：
  - `p2a-company.png`（系统设置 → 结算主体管理：骨架 B 白卡单面板工作台）
  - `p2b-print.png`（系统设置 → 打印模板：精细分段与表单/预览协调排布）
  - `detail4-sales-order.png`（方案 B 沉浸式覆盖层：浅灰画布底板 + 轻描边白卡 + 蓝色 3px 竖条分段标题）

### 1.3 已拍板的二级页面承载形态决策

以下架构决策已由用户确认，**直接落地，无需再次询问**：

1. **角色管理二级页面**（新建/编辑/克隆角色 `RoleEditorOverlay`、独立配置权限 `RolePermissionOverlay`）：
   - 改为 `WorkspaceOverlay` 沉浸式二级页（复用方案 B 视觉语言：`.module-detail-surface.module-detail-surface--plan-b` 浅灰画布 + 轻描边 `.module-detail-card` 白卡）；
   - 新建/编辑/克隆角色**彻底取消双 Tab 割裂**，改为单屏双白卡（「基本信息」横向 3 列紧凑卡 + 「权限配置」快捷模板条与三栏权限矩阵卡）。
2. **用户账号二级页面**（新建/编辑用户 `UserAccountEditorModal`、独立分配角色 `UserRoleAssignmentModal`、重置密码 `UserPasswordResetModal`）：
   - 保留居中 `Modal` 弹层形态；
   - 彻底精修标题分隔线、底栏顶线、表单对称栅格、方案 B 分段标题竖条，将干瘪的角色多选下拉升级为**可点选角色卡片网格**，并在分配角色与重置密码弹窗顶部补齐**目标用户身份条**。

---

## 二、现状审美与交互痛点诊断

对照实机截图与现状源码，当前「用户账号」和「角色管理」存在以下四大核心视觉与交互缺陷：

1. **一级列表页（`p2b-users.png`、`p2b-roles.png`）**：
   - **底部大白洞与分页悬空**：当数据较少（1–5 条）时，`.surface-panel` 被强行撑高铺满内容区，但 `<Table>` 高度只跟行高走，antd 分页器悬在首行下方约 12px 处，下方留下约 700px 的大片空白，像未渲染完的半成品；
   - **缺乏顶部概览信息带**：整页缺少总数与状态/类型分布概览，首屏信息密度过低；
   - **工具栏元件偏旧**：搜索仍用带右侧方框分隔按钮的 `<Input.Search>`，3 态（全部/正常/禁用）筛选使用下拉 `<Select>` 多了一次点击；
   - **表格列层次贫乏**：用户表把 `loginName` 与 `userName` 拆成两列纯白字，既占宽度又毫无身份主次；角色表 `description` 列未加合理弹性收敛把中间撑出约 600px 空隙，而 `SUPER_ADMIN` 超级管理员角色的 `permissionCount` 直接展示数字 `1`（实际后台存储 `['*']`），极具误导性。
2. **新建/编辑角色「基本信息」Tab（`modal-role-create.png`）**：
   - 弹层宽度 `min(1280px, calc(100vw - 32px))`（为权限矩阵留宽），但切到「基本信息」Tab 时左边只放 3 个 `.role-form-basic-section { max-width: 560px; }` 输入框，**右侧 ~680px 全是空白荒漠**；且双 Tab 导致改编码/名称与配权限割裂，上下文不可同时对照。
3. **权限矩阵编辑器（`modal-role-create-perm.png`、`modal-role-perm-modal.png` & `RolePermissionMatrixEditor.tsx` 1020 行）**：
   - **零外部样式系统**：全文件充斥大量内联 `style={{ ... }}`，与 `user-role-page.css` 脱节；
   - **三栏裸排无边界**：左栏业务域导航、中栏矩阵、右栏已选汇总之间没有外框圆角、没有底色分层、没有 1px 竖线分隔，整体散乱；
   - **中栏原生 `<table>` 过于简陋**：表头无浅灰底色和底边线、行无 1px 底分隔线与 hover 反馈、表头文字与下方 checkbox 在列宽下存在肉眼对齐偏差；
   - **角色模板条漂浮**：4 枚 `.role-template-chip` 按钮直接浮在上方，缺少引导标签与承载区；
   - **逻辑与显示双重 Bug（必须修复）**：当编辑或查看 `SUPER_ADMIN`（`wildcard: true`，`selected = ['*']`）时，右栏 `SelectedSummaryPanel` 顶部显示 `已选权限 1`（取自 `selectedSet.size`），下面却渲染 `<Empty description="暂无数据" />`（因为 `summaryByDomain` 遍历权限目录并过滤掉了 `*`）；同时中栏的通配说明只是一行裸露的橙色 `<Typography.Text type="warning">`。
4. **用户账号二级弹层（`modal-user-create.png`、`UserRoleAssignmentModal.tsx`、`UserPasswordResetModal.tsx`）**：
   - 弹窗标题与「基本信息」段几乎贴死，底栏按钮上方缺少分割线区分边界；
   - 新建用户有 5 个字段（`loginName`、`userName`、`password`、`mobile`、`status`），在 2 列 `<Row>` 里导致第 5 项「状态」单独占半行形成明显不对称缺口；
   - `UserAccountEditorModal` 的第二段渲染了 `<h2 className="user-role-modal-section__title">角色分配</h2>`，紧接着 `UserRoleSelectionSection` 又渲染 `<label>所属角色</label>`，上下两个同义标题重复；
   - 角色选择仅提供一个干瘪 `<Select mode="multiple">`，管理员在下拉中看不到角色编码、内置标记、权限数量与角色描述；
   - 「分配角色」与「重置密码」弹窗顶部只有文字标题 `分配角色 - xx` / `重置密码 - xx`，缺乏目标用户身份视觉条，易误操作且界面干瘪。

---

## 三、数据契约边界与全站视觉规范

### 3.1 零后端改动前提下的真实 Schema 边界

所有设计与实现**必须**严格匹配现有接口返回结构，禁止虚构后端未返回的字段：

1. **`UserAccountResponse`（`src/shared/schemas/user.ts`）**：
   - 真实字段：`id`、`loginName`、`userName`、`mobile`（可空）、`status`（`'NORMAL' | 'DISABLED'`）、`lastLoginDate`（可空）、`remark`（可空）。
   - **硬性约束**：用户列表接口**不返回**用户所属角色列表。因此**严禁**在用户管理一级表格中虚构「所属角色」列（但可利用已返回的 `remark` 作为可选尾列，占位 `--`）。
2. **`RoleResponse`（`src/shared/schemas/role.ts`）**：
   - 真实字段：`id`、`code`、`name`、`description`（可空）、`builtin`（boolean）、`status`（`'NORMAL' | 'DISABLED'`）、`permissionCount`（非负整数）、`userCount`（非负整数）。
   - **设计红利**：`listRoles` 已完整返回上述字段，完全支撑 `user-role-selection.tsx` 将多选下拉升级为**可点选角色卡片网格**（展示角色名称、内置徽标、停用标识、等宽编码、权限数量与描述），**无需任何后端接口改动**。
3. **列表分页口径约束**：
   - `listUsers` / `listRoles` 返回 `{ content, totalElements }`，无额外的全局状态聚合统计接口。因此列表顶部的概览细带必须遵守**诚实统计口径**（见第 4.1 节），**严禁把当前页的 `users.filter(...)` / `roles.filter(...)` 冒充全量统计**。

### 3.2 全站视觉与工程红线

1. **页面骨架与详情卡基座复用**：
   - 一级列表页：沿用 `src/styles/layout-shell.css` 骨架 B（`.settings-standard-page` → `.surface-panel` → `.surface-toolbar` / `.surface-toolbar__main` / `.surface-toolbar__actions` → `.surface-panel__body`）。列表页白卡内**禁止渲染可见 `<h1>~<h4>`**（`AppProPage` 已提供视觉隐藏的无障碍 `<h1>`）。
   - 角色二级沉浸页：复用 `src/views/modules/components/WorkspaceOverlay.tsx` 与 `src/styles/module-detail.css` 方案 B 类名（`.module-detail-surface.module-detail-surface--plan-b`、`.module-detail-card`、`.module-detail-header*`、`.module-detail-info__title` 3px 蓝色竖条）。
2. **Design Tokens 铁律**：
   - **字号**：全部使用 `--app-font-size*`（`--app-font-size-xs`、`--app-font-size-sm`、`--app-font-size`、`--app-font-size-md`、`--app-font-size-lg`、`--app-font-size-xl`），**禁止新增硬编码 `px` 字号**（`src/styles/typography-consistency-css.spec.ts` 强制拦截）。
   - **间距**：使用 `src/styles/tokens.css` 阶梯变量（`--space-xxs` 4px、`--space-xs` 8px、`--space-sm` 12px、`--space-md` 16px、`--space-lg` 20px、`--space-xl` 24px）。
   - **颜色**：使用 `--ant-color-*`、`--theme-*`、`--color-*`，禁止写死非 CSS 变量色值。
   - **数值排版**：金额/次数/权限数/手机号/日期时间等使用 `font-variant-numeric: tabular-nums`；编码（`loginName` / `role.code`）可使用等宽样式或清晰次要色小号展示，但遵循项目字体约定。
3. **样式收口与单一事实来源**：
   - 本模块所有样式统一收口至 `src/views/system/user-role-page.css`（消除 `RolePermissionMatrixEditor.tsx` 中的 `style={{ ... }}` 与 `EffectivePermissionsPreview.tsx` 的 `style={{ marginTop: 4 }}`）；
   - 将 `src/styles/pages.css` L816–876 的 `.role-template-picker` / `.role-template-chip*` / `.role-template-notice*` 一并迁入并升级到 `src/views/system/user-role-page.css`，同时**删除 `src/styles/pages.css` 中的重复旧段**，避免双份 CSS 互相覆盖漂移。
4. **无障碍与命中区（WCAG 2.2 SC 2.5.8）**：
   - 所有可点击控件（表格行内操作按钮、权限矩阵 checkbox、右栏胶囊移除按钮、卡片勾选框）命中区须保持 **≥ 24×24px**；不得覆盖 `.user-role-row-actions` 内 antd 按钮默认内边距（`src/styles/touch-targets-css.spec.ts` 保护）；
   - 不使用 `trigger={['contextMenu']}`，行内操作统一 `trigger={['click']}`。
5. **Ant Design v6.6.4 API 规范**：
   - 修改 antd 组件前必须先查阅 `/home/instance/Gemini/.agents/skills/antd/SKILL.md`；
   - 禁止使用已废弃属性：`Alert` 用 `title` 与 `closable={{ onClose }}`、`Modal` 用 `destroyOnHidden` 与 `mask={{ closable: false }}`、`Space` 用 `orientation`（禁止 `direction`）。

---

## 四、四大模块详细设计规范

### 4.1 一级列表页重构（`UserAccountTableCard.tsx` + `RoleTableCard.tsx`）

#### A. 消除底部 700px 空洞与分页悬空
- 给白卡增加页面修饰类 `.surface-panel.user-role-table-panel`，并在 `user-role-page.css` 建立完整纵向 flex 链条：
  - `.user-role-table-panel` 作为 `.settings-standard-page`（或内部包裹容器）的整屏承载体时，`height: 100%; min-height: 460px;`（或 `.surface-panel` `flex: 1 1 auto`）；
  - `.user-role-table-panel .surface-panel__body` 内的 `.ant-table-wrapper`、`.ant-spin-nested-loading`、`.ant-spin-container` 依次设 `display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0;`；
  - `.ant-table` 设 `flex: 1 1 auto;`；
  - `.ant-table-pagination` 设 `margin-top: auto !important; border-top: 1px solid var(--theme-border-subtle); background: var(--ant-color-bg-container);`——即使表格只有 1 条记录，分页器也稳固锚定在白卡底部并由浅细分割线托底，彻底消灭“分页飘在半空、底下 700px 死白”。

#### B. 工具栏右侧下方轻量「数据概览细带」（`.user-role-summary-strip`）
- **位置与外观**：置于 `.surface-toolbar` 正下方、`.surface-panel__body` 上方，高度约 36px，底色 `var(--ant-color-fill-quaternary)`，底边框 `1px solid var(--theme-border-subtle)`，内边距 `var(--space-xs) var(--space-md)`，横向展示统计条目，**严禁使用 `<h1>~<h4>`**。
- **诚实统计口径规则**：
  - 始终展示精准总数：`共 {{count}} 个账号` / `共 {{count}} 个角色`（取自后端 `total`）；
  - 当且仅当 **`total > 0 && rows.length === total && !status && !keyword`**（即当前未筛选且未跨页，前端持有全量记录，涵盖中小组织常见 1–20 条全量视图）时，渲染精确分类计数：
    - 用户账号页：`正常 X · 禁用 Y`（绿色/中性小圆点前缀）；
    - 角色管理页：`内置 X · 自定义 Y`（或附带停用提示若存在禁用角色）；
  - 若跨页（`rows.length < total`）或处于筛选状态（`Boolean(status || keyword)`），不虚构全局分状态总数，改显示：`当前第 {{page}} 页展示 {{count}} 条`（外加当前筛选状态提示），诚实透明。

#### C. 一体化工具栏升级
- 保留 `.surface-toolbar`、`.surface-toolbar__main`、`.surface-toolbar__actions` 结构（测试红线保护）；
- **搜索框**：把老式 `<Input.Search>` 替换为无右侧硬框按钮的现代 `<Input allowClear prefix={<SearchOutlined />} />`，保留原 `id`（`user-account-search` / `role-management-search`）、`name`、`placeholder`、清空即重置 `onKeywordSearch('')` 及 `onPressEnter` 搜索行为；
- **状态切换**：把 3 选 1 的 `<Select>` 状态筛选升级为 `<Segmented>`：
  - 选项：`{ value: 'ALL', label: t('common.all') }`、`{ value: 'NORMAL', label: ... }`、`{ value: 'DISABLED', label: ... }`；
  - `value={status ?? 'ALL'}`，`onChange={(val) => onStatusChange(val === 'ALL' ? undefined : String(val))}`；
  - 传 `aria-label={t('system.userAccount.status')}`（或 `t('system.role.status')`）保留清晰无障碍名称；
- **右侧动作区**：`.surface-toolbar__actions` 内严格保持「刷新」次按钮 + 主蓝色「新建用户 / 新建角色」按钮顺序，文案不变。

#### D. 表格列重构与视觉分层
抽取共享头像配色工具 `src/views/system/user-avatar-utils.ts`（根据 `loginName` 稳定哈希选取 5 组低饱和 antd 语义配对色，如 blue/cyan/purple/geekblue/volcano，避免随机闪烁；停用态降灰）。

- **用户账号表（`UserAccountTableCard.tsx`）**：
  1. **用户（复合首列，width: `260px`）**：32×32 首字圆头像（取 `userName || loginName` 首字符大写）+ 纵向双行文本（主行 `userName` 加粗；副行 `@${loginName}` 或 `loginName` 次要色等宽），停用账号整块略降视觉权重；
  2. **手机号（width: `150px`）**：`tabular-nums`，空值 `--`；
  3. **状态（width: `100px`）**：保留 `<StatusTag>`（`NORMAL` 仍用 `color="green"` 保留 `.ant-tag-green`）；
  4. **最近登录（width: `180px`）**：`tabular-nums`，空值 `--`（或次要色）；
  5. **备注（弹性列，`minWidth: 160`，`ellipsis={{ tooltip: true }}`）**：利用 `UserAccountResponse.remark` 填充列宽平衡，空值 `--`；
  6. **操作（width: `220px`，`fixed: 'right'`）**：完整保留 `编辑 · 分配角色 · 更多 ▾` 三枚文字链接、行级 `loading={busy}`、`aria-haspopup="menu"` 与 `aria-label={`${t('common.more')}: ${record.loginName}`}`。

- **角色管理表（`RoleTableCard.tsx`）**：
  1. **角色（复合首列，width: `260px`）**：28×28 角色类型图标底框（内置角色使用 `<SafetyCertificateOutlined />` + 主色浅底；自定义角色使用 `<TeamOutlined />` + 浅灰底）+ 双行文本：上行 `name` 加粗 + 同行紧跟 `<Tag color="blue">内置</Tag>`（若 `record.builtin`）；下行次要色等宽 `code`；
  2. **描述（弹性列，`minWidth: 220`，`ellipsis={{ tooltip: true }}`）**：合理分配剩余空间，避免把表格撑出大块留白；
  3. **状态（width: `100px`）**：保留 `<StatusTag>`（`STATUS.NORMAL` 仍用 `color="green"` 保留 `.ant-tag-green`）；
  4. **权限数（width: `120px`，`align: 'right'`）**：
     - 当 `record.builtin && record.code === 'SUPER_ADMIN' && record.permissionCount === 1` 时，渲染蓝色胶囊标签 `全部 (*)`（附 `<Tooltip title={t('system.role.wildcardCountHint')}>`），修复“超管只显示 1 个权限”的误解；
     - 其余角色渲染轻量圆角灰底数字胶囊（`tabular-nums`）；
  5. **用户数（width: `110px`，`align: 'right'`）**：`tabular-nums` 数字；
  6. **操作（width: `210px`，`fixed: 'right'`）**：完整保留 `配置权限 · 编辑 · 更多 ▾`、`aria-haspopup="menu"`、`aria-label={`${t('common.more')}: ${record.name}`}`、内置角色禁用项 Tooltip。

---

### 4.2 角色二级沉浸页重构（`WorkspaceOverlay` 方案 B）

#### A. 组件文件重组（统一去 `Modal` 化以名副其实）
- `src/views/system/RoleEditorModal.tsx` → 重命名为 **`src/views/system/RoleEditorOverlay.tsx`**（导出 `RoleEditorOverlay` 与 `RoleEditorSubmit`）；
- `src/views/system/RolePermissionMatrixModal.tsx` → 重命名为 **`src/views/system/RolePermissionOverlay.tsx`**（导出 `RolePermissionOverlay`）；
- 同步更新全仓引用（已查实仅 3 处代码 + 2 处注释）：
  - `src/views/system/RoleManagementView.tsx`
  - `src/views/system/useRoleManagement.ts`
  - `src/views/system/user-role-page.spec.tsx`
  - （注释更新：`src/views/system/role-template-bar.tsx`、`src/views/system/permission-templates.ts`）

#### B. 关键架构防坑点（**必读！**）
1. **覆盖层定位壳防滚动偏移**：
   `WorkspaceOverlay` 内部使用 `.workspace-overlay { position: absolute; inset: 0; z-index: 70; }`。在 `RoleManagementView.tsx` 中，`.settings-standard-page` 自身可滚动（`overflow: auto`）；若将 `<RoleEditorOverlay />` / `<RolePermissionOverlay />` 放在 `.settings-standard-page` 内部，用户往下滚动列表后打开覆盖层会出现顶底偏移或裁剪！
   - **正确写法**：在 `RoleManagementView.tsx` 内，`.settings-standard-page` 仅包裹报错态或 `<RoleTableCard />`；外层包一层不滚动定位壳 `.role-management-shell { position: relative; display: flex; flex: 1 1 auto; flex-direction: column; min-height: 0; overflow: hidden; }`，使 `<RoleEditorOverlay />` 与 `<RolePermissionOverlay />` 作为 `.settings-standard-page` 的**兄弟节点**挂载在 `.role-management-shell` 内。
2. **与 `module-detail.css` `:has(.module-detail-surface--plan-b)` 规则协同**：
   - 在两个 Overlay 中显式 `import '@/styles/module-detail.css'`；
   - `module-detail.css` L776–791 规定：当 `.workspace-overlay-panel` 含 `.module-detail-surface--plan-b` 时，自动隐藏 `.workspace-overlay-header` 并将 `.workspace-overlay-body` 设为 `padding: 0; background: var(--ant-color-bg-layout)`；
   - **关键不变量**：无论当前处于 `loading`（骨架屏）、`isError`（加载失败）还是就绪态，**最外层 `.module-detail-surface.module-detail-surface--plan-b` 与顶栏白卡必须始终常驻**，仅在下方内容区切换状态，避免权限异步加载时外层标题栏闪烁跳动；
   - 顶栏白卡内渲染 `.module-detail-header`：左侧为返回按钮（`←` `.module-detail-header__back`）+ 标题 + 角色编码等宽副标 + 「内置」/「克隆自 …」`<Tag>`；右侧为唯一可见关闭按钮（`×` `.module-detail-header__close`，`aria-label={t('modules.workspace.closeAria')}`，Escape 快捷键仍由 `WorkspaceOverlay` 的 `useFocusTrap` 提供）；
   - **底栏**：继续使用 `<WorkspaceOverlay footer={<ModalFooterActions ... />} />` 渲染固定底栏（「取消」在左、「保存」在右），无需滚动即可随时提交，且天然延续 `buttonNames().slice(-2) === ['取消', '保存']` 契约。

#### C. `RoleEditorOverlay.tsx` 单屏双白卡结构（消灭双 Tab 与 680px 空洞）
自上而下放入 `.module-detail-surface.module-detail-surface--plan-b`：

1. **顶栏身份卡 + 卡片 1「基本信息」（`.module-detail-card`）**：
   - 顶栏：`.module-detail-header`（`←` 返回 + 新建/编辑/克隆标题 + `role?.code` / `cloneFrom?.code` + 内置 Tag + `×` 关闭）；
   - 分段标题：`.module-detail-info__header` → `<h2 className="module-detail-info__title">`「基本信息」`</h2>` + 右侧 `.module-detail-info__meta`（当 `builtin` 时显示 `内置角色的编码不可修改`）；
   - 表单栅格（`.role-basic-form-grid`）：`<Form form={form} layout="vertical">` 内部 3 列横向紧凑布局：
     - `grid-template-columns: minmax(200px, 1fr) minmax(200px, 1fr) minmax(280px, 1.6fr); gap: var(--space-md);`
     - Responsive：`@media (max-width: 960px)` 降 2 列（描述 `grid-column: 1 / -1`），`@media (max-width: 640px)` 降 1 列；
     - 第 1 列 `code`、第 2 列 `name`、第 3 列 `description`（`Input.TextArea autoSize={{ minRows: 1, maxRows: 2 }}`）；
     - 整张卡高度紧凑，表单始终在 DOM 中挂载（无需先前的 `forceRender` 与跨 Tab 切换），校验失败直接调用 `focusFirstInvalidField`。
2. **卡片 2「权限配置」（`.module-detail-card.role-permission-card`）**：
   - 分段标题：`.module-detail-info__header` → `<h2 className="module-detail-info__title">`「权限配置」`</h2>` + 右侧计数胶囊（`wildcard` 显示 `全部权限 (*)`，否则显示 `已选 N 项权限`）；
   - 权限来源未就绪时：若 `roleQuery.isError` 显示 `<Alert type="error" showIcon ... />`，否则显示 `<Skeleton active paragraph={{ rows: 8 }} />`，同时底栏「保存」维持禁用（守住“未加载完不允许保存覆盖清空权限”红线）；
   - 就绪后渲染升级版 `<RoleTemplateBar />` + `<RolePermissionMatrixEditor />`。

#### D. `RolePermissionOverlay.tsx` 独立配置权限沉浸页
- 复用完全相同的 `WorkspaceOverlay` + `.module-detail-surface.module-detail-surface--plan-b` + 固定底栏 `ModalFooterActions`；
- **顶栏卡（`.module-detail-card`）**：`←` 返回 + 「配置权限」+ 角色 `name` + 等宽 `code` + `<Tag color="blue">内置</Tag>`（若内置）+ `<StatusTag>` + 角色 `description` 单行省略 meta + `×` 关闭；
- **主白卡（`.module-detail-card.role-permission-card`）**：加载/错误/就绪三态切换，铺满 `<RoleTemplateBar />` + `<RolePermissionMatrixEditor />`，编辑器视口高度比新建/编辑页略高一档（因无需上方基本信息卡）。

---

### 4.3 `RolePermissionMatrixEditor.tsx` & `role-template-bar.tsx` 全面视觉重构

#### A. 角色模板条升级（`role-template-bar.tsx`）
- 包裹进浅灰底微圆角承载带 `.role-template-strip`（`padding: var(--space-xs) var(--space-sm); background: var(--ant-color-fill-quaternary); border: 1px solid var(--theme-border-subtle); border-radius: var(--app-border-radius);`）；
- 左侧增设引导小标签 `.role-template-strip__label`（`快捷模板：` / `Quick templates:`）+ `whitespace-nowrap`，其后横向流式排布 4 枚 `.role-template-chip`；
- 保留 `<section aria-label={t('system.role.templateSection')}>`、`<button aria-pressed>`、影响面确认 `<Alert>` 与可关闭结果摘要 `<Alert className="role-template-notice" closable={{ onClose }} />`。

#### B. 权限矩阵三栏一体化架构（`RolePermissionMatrixEditor.tsx` + `user-role-page.css`）
- **剥离全部内联 `style={{ ... }}`** 为语义化 CSS 类：
  - 外壳 `.perm-matrix-shell`：
    - `display: grid; grid-template-columns: 204px minmax(0, 1fr) 268px; border: 1px solid var(--ant-color-border-secondary); border-radius: var(--ant-border-radius-lg, 8px); overflow: hidden; background: var(--ant-color-bg-container);`
    - 导航收起修饰 `.perm-matrix-shell--nav-collapsed` → 左列缩为 `48px`；
    - 自适应滚动高度：桌面态设三栏内部可独立滚动，推荐 `height: clamp(400px, calc(100vh - 420px), 620px)`（在独立 `RolePermissionOverlay` 中通过包裹类放宽为 `clamp(460px, calc(100vh - 300px), 740px)`）；`@media (max-width: 1100px)` 调整为 `180px minmax(0, 1fr) 220px`，`@media (max-width: 860px)` 降为单列纵向堆叠，释放定高防挤压。
- **左栏业务域导航（`nav.perm-matrix-nav`）**：
  - 底色 `var(--ant-color-fill-quaternary)`，右边框 `1px solid var(--theme-border-subtle)`；
  - 头部栏 `.perm-matrix-nav__head`：标题 + 折叠切换按钮（图标 + `aria-expanded`）；
  - 保留 8 项 `<button type="button" aria-pressed={active}>`（`.perm-matrix-domain-btn`）：
    - 未选中：透明底、左预留 3px 透明指示边、hover 浅灰；
    - 选中态（`.is-active`）：纯白或浅蓝底 `var(--ant-color-primary-bg)`、左侧 `3px solid var(--theme-primary)` 指示条、文字主色加粗；
    - 右侧圆角计数胶囊 `.perm-matrix-domain-count`（`tabular-nums`，`stats.selected > 0` 时高亮蓝色浅底）。
- **中栏矩阵面板（`section.perm-matrix-main`）**：
  - 顶部集成工具条 `.perm-matrix-toolbar`：浅灰底或白底 + `1px solid var(--theme-border-subtle)` 底边框，左放搜索 `<Input>`（保留原 `aria-label` 与 `placeholder`）+「只看已选」`<Checkbox>`，右放已选计数 + 带 `Popconfirm` 的「全选」「清空」；
  - **通配提示升级**：当 `wildcard === true` 时，把裸露的橙色文字改为规范 `<Alert type="warning" showIcon className="perm-matrix-wildcard-alert" title={t('system.role.wildcardNotice')} />`；
  - **矩阵 `<table>`（`.perm-matrix-table`）精修**：
    - 保留 `thead th[scope="col"]` 6 列（`资源 / 查看 / 新增 / 编辑 / 删除 / 更多`）、`tbody th[scope="row"]`、`label.ant-checkbox-wrapper` + `.aries-sr-only` 可访问名、`button[aria-expanded][aria-controls]` 全套 DOM/a11y 契约；
    - 表头吸顶 `position: sticky; top: 0; z-index: 2; background: var(--ant-color-fill-quaternary); border-bottom: 1px solid var(--ant-color-border-secondary);`，表头字体 `var(--app-font-size-xs)` 600 字重、次要色；
    - 动作列固定统一宽度 `76px`、`text-align: center`，单元格内 checkbox 使用 `.perm-matrix-checkbox`（居中对齐、≥ 24×24 命中区、**去除多出偏位的外边距**）；
    - 行高约 `40px` + 底边框 `1px solid var(--theme-border-subtle)` + hover 态浅底高亮；无该动作的「—」居中淡化（`var(--ant-color-text-quaternary)`）；
    - 行展开明细 `.perm-matrix-detail-row` → `.perm-matrix-detail-panel`：浅灰底 `var(--ant-color-fill-quaternary)` + 左侧 2px 主色浅线引导缩进，内部清晰展示 `*` 全权 Tag、非常用动作复选框与紫色字段级权限 Tag 复选框。
- **右栏已选汇总（`aside.perm-matrix-summary`）+ 超管 Bug 修复**：
  - 底色 `var(--ant-color-fill-quaternary)`，左边框 `1px solid var(--theme-border-subtle)`；
  - 吸顶头 `.perm-matrix-summary__head`：标题「已选权限」+ 计数胶囊；
  - **修复通配角色（`wildcard: true`）显示矛盾 Bug**：
    - 给 `SelectedSummaryPanel` 传入 `wildcard: boolean`；
    - 当 `wildcard === true` 时：头部计数胶囊显示「全部」（蓝色 Tag，而非易误解的 `1`），内容区渲染专属**通配权限状态卡**（`.perm-matrix-wildcard-card`，盾牌图标 + 标题「全局通配权限（`*`）」+ 说明文案 `system.role.wildcardNotice`），**彻底消灭“已选权限 1 + 暂无数据”**；
    - 普通角色：按业务域渲染白色微描边分组卡（`.perm-matrix-summary-domain`），内列资源组与紧凑可关闭权限芯片（保留 `aria-label="移除 <资源> <动作>"` 与 ≥ 24×24px 移除按钮）。

---

### 4.4 用户账号二级弹层精修（保留居中 `Modal`）

#### A. 共享弹层规范与目标用户身份条
1. **统一弹窗视觉规则（`.user-role-modal`）**：
   - `.ant-modal-header` 补清晰底分隔线 `1px solid var(--theme-border-subtle)` 与舒适内边距；
   - `.ant-modal-footer` 补清晰顶分隔线 `1px solid var(--theme-border-subtle)`；
   - `.user-role-modal-section__title` 挂载与方案 B 一致的 3px 蓝色竖条装饰（`::before`）。
2. **新增复用组件 `src/views/system/UserIdentityBanner.tsx`**：
   - 用于 `UserRoleAssignmentModal`、`UserPasswordResetModal`（以及 `UserAccountEditorModal` 编辑态顶部）；
   - 横向展示：36×36 首字圆头像 + 双行信息（主行 `userName` 加粗；副行等宽 `@${loginName}`，若有手机号一并轻展示）+ 右端 `<StatusTag>`；
   - 浅灰圆角卡片底 `var(--ant-color-fill-quaternary)` + `1px solid var(--theme-border-subtle)` 边框，让管理员在操作敏感动作（赋权/改密）时一眼锁定目标账号。

#### B. `UserAccountEditorModal.tsx`（宽 `min(780px, calc(100vw - 32px))`）
1. **表单对称化（消灭落单半行）**：
   - 编辑态（4 个可见字段）：第 1 行 `loginName`（禁用只读）+ `userName`；第 2 行 `mobile` + `status`（完美 2×2）；
   - 新建态（5 个字段）：
     - 第 1 行：`loginName`（span 12）+ `userName`（span 12）；
     - 第 2 行：`password`（span 12）+ `mobile`（span 12）；
     - 第 3 行：`status` 占整行（span 24），内部控件改用紧凑 `<Segmented options={statusOptions} />` + 右侧浅灰状态语义提示，彻底消灭半行空缺；
2. **消除上下重复标题**：
   - 保留 `<h2 className="user-role-modal-section__title">{t('system.userAccount.wizardStepRoles')}</h2>`（「角色分配」）；
   - 在 `UserRoleSelectionSection` 中新增可选 prop `hideLabel?: boolean`（或在新建/编辑弹层内部隐去重复的可见 `<label>所属角色</label>`，同时卡片网格容器保留 `role="group" aria-label={t('system.userAccount.rolesLabel')}` 保证无障碍名称与可测试性）。

#### C. `user-role-selection.tsx` 升级为可点选角色卡片网格
1. **数据增强**：`useUserRoleSelection` 利用 `listRoles` 返回的 `RoleResponse[]` 保留完整 `roles: readonly RoleResponse[]`（零后端改动）。
2. **UI 升级**：
   - 顶部工具条（当 `roles.length > 6` 时显示搜索过滤框；始终展示「已选 X / 共 Y 个角色」轻量计数）；
   - **角色卡片网格（`.user-role-card-grid`）**：`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-xs); max-height: 240px; overflow-y: auto;`（`≤560px` 降 1 列）；
   - 每张卡（`.user-role-card`）用 `<label>` 包裹原生可聚焦 `<Checkbox>`（确保整卡可点且键盘 Tab / Space 完全可达）：
     - 第 1 行：勾选框 + 角色 `name` 加粗 + 右侧状态 Tag（「内置」蓝标；若角色为 `DISABLED` 显「禁用」灰标）；
     - 第 2 行：等宽 `code` + 右侧 `权限：N 项`（若 `SUPER_ADMIN` 且 `permissionCount === 1` 标注 `全部 (*)`）；
     - 第 3 行：角色 `description` 单行省略（空则显示 `暂无角色描述` 次要浅字）；
     - 选中态（`.is-selected`）：`border-color: var(--theme-primary); background: var(--ant-color-primary-bg);`；
   - **折叠式「有效权限预览」**：保留 `<Collapse>` 默认折叠，面板头部右侧补轻量提示（如选中角色合并后的权限/资源概览提示），展开区 `EffectivePermissionsPreview.tsx` 移除内联 `style={{ marginTop: 4 }}`，改为 `max-height: 220px; overflow-y: auto` 滚动芯片分组。

#### D. `UserRoleAssignmentModal.tsx` & `UserPasswordResetModal.tsx`
- **`UserRoleAssignmentModal`**：加宽至 `min(700px, calc(100vw - 32px))`，头部置入 `<UserIdentityBanner user={user} />`，下方挂载升级后的 `<UserRoleSelectionSection />`（独立弹窗内可显示组标题或直接使用卡片网格 + 折叠预览）；
- **`UserPasswordResetModal`**：加宽至 `min(480px, calc(100vw - 32px))`，头部置入 `<UserIdentityBanner user={user} />`，把原 `<Typography.Paragraph type="secondary">` 升级为 `<Alert type="info" showIcon className="user-password-reset-alert" title={t('system.userAccount.resetPasswordHint')} />`，随后接紧凑垂直双密码表单。

---

## 五、i18n 文案新增清单（`zh-CN.ts` & `en-US.ts` 双侧同步）

所有新增文案须同时写入 `src/locales/zh-CN.ts` 与 `src/locales/en-US.ts`，严禁遗留未引用死 key（交付前必跑 `locale-keys.spec.ts` 与 `dead-code-check.mjs`）：

| Key 路径 | 中文建议值 (`zh-CN.ts`) | 英文建议值 (`en-US.ts`) | 使用位置 |
| :--- | :--- | :--- | :--- |
| `system.userAccount.summaryTotal` | `共 {{count}} 个账号` | `{{count}} user(s) in total` | 用户列表概览带 |
| `system.userAccount.summaryPageSlice` | `共 {{total}} 个账号（当前展示 {{count}} 条）` | `{{total}} user(s) ({{count}} shown)` | 用户列表跨页/筛选态 |
| `system.userAccount.summaryStatusBreakdown` | `正常 {{normal}} · 禁用 {{disabled}}` | `{{normal}} normal · {{disabled}} disabled` | 用户列表未筛选全量态 |
| `system.userAccount.filterAll` | `全部` | `All` | 用户状态 `Segmented`（若 `common.all` 已存在可复用） |
| `system.userAccount.remark` | `备注` | `Remark` | 用户列表尾列（若已有 `account.remark` 可复用或同口径） |
| `system.userAccount.statusNewHint` | `停用状态的账号创建后暂时无法登录系统` | `Disabled accounts cannot sign in until enabled` | 新建用户状态行右侧提示 |
| `system.userAccount.roleSearchPlaceholder` | `按角色名称或编码筛选` | `Filter roles by name or code` | 角色卡片网格搜索框 |
| `system.userAccount.roleSelectedCount` | `已选 {{count}} 个角色` | `{{count}} role(s) selected` | 角色卡片网格头部统计 |
| `system.userAccount.rolePermissionCount` | `{{count}} 项权限` | `{{count}} permissions` | 角色卡片权限数 |
| `system.userAccount.roleWildcardBadge` | `全部权限 (*)` | `All permissions (*)` | 超管角色卡片/表格 |
| `system.userAccount.roleNoDescription` | `暂无角色描述` | `No description` | 角色卡片描述空态 |
| `system.role.summaryTotal` | `共 {{count}} 个角色` | `{{count}} role(s) in total` | 角色列表概览带 |
| `system.role.summaryPageSlice` | `共 {{total}} 个角色（当前展示 {{count}} 条）` | `{{total}} role(s) ({{count}} shown)` | 角色列表跨页/筛选态 |
| `system.role.summaryTypeBreakdown` | `内置 {{builtin}} · 自定义 {{custom}}` | `{{builtin}} built-in · {{custom}} custom` | 角色列表未筛选全量态 |
| `system.role.filterAll` | `全部` | `All` | 角色状态 `Segmented` |
| `system.role.wildcardCountLabel` | `全部 (*)` | `All (*)` | 角色列表超管权限数列胶囊 |
| `system.role.wildcardCountHint` | `超级管理员拥有全局通配权限（*）` | `Super administrator holds the global wildcard (*) permission` | 角色列表超管胶囊 Tooltip |
| `system.role.templateQuickLabel` | `快捷模板：` | `Quick templates:` | `role-template-bar.tsx` 引导标签 |
| `system.role.selectedWildcardBadge` | `全部` | `All` | 矩阵右栏超管徽标 |
| `system.role.selectedWildcardCardTitle` | `全局通配权限（*）` | `Global Wildcard (*)` | 矩阵右栏超管说明卡标题 |
| `system.role.domainNavTitle` | `业务域` | `Domains` | 矩阵左栏头部标题 |

> 实现前请先用 `rg` 检查 `src/locales/zh-CN.ts` 中是否已存在 `common.all` 或相近通用 key；可复用者优先复用，避免重复定义或触发死文案误判。

---

## 六、分阶段实施顺序与涉及文件总表

建议严格按 4 个阶段推进（每个阶段末可独立编译/过测，降低大改回归风险）：

### Phase 1：样式基座与共享视觉原子
- **新建**：`src/views/system/user-avatar-utils.ts`（确定性首字头像取色器 + 名称首字提取工具）
- **新建**：`src/views/system/UserIdentityBanner.tsx`（目标用户身份卡片条）
- **改造**：`src/views/system/user-role-page.css`（统一承载一级列表概览/表格拉伸、角色沉浸页双白卡、三栏权限矩阵、模板引导条、角色卡片网格与弹层精修样式，全部使用 `--app-font-size*` 与 `--space-*` / `--ant-*` / `--theme-*`）
- **清理**：`src/styles/pages.css`（移除 L816–876 已迁入 `user-role-page.css` 的 `.role-template-*` 冗余定义）

### Phase 2：一级列表页重构
- **改造**：`src/views/system/UserAccountTableCard.tsx`（`Segmented` 状态切换、无按钮 `<Input>` 搜索、诚实概览带、头像双行复合首列、remark 列、分页固定底栏）
- **改造**：`src/views/system/RoleTableCard.tsx`（`Segmented` 状态切换、无按钮 `<Input>` 搜索、诚实概览带、徽章复合首列、`SUPER_ADMIN` 通配权限数语义展示、分页固定底栏）

### Phase 3：角色二级沉浸页与权限矩阵重构
- **改造**：`src/views/system/RoleManagementView.tsx`（新增 `.role-management-shell` 定位壳，将两个 Overlay 与 `.settings-standard-page` 设为兄弟节点）
- **重命名并重构**：`RoleEditorModal.tsx` → `src/views/system/RoleEditorOverlay.tsx`（`WorkspaceOverlay` + 方案 B `.module-detail-surface--plan-b` + 单屏双白卡「基本信息 3 列卡 + 权限配置大卡」）
- **重命名并重构**：`RolePermissionMatrixModal.tsx` → `src/views/system/RolePermissionOverlay.tsx`（`WorkspaceOverlay` + 方案 B 顶栏卡 + 全幅权限配置卡）
- **改造**：`src/views/system/useRoleManagement.ts`（更新 `RoleEditorSubmit` 导入路径）
- **改造**：`src/views/system/role-template-bar.tsx`（浅底 `.role-template-strip` 承载 + 引导标签 + 更新注释）
- **改造**：`src/views/system/RolePermissionMatrixEditor.tsx`（剥离全部内联样式、三栏网格与视觉层级重做、`Alert` 替代裸橙字、修复 `wildcard` 右栏矛盾显示）
- **注释同步**：`src/views/system/permission-templates.ts`

### Phase 4：用户账号二级弹层精修 + i18n + 单测同步
- **改造**：`src/views/system/UserAccountEditorModal.tsx`（弹出壳层视觉线、对称栅格与新建态 `Segmented` 状态栏、可选顶部 `UserIdentityBanner`、去掉重复小标题）
- **改造**：`src/views/system/user-role-selection.tsx`（扩展返回 `roles: RoleResponse[]`、升级为可点选角色卡片网格 + 过滤 + 计数 + 折叠预览）
- **改造**：`src/views/system/EffectivePermissionsPreview.tsx`（移除内联 `marginTop: 4`，适配紧凑滚动容器）
- **改造**：`src/views/system/UserRoleAssignmentModal.tsx`（接入 `UserIdentityBanner` + 角色卡片网格）
- **改造**：`src/views/system/UserPasswordResetModal.tsx`（接入 `UserIdentityBanner` + `<Alert type="info" showIcon>` 密码重置提示）
- **改造**：`src/locales/zh-CN.ts` & `src/locales/en-US.ts`（双侧新增校验）
- **改造**：`src/views/system/user-role-page.spec.tsx` & `src/views/system/RolePermissionMatrixEditor.spec.tsx`（对齐新结构并补齐回归用例）

---

## 七、单测契约映射表（保底红线 vs 同步更新清单）

### 7.1 必须 100% 保持兼容的现有用例（严禁删改语义）

1. **`src/views/system/RolePermissionMatrixEditor.spec.tsx`（全部 21 条用例）**：
   - `nav[aria-label="业务域导航"]` 与 `nav button[aria-pressed]`（8 个域）；
   - `table`、`thead th` 恰好 6 列（资源 / 查看 / 新增 / 编辑 / 删除 / 更多）、`tbody th[scope="row"]`；
   - 每个 checkbox 精确通过 `label.ant-checkbox-wrapper` + `.aries-sr-only` 提供「`<资源> <动作>`」与「`<资源> 全部权限`」可访问名；
   - 搜索框 `aria-label`、只看已选、带 `Popconfirm` 的全选/清空确认、「更多」按钮 `aria-expanded` / `aria-controls`；
   - 右栏 `aside` 按域汇总及逐项移除按钮（`aria-label` 含 `移除 <资源> <动作>`）。
   - **新增回归用例（必加）**：验证 `wildcard={true}` 且 `selected={['*']}` 时，右栏不再显示 `已选权限 1` + `暂无数据`，而是展示通配说明卡与「全部」标记。
2. **`src/views/system/user-role-page.spec.tsx` 中以下既有契约必须继续成立**：
   - 列表页 `.surface-panel`、`.surface-toolbar`、`.surface-toolbar__actions`（刷新 + 新建按钮文案与顺序不变）；
   - 列表页卡片与表格内不存在可见 `h1, h2, h3, h4`；
   - 行级 loading 仅作用于正在操作的行的「更多」按钮，不跨行；
   - 用户行内「编辑 / 分配角色 / 更多 ▾」与 `aria-haspopup="menu"`、`aria-label="更多: <loginName>"`；
   - 角色行内「配置权限 / 编辑 / 更多 ▾」、状态 `<StatusTag>` 保留 `.ant-tag-green`、内置角色菜单中「删除」项存在且 `aria-disabled="true"`；
   - `ModalFooterActions` 及各二级页面按钮底栏固定 `[取消, 保存]`（或 `[取消, 确定]`）顺序。

### 7.2 随新结构同步更新的既有断言（逐条标明）

| 原测试位置 (`user-role-page.spec.tsx`) | 原先断言方式 | 更新后的新契约断言 |
| :--- | :--- | :--- |
| Import 引用（L66–67） | 导入 `RoleEditorModal`、`RolePermissionMatrixModal` | 更新为 `RoleEditorOverlay`、`RolePermissionOverlay` |
| L421（用户弹窗角色选择） | `fieldByLabel(t('system.userAccount.rolesLabel'))` | 改为校验 `role="group"`（`aria-label={t('system.userAccount.rolesLabel')}`）容器及内部可勾选角色卡片（含角色名称、编码、`checkbox`） |
| L427–491（角色编辑器结构与提交校验） | 查找 `byRole('tab')` 双 Tab 与 `.role-form-basic-section` 并模拟切 Tab 提交 | 更新为校验 `RoleEditorOverlay` 渲染于 `role="dialog"` + `.module-detail-surface--plan-b`：单屏同时存在「基本信息」卡片与「权限配置」卡片；必填未填点保存阻断提交，补全 `code`/`name` 后直接提交成功 |
| L543–571（来源权限加载失败禁止保存） | 需先点击切到权限 Tab 再验证报错文本 | 取消 Tab 切换，直接断言底栏保存按钮 `disabled === true` 且同屏权限卡直接展示 `t('system.role.loadFailed')` |
| 新增覆盖用例（建议补充） | — | ① 用户/角色列表 `Segmented` 状态切换触发 `onStatusChange`；② 概览条在全量 vs 分页态下的诚实显示；③ 角色表 `SUPER_ADMIN` 显示 `全部 (*)`；④ `UserRoleAssignmentModal` / `UserPasswordResetModal` 渲染目标用户身份条 |

---

## 八、工程约束、验证命令与可直接复制的启动提示词

### 8.1 工程纪律与环境须知

1. **包管理与命令**：工作环境默认 PATH 无 `pnpm`，需在 `/home/instance/Gemini/aries` 下直接调用 `./node_modules/.bin/*` 与 `node scripts/*`。
2. **antd v6 Skill 必读**：动手修改任何 antd 组件前必须先阅读 `/home/instance/Gemini/.agents/skills/antd/SKILL.md`；如手动调 `./node_modules/.bin/antd` 须加 `XDG_CONFIG_HOME=/tmp`。
3. **符号查找**：优先使用 `mcp__serena-aries__*`（`find_symbol`、`find_referencing_symbols`、`get_symbols_overview`）精确定位跨文件引用与导出。
4. **开发与联调端口**：固定前端 `3100`、后端 `11211`（启动 dev server 前先排查端口占用，不得静默改端口）。
5. **Git 纪律**：
   - 开始前先对 `aries/` 执行 `git status --short --branch`；
   - 回复、评审与 commit description 使用中文（代码、路径、标识符、命令、报错原文保持原样）；
   - 正式提交须使用 PGP 签名（禁止 `--no-gpg-sign` / `--no-verify`）；如沙盒内 `.gnupg` 只读报错，先沙盒尝试再以完全一致的 `toolSummary` 对单条 `git commit` 设 `BypassSandbox: true`；
   - 未经用户明确要求，不要 `git push`；严禁触碰 `/home/instance/Gemini/leo`。

### 8.2 全量验证命令清单（改动完成后必跑全绿）

```bash
cd /home/instance/Gemini/aries

# 1. 系统设置、样式契约与双语键单测
./node_modules/.bin/vitest run \
  src/views/system/user-role-page.spec.tsx \
  src/views/system/RolePermissionMatrixEditor.spec.tsx \
  src/views/system/permission-domains.spec.ts \
  src/views/system/permission-templates.spec.ts \
  src/styles/typography-consistency-css.spec.ts \
  src/styles/touch-targets-css.spec.ts \
  src/styles/ui-layout-contract.spec.ts \
  src/styles/page-chrome-css.spec.ts \
  src/styles/dialog-levels-css.spec.ts \
  src/i18n/locale-keys.spec.ts

# 2. 全站静态门禁与死代码检测
node scripts/antd-lint-gate.mjs
./node_modules/.bin/tsc -b
./node_modules/.bin/biome check .
./node_modules/.bin/eslint .
node scripts/dead-code-check.mjs
```

### 8.3 真机视觉复核清单（`1440×900` & `1280×800`）

1. 用户账号列表页：工具栏一体化、`Segmented` 状态切换、概览细带数据口径真实、首列头像双行排版、分页锚定底栏且下方无空洞；
2. 角色管理列表页：角色徽章与内置徽标、`SUPER_ADMIN` 显示 `全部 (*)`、描述列不再拉跨、分页锚定底栏；
3. 新建/编辑/克隆角色（`RoleEditorOverlay`）：`WorkspaceOverlay` 覆盖完整内容区、无双重顶栏、基本信息 3 列卡无右半屏空白、快捷模板条 + 三栏矩阵框体分明、校验失败直接聚焦、底栏 `取消 / 保存` 常驻；
4. 独立配置权限（`RolePermissionOverlay`）：顶部目标角色卡展示名称/编码/内置/描述、超级管理员右栏显示专属「全局通配权限（*）」状态卡而非空态；
5. 新建/编辑用户 + 分配角色 + 重置密码弹窗：分割线明确、字段栅格对称、角色卡片网格勾选实时联动折叠有效权限预览、顶部目标用户身份条清晰醒目。

### 8.4 可直接复制给下一个执行 Agent 的启动提示词

> 请先阅读 `aries/docs/2026-12-09-user-role-ui-redesign-handoff.md` 与 `/home/instance/Gemini/.agents/skills/antd/SKILL.md`，确认 `aries/` 与 `leo/` 的仓库状态（全程只修改 `aries/`，零后端改动，严禁触碰 `leo/`）。请先阅读交接文档中列出的相关源文件，按「Phase 1（样式基座与共享视觉原子）→ Phase 2（一级列表页重构）→ Phase 3（角色二级 `WorkspaceOverlay` 沉浸页与三栏权限矩阵重做 + 超管右栏 Bug 修复）→ Phase 4（用户账号弹层精修 + i18n 双侧同步 + 单测更新）」的顺序落地实现，并在全部改完后跑通文档第八节列出的所有 Vitest 与静态门禁命令（`antd-lint-gate` / `tsc` / `biome` / `eslint` / `dead-code-check`）并核验真机视觉效果后向我汇报结果。
