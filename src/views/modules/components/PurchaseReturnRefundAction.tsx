import { MoneyCollectOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useTranslation } from 'react-i18next'
import {
  buildPurchaseReturnRefundReceiptSearch,
  canRegisterPurchaseReturnRefund,
} from '@/config/business-pages/operations/purchase-return-rules'
import { useTabOpen } from '@/layouts/tabs/use-tab-open'
import type { LegacyModuleRecord } from '@/types/module-record'

interface Props {
  /*
   * 行来自列表页**通用工具栏**（`ModuleGridToolbarExtraProps.selectedRows`），那里只有
   * 通用行记录 —— 这里必须保持通用形状（`LegacyModuleRecord`，即已废弃别名 `ModuleRecord`
   * 的真实类型名），写死成 `ModuleListRecordFor<'purchase-return'>` 会与调用方契约冲突。
   * 具体字段在 `canRegisterPurchaseReturnRefund` / `build…ReceiptSearch` 里归一后读取。
   */
  selectedRows: readonly LegacyModuleRecord[]
}

/** 收款单列表页的路由（与 `page-registry-finance.ts` 的 `menuKey` 一致）。 */
const RECEIPT_PATHNAME = '/receipt'

/**
 * 采购退货「登记退款」快捷操作。
 *
 * <p>仅在**勾选一条已审核且仍有未退金额**的退货单时出现（判据见
 * {@link canRegisterPurchaseReturnRefund}，与动作本身的守卫同源）。点击后跳转收款单
 * 列表并带 `?create=1` 一次性意图，把用途、供应商、结算主体、来源退货单与退款金额
 * 预填进新编辑器 —— 一次跳转完成，不出现「先建单据再回头补数据」的空转。</p>
 */
export function PurchaseReturnRefundAction({ selectedRows }: Props) {
  const { t } = useTranslation()
  const openTab = useTabOpen()

  const row = selectedRows.length === 1 ? selectedRows[0] : undefined
  if (!canRegisterPurchaseReturnRefund(row)) {
    return null
  }

  return (
    <Button
      icon={<MoneyCollectOutlined />}
      onClick={() =>
        openTab({
          pathname: RECEIPT_PATHNAME,
          search: buildPurchaseReturnRefundReceiptSearch(row),
          /* 已有收款单页签时也要带上本次新建意图，而不是只激活旧页签。 */
          forceSearch: true,
        })
      }
    >
      {t('modules.pages.purchaseReturn.refundAction.action')}
    </Button>
  )
}
