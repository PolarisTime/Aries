import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { getModulePageSchema } from '@/config/module-page-schema'
import { usesSnowflakeBusinessNo } from '@/module-system/core/business-no-policy'
import {
  MAIN_FLOW_MODULE_KEYS,
  mainFlowDetailRecordSchemas,
} from '@/shared/schemas/module-record'
import { ENTITY_ID_FIELDS } from '@/types/entity-id'

/**
 * 非穷举注册表的完整性守卫（复盘 `docs/retrospective-purchase-return-20261205.md` P1-3）。
 *
 * <p>背景：`ENTITY_ID_FIELDS` 与 `SNOWFLAKE_BUSINESS_NO_MODULES` 都是 `Set<string>`，
 * 不在 `ModuleKey` 的穷举里 —— 新增单据模块时 `tsc` 完全不报错，漏登记的后果是静默的：</p>
 * <ul>
 *   <li>`ENTITY_ID_FIELDS` 漏登记 → 保存载荷跳过字符串归一化，19 位雪花 ID 以 number 出站丢低位；</li>
 *   <li>`SNOWFLAKE_BUSINESS_NO_MODULES` 漏登记 → 该模块掉进另一套单号策略，与后端签发规则不一致。</li>
 * </ul>
 *
 * <p>本文件的断言**不依赖人工清单**：字段名从契约 schema 与保存载荷白名单里推导，
 * 因此新模块只要落了 schema/白名单，就会被自动纳入校验。</p>
 */

/** 取 ZodObject 的顶层字段名；非对象 schema（transform 等）返回空。 */
function shapeKeysOf(schema: unknown): string[] {
  if (!schema || typeof schema !== 'object') return []
  const shape = (schema as { shape?: Record<string, unknown> }).shape
  return shape ? Object.keys(shape) : []
}

/** 取 `items` 数组元素（明细行）的字段名。 */
function itemShapeKeysOf(schema: unknown): string[] {
  const shape = (schema as { shape?: Record<string, unknown> }).shape
  if (!shape) return []
  const element = (shape.items as { element?: unknown } | undefined)?.element
  return element ? shapeKeysOf(element) : []
}

/** 实体 ID 字段的判据：只用于**发现未登记**，真正的归一化仍以显式登记为准。 */
const looksLikeEntityId = (field: string) =>
  field === 'id' || field.endsWith('Id')

describe('ENTITY_ID_FIELDS 完整性守卫', () => {
  it('采购退货的两个来源外键已显式登记（字段名与既有 sourceInboundItemId 不同）', () => {
    expect(ENTITY_ID_FIELDS.has('sourcePurchaseInboundItemId')).toBe(true)
    expect(ENTITY_ID_FIELDS.has('sourcePurchaseReturnId')).toBe(true)
  })

  it('主流程响应明细里的所有实体 ID 字段都已登记（新增字段自动纳入校验）', () => {
    const responseFields = new Set<string>()
    for (const schema of Object.values(mainFlowDetailRecordSchemas)) {
      for (const field of shapeKeysOf(schema)) responseFields.add(field)
      for (const field of itemShapeKeysOf(schema)) responseFields.add(field)
    }

    const unregistered = [...responseFields]
      .filter(
        (field) => looksLikeEntityId(field) && !ENTITY_ID_FIELDS.has(field),
      )
      .sort()

    expect(
      unregistered,
      `以下响应字段看起来是实体 ID，但未登记进 ENTITY_ID_FIELDS（雪花 ID 会跳过字符串归一化）：\n${unregistered
        .map((field) => `  - ${field}`)
        .join('\n')}`,
    ).toEqual([])
  })

  it('保存载荷白名单里的所有实体 ID 字段都已登记', () => {
    const requestFields = new Set<string>()
    for (const moduleKey of MAIN_FLOW_MODULE_KEYS) {
      const saveFields = getModulePageSchema(moduleKey)?.saveFields
      for (const field of [
        ...(saveFields?.scalar ?? []),
        ...(saveFields?.lineItem ?? []),
      ]) {
        requestFields.add(field)
      }
    }

    const unregistered = [...requestFields]
      .filter(
        (field) => looksLikeEntityId(field) && !ENTITY_ID_FIELDS.has(field),
      )
      .sort()

    expect(
      unregistered,
      `以下保存载荷字段看起来是实体 ID，但未登记进 ENTITY_ID_FIELDS：\n${unregistered
        .map((field) => `  - ${field}`)
        .join('\n')}`,
    ).toEqual([])
  })
})

describe('SNOWFLAKE_BUSINESS_NO_MODULES 完整性守卫', () => {
  it('采购退货走服务端雪花单号策略（primaryNoKey = returnNo）', () => {
    expect(usesSnowflakeBusinessNo('purchase-return', 'returnNo')).toBe(true)
  })

  it('所有主流程单据模块都走雪花单号策略（新增模块漏登记会在这里红）', () => {
    const missing = MAIN_FLOW_MODULE_KEYS.filter(
      (moduleKey) => !usesSnowflakeBusinessNo(moduleKey, 'anyNo'),
    )
    expect(
      missing,
      `以下主流程模块未登记进 SNOWFLAKE_BUSINESS_NO_MODULES：${missing.join(', ')}`,
    ).toEqual([])
  })
})

describe('雪花 ID 精度静态守卫（禁止 Number()/parseInt() 强转已登记实体 ID 字段）', () => {
  const srcRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
  )
  const nonIdSuffixExclusions = new Set(['id'])
  const idFieldPattern = [...ENTITY_ID_FIELDS]
    .filter((f) => !nonIdSuffixExclusions.has(f))
    .sort()
    .join('|')
  const numericCoercionRe = new RegExp(
    `\\b(?:Number|parseInt)\\s*\\([^)\\n]*\\.(?:${idFieldPattern})\\b`,
    'g',
  )

  function walkTs(dir: string): string[] {
    const out: string[] = []
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        out.push(...walkTs(full))
      } else if (
        /\.(?:ts|tsx)$/.test(entry.name) &&
        !/\.(?:test|spec)\.(?:ts|tsx)$/.test(entry.name)
      ) {
        out.push(full)
      }
    }
    return out
  }

  it('生产代码中不得对已登记的雪花实体 ID 字段调用 Number() 或 parseInt()', () => {
    const violations: string[] = []
    for (const file of walkTs(srcRoot)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, idx) => {
        if (numericCoercionRe.test(line)) {
          violations.push(
            `${path.relative(srcRoot, file)}:${idx + 1}: ${line.trim()}`,
          )
        }
        numericCoercionRe.lastIndex = 0
      })
    }
    expect(violations).toEqual([])
  })
})
