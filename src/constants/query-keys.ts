// React Query key factories — centralized constants to avoid hardcoded strings
// Usage: useQuery({ queryKey: QUERY_KEYS.generalSetting })  etc.

export const QUERY_KEYS = {
  // Settings
  runtimeConfig: ['runtime-config'] as const,
  companySettings: ['company-settings'] as const,

  // Dashboard
  dashboardSummary: ['dashboard-summary'] as const,
  backendInfo: ['backend-info'] as const,
  backendHealth: ['backend-health'] as const,
  dashboardWorkspace: ['dashboard-workspace'] as const,
  dashboardMonthCounts: ['dashboard-month-counts'] as const,
  dashboardAwaitingInbound: ['dashboard-awaiting-inbound'] as const,
  dashboardRecentBase: ['dashboard-recent'] as const,
  dashboardRecentTab: (tab: string) => ['dashboard-recent', tab] as const,

  // Finance
  cashLedgerBase: ['cash-ledger'] as const,
  cashLedger: (query: {
    settlementCompanyId: string
    startDate?: string
    endDate?: string
    counterpartyType?: string
    counterpartyId?: string
    flowType?: string
    keyword?: string
    page: number
    size: number
  }) => ['cash-ledger', query] as const,
  financeOverviewBase: ['finance-overview'] as const,
  financeOverview: (query: {
    settlementCompanyId: string
    asOfDate: string
    direction: string
    counterpartyType?: string
    keyword?: string
    onlyOpen?: boolean
    page: number
    size: number
  }) => ['finance-overview', query] as const,
  projectOpeningBalancesBase: ['project-opening-balances'] as const,
  projectOpeningBalances: (query: {
    keyword?: string
    projectId?: string
    customerId?: string
    settlementCompanyId?: string
    balanceType?: string
    status?: string
    startDate?: string
    endDate?: string
    page: number
    size: number
  }) => ['project-opening-balances', 'list', query] as const,
  projectOpeningBalancesSummary: (query: {
    keyword?: string
    projectId?: string
    customerId?: string
    settlementCompanyId?: string
    balanceType?: string
    status?: string
    startDate?: string
    endDate?: string
  }) => ['project-opening-balances', 'summary', query] as const,
  projectOpeningBalanceAllocatable: (params: {
    projectId?: string
    customerId?: string
    settlementCompanyId?: string
  }) => ['project-opening-balances', 'allocatable', params] as const,

  // Business grid
  businessGrid: (moduleKey: string) => ['business-grid', moduleKey] as const,
  businessGridDetail: (moduleKey: string, id: string) =>
    ['business-grid', moduleKey, 'detail', id] as const,
  attachmentCounts: (moduleKey: string, recordIds: string[]) =>
    ['attachment-counts', moduleKey, recordIds.toSorted()] as const,
  businessGridList: (
    moduleKey: string,
    filters: Record<string, unknown>,
    page: number,
    pageSize: number,
    sortBy = '',
    sortDirection = '',
  ) =>
    [
      'business-grid',
      moduleKey,
      filters,
      page,
      pageSize,
      sortBy,
      sortDirection,
    ] as const,
  businessPageConfig: (moduleKey: string) =>
    ['business-page-config', moduleKey] as const,
  purchaseOrderPickupList: (orderIds: string[]) =>
    ['purchase-order-pickup-list', orderIds.join(',')] as const,
  salesOrderDocumentFlow: (orderId: string) =>
    ['sales-order-document-flow', orderId] as const,
  salesOutboundAuditedList: (page: number, pageSize: number, keyword = '') =>
    ['sales-outbound-audited', page, pageSize, keyword] as const,
  salesReturnCandidates: (salesOutboundId: string) =>
    ['sales-return-candidates', salesOutboundId] as const,
  /**
   * 采购退货来源候选：按已审核/已完成的采购入库单读取可退明细。
   * 形参与后端 `GET /purchase-returns/candidates?purchaseInboundId=` 保持一致。
   */
  purchaseReturnCandidates: (purchaseInboundId: string) =>
    ['purchase-return-candidates', purchaseInboundId] as const,
  /**
   * 已审核/已完成的采购入库单下拉（采购退货来源选择器）。
   *
   * <p>比 `salesOutboundAuditedList` 多一个 `status` 形参：采购入库的「可退」状态有两个
   * （`AUDITED` 与 `INBOUND_COMPLETED`），调用方可以按状态分别取一页，也可以传空串取全部。</p>
   */
  purchaseInboundPostedList: (
    page: number,
    pageSize: number,
    keyword = '',
    status = '',
  ) => ['purchase-inbound-posted', page, pageSize, keyword, status] as const,
  warehouseRecommendations: (params: {
    supplierId: string
    materialIds: readonly string[]
  }) => ['warehouse-recommendations', params] as const,
  businessGridOverlayPreload: (name: string) =>
    ['business-grid-overlay-preload', name] as const,

  // Sales contracts
  salesContractsBase: ['sales-contracts'] as const,
  salesContracts: (query: {
    keyword?: string
    customerId?: string
    projectId?: string
    status?: string
    page: number
    size: number
  }) => ['sales-contracts', query] as const,
  salesContractDetail: (id: string) =>
    ['sales-contracts', 'detail', id] as const,

  // Master data
  masterDataCode: (moduleKey: string) =>
    ['master-data-code', moduleKey] as const,
  materialHistories: (materialId: string, page: number, pageSize: number) =>
    ['material-histories', materialId, page, pageSize] as const,
  masterOptions: {
    carrier: ['master-options', 'carrier'] as const,
    customer: ['master-options', 'customer'] as const,
    projectBase: ['master-options', 'project'] as const,
    project: (customerId: string) =>
      ['master-options', 'project', customerId] as const,
    projectAbbreviations: ['master-options', 'project-abbreviations'] as const,
    customerProjectsBase: ['customer-projects'] as const,
    customerProjects: (customerId: string) =>
      ['customer-projects', customerId] as const,
    material: ['master-options', 'material'] as const,
    materialSearch: (keyword: string) =>
      ['master-options', 'material', 'search', keyword] as const,
    expenseMaterial: ['master-options', 'material', 'expense'] as const,
    expenseMaterialSearch: (keyword: string) =>
      ['master-options', 'material', 'expense', 'search', keyword] as const,
    materialCategories: ['master-options', 'material-categories'] as const,
    materialGrades: ['master-options', 'material-grades'] as const,
    settlementCompany: ['master-options', 'settlement-company'] as const,
    /**
     * 定尺主数据（`/length-premiums`，只取「正常」状态的选项）。
     *
     * <p>材料录入的长度下拉、比价页的定尺加价/排序/互切都读这一份缓存；
     * 用户维护定尺后应 invalidate 该 key（见 `reloadLengthPremiumOptions`）。</p>
     */
    lengthPremiums: ['master-options', 'length-premiums'] as const,
    supplier: ['master-options', 'supplier'] as const,
    supplierBrandSpecsBase: ['master-options', 'supplier-brand-specs'] as const,
    supplierBrandSpecs: (supplierId: string) =>
      ['master-options', 'supplier-brand-specs', supplierId] as const,
    warehouse: ['master-options', 'warehouse'] as const,
  },

  // Price compare
  priceCompare: {
    /** 比价页项目选择器：项目是业务主数据，来自后端而非随包清单。 */
    projects: ['price-compare', 'projects'] as const,
    /** 比价页商品规格清单：来自商品主数据（替代静态打包 varieties.json）。 */
    varieties: ['price-compare', 'varieties'] as const,
    /** 供应商报价表：当前已有有效报价的供应商摘要（下拉排序与有价图标的唯一数据源）。 */
    quotedSuppliers: ['price-compare', 'quoted-suppliers'] as const,
    materialBrands: ['price-compare', 'material-brands'] as const,
    purchaseOrderTonnages: [
      'price-compare',
      'purchase-order-tonnages',
    ] as const,
    steelQuoteCalendarsBase: [
      'price-compare',
      'steel-quote-calendars',
    ] as const,
    steelQuoteCalendars: (
      from: string,
      to: string,
      source?: string,
      region?: string,
    ) =>
      [
        'price-compare',
        'steel-quote-calendars',
        from,
        to,
        source ?? 'MYSTEEL',
        region ?? '',
      ] as const,
    projectQuoteConfigBase: ['price-compare', 'project-quote-config'] as const,
    projectQuoteConfig: (projectId: string) =>
      ['price-compare', 'project-quote-config', projectId] as const,
    projectEffectiveBrandsBase: [
      'price-compare',
      'project-effective-brands',
    ] as const,
    /** 有效品牌集合(项目资料优先 / 回退比价配置); 与 projectQuoteConfig 分开缓存, 避免回退标记被配置缓存覆盖。 */
    projectEffectiveBrands: (projectId: string) =>
      ['price-compare', 'project-effective-brands', projectId] as const,
    materialPriceMatchesBase: [
      'price-compare',
      'material-price-matches',
    ] as const,
    materialPriceMatches: (
      quoteDate: string,
      period: string,
      source?: string,
      region?: string,
    ) =>
      [
        'price-compare',
        'material-price-matches',
        quoteDate,
        period,
        source ?? 'MYSTEEL',
        region ?? '',
      ] as const,
  },

  // Global search
  globalSearch: (keyword: string, moduleKeys: readonly string[]) =>
    ['global-search', keyword, moduleKeys] as const,
  documentFlow: (documentNo: string) => ['document-flow', documentNo] as const,

  // Market (steel quotes)
  marketCalendarsBase: ['market', 'calendar'] as const,
  marketQuotesBase: ['market', 'quotes'] as const,
  marketCalendar: (
    from: string,
    to: string,
    source?: string,
    region?: string,
  ) =>
    [
      'market',
      'calendar',
      from,
      to,
      source ?? 'MYSTEEL',
      region ?? '',
    ] as const,
  marketQuotes: (query: {
    quoteDate: string
    period: string
    breed?: string
    material?: string
    factory?: string
    spec?: string
    change?: string
    sortBy?: string
    direction?: string
    page: number
    size: number
    source?: string
    region?: string
  }) => ['market', 'quotes', query] as const,
  marketBackfillStatus: ['market', 'backfill-status'] as const,
  marketReconciliationBase: ['market', 'reconciliation'] as const,
  marketReconciliation: (source?: string, region?: string) =>
    ['market', 'reconciliation', source ?? 'MYSTEEL', region ?? ''] as const,

  // Finance ledger
  counterpartyLedgerBase: ['finance', 'counterparty-ledger'] as const,
  counterpartyLedger: (key: string) =>
    ['finance', 'counterparty-ledger', key] as const,

  // Inventory (read models)
  inventoryBase: ['inventory'] as const,
  inventoryBalances: (query: {
    keyword?: string
    materialId?: string
    warehouseId?: string
    sortBy?: string
    direction?: string
    page: number
    size: number
  }) => ['inventory', 'balances', query] as const,
  inventoryTransactions: (query: {
    keyword?: string
    materialId?: string
    warehouseId?: string
    transactionType?: string
    startDate?: string
    endDate?: string
    sortBy?: string
    direction?: string
    page: number
    size: number
  }) => ['inventory', 'transactions', query] as const,

  // Auth / Account
  currentAccount: ['current-account'] as const,

  // Roles & permissions (RBAC0)
  roles: (query: {
    keyword?: string
    status?: string
    page: number
    size: number
  }) => ['roles', query] as const,
  role: (id: string) => ['roles', 'detail', id] as const,
  permissions: ['permissions'] as const,
  userRoles: (userId: string) => ['users', userId, 'roles'] as const,

  // User accounts (multi-user management)
  users: (query: {
    keyword?: string
    status?: string
    page: number
    size: number
  }) => ['users', query] as const,
  user: (id: string) => ['users', 'detail', id] as const,

  // 值映射/别名维护（同义归一）
  valueAliases: (query: {
    dimension?: string
    keyword?: string
    page: number
    size: number
  }) => ['value-aliases', query] as const,
  valueAlias: (id: string) => ['value-aliases', 'detail', id] as const,

  // 取价地区维护（西本行情抓取的城市清单）
  quoteRegions: (query: {
    keyword?: string
    status?: string
    page: number
    size: number
  }) => ['quote-regions', query] as const,
  quoteRegion: (id: string) => ['quote-regions', 'detail', id] as const,

  // 定尺加价维护（定尺每吨加价）
  lengthPremiums: (query: {
    keyword?: string
    status?: string
    page: number
    size: number
  }) => ['length-premiums', query] as const,
  lengthPremium: (id: string) => ['length-premiums', 'detail', id] as const,

  // Print
  printTemplate: ['print-template'] as const,
  printTemplateByType: (billType: string) =>
    ['print-template', billType] as const,
  printableTemplatesBase: ['print-templates'] as const,
  printableTemplates: (moduleKey: string) =>
    ['print-templates', moduleKey] as const,
  printRecordItemsBase: (moduleKey: string) =>
    ['print-record-items', moduleKey] as const,
  printRecordItems: (moduleKey: string, recordIds: string[]) =>
    ['print-record-items', moduleKey, recordIds.join(',')] as const,
  printTemplatePreference: (projectId: string, billType: string) =>
    ['print-template-preference', projectId, billType] as const,

  // Parent selector
  parentSelectorListBase: ['parent-selector-list'] as const,
  parentSelectorConfig: (moduleKey: string) =>
    ['parent-selector-config', moduleKey] as const,
  parentSelectorList: (
    moduleKey: string,
    filters: Record<string, unknown>,
    page: number,
    pageSize: number,
  ) => ['parent-selector-list', moduleKey, filters, page, pageSize] as const,
} as const
