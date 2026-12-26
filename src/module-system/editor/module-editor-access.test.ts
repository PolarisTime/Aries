import { describe, expect, it } from 'vitest'
import {
  canManageEditorLineItems,
  canReorderEditorLineItems,
  isEditorItemColumnEditableForModule,
  isModuleLineItemsLocked,
} from '@/module-system/editor/module-editor-access'
import type { ModuleLineItem } from '@/types/module-page'

/**
 * 编辑器行项目列可编辑性两层模型测试：
 * 第一层（字段固有只读）不可被任何状态白名单越过；
 * 第二层（状态锁定白名单）只能收窄第一层判定为可编辑的字段。
 */

const EDITABLE = {
  canEditLineItems: true,
  lineItemsLocked: false,
}

function editable(
  moduleKey: string,
  columnKey: string,
  overrides?: Partial<{
    canEditLineItems: boolean
    lineItemsLocked: boolean
    record: ModuleLineItem
    parentImportedItemEditLocked: boolean
  }>,
) {
  return isEditorItemColumnEditableForModule(
    moduleKey,
    columnKey,
    overrides?.canEditLineItems ?? EDITABLE.canEditLineItems,
    overrides?.lineItemsLocked ?? EDITABLE.lineItemsLocked,
    overrides?.record,
    overrides?.parentImportedItemEditLocked ?? false,
  )
}

describe('第一层：字段固有只读', () => {
  it('派生快照列在常规状态下只读', () => {
    for (const columnKey of [
      'brand',
      'category',
      'material',
      'spec',
      'length',
      'unit',
      'quantityUnit',
      'weightTon',
      'amount',
    ]) {
      expect(editable('sales-order', columnKey)).toBe(false)
    }
  })

  it('销售订单手工行通过材质列选择物料，导入行仍保持快照只读', () => {
    expect(
      editable('sales-order', 'material', { record: { id: 'manual-1' } }),
    ).toBe(true)
    expect(
      editable('sales-order', 'material', {
        record: { id: 'imported-1', sourcePurchaseOrderItemId: '123' },
      }),
    ).toBe(false)
  })

  it('采购入库的理算重量被 behavior 显式只读（随上游导入，不允许编辑）', () => {
    // purchase-inbound 的 readonlyItemColumns 含 weightTon，
    // 显式配置优先于派生豁免——旧判定链中该豁免为不可达死代码，已随重构移除。
    expect(editable('purchase-inbound', 'weightTon')).toBe(false)
  })

  it('采购入库的重量调整吨位/金额是过磅派生的，任何状态都不可编辑', () => {
    // 这两列由「过磅重量 − 理论重量」与「× 单价」派生, 后端保存时也会重算覆盖,
    // 因此前端不允许人工改; 同表的单价仍可编辑, 用对照组防止整体只读造成的假绿。
    for (const columnKey of ['weightAdjustmentTon', 'weightAdjustmentAmount']) {
      expect(editable('purchase-inbound', columnKey)).toBe(false)
      expect(
        editable('purchase-inbound', columnKey, {
          canEditLineItems: true,
          lineItemsLocked: false,
        }),
      ).toBe(false)
    }
    // 对照：入库同表仍允许改数量，避免「整体只读」造成假绿。
    expect(editable('purchase-inbound', 'quantity')).toBe(true)
  })

  it('采购订单全部品类的件重均可按批次调整（适配厂家件重变更）', () => {
    const record = { id: 'row-1', category: '盘螺' } as ModuleLineItem
    expect(editable('purchase-order', 'pieceWeightTon', { record })).toBe(true)
    expect(
      editable('purchase-order', 'pieceWeightTon', {
        record: { id: 'row-2', category: '直条' },
      }),
    ).toBe(true)
  })

  it('销售出库的实重与过磅重是人工输入列，可编辑', () => {
    expect(editable('sales-outbound', 'actualWeightTon')).toBe(true)
    expect(editable('sales-outbound', 'weighWeightTon')).toBe(true)
  })

  it('实重豁免仅限销售出库，其他模块仍为派生只读', () => {
    expect(editable('sales-order', 'actualWeightTon')).toBe(false)
  })

  it('behavior 显式只读列优先于一切', () => {
    expect(editable('freight-bill', 'sourceNo')).toBe(false)
    expect(editable('freight-bill', 'quantity')).toBe(false)
  })

  it('采购入库导入行的商品编码锁定，未导入行可编辑', () => {
    const importedRow = {
      id: 'row-3',
      sourcePurchaseOrderItemId: '123',
    } as ModuleLineItem
    expect(
      editable('purchase-inbound', 'materialCode', { record: importedRow }),
    ).toBe(false)
    expect(editable('purchase-inbound', 'materialCode')).toBe(true)
  })

  it('采购模块批号只读，销售模块批号可编辑', () => {
    expect(editable('purchase-order', 'batchNo')).toBe(false)
    expect(editable('sales-order', 'batchNo')).toBe(true)
  })
})

describe('第二层：状态锁定只能收窄', () => {
  it('销售订单导入上游后单价与数量可编辑，快照列与仓库批号仍锁定', () => {
    const locked = { parentImportedItemEditLocked: true }
    expect(editable('sales-order', 'unitPrice', locked)).toBe(true)
    // 支持部分销售: 导入上游后数量可改（上限由 _maxImportQuantity 兜底）
    expect(editable('sales-order', 'quantity', locked)).toBe(true)
    for (const columnKey of [
      'materialCode',
      'warehouseName',
      'batchNo',
      'brand',
      'spec',
      'weightTon',
      'amount',
    ]) {
      expect(editable('sales-order', columnKey, locked)).toBe(false)
    }
  })

  it('越权回归：父单导入白名单无法放行派生只读列', () => {
    // sales-outbound 白名单含 actualWeightTon（有人工输入豁免，可放行），
    // 但 brand 在派生只读集合中且无豁免，即使加入白名单也不得放行。
    const locked = { parentImportedItemEditLocked: true }
    expect(editable('sales-outbound', 'actualWeightTon', locked)).toBe(true)
    expect(editable('sales-outbound', 'brand', locked)).toBe(false)
    expect(editable('sales-outbound', 'spec', locked)).toBe(false)
  })

  it('无白名单配置的模块导入后保持原有可编辑行为', () => {
    const locked = { parentImportedItemEditLocked: true }
    expect(editable('purchase-order', 'quantity', locked)).toBe(true)
    expect(editable('purchase-order', 'unitPrice', locked)).toBe(true)
  })

  it('销售订单审核锁定时仅单价可编辑', () => {
    const locked = { lineItemsLocked: true }
    expect(editable('sales-order', 'unitPrice', locked)).toBe(true)
    expect(editable('sales-order', 'quantity', locked)).toBe(false)
  })

  it('只读明细模块（客户对账）完全不可编辑', () => {
    expect(editable('customer-statement', 'unitPrice')).toBe(false)
  })

  it('行编辑总开关关闭时一切不可编辑', () => {
    expect(
      editable('purchase-order', 'quantity', { canEditLineItems: false }),
    ).toBe(false)
  })
})

describe('行项目锁定状态判定', () => {
  it('销售订单命中审核锁定状态集合', () => {
    expect(isModuleLineItemsLocked('sales-order', ['AUDITED'])).toBe(true)
    expect(isModuleLineItemsLocked('sales-order', ['DRAFT'])).toBe(false)
  })

  it('未配置锁定状态的模块永不锁定', () => {
    expect(isModuleLineItemsLocked('material', ['AUDITED'])).toBe(false)
  })
})

/**
 * 「行序可调」与「行内字段可编辑」解耦的回归测试。
 *
 * <p>背景（用户报的问题）：销售订单处于「交付核定」状态时明细行被标记为锁定，
 * 而锁定原本同时关掉了行序 —— 于是交付核定状态无法拖拽调整行顺序。</p>
 *
 * <p>正确的口径：锁定态锁的是**行内字段值**（`SALES_ORDER_LOCKED_ITEM_COLUMN_KEYS`
 * 里的 `unitPrice` 等），而拖动排序只重排数组下标、不改任何字段值，服务端按
 * `line_no = 下标 + 1` 重编。因此行序不应随字段锁定一起关闭。</p>
 */
describe('行序可调与行内字段锁定解耦（canReorderEditorLineItems）', () => {
  it('销售订单交付核定（明细锁定）时，行内字段不可编辑', () => {
    expect(canManageEditorLineItems('sales-order', true, true, true)).toBe(
      false,
    )
  })

  it('同一状态下，行序仍然可调 —— 这是本次修复的核心', () => {
    expect(canReorderEditorLineItems('sales-order', true, true)).toBe(true)
  })

  it('对照：草稿态两者都可用', () => {
    expect(canManageEditorLineItems('sales-order', true, true, false)).toBe(
      true,
    )
    expect(canReorderEditorLineItems('sales-order', true, true)).toBe(true)
  })

  it('单据不可保存时行序也不提供（改了也存不下去）', () => {
    expect(canReorderEditorLineItems('sales-order', true, false)).toBe(false)
  })

  it('模块明细整体只读时行序关闭', () => {
    expect(canReorderEditorLineItems('customer-statement', true, true)).toBe(
      false,
    )
  })

  it('没有明细列的模块行序关闭', () => {
    expect(canReorderEditorLineItems('sales-order', false, true)).toBe(false)
  })
})

/*
 * 销售订单的「仓库名称 / 材质」：来源行只读、手工行可编辑。
 *
 * <p>业务现实：销售订单明细基本都从上级单据（采购订单 / 采购入库）导入，仓库与材质
 * 是来源单据的快照，手改会被后端按来源口径覆盖或拒改。但「新增明细」造出来的手工行
 * 没有来源，必须留出选择入口，否则这行永远填不出商品与仓库。</p>
 */
describe('销售订单：仓库名称与材质按"是否来源行"判定', () => {
  const importedRow: ModuleLineItem = {
    id: 'r1',
    materialId: 'm1',
    warehouseName: '码头仓',
    sourcePurchaseOrderItemId: 'poi-1',
  }
  const importedFromInbound: ModuleLineItem = {
    id: 'r2',
    materialId: 'm1',
    sourceInboundItemId: 'ini-1',
  }
  const manualRow: ModuleLineItem = { id: 'r3' }

  it('来源行（采购订单 / 入库导入）两列都只读', () => {
    for (const record of [importedRow, importedFromInbound]) {
      expect(editable('sales-order', 'warehouseName', { record })).toBe(false)
      expect(editable('sales-order', 'material', { record })).toBe(false)
    }
  })

  it('手工行（无来源 id）两列仍可编辑，否则选不出商品与仓库', () => {
    expect(
      editable('sales-order', 'warehouseName', { record: manualRow }),
    ).toBe(true)
    expect(editable('sales-order', 'material', { record: manualRow })).toBe(
      true,
    )
  })

  it('网价匹配列只读：只读后才会用列自定义渲染（chip），否则会变成空输入框', () => {
    expect(
      editable('sales-order', '_netPriceMatch', { record: manualRow }),
    ).toBe(false)
    expect(
      editable('sales-order', '_netPriceMatch', { record: importedRow }),
    ).toBe(false)
  })

  it('这条只读规则只作用于销售订单，采购订单仍可逐行选仓库', () => {
    expect(
      editable('purchase-order', 'warehouseName', { record: manualRow }),
    ).toBe(true)
  })
})
