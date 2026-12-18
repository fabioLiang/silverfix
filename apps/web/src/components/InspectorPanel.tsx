import { BUILTIN_PRESETS, type WatermarkPreset } from '@silverfix/core'
import { t } from '../i18n'
import { selectActivePresetId, studioStore, useStudioStore } from '../store/useStudioStore'
import type { InspectorTab } from '../types/studio'
import { ExifEditorPanel } from './ExifEditorPanel'
import { ExportBar } from './ExportBar'
import { FramePanel } from './FramePanel'
import { SaveIcon } from './Icons'
import { TemplateEditorPanel } from './TemplateEditorPanel'
import { Tabs, type TabOption } from './ui/Tabs'

function renderPresetSwatchStyle(preset: WatermarkPreset) {
  if (preset.config.backgroundMode === 'blur') {
    return {
      background: 'linear-gradient(135deg, #4b5563 0%, #1f2937 100%)',
    }
  }
  return {
    backgroundColor: preset.config.solidColor || '#ffffff',
  }
}

export function PresetSelectorGrid() {
  const locale = useStudioStore((s) => s.locale)
  const activePresetId = useStudioStore(selectActivePresetId)
  const userPresets = useStudioStore((s) => s.userPresets)

  const allPresets = [...BUILTIN_PRESETS, ...userPresets]

  const handleSelectPreset = (preset: WatermarkPreset) => {
    studioStore.applyPreset(preset)
    const displayName = locale === 'zh-CN' ? preset.name : preset.nameEn || preset.name
    studioStore.pushToast('info', t(locale, 'toast.presetApplied', { name: displayName }))
  }

  return (
    <div>
      <div className="sf-preset-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span className="sf-eyebrow">{t(locale, 'presets.heading')}</span>
          <span className="sf-eyebrow sf-mono-num">
            {userPresets.length > 0
              ? t(locale, 'presets.totalCount', {
                  builtin: BUILTIN_PRESETS.length,
                  user: userPresets.length,
                })
              : t(locale, 'presets.builtinCount', { count: BUILTIN_PRESETS.length })}
          </span>
        </div>

        <button
          type="button"
          className="sf-link-btn"
          onClick={() => studioStore.setActiveModal('presets')}
          data-testid="manage-presets-btn"
        >
          <SaveIcon size={11} />
          <span>{t(locale, 'presets.manageSave')}</span>
        </button>
      </div>

      <div className="sf-preset-grid" role="listbox" aria-label={t(locale, 'presets.heading')}>
        {allPresets.map((preset) => {
          const active = activePresetId === preset.id
          const name = locale === 'zh-CN' ? preset.name : preset.nameEn || preset.name
          const desc =
            locale === 'zh-CN' ? preset.description : preset.descriptionEn || preset.description
          const isUser = preset.isBuiltin === false

          return (
            <button
              key={preset.id}
              type="button"
              role="option"
              aria-selected={active}
              className="sf-preset-card"
              data-active={active}
              data-preset-id={preset.id}
              title={desc || name}
              onClick={() => handleSelectPreset(preset)}
            >
              <span className="sf-preset-swatch" style={renderPresetSwatchStyle(preset)} />
              <span className="sf-preset-name">{name}</span>
              {isUser && (
                <span
                  className="sf-preset-user-dot"
                  title={t(locale, 'presets.userBadge')}
                  aria-label={t(locale, 'presets.userBadge')}
                />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function StyleScopeBar({ includeTestIds = true }: { includeTestIds?: boolean }) {
  const locale = useStudioStore((s) => s.locale)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)

  const selectedPhoto = photos.find((p) => p.id === selectedPhotoId) ?? null
  if (!selectedPhoto) {
    return null
  }

  const hasOverride = Boolean(selectedPhoto.configOverride)

  return (
    <div className="sf-style-scope-bar">
      <span
        className="sf-style-scope-badge"
        data-custom={hasOverride ? 'true' : 'false'}
        data-testid={includeTestIds ? 'photo-style-scope' : undefined}
      >
        <span className="sf-style-scope-dot" aria-hidden="true" />
        <span>
          {hasOverride ? t(locale, 'styleScope.custom') : t(locale, 'styleScope.global')}
        </span>
      </span>

      <div className="sf-style-scope-actions">
        {hasOverride ? (
          <>
            <button
              type="button"
              className="sf-link-btn"
              data-testid={includeTestIds ? 'sync-style-all-btn' : undefined}
              onClick={() => {
                studioStore.syncActiveStyleToAll()
                studioStore.pushToast('success', t(locale, 'toast.styleSyncedAll'))
              }}
            >
              {t(locale, 'styleScope.syncToAll')}
            </button>
            <button
              type="button"
              className="sf-link-btn"
              data-testid={includeTestIds ? 'clear-photo-override-btn' : undefined}
              onClick={() => {
                studioStore.clearPhotoStyleOverride(selectedPhoto.id)
                studioStore.pushToast('info', t(locale, 'toast.styleCleared'))
              }}
            >
              {t(locale, 'styleScope.useGlobal')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="sf-link-btn"
            data-testid={includeTestIds ? 'enable-photo-override-btn' : undefined}
            onClick={() => studioStore.enablePhotoStyleOverride(selectedPhoto.id)}
          >
            {t(locale, 'styleScope.customizePhoto')}
          </button>
        )}
      </div>
    </div>
  )
}

export function InspectorPanel() {
  const locale = useStudioStore((s) => s.locale)
  const inspectorTab = useStudioStore((s) => s.inspectorTab)

  const tabs: ReadonlyArray<TabOption<InspectorTab>> = [
    { id: 'frame', label: t(locale, 'tabs.frame') },
    { id: 'templates', label: t(locale, 'tabs.templates') },
    { id: 'exif', label: t(locale, 'tabs.exif') },
  ]

  return (
    <aside className="sf-inspector" aria-label="Studio Inspector">
      <PresetSelectorGrid />

      <StyleScopeBar />

      <Tabs
        tabs={tabs}
        activeTab={inspectorTab}
        onChange={(tab) => studioStore.setInspectorTab(tab)}
        ariaLabel="Inspector Sections"
      />

      <div
        id={`sf-tabpanel-${inspectorTab}`}
        role="tabpanel"
        aria-labelledby={`sf-tab-${inspectorTab}`}
        className="sf-inspector-body"
      >
        {inspectorTab === 'frame' && <FramePanel />}
        {inspectorTab === 'templates' && <TemplateEditorPanel />}
        {inspectorTab === 'exif' && <ExifEditorPanel />}
      </div>

      <ExportBar />
    </aside>
  )
}
