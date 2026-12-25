/**
 * 统一的国际化翻译函数签名：
 * 兼容 i18next v27 的 `TFunction`（重载元组签名）与测试中常见的
 * `(key: string, options?: Record<string, unknown>) => string` 桩函数。
 */
export interface TranslateFn {
  (key: string): string
  (key: string, options: Record<string, unknown>): string
}
