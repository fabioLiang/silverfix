import { BUILTIN_PRESETS, type PresetCategory, type WatermarkPreset } from '@silverfix/core'
import { t } from '../i18n'
import { selectActivePresetId, studioStore, useStudioStore } from '../store/useStudioStore'
import type { InspectorTab } from '../types/studio'
import { ExifEditorPanel } from './ExifEditorPanel'
import { ExportBar } from './ExportBar'
import { FramePanel } from './FramePanel'
import { SaveIcon } from './Icons'
import { TemplateEditorPanel } from './TemplateEditorPanel'
import { Tabs, type TabOption } from './ui/Tabs'

type PresetCategoryFilter = 'all' | PresetCategory

const PRESET_CATEGORY_PILLS: ReadonlyArray<{
  id: PresetCategoryFilter
  labelKey:
    | 'presets.catAll'
    | 'presets.catClassic'
    | 'presets.catPalette'
    | 'presets.catEditorial'
    | 'presets.catGlass'
    | 'presets.catMinimal'
}> = [
  { id: 'all', labelKey: 'presets.catAll' },
  { id: 'classic', labelKey: 'presets.catClassic' },
  { id: 'palette', labelKey: 'presets.catPalette' },
  { id: 'editorial', labelKey: 'presets.catEditorial' },
  { id: 'glass', labelKey: 'presets.catGlass' },
  { id: 'minimal', labelKey: 'presets.catMinimal' },
]

function PresetSwatch({ preset }: { preset: WatermarkPreset }) {
  const { config } = preset
  const mode = config.layoutMode

  if (mode === 'palette-bar') {
    const bg = config.solidColor || '#ffffff'
    const shape = config.paletteBar?.swatchShape ?? 'circle'
    return (
      <span
        className="sf-preset-swatch sf-swatch-palette"
        style={{ backgroundColor: bg }}
        aria-hidden="true"
      >
        <span className="sf-swatch-photo-top" />
        <span className="sf-swatch-dots">
          <span className={`sf-swatch-dot sf-swatch-shape-${shape}`} style={{ background: '#c97a63' }} />
          <span className={`sf-swatch-dot sf-swatch-shape-${shape}`} style={{ background: '#d6a95c' }} />
          <span className={`sf-swatch-dot sf-swatch-shape-${shape}`} style={{ background: '#5b859a' }} />
        </span>
      </span>
    )
  }

  if (mode === 'color-walk') {
    const isStripes = config.colorWalk?.headerMode === 'stripes'
    return (
      <span className="sf-preset-swatch sf-swatch-colorwalk" aria-hidden="true">
        <span
          className="sf-swatch-cw-head"
          style={{
            background: isStripes
              ? 'linear-gradient(180deg, #c97a63 0% 25%, #d6a95c 25% 50%, #5c8a72 50% 75%, #4a6b8a 75% 100%)'
              : '#7a8a84',
          }}
        />
        <span className="sf-swatch-cw-body" />
      </span>
    )
  }

  if (mode === 'film-frame') {
    const variant = config.filmFrame?.variant ?? 'film-35mm'
    if (variant === 'polaroid') {
      return (
        <span
          className="sf-preset-swatch sf-swatch-polaroid"
          style={{ backgroundColor: config.solidColor || '#f7f5f0' }}
          aria-hidden="true"
        >
          <span className="sf-swatch-polaroid-photo" />
        </span>
      )
    }
    if (variant === 'gallery-hairline') {
      return (
        <span
          className="sf-preset-swatch sf-swatch-hairline"
          style={{ backgroundColor: config.solidColor || '#f6f4ee' }}
          aria-hidden="true"
        >
          <span className="sf-swatch-hairline-box" />
        </span>
      )
    }
    return (
      <span className="sf-preset-swatch sf-swatch-film35" aria-hidden="true">
        <span className="sf-swatch-film-ticks sf-swatch-film-ticks-top" />
        <span className="sf-swatch-film-gate" />
        <span className="sf-swatch-film-ticks sf-swatch-film-ticks-bottom" />
      </span>
    )
  }

  if (mode === 'liquid-glass') {
    const pos = config.liquidGlass?.position ?? 'bottom'
    const isDarkGlass = (config.solidColor || '').toLowerCase() === '#0e0f12'
    return (
      <span
        className="sf-preset-swatch sf-swatch-glass"
        style={{
          background: isDarkGlass
            ? 'linear-gradient(135deg, #9ca3af 0%, #64748b 100%)'
            : 'linear-gradient(135deg, #3b4b5c 0%, #1c222b 100%)',
        }}
        aria-hidden="true"
      >
        <span
          className={`sf-swatch-glass-pill sf-swatch-glass-${pos}`}
          style={{
            backgroundColor: isDarkGlass ? 'rgba(14, 15, 18, 0.72)' : 'rgba(255, 255, 255, 0.34)',
          }}
        />
      </span>
    )
  }

  if (mode === 'corner-minimal') {
    const corner = config.cornerMinimal?.corner ?? 'bottom-left'
    return (
      <span className="sf-preset-swatch sf-swatch-corner" aria-hidden="true">
        <span className={`sf-swatch-corner-mark sf-swatch-corner-${corner}`} />
      </span>
    )
  }

  if (mode === 'split-bar') {
    const barBg = config.solidColor || '#ffffff'
    return (
      <span className="sf-preset-swatch sf-swatch-split" aria-hidden="true">
        <span className="sf-swatch-split-photo" />
        <span className="sf-swatch-split-bar" style={{ backgroundColor: barBg }} />
      </span>
    )
  }

  if (mode === 'freeform') {
    const bg = config.solidColor || '#f6f3ec'
    return (
      <span
        className="sf-preset-swatch sf-swatch-freeform"
        style={{ backgroundColor: bg }}
        aria-hidden="true"
      >
        <span className="sf-swatch-freeform-photo" />
        <span className="sf-swatch-freeform-seal" />
      </span>
    )
  }

  if (config.backgroundMode === 'palette-gradient') {
    return (
      <span
        className="sf-preset-swatch sf-swatch-centered"
        style={{
          background: 'linear-gradient(135deg, #c08462 0%, #5a6f82 55%, #242d3a 100%)',
        }}
        aria-hidden="true"
      >
        <span className="sf-swatch-centered-inner" />
      </span>
    )
  }

  if (config.backgroundMode === 'blur') {
    return (
      <span
        className="sf-preset-swatch sf-swatch-centered"
        style={{
          background: 'linear-gradient(135deg, #525965 0%, #1f242c 100%)',
        }}
        aria-hidden="true"
      >
        <span
          className={
            config.landscapeOutput ? 'sf-swatch-centered-inner sf-swatch-wide' : 'sf-swatch-centered-inner'
          }
        />
      </span>
    )
  }

  return (
    <span
      className="sf-preset-swatch sf-swatch-centered"
      style={{ backgroundColor: config.solidColor || '#ffffff' }}
      aria-hidden="true"
    >
      <span className="sf-swatch-centered-inner" />
    </span>
  )
}

export function PresetSelectorGrid({ includeTestIds = true }: { includeTestIds?: boolean }) {
  const locale = useStudioStore((s) => s.locale)
  const activePresetId = useStudioStore(selectActivePresetId)
  const userPresets = useStudioStore((s) => s.userPresets)
  const presetCategory = useStudioStore((s) => s.presetCategory)

  const filteredBuiltins =
    presetCategory === 'all'
      ? BUILTIN_PRESETS
      : BUILTIN_PRESETS.filter((preset) => preset.category === presetCategory)
  const filteredUsers =
    presetCategory === 'all'
      ? userPresets
      : userPresets.filter((preset) => preset.category === presetCategory)
  const visiblePresets = [...filteredBuiltins, ...filteredUsers]

  const handleSelectPreset = (preset: WatermarkPreset) => {
    studioStore.applyPreset(preset)
    const displayName = locale === 'zh-CN' ? preset.name : preset.nameEn || preset.name
    studioStore.pushToast('info', t(locale, 'toast.presetApplied', { name: displayName }))
  }

  return (
    <div className="sf-preset-section">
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
          data-testid={includeTestIds ? 'manage-presets-btn' : undefined}
        >
          <SaveIcon size={11} />
          <span>{t(locale, 'presets.manageSave')}</span>
        </button>
      </div>

      <div
        className="sf-preset-cats"
        role="tablist"
        aria-label={t(locale, 'presets.heading')}
      >
        {PRESET_CATEGORY_PILLS.map((pill) => {
          const active = presetCategory === pill.id
          return (
            <button
              key={pill.id}
              type="button"
              role="tab"
              aria-selected={active}
              className="sf-preset-cat-pill"
              data-active={active}
              data-testid={includeTestIds ? `preset-cat-${pill.id}` : undefined}
              onClick={() => studioStore.setPresetCategory(pill.id)}
            >
              {t(locale, pill.labelKey)}
            </button>
          )
        })}
      </div>

      {visiblePresets.length === 0 ? (
        <div className="sf-preset-grid sf-preset-grid-empty">
          <span className="sf-label-muted">{t(locale, 'presets.emptyCategory')}</span>
        </div>
      ) : (
        <div className="sf-preset-grid" role="listbox" aria-label={t(locale, 'presets.heading')}>
          {visiblePresets.map((preset) => {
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
                <PresetSwatch preset={preset} />
                <span className="sf-preset-name">{name}</span>
                {preset.config.layoutMode === 'freeform' && (
                  <span className="sf-preset-layout-badge">{t(locale, 'frame.freeformBadge')}</span>
                )}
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
      )}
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
