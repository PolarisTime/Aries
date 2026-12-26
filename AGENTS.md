# aries 补充约定

- 写 antd 组件前使用共享技能 `../.agents/skills/antd/SKILL.md` 与 `@ant-design/cli` 核对 antd v6 API；改动后运行 `pnpm antd:lint`、`tsc`、`biome`、`eslint` 与相关 `vitest`。
- 同一业务口径只在一处实现，组件与辅助出口直接复用，不重复计算；所有实体雪花 ID 保持 `string` 类型。
- 新增用户可见文案必须同步补齐 `src/locales/zh-CN.ts` 与 `src/locales/en-US.ts`。

## UI 铁律

- **原生 AntD v6 统一风格**：全站除「报单比价 / 供应商价格表」两个类 Excel 高频工作台（`src/views/price-compare/**`）外，一律采用原生 AntD v6 组件与 `src/styles/antd-theme.ts` token 体系（含亮/暗色与紧凑模式 `theme.compactAlgorithm`），禁止另起自绘卡片、面板或工具栏皮肤。
- **全站禁止侧拉抽屉 `Drawer`**：任何详情、编辑、筛选、配置弹层均统一使用居中 AntD v6 `Modal`（`destroyOnHidden`、`mask={{ blur: true }}`），严禁引入或使用 `Drawer`。
- **CSS 极简与零覆盖原则**：禁止在业务 CSS 中新增 `!important`、裸 `px` 字号（统一使用 `--app-font-size*` 阶梯）或与 `src/styles/antd-theme.ts` 重复/冲突的 `.ant-*` 样式覆盖；外观样式优先通过 AntD v6 theme token 与 `ConfigProvider` 组件默认配置解决。
- **数值排版口径**：全站数值、金额、单价、重量/吨位列与统计数字统一右对齐并启用 `font-variant-numeric: tabular-nums`。

