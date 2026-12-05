import { z } from 'zod'
import { apiGet } from '@/api/core/client'
import { ENDPOINTS } from '@/constants/endpoints'
import { QUERY_KEYS } from '@/constants/query-keys'

const brandListSchema = z.array(z.string())

/**
 * 品牌清单的**唯一缓存键**。
 *
 * <p>通用编辑器的「经营品牌」多选（`useMasterOptions` 的 `brands` 需求 → `getBrandOptions`）
 * 与比价模块共用这一个 key，避免重复请求。</p>
 */
export const MATERIAL_BRANDS_QUERY_KEY = QUERY_KEYS.priceCompare.materialBrands

/**
 * 品牌清单的**唯一请求出口**（`ENDPOINTS.MATERIAL_BRANDS` + 同一份 zod 校验）。
 *
 * <p>导出供 `useMasterOptions` 复用同一个 `queryFn`：同 key 同 fn 时 React Query 直接复用缓存。</p>
 */
export function fetchMaterialBrands(): Promise<string[]> {
  return apiGet(ENDPOINTS.MATERIAL_BRANDS, brandListSchema)
}
