import { lazy, Suspense, useState } from 'react'
import { RouteLoadingFallback } from '@/components/RouteLoadingFallback'
import type {
  AppliedContextMenuSettings,
  LayoutMode,
} from '@/layouts/usePersonalSettings'
import type { EditorActionPlacement, UiDensity } from '@/stores/uiSettingsStore'
import type { ThemeMode } from '@/utils/storage'

const PersonalSettingsModal = lazy(() =>
  import('@/layouts/PersonalSettingsModal').then((m) => ({
    default: m.PersonalSettingsModal,
  })),
)

interface Props {
  open: boolean
  onClose: () => void
  onSaveDisplay: () => void
  onResetDisplay: () => void
  fontSize: number
  onFontSizeChange: (value: number) => void
  layoutMode: LayoutMode
  onLayoutModeChange: (value: LayoutMode) => void
  themeMode: ThemeMode
  onThemeModeChange: (value: ThemeMode) => void
  density: UiDensity
  onDensityChange: (value: UiDensity) => void
  editorActionPlacement: EditorActionPlacement
  onEditorActionPlacementChange: (value: EditorActionPlacement) => void
  selectRecentEnabled: boolean
  onSelectRecentEnabledChange: (value: boolean) => void
  contextMenu: AppliedContextMenuSettings
  onToggleContextMenuAction: (actionKey: string, visible: boolean) => void
  onContextMenuGroupVisibleChange: (
    group: 'row' | 'bulk',
    visible: boolean,
  ) => void
  onResetContextMenu: () => void
  onSaveContextMenu: () => void
}

export function LazyPersonalSettingsModal(props: Props) {
  const [hasOpened, setHasOpened] = useState(props.open)

  if (props.open && !hasOpened) {
    setHasOpened(true)
  }

  if (!hasOpened) {
    return null
  }

  return (
    <Suspense
      fallback={
        // 有意静默：设置弹窗加载极快，使用 blank 占位等价于 null。
        <RouteLoadingFallback variant="blank" />
      }
    >
      <PersonalSettingsModal {...props} />
    </Suspense>
  )
}
