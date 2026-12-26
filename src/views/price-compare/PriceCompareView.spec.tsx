// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from 'i18next'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

vi.mock('@/hooks/useLengthPremiumOptions', () => ({
  useLengthPremiumOptions: () => ({ premiumByLength: {} }),
}))

vi.mock('./usePriceCompareData', () => ({
  usePriceCompareData: () => ({
    priceDataOf: () => ({}),
    varieties: [],
    projects: [{ id: 'p1', name: '示例项目', abbr: '示例项目' }],
    projectsLoading: false,
    mergeMatches: vi.fn(),
  }),
  useActiveProjectQuoteConfig: () => ({
    quoteSource: 'XIBEN',
    quoteRegion: 'SHANGHAI',
    loading: false,
  }),
}))

vi.mock('./usePriceComparePricing', () => ({
  usePriceComparePricing: () => ({
    activeRefDate: '2026-10-01',
    activeRefPeriod: '9:30 上午',
    activeSheetId: 's1',
    availability: {},
    isLatestRef: true,
    matchesData: null,
    onRefreshPrice: vi.fn(),
    refPeriods: ['9:30 上午'],
    refreshing: false,
    resolvedRefPeriod: '9:30 上午',
  }),
}))

vi.mock('./use-price-compare-reference-sync', () => ({
  usePriceCompareReferenceSync: () => {},
}))

vi.mock('./price-compare-view-hooks', () => ({
  useInitialProjectAssignment: () => {},
  usePriceCompareEditorSession: () => {},
  usePriceCompareRouteActive: () => true,
  useUndoRedoShortcuts: () => {},
}))

vi.mock('./useSheetsStore', () => ({
  useSheetsStore: () => ({
    loading: false,
    sheets: [
      {
        id: 's1',
        name: '批次 1',
        status: 'QUOTING',
        projectId: 'p1',
        projectName: '示例项目',
        orderDate: '2026-10-01',
        refDate: '2026-10-01',
        refPeriod: '9:30 上午',
        lengthPremium: 30,
        inputs: {},
        rows: [],
        savedAt: '2026-10-09 13:50:43',
        version: '7',
      },
    ],
    activeId: 's1',
    active: {
      id: 's1',
      name: '批次 1',
      status: 'QUOTING',
      projectId: 'p1',
      projectName: '示例项目',
      orderDate: '2026-10-01',
      refDate: '2026-10-01',
      refPeriod: '9:30 上午',
      lengthPremium: 30,
      inputs: {},
      rows: [],
      savedAt: '2026-10-09 13:50:43',
      version: '7',
    },
    rows: [],
    config: {
      brands: [],
      lengthPremium: 30,
      hrb400eFallback: false,
      products: [],
    },
    configLoaded: true,
    setConfig: vi.fn(),
    setHrb400eFallback: vi.fn(),
    canUndo: false,
    canRedo: false,
    undo: vi.fn(),
    redo: vi.fn(),
    setRows: vi.fn(),
    applyCollabRows: vi.fn(),
    syncCollabVersion: vi.fn(),
    setActiveId: vi.fn(),
    patchSheet: vi.fn(),
    addSheet: vi.fn(),
    assignProjectToUnassigned: vi.fn(),
    removeSheet: vi.fn(),
    editLock: null,
    lockPending: false,
    lockConflict: false,
    readOnly: false,
    takeoverEditLock: vi.fn(),
    discardLocalChangesAndReload: vi.fn(),
    hasUnsavedChanges: false,
    saveStatus: 'saved',
    retrySave: vi.fn(),
  }),
}))

vi.mock('./SheetPanel', () => ({
  SheetPanel: ({
    hideProjectTitle,
    saveStatusSlot,
  }: {
    hideProjectTitle?: boolean
    saveStatusSlot?: React.ReactNode
  }) => (
    <div
      data-testid="sheet-panel-stub"
      data-hide-project-title={String(Boolean(hideProjectTitle))}
    >
      {saveStatusSlot}
    </div>
  ),
}))

vi.mock('./price-compare-pickers', () => ({
  PriceCompareProjectPicker: () => <div data-testid="project-picker-stub" />,
  PriceCompareBatchBar: () => <div data-testid="batch-bar-stub" />,
  PriceCompareOverlays: () => null,
}))

vi.mock('./RenameBatchModal', () => ({
  RenameBatchModal: () => null,
}))

import { PriceCompareView } from './PriceCompareView'

describe('PriceCompareView 顶部收敛与无水印渲染', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN')
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    queryClient.clear()
    vi.clearAllMocks()
  })

  it('去掉重复可见 h1（保留 aries-sr-only h1）、把元信息内联进上下文行并把保存状态收进表格底栏', () => {
    act(() => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(PriceCompareView),
        ),
      )
    })

    const heading = container.querySelector('h1')
    expect(heading).not.toBeNull()
    expect(heading?.className).toContain('aries-sr-only')
    expect(container.querySelector('.price-compare-head')).toBeNull()

    const contextBar = container.querySelector('.price-compare-context-bar')
    expect(
      contextBar?.querySelector('.price-compare-sheet-meta'),
    ).not.toBeNull()
    expect(contextBar?.textContent).toContain('7')

    const sheetStub = container.querySelector(
      '[data-testid="sheet-panel-stub"]',
    )
    expect(sheetStub).not.toBeNull()
    expect(sheetStub?.getAttribute('data-hide-project-title')).toBe('true')
    expect(
      sheetStub?.querySelector('.price-compare-save-status'),
    ).not.toBeNull()
    expect(container.querySelector('.price-compare-save-status-row')).toBeNull()
    expect(container.querySelector('.ant-watermark')).toBeNull()
  })
})
