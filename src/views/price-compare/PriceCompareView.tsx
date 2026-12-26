import { PlusOutlined } from '@ant-design/icons'
import { Button, Empty, Flex, Skeleton } from 'antd'
import dayjs from 'dayjs'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PriceCompareSaveStatus } from '@/components/PriceCompareSaveStatus'
import { useLengthPremiumOptions } from '@/hooks/useLengthPremiumOptions'
import { useAuthStore } from '@/stores/authStore'
import { message, modal } from '@/utils/antd-app'
import { cloneSheetRows } from './core'
import { PriceCompareEditLockBanner } from './PriceCompareEditLockBanner'
import { PriceCompareSheetMeta } from './PriceCompareSheetMeta'
import {
  PriceCompareBatchBar,
  PriceCompareOverlays,
  PriceCompareProjectPicker,
} from './price-compare-pickers'
import { projectGroupsOf } from './price-compare-support'
import {
  useInitialProjectAssignment,
  usePriceCompareEditorSession,
  usePriceCompareRouteActive,
  useUndoRedoShortcuts,
} from './price-compare-view-hooks'
import { RenameBatchModal } from './RenameBatchModal'
import { type SheetCollabBridge, SheetPanel } from './SheetPanel'
import type { ProjectOption } from './types'
import { usePriceCompareReferenceSync } from './use-price-compare-reference-sync'
import {
  useActiveProjectQuoteConfig,
  usePriceCompareData,
} from './usePriceCompareData'
import { usePriceComparePricing } from './usePriceComparePricing'
import { useSheetsStore } from './useSheetsStore'
import './excel-workbench.css'
import './price-compare.css'

/** 报单比价页: 顶部胶囊(项目/批次) + 单据表格。 */
export function PriceCompareView() {
  const { t } = useTranslation()
  const { priceDataOf, varieties, projects, projectsLoading, mergeMatches } =
    usePriceCompareData()

  /** 用户在项目选择器里选中了「尚无批次」的项目：先展示空态与「新建批次」按钮，并暂停后台批次编辑锁。 */
  const [selectedEmptyProject, setSelectedEmptyProject] =
    useState<ProjectOption | null>(null)
  const routeActive = usePriceCompareRouteActive()
  const store = useSheetsStore({
    routeActive,
    suspendLock: Boolean(selectedEmptyProject),
  })
  const {
    loading,
    sheets,
    activeId,
    active,
    rows,
    config,
    configLoaded,
    setConfig,
    setHrb400eFallback,
    canUndo: storeCanUndo,
    canRedo: storeCanRedo,
    undo,
    redo,
    setRows,
    applyCollabRows,
    syncCollabVersion,
    setActiveId,
    patchSheet,
    addSheet,
    assignProjectToUnassigned,
    removeSheet,
    editLock,
    lockPending,
    lockConflict,
    readOnly,
    takeoverEditLock,
    discardLocalChangesAndReload,
    hasUnsavedChanges,
    saveStatus,
    retrySave,
  } = store

  const brands = config.brands
  const lengthPremium = config.lengthPremium
  /*
   * 定尺主数据只在这里读一次，往下传两张派生表（加价/排序号）：
   * 逐行/逐格各查一次会产生 N 次缓存读与 N 份派生对象，也没法保证同一页口径一致。
   */
  const { premiumByLength } = useLengthPremiumOptions()

  const [configOpen, setConfigOpen] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const [hrb400ePending, setHrb400ePending] = useState(false)
  const [collabState, setCollabState] = useState<{
    active: boolean
    writable: boolean
    canUndo: boolean
    canRedo: boolean
  }>({ active: false, writable: false, canUndo: false, canRedo: false })
  const collabBridgeRef = useRef<SheetCollabBridge | null>(null)
  const spotRef = useRef<HTMLSpanElement>(null)
  const urlParamsApplied = useRef(false)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)

  const collabTonRemarkWritable = collabState.active && collabState.writable
  const canUndo = collabTonRemarkWritable ? collabState.canUndo : storeCanUndo
  const canRedo = collabTonRemarkWritable ? collabState.canRedo : storeCanRedo

  const handleCollabStateChange = useCallback(
    (bridge: SheetCollabBridge | null) => {
      collabBridgeRef.current = bridge
      setCollabState({
        active: Boolean(bridge?.active),
        writable: Boolean(bridge?.writable),
        canUndo: Boolean(bridge?.canUndo),
        canRedo: Boolean(bridge?.canRedo),
      })
    },
    [],
  )

  const handleToggleHrb400eFallback = useCallback(async () => {
    if (hrb400ePending) return
    setHrb400ePending(true)
    try {
      await setHrb400eFallback(!config.hrb400eFallback)
    } finally {
      setHrb400ePending(false)
    }
  }, [config.hrb400eFallback, hrb400ePending, setHrb400eFallback])

  const handleUndo = useCallback(() => {
    const bridge = collabBridgeRef.current
    if (bridge?.active && bridge.writable) {
      bridge.undo()
      return
    }
    undo()
  }, [undo])

  const handleRedo = useCallback(() => {
    const bridge = collabBridgeRef.current
    if (bridge?.active && bridge.writable) {
      bridge.redo()
      return
    }
    redo()
  }, [redo])

  const projectGroups = projectGroupsOf(sheets)
  /** 一旦所选空项目已新建出批次，自动退出空态切回真实单据。 */
  const selectedEmptyHasBatches = Boolean(
    selectedEmptyProject &&
      projectGroups.some(
        (group) => group.projectId === selectedEmptyProject.id,
      ),
  )
  useEffect(() => {
    if (selectedEmptyHasBatches) {
      setSelectedEmptyProject(null)
    }
  }, [selectedEmptyHasBatches])
  const effectiveEmptyProject =
    selectedEmptyProject && !selectedEmptyHasBatches
      ? selectedEmptyProject
      : null
  const displayedActive = effectiveEmptyProject ? undefined : active

  const activeProjectQuoteConfig = useActiveProjectQuoteConfig(
    displayedActive?.projectId,
    isAuthenticated,
  )
  const activeQuoteScope = {
    quoteSource: activeProjectQuoteConfig.quoteSource,
    quoteRegion: activeProjectQuoteConfig.quoteRegion,
  }
  /** 当前项目数据源/地区专属的网价表（按 `${quoteSource}|${quoteRegion}` 分桶，杜绝跨地区串价）。 */
  const data = priceDataOf(activeQuoteScope)

  useInitialProjectAssignment(projects, assignProjectToUnassigned, setTourOpen)
  usePriceCompareEditorSession(hasUnsavedChanges)
  // 协作可写时支持仅撤销自己的 ton/remark 改动；非协作只读态或空项目预览态禁用快捷键
  useUndoRedoShortcuts(
    handleUndo,
    handleRedo,
    Boolean(displayedActive) && (!readOnly || collabTonRemarkWritable),
  )

  // 支持从「行情同步」页跳转携带 refDate/refPeriod：
  // 必须等待真实单据与编辑锁加载完成再写入，避免首帧 loading 阶段被占位单据消费丢弃。
  useEffect(() => {
    if (urlParamsApplied.current) return
    const params = new URLSearchParams(window.location.search)
    const refDate = params.get('refDate')
    const refPeriod = params.get('refPeriod')
    if (!refDate) {
      urlParamsApplied.current = true
      return
    }
    if (loading || lockPending || !active) return
    urlParamsApplied.current = true
    if (readOnly || active.locked) return
    patchSheet(active.id, {
      refDate,
      ...(refPeriod ? { refPeriod } : {}),
    })
  }, [active, loading, lockPending, patchSheet, readOnly])

  const {
    activeRefDate,
    activeRefPeriod,
    activeSheetId,
    availability,
    isLatestRef,
    matchesData,
    onRefreshPrice,
    refPeriods,
    refreshing,
    resolvedRefPeriod,
  } = usePriceComparePricing({
    active: displayedActive,
    data,
    isAuthenticated,
    quoteSource: activeProjectQuoteConfig.quoteSource,
    quoteRegion: activeProjectQuoteConfig.quoteRegion,
    quoteConfigReady: !activeProjectQuoteConfig.loading,
  })

  // 参照日期/时段回填与网价合并, 详见 use-price-compare-reference-sync.ts
  // 空项目预览时 activeSheetId 为空串，hook 内部会直接早退，不会改动后台批次。
  usePriceCompareReferenceSync({
    active,
    activeRefDate,
    activeRefPeriod,
    activeSheetId,
    isLatestRef,
    matchesData,
    mergeMatches,
    patchSheet,
    quoteRegion: activeProjectQuoteConfig.quoteRegion,
    quoteSource: activeProjectQuoteConfig.quoteSource,
    resolvedRefPeriod,
  })

  const currentGroup = effectiveEmptyProject
    ? {
        projectId: effectiveEmptyProject.id,
        projectName: effectiveEmptyProject.abbr || effectiveEmptyProject.name,
        sheets: [],
      }
    : (projectGroups.find((group) => group.projectId === active?.projectId) ??
      projectGroups[0])
  const dataDates = data ? Object.keys(data).sort().reverse() : []
  const defaultRefDate = dataDates[0] ?? ''
  const defaultRefPeriod =
    defaultRefDate && data
      ? (Object.keys(data[defaultRefDate] ?? {})[0] ?? '')
      : ''
  const today = dayjs().format('YYYY-MM-DD')

  const handleSelectSheet = (sheetId: string) => {
    setSelectedEmptyProject(null)
    setActiveId(sheetId)
  }

  const handleAddBatch = () => {
    const projectId = currentGroup?.projectId ?? ''
    const projectName = currentGroup?.projectName ?? ''
    setSelectedEmptyProject(null)
    addSheet(projectId, projectName, today, defaultRefDate, defaultRefPeriod)
  }

  // 「复制当前批次」：把克隆行、隔断与备注一次性提交进 addSheet（单一撤销步，不再两段式推入 2 个撤销点）
  const handleDuplicateBatch = (id: string) => {
    const source = sheets.find((sheet) => sheet.id === id)
    if (!source) return
    setSelectedEmptyProject(null)
    addSheet(
      source.projectId,
      source.projectName,
      today,
      defaultRefDate || source.refDate,
      defaultRefPeriod || source.refPeriod,
      {
        rows: cloneSheetRows(source.rows),
        ...(source.remark !== undefined ? { remark: source.remark } : {}),
      },
    )
    message.success(t('priceCompare.picker.duplicateSuccess'))
  }

  /**
   * 正在重命名的批次（null = 弹层关闭）。存 id + 原名：
   * id 用于定位，原名作弹层初始值，避免打开瞬间先渲染一个空输入框。
   */
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  )

  /* 重命名提交：只改 store 里的 name，落库交给既有自动保存（name 已包含在 header 载荷内，
     保存流程按 headerSignature 差异触发），这里不额外发请求，避免与自动保存重复写入。 */
  const submitRename = (name: string) => {
    if (!renaming) return
    patchSheet(renaming.id, { name })
    message.success(t('priceCompare.picker.renameSuccess', { name }))
    setRenaming(null)
  }

  const confirmRemoveSheet = (id: string) =>
    modal.confirm({
      title: t('priceCompare.view.removeSheetConfirmTitle'),
      content: t('priceCompare.view.removeSheetConfirmContent'),
      okText: t('common.delete'),
      okButtonProps: { danger: true },
      cancelText: t('common.cancel'),
      onOk: () => removeSheet(id),
    })

  if (loading) {
    return (
      <div className="price-compare-page excel-sheet-page">
        <Skeleton active />
      </div>
    )
  }

  return (
    <div
      id="price-compare-root"
      className="price-compare-page excel-sheet-page"
    >
      {/* 顶部面包屑已呈现页面标题，此处仅保留无障碍 h1 并把落库元信息并入项目上下文行，释放顶部垂直空间。 */}
      <h1 className="aries-sr-only">{t('priceCompare.view.title')}</h1>

      {/* 项目 / 批次是同一个上下文的两级：项目一行（低频切换），批次一行（高频切换）。
          批次行本身是一排页签，不再额外套卡片或灰底容器。 */}
      <Flex className="price-compare-context-bar" vertical gap={8}>
        <Flex align="center" justify="space-between" gap={12} wrap="wrap">
          <PriceCompareProjectPicker
            projects={projects}
            projectsLoading={projectsLoading}
            projectGroups={projectGroups}
            currentGroup={currentGroup}
            onSelectSheet={handleSelectSheet}
            onSelectEmptyProject={(project) => setSelectedEmptyProject(project)}
          />
          {displayedActive ? (
            <span className="price-compare-head-status">
              <PriceCompareSheetMeta
                savedAt={displayedActive.savedAt}
                version={displayedActive.version}
              />
            </span>
          ) : null}
        </Flex>

        <PriceCompareBatchBar
          activeId={effectiveEmptyProject ? '' : activeId}
          allowHrb400eFallback={config.hrb400eFallback}
          brands={brands}
          currentGroup={currentGroup}
          data={data}
          sheets={sheets}
          onSelectSheet={handleSelectSheet}
          onAddBatch={handleAddBatch}
          onDuplicateBatch={handleDuplicateBatch}
          onDeleteBatch={confirmRemoveSheet}
          onRenameBatch={(id, currentName) =>
            setRenaming({ id, name: currentName })
          }
        />
      </Flex>
      <RenameBatchModal
        open={renaming !== null}
        currentName={renaming?.name ?? ''}
        onCancel={() => setRenaming(null)}
        onSubmit={submitRename}
      />

      {/*
       * 锁横幅只在「他人占用」或「保存冲突」时出现：
       * 自己正常编辑时不需要一条常驻的「你正在编辑该批次」提示带，白占一行高度。
       */}
      {displayedActive && (lockConflict || (editLock && !editLock.mine)) ? (
        <PriceCompareEditLockBanner
          collabTonRemarkWritable={collabTonRemarkWritable}
          conflict={Boolean(lockConflict)}
          lock={editLock}
          onDiscardLocal={() =>
            discardLocalChangesAndReload(displayedActive.id)
          }
          onTakeover={() => takeoverEditLock(displayedActive.id)}
        />
      ) : null}

      <PriceCompareSheetArea
        active={displayedActive}
        emptyProject={effectiveEmptyProject}
        onCreateBatch={handleAddBatch}
        noBatchLabel={t('priceCompare.view.noBatch')}
        data={data}
        varieties={varieties}
        brands={brands}
        rows={rows}
        lengthPremium={lengthPremium}
        lengthPremiums={premiumByLength}
        patchSheet={patchSheet}
        setRows={setRows}
        applyCollabRows={applyCollabRows}
        syncCollabVersion={syncCollabVersion}
        refPeriods={refPeriods}
        onRefreshPrice={onRefreshPrice}
        refreshing={refreshing}
        config={config}
        onOpenConfig={() => setConfigOpen(true)}
        availability={availability}
        spotRef={spotRef}
        readOnly={readOnly}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onCollabStateChange={handleCollabStateChange}
        hrb400eFallbackLoading={hrb400ePending}
        onToggleHrb400eFallback={
          configLoaded
            ? () => {
                void handleToggleHrb400eFallback()
              }
            : undefined
        }
        saveStatusSlot={
          <PriceCompareSaveStatus onRetry={retrySave} status={saveStatus} />
        }
      />

      {!displayedActive ? (
        <div className="price-compare-save-status-row">
          <PriceCompareSaveStatus onRetry={retrySave} status={saveStatus} />
        </div>
      ) : null}

      <PriceCompareOverlays
        configOpen={configOpen}
        onCloseConfig={() => setConfigOpen(false)}
        config={config}
        onSaveConfig={(next) => setConfig(next)}
        tourOpen={tourOpen}
        onCloseTour={() => setTourOpen(false)}
        spotRef={spotRef}
      />
    </div>
  )
}

/** 当前单据的比价表格区(含空态)。 */
function PriceCompareSheetArea({
  active,
  emptyProject,
  onCreateBatch,
  noBatchLabel,
  data,
  varieties,
  brands,
  rows,
  lengthPremium,
  lengthPremiums,
  patchSheet,
  setRows,
  applyCollabRows,
  syncCollabVersion,
  refPeriods,
  onRefreshPrice,
  refreshing,
  config,
  onOpenConfig,
  availability,
  spotRef,
  readOnly,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCollabStateChange,
  hrb400eFallbackLoading,
  onToggleHrb400eFallback,
  saveStatusSlot,
}: {
  active: ReturnType<typeof useSheetsStore>['active'] | undefined
  emptyProject: ProjectOption | null
  onCreateBatch: () => void
  noBatchLabel: string
  data: React.ComponentProps<typeof SheetPanel>['data']
  varieties: React.ComponentProps<typeof SheetPanel>['varieties']
  brands: React.ComponentProps<typeof SheetPanel>['brands']
  rows: React.ComponentProps<typeof SheetPanel>['rows']
  lengthPremium: number
  lengthPremiums: React.ComponentProps<typeof SheetPanel>['lengthPremiums']
  patchSheet: React.ComponentProps<typeof SheetPanel>['patchSheet']
  setRows: React.ComponentProps<typeof SheetPanel>['setRows']
  applyCollabRows: React.ComponentProps<typeof SheetPanel>['applyCollabRows']
  syncCollabVersion?: React.ComponentProps<
    typeof SheetPanel
  >['syncCollabVersion']
  refPeriods: string[]
  onRefreshPrice: () => Promise<void> | void
  refreshing: boolean
  config: ReturnType<typeof useSheetsStore>['config']
  onOpenConfig: () => void
  availability: React.ComponentProps<typeof SheetPanel>['availability']
  spotRef: React.ComponentProps<typeof SheetPanel>['spotRef']
  readOnly: boolean
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onCollabStateChange?: (bridge: SheetCollabBridge | null) => void
  hrb400eFallbackLoading?: boolean
  /** 项目配置已加载后可切换 HRB400E 参考价；加载中不展示按钮。 */
  onToggleHrb400eFallback?: () => void
  saveStatusSlot?: React.ReactNode
}) {
  const { t } = useTranslation()
  if (!active) {
    const emptyDescription = emptyProject
      ? t('priceCompare.view.projectNoBatch', {
          project: emptyProject.abbr || emptyProject.name,
        })
      : noBatchLabel
    return (
      <Flex justify="center" className="price-compare-empty-state">
        <Empty description={emptyDescription}>
          {emptyProject ? (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={onCreateBatch}
            >
              {t('priceCompare.picker.newBatch')}
            </Button>
          ) : null}
        </Empty>
      </Flex>
    )
  }
  return (
    <SheetPanel
      key={active.id}
      sheet={active}
      data={data}
      varieties={varieties}
      brands={brands}
      rows={rows}
      density="small"
      lengthPremium={lengthPremium}
      lengthPremiums={lengthPremiums}
      patchSheet={patchSheet}
      setRows={setRows}
      applyCollabRows={applyCollabRows}
      syncCollabVersion={syncCollabVersion}
      periods={refPeriods}
      onRefresh={() => {
        void onRefreshPrice()
      }}
      refreshing={refreshing}
      allowHrb400eFallback={config.hrb400eFallback}
      hrb400eFallbackLoading={hrb400eFallbackLoading}
      onToggleHrb400eFallback={onToggleHrb400eFallback}
      allowedProducts={config.products}
      onOpenConfig={onOpenConfig}
      availability={availability}
      spotRef={spotRef}
      readOnly={readOnly}
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={onUndo}
      onRedo={onRedo}
      onCollabStateChange={onCollabStateChange}
      hideProjectTitle
      saveStatusSlot={saveStatusSlot}
    />
  )
}
