# aries 补充约定

- 写 antd 组件前使用共享技能 `../.agents/skills/antd/SKILL.md` 与 `@ant-design/cli` 核对 antd v6 API；改动后运行 `pnpm antd:lint`、`tsc`、`biome`、`eslint` 与相关 `vitest`。
- 同一业务口径只在一处实现，组件与辅助出口直接复用，不重复计算；所有实体雪花 ID 保持 `string` 类型。
- 新增用户可见文案必须同步补齐 `src/locales/zh-CN.ts` 与 `src/locales/en-US.ts`。
