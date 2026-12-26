import { Button, Radio, Segmented, Select, Switch } from 'antd'
import { useTranslation } from 'react-i18next'
import {
  fontSizeOptions,
  getDensityOptions,
  getEditorActionPlacementOptions,
  getLayoutModeOptions,
  getThemeModeOptions,
} from '@/layouts/personal-settings-constants'
import type { LayoutMode } from '@/layouts/usePersonalSettings'
import {
  DEFAULT_UI_DENSITY,
  type EditorActionPlacement,
  type UiDensity,
} from '@/stores/uiSettingsStore'
import type { ThemeMode } from '@/utils/storage'

interface Props {
  fontSize: number
  layoutMode: LayoutMode
  themeMode: ThemeMode
  density?: UiDensity
  onDensityChange?: (value: UiDensity) => void
  editorActionPlacement: EditorActionPlacement
  onEditorActionPlacementChange: (value: EditorActionPlacement) => void
  selectRecentEnabled: boolean
  onSelectRecentEnabledChange: (value: boolean) => void
  onFontSizeChange: (value: number) => void
  onLayoutModeChange: (value: LayoutMode) => void
  onThemeModeChange: (value: ThemeMode) => void
  onResetDisplay: () => void
  onSaveDisplay: () => void
}

export function PersonalSettingsDisplayTab({
  fontSize,
  layoutMode,
  themeMode,
  density = DEFAULT_UI_DENSITY,
  onDensityChange,
  editorActionPlacement,
  onEditorActionPlacementChange,
  selectRecentEnabled,
  onSelectRecentEnabledChange,
  onFontSizeChange,
  onLayoutModeChange,
  onThemeModeChange,
  onResetDisplay,
  onSaveDisplay,
}: Props) {
  const { t } = useTranslation()
  const themeModeOptions = getThemeModeOptions(t)
  const densityOptions = getDensityOptions(t)
  const layoutModeOptions = getLayoutModeOptions(t)
  const editorActionPlacementOptions = getEditorActionPlacementOptions(t)

  return (
    <div className="personal-setting-panel">
      <div className="personal-setting-row">
        <span className="personal-setting-label">
          {t('layouts.settings.systemFont')}
        </span>
        <span className="personal-setting-value">
          {t('layouts.settings.systemFontDefault')}
        </span>
      </div>
      <div className="personal-setting-row">
        <span className="personal-setting-label">
          {t('layouts.settings.fontSize')}
        </span>
        <Select
          value={fontSize}
          aria-label={t('layouts.settings.fontSize')}
          className="w-160"
          onChange={onFontSizeChange}
          options={fontSizeOptions.map((value) => ({
            value,
            label: `${value}px`,
            title: `${value}px`,
          }))}
        />
      </div>
      <div className="personal-setting-block">
        <div className="personal-setting-row">
          <span className="personal-setting-label">
            {t('layouts.settings.density.label')}
          </span>
          <Segmented<UiDensity>
            aria-label={t('layouts.settings.density.label')}
            value={density}
            options={densityOptions.map((item) => ({
              value: item.value,
              label: item.label,
            }))}
            onChange={(value) => onDensityChange?.(value)}
          />
        </div>
        <div className="personal-layout-mode-desc">
          {densityOptions.find((item) => item.value === density)?.description}
        </div>
      </div>
      <div className="personal-setting-block">
        <div className="personal-setting-row personal-setting-layout-row">
          <span className="personal-setting-label">
            {t('layouts.settings.navLayout')}
          </span>
          <Radio.Group
            className="personal-layout-mode-group"
            aria-label={t('layouts.settings.navLayout')}
            optionType="button"
            buttonStyle="solid"
            value={layoutMode}
            onChange={(event) =>
              onLayoutModeChange(event.target.value as LayoutMode)
            }
          >
            {layoutModeOptions.map((item) => (
              <Radio.Button key={item.value} value={item.value}>
                {item.label}
              </Radio.Button>
            ))}
          </Radio.Group>
        </div>
        <div className="personal-layout-mode-desc">
          {
            layoutModeOptions.find((item) => item.value === layoutMode)
              ?.description
          }
        </div>
      </div>
      <div className="personal-setting-row">
        <span className="personal-setting-label">
          {t('layouts.settings.themeMode')}
        </span>
        <Radio.Group
          aria-label={t('layouts.settings.themeMode')}
          optionType="button"
          buttonStyle="solid"
          value={themeMode}
          onChange={(event) =>
            onThemeModeChange(event.target.value as ThemeMode)
          }
        >
          {themeModeOptions.map((item) => (
            <Radio.Button key={item.value} value={item.value}>
              {item.label}
            </Radio.Button>
          ))}
        </Radio.Group>
      </div>
      <div className="personal-setting-block">
        <div className="personal-setting-row">
          <span className="personal-setting-label">
            {t('layouts.settings.editorActions.label')}
          </span>
          <Radio.Group
            aria-label={t('layouts.settings.editorActions.label')}
            optionType="button"
            buttonStyle="solid"
            value={editorActionPlacement}
            onChange={(event) =>
              onEditorActionPlacementChange(
                event.target.value as EditorActionPlacement,
              )
            }
          >
            {editorActionPlacementOptions.map((item) => (
              <Radio.Button key={item.value} value={item.value}>
                {item.label}
              </Radio.Button>
            ))}
          </Radio.Group>
        </div>
        <div className="personal-layout-mode-desc">
          {
            editorActionPlacementOptions.find(
              (item) => item.value === editorActionPlacement,
            )?.description
          }
        </div>
      </div>
      <div className="personal-setting-block">
        <div className="personal-setting-row">
          <span className="personal-setting-label">
            {t('layouts.settings.selectRecent.label')}
          </span>
          <Switch
            checked={selectRecentEnabled}
            aria-label={t('layouts.settings.selectRecent.label')}
            onChange={onSelectRecentEnabledChange}
          />
        </div>
        <div className="personal-layout-mode-desc">
          {t('layouts.settings.selectRecent.desc')}
        </div>
      </div>
      <div className="personal-setting-actions">
        <Button onClick={onResetDisplay}>
          {t('layouts.settings.resetDefault')}
        </Button>
        <Button type="primary" onClick={onSaveDisplay}>
          {t('layouts.settings.saveDisplay')}
        </Button>
      </div>
    </div>
  )
}
