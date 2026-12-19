import { useId, useMemo } from 'react'
import {
  DEFAULT_COLOR_WALK_OPTIONS,
  DEFAULT_CORNER_MINIMAL_OPTIONS,
  DEFAULT_FILM_FRAME_OPTIONS,
  DEFAULT_FREEFORM_OPTIONS,
  DEFAULT_LIQUID_GLASS_OPTIONS,
  DEFAULT_PALETTE_BAR_OPTIONS,
  type BackgroundMode,
  type ColorWalkOptions,
  type CornerMinimalOptions,
  type FilmFrameOptions,
  type FrameConfig,
  type FreeformLayer,
  type LayoutMode,
  type LiquidGlassOptions,
  type PaletteBarOptions,
} from '@silverfix/core'
import { t } from '../i18n'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import { CloseIcon, DuplicateIcon, ResetIcon, SwapIcon, TrashIcon } from './Icons'
import { LutSealPanel } from './LutSealPanel'
import { CollapsibleSection } from './ui/CollapsibleSection'
import { SliderControl } from './ui/SliderControl'
import { Switch } from './ui/Switch'

const SOLID_SWATCHES = ['#ffffff', '#f7f5f0', '#18181b', '#141416', '#27272a']

const ASPECT_PRESETS: ReadonlyArray<{ label: string; w: number; h: number }> = [
  { label: '1:1', w: 1, h: 1 },
  { label: '3:2', w: 3, h: 2 },
  { label: '4:3', w: 4, h: 3 },
  { label: '16:9', w: 16, h: 9 },
  { label: '4:5', w: 4, h: 5 },
  { label: '2:3', w: 2, h: 3 },
  { label: '9:16', w: 9, h: 16 },
  { label: '21:9', w: 21, h: 9 },
]

const LAYOUT_MODE_OPTIONS: ReadonlyArray<{
  id: LayoutMode
  labelKey:
    | 'frame.layoutCentered'
    | 'frame.layoutSplitBar'
    | 'frame.layoutPaletteBar'
    | 'frame.layoutColorWalk'
    | 'frame.layoutFilmFrame'
    | 'frame.layoutLiquidGlass'
    | 'frame.layoutCornerMinimal'
    | 'frame.layoutFreeform'
}> = [
  { id: 'centered', labelKey: 'frame.layoutCentered' },
  { id: 'split-bar', labelKey: 'frame.layoutSplitBar' },
  { id: 'palette-bar', labelKey: 'frame.layoutPaletteBar' },
  { id: 'color-walk', labelKey: 'frame.layoutColorWalk' },
  { id: 'film-frame', labelKey: 'frame.layoutFilmFrame' },
  { id: 'liquid-glass', labelKey: 'frame.layoutLiquidGlass' },
  { id: 'corner-minimal', labelKey: 'frame.layoutCornerMinimal' },
  { id: 'freeform', labelKey: 'frame.layoutFreeform' },
]

const BACKGROUND_MODE_OPTIONS: ReadonlyArray<{
  id: BackgroundMode
  labelKey: 'frame.bgBlur' | 'frame.bgSolid' | 'frame.bgPaletteGradient'
}> = [
  { id: 'blur', labelKey: 'frame.bgBlur' },
  { id: 'solid', labelKey: 'frame.bgSolid' },
  { id: 'palette-gradient', labelKey: 'frame.bgPaletteGradient' },
]

const CORNER_OPTIONS: ReadonlyArray<{
  id: CornerMinimalOptions['corner']
  labelKey:
    | 'frame.cornerTopLeft'
    | 'frame.cornerTopRight'
    | 'frame.cornerBottomLeft'
    | 'frame.cornerBottomRight'
}> = [
  { id: 'top-left', labelKey: 'frame.cornerTopLeft' },
  { id: 'top-right', labelKey: 'frame.cornerTopRight' },
  { id: 'bottom-left', labelKey: 'frame.cornerBottomLeft' },
  { id: 'bottom-right', labelKey: 'frame.cornerBottomRight' },
]

function normalizePickerHex(hex: string): string {
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#888888'
}

function InteractivePaletteSwatchEditor() {
  const locale = useStudioStore((s) => s.locale)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedPhotoId) ?? null,
    [photos, selectedPhotoId],
  )

  if (!selectedPhoto) {
    return null
  }

  const hasOverride = Boolean(selectedPhoto.paletteOverride && selectedPhoto.paletteOverride.length > 0)
  const activeSwatches = hasOverride
    ? (selectedPhoto.paletteOverride as string[])
    : (selectedPhoto.extractedPalette ?? [])

  const handleChangeSwatch = (index: number, nextHex: string) => {
    const next = [...activeSwatches]
    next[index] = nextHex.toLowerCase()
    studioStore.setPhotoPaletteOverride(selectedPhoto.id, next)
  }

  const handleRemoveSwatch = (index: number) => {
    if (activeSwatches.length <= 2) {
      return
    }
    const next = activeSwatches.filter((_, idx) => idx !== index)
    studioStore.setPhotoPaletteOverride(selectedPhoto.id, next)
  }

  return (
    <div className="sf-palette-editor" data-testid="palette-swatch-editor">
      <div className="sf-row">
        <span className="sf-label">{t(locale, 'frame.paletteSwatches')}</span>
        {hasOverride && (
          <button
            type="button"
            className="sf-link-btn"
            data-testid="palette-reset-auto-btn"
            onClick={() => studioStore.setPhotoPaletteOverride(selectedPhoto.id, null)}
          >
            <ResetIcon size={10} />
            <span>{t(locale, 'frame.paletteResetAuto')}</span>
          </button>
        )}
      </div>

      {activeSwatches.length === 0 ? (
        <span className="sf-label-muted">{t(locale, 'frame.paletteExtracting')}</span>
      ) : (
        <div className="sf-palette-swatch-grid">
          {activeSwatches.map((hex, index) => {
            const safeHex = normalizePickerHex(hex)
            return (
              <div key={`${index}-${safeHex}`} className="sf-palette-swatch-chip">
                <label className="sf-palette-swatch-circle" style={{ backgroundColor: safeHex }}>
                  <input
                    type="color"
                    className="sf-palette-color-input"
                    value={safeHex}
                    aria-label={`${t(locale, 'frame.paletteSwatches')} #${index + 1} ${safeHex.toUpperCase()}`}
                    onChange={(e) => handleChangeSwatch(index, e.target.value)}
                  />
                </label>
                <span className="sf-palette-swatch-hex sf-mono-num">{safeHex.toUpperCase()}</span>
                {activeSwatches.length > 2 && (
                  <button
                    type="button"
                    className="sf-palette-swatch-remove"
                    title={t(locale, 'frame.paletteRemoveSwatch')}
                    aria-label={`${t(locale, 'frame.paletteRemoveSwatch')} ${safeHex.toUpperCase()}`}
                    onClick={() => handleRemoveSwatch(index)}
                  >
                    <CloseIcon size={9} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function FramePanel() {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore(selectActiveConfig)
  const selectedFreeformLayerId = useStudioStore((s) => s.selectedFreeformLayerId)

  const idPrefix = useId()
  const resetHint = t(locale, 'slider.resetHint')
  const snapshot = () => studioStore.pushHistorySnapshot()

  const isClassicLayout = config.layoutMode === 'centered' || config.layoutMode === 'split-bar'

  const paletteBarOpts: PaletteBarOptions = {
    ...DEFAULT_PALETTE_BAR_OPTIONS,
    ...config.paletteBar,
  }
  const colorWalkOpts: ColorWalkOptions = {
    ...DEFAULT_COLOR_WALK_OPTIONS,
    ...config.colorWalk,
  }
  const filmFrameOpts: FilmFrameOptions = {
    ...DEFAULT_FILM_FRAME_OPTIONS,
    ...config.filmFrame,
  }
  const liquidGlassOpts: LiquidGlassOptions = {
    ...DEFAULT_LIQUID_GLASS_OPTIONS,
    ...config.liquidGlass,
  }
  const cornerMinimalOpts: CornerMinimalOptions = {
    ...DEFAULT_CORNER_MINIMAL_OPTIONS,
    ...config.cornerMinimal,
  }

  const handleSelectLayoutMode = (mode: LayoutMode) => {
    studioStore.setConfig((prev) => {
      const next: FrameConfig = { ...prev, layoutMode: mode }
      if (mode === 'palette-bar' && !prev.paletteBar) {
        next.paletteBar = { ...DEFAULT_PALETTE_BAR_OPTIONS }
      } else if (mode === 'color-walk' && !prev.colorWalk) {
        next.colorWalk = { ...DEFAULT_COLOR_WALK_OPTIONS }
      } else if (mode === 'film-frame' && !prev.filmFrame) {
        next.filmFrame = { ...DEFAULT_FILM_FRAME_OPTIONS }
      } else if (mode === 'liquid-glass' && !prev.liquidGlass) {
        next.liquidGlass = { ...DEFAULT_LIQUID_GLASS_OPTIONS }
      } else if (mode === 'corner-minimal' && !prev.cornerMinimal) {
        next.cornerMinimal = { ...DEFAULT_CORNER_MINIMAL_OPTIONS }
      } else if (mode === 'freeform' && !prev.freeform) {
        next.freeform = {
          backgroundPaddingPercent: DEFAULT_FREEFORM_OPTIONS.backgroundPaddingPercent,
          layers: [],
        }
      }
      return next
    })
  }

  const updatePaletteBar = (patch: Partial<PaletteBarOptions>, recordHistory = true) => {
    studioStore.setConfig(
      (prev) => ({
        ...prev,
        paletteBar: { ...DEFAULT_PALETTE_BAR_OPTIONS, ...prev.paletteBar, ...patch },
      }),
      recordHistory,
    )
  }

  const updateColorWalk = (patch: Partial<ColorWalkOptions>, recordHistory = true) => {
    studioStore.setConfig(
      (prev) => ({
        ...prev,
        colorWalk: { ...DEFAULT_COLOR_WALK_OPTIONS, ...prev.colorWalk, ...patch },
      }),
      recordHistory,
    )
  }

  const updateFilmFrame = (patch: Partial<FilmFrameOptions>, recordHistory = true) => {
    studioStore.setConfig((prev) => {
      const nextFilm: FilmFrameOptions = {
        ...DEFAULT_FILM_FRAME_OPTIONS,
        ...prev.filmFrame,
        ...patch,
      }
      let nextSolidColor = prev.solidColor
      if (patch.variant === 'polaroid' && prev.solidColor.toLowerCase() === '#141312') {
        nextSolidColor = '#f7f5f0'
      } else if (
        patch.variant === 'gallery-hairline' &&
        prev.solidColor.toLowerCase() === '#141312'
      ) {
        nextSolidColor = '#f6f4ee'
      }
      return {
        ...prev,
        solidColor: nextSolidColor,
        filmFrame: nextFilm,
      }
    }, recordHistory)
  }

  const updateLiquidGlass = (patch: Partial<LiquidGlassOptions>, recordHistory = true) => {
    studioStore.setConfig(
      (prev) => ({
        ...prev,
        liquidGlass: { ...DEFAULT_LIQUID_GLASS_OPTIONS, ...prev.liquidGlass, ...patch },
      }),
      recordHistory,
    )
  }

  const updateCornerMinimal = (patch: Partial<CornerMinimalOptions>, recordHistory = true) => {
    studioStore.setConfig(
      (prev) => ({
        ...prev,
        cornerMinimal: { ...DEFAULT_CORNER_MINIMAL_OPTIONS, ...prev.cornerMinimal, ...patch },
      }),
      recordHistory,
    )
  }

  const showSolidColorControl =
    (isClassicLayout && config.backgroundMode === 'solid') ||
    config.layoutMode === 'palette-bar' ||
    (config.layoutMode === 'film-frame' && filmFrameOpts.variant !== 'film-35mm') ||
    config.layoutMode === 'liquid-glass' ||
    config.layoutMode === 'freeform'

  const freeformOpts = config.freeform ?? {
    backgroundPaddingPercent: DEFAULT_FREEFORM_OPTIONS.backgroundPaddingPercent,
    layers: [] as FreeformLayer[],
  }
  const selectedFreeformLayer =
    freeformOpts.layers.find((l) => l.id === selectedFreeformLayerId) ?? null

  const getFreeformKindLabel = (kind: FreeformLayer['kind']) => {
    switch (kind) {
      case 'text':
        return t(locale, 'frame.freeformKindText')
      case 'brand-logo':
        return t(locale, 'frame.freeformKindLogo')
      case 'palette-strip':
        return t(locale, 'frame.freeformKindPalette')
      case 'seal':
        return t(locale, 'frame.freeformKindSeal')
    }
  }

  const showGrainSlider =
    isClassicLayout &&
    (config.backgroundMode === 'blur' || config.backgroundMode === 'palette-gradient')

  return (
    <div>
      <CollapsibleSection title={t(locale, 'frame.sectionLayout')} defaultOpen>
        <div className="sf-field-col">
          <span className="sf-label">{t(locale, 'frame.layoutMode')}</span>
          <div
            className="sf-layout-grid"
            role="group"
            aria-label={t(locale, 'frame.layoutMode')}
          >
            {LAYOUT_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="sf-layout-pill"
                data-active={config.layoutMode === opt.id}
                data-testid={`layout-mode-${opt.id}`}
                onClick={() => handleSelectLayoutMode(opt.id)}
              >
                {t(locale, opt.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {isClassicLayout && (
          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.backgroundMode')}</span>
            <div
              className="sf-segmented"
              role="group"
              aria-label={t(locale, 'frame.backgroundMode')}
            >
              {BACKGROUND_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-segmented-btn"
                  data-active={config.backgroundMode === opt.id}
                  data-testid={`bg-mode-${opt.id}`}
                  onClick={() =>
                    studioStore.setConfig((prev) => ({
                      ...prev,
                      backgroundMode: opt.id,
                    }))
                  }
                >
                  {t(locale, opt.labelKey)}
                </button>
              ))}
            </div>
          </div>
        )}

        {isClassicLayout && config.backgroundMode === 'blur' && (
          <SliderControl
            id={`${idPrefix}-blur`}
            label={t(locale, 'frame.blurIntensity')}
            value={config.bgBlur}
            min={0}
            max={100}
            step={1}
            defaultValue={44}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig((prev) => ({ ...prev, bgBlur: val }), false)
            }
          />
        )}

        {showGrainSlider && (
          <SliderControl
            id={`${idPrefix}-grain`}
            label={t(locale, 'frame.grainAmount')}
            value={config.grainAmount ?? 0}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig((prev) => ({ ...prev, grainAmount: val }), false)
            }
          />
        )}

        {isClassicLayout && config.backgroundMode === 'palette-gradient' && (
          <InteractivePaletteSwatchEditor />
        )}

        {showSolidColorControl && (
          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.solidColor')}</span>
            <div className="sf-color-row">
              <div className="sf-swatch-list">
                {SOLID_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className="sf-color-swatch"
                    style={{ backgroundColor: hex }}
                    data-active={config.solidColor.toLowerCase() === hex.toLowerCase()}
                    aria-label={hex}
                    onClick={() =>
                      studioStore.setConfig((prev) => ({ ...prev, solidColor: hex }))
                    }
                  />
                ))}
              </div>
              <input
                type="color"
                className="sf-color-picker"
                value={/^#[0-9a-f]{6}$/i.test(config.solidColor) ? config.solidColor : '#ffffff'}
                aria-label={t(locale, 'frame.solidColor')}
                onChange={(e) =>
                  studioStore.setConfig((prev) => ({ ...prev, solidColor: e.target.value }))
                }
              />
              <input
                type="text"
                className="sf-input sf-input-mono"
                value={config.solidColor}
                aria-label={`${t(locale, 'frame.solidColor')} hex`}
                onChange={(e) =>
                  studioStore.setConfig((prev) => ({ ...prev, solidColor: e.target.value }))
                }
              />
            </div>
          </div>
        )}
      </CollapsibleSection>

      {/* Contextual Editorial Layout Panels */}
      {config.layoutMode === 'palette-bar' && (
        <CollapsibleSection title={t(locale, 'frame.sectionPaletteBar')} defaultOpen>
          <SliderControl
            id={`${idPrefix}-pb-count`}
            label={t(locale, 'frame.swatchCount')}
            value={paletteBarOpts.swatchCount}
            min={2}
            max={8}
            step={1}
            defaultValue={5}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updatePaletteBar({ swatchCount: val }, false)}
          />

          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.swatchShape')}</span>
            <div className="sf-segmented" role="group" aria-label={t(locale, 'frame.swatchShape')}>
              {(
                [
                  { id: 'circle', key: 'frame.shapeCircle' },
                  { id: 'square', key: 'frame.shapeSquare' },
                  { id: 'diamond', key: 'frame.shapeDiamond' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-segmented-btn"
                  data-active={paletteBarOpts.swatchShape === opt.id}
                  onClick={() => updatePaletteBar({ swatchShape: opt.id })}
                >
                  {t(locale, opt.key)}
                </button>
              ))}
            </div>
          </div>

          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.swatchSort')}</span>
            <div className="sf-segmented" role="group" aria-label={t(locale, 'frame.swatchSort')}>
              {(
                [
                  { id: 'area', key: 'frame.sortArea' },
                  { id: 'luminance', key: 'frame.sortLuminance' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-segmented-btn"
                  data-active={paletteBarOpts.sortBy === opt.id}
                  onClick={() => updatePaletteBar({ sortBy: opt.id })}
                >
                  {t(locale, opt.key)}
                </button>
              ))}
            </div>
          </div>

          <SliderControl
            id={`${idPrefix}-pb-bar-h`}
            label={t(locale, 'frame.paletteBarHeight')}
            value={paletteBarOpts.barHeightPercent}
            min={8}
            max={25}
            step={0.5}
            unit="%"
            defaultValue={15}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updatePaletteBar({ barHeightPercent: val }, false)}
          />

          <SliderControl
            id={`${idPrefix}-pb-border`}
            label={t(locale, 'frame.borderWidth')}
            value={paletteBarOpts.borderWidthPercent}
            min={0}
            max={8}
            step={0.5}
            unit="%"
            defaultValue={2.5}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updatePaletteBar({ borderWidthPercent: val }, false)}
          />

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-pb-hex`} className="sf-label">
              {t(locale, 'frame.showHex')}
            </label>
            <Switch
              id={`${idPrefix}-pb-hex`}
              checked={paletteBarOpts.showHex}
              onCheckedChange={(checked) => updatePaletteBar({ showHex: checked })}
            />
          </div>

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-pb-caption`} className="sf-label">
              {t(locale, 'frame.showCaption')}
            </label>
            <Switch
              id={`${idPrefix}-pb-caption`}
              checked={paletteBarOpts.showCaption}
              onCheckedChange={(checked) => updatePaletteBar({ showCaption: checked })}
            />
          </div>

          {paletteBarOpts.showCaption && (
            <div className="sf-field-col">
              <label htmlFor={`${idPrefix}-pb-caption-tpl`} className="sf-label-muted">
                {t(locale, 'frame.captionTemplate')}
              </label>
              <input
                id={`${idPrefix}-pb-caption-tpl`}
                type="text"
                className="sf-input sf-input-mono"
                value={paletteBarOpts.captionTemplate}
                onChange={(e) => updatePaletteBar({ captionTemplate: e.target.value })}
              />
            </div>
          )}

          <InteractivePaletteSwatchEditor />
        </CollapsibleSection>
      )}

      {config.layoutMode === 'color-walk' && (
        <CollapsibleSection title={t(locale, 'frame.sectionColorWalk')} defaultOpen>
          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.headerMode')}</span>
            <div className="sf-segmented" role="group" aria-label={t(locale, 'frame.headerMode')}>
              {(
                [
                  { id: 'solid', key: 'frame.headerModeSolid' },
                  { id: 'stripes', key: 'frame.headerModeStripes' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-segmented-btn"
                  data-active={colorWalkOpts.headerMode === opt.id}
                  onClick={() => updateColorWalk({ headerMode: opt.id })}
                >
                  {t(locale, opt.key)}
                </button>
              ))}
            </div>
          </div>

          {colorWalkOpts.headerMode === 'stripes' && (
            <SliderControl
              id={`${idPrefix}-cw-stripes`}
              label={t(locale, 'frame.stripeCount')}
              value={colorWalkOpts.stripeCount}
              min={2}
              max={8}
              step={1}
              defaultValue={5}
              resetTitle={resetHint}
              onInteractionStart={snapshot}
              onChange={(val) => updateColorWalk({ stripeCount: val }, false)}
            />
          )}

          <SliderControl
            id={`${idPrefix}-cw-height`}
            label={t(locale, 'frame.headerHeight')}
            value={colorWalkOpts.headerHeightPercent}
            min={20}
            max={70}
            step={1}
            unit="%"
            defaultValue={40}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updateColorWalk({ headerHeightPercent: val }, false)}
          />

          <div className="sf-field-col">
            <label htmlFor={`${idPrefix}-cw-headline`} className="sf-label">
              {t(locale, 'frame.headlineText')}
            </label>
            <input
              id={`${idPrefix}-cw-headline`}
              type="text"
              className="sf-input"
              value={colorWalkOpts.headlineText}
              onChange={(e) => updateColorWalk({ headlineText: e.target.value })}
            />
          </div>

          <SliderControl
            id={`${idPrefix}-cw-text-pos`}
            label={t(locale, 'frame.textPosition')}
            value={colorWalkOpts.textPositionPercent}
            min={15}
            max={85}
            step={1}
            unit="%"
            defaultValue={50}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updateColorWalk({ textPositionPercent: val }, false)}
          />

          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.textColorMode')}</span>
            <div
              className="sf-segmented"
              role="group"
              aria-label={t(locale, 'frame.textColorMode')}
            >
              {(
                [
                  { id: 'auto', key: 'frame.textColorAuto' },
                  { id: 'light', key: 'frame.textColorLight' },
                  { id: 'dark', key: 'frame.textColorDark' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-segmented-btn"
                  data-active={colorWalkOpts.textColorMode === opt.id}
                  onClick={() => updateColorWalk({ textColorMode: opt.id })}
                >
                  {t(locale, opt.key)}
                </button>
              ))}
            </div>
          </div>

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-cw-stamp`} className="sf-label">
              {t(locale, 'frame.showStamp')}
            </label>
            <Switch
              id={`${idPrefix}-cw-stamp`}
              checked={colorWalkOpts.showStamp}
              onCheckedChange={(checked) => updateColorWalk({ showStamp: checked })}
            />
          </div>

          <InteractivePaletteSwatchEditor />
        </CollapsibleSection>
      )}

      {config.layoutMode === 'film-frame' && (
        <CollapsibleSection title={t(locale, 'frame.sectionFilmFrame')} defaultOpen>
          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.filmVariant')}</span>
            <div className="sf-segmented" role="group" aria-label={t(locale, 'frame.filmVariant')}>
              {(
                [
                  { id: 'film-35mm', key: 'frame.filmVariant35mm' },
                  { id: 'polaroid', key: 'frame.filmVariantPolaroid' },
                  { id: 'gallery-hairline', key: 'frame.filmVariantHairline' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-segmented-btn"
                  data-active={filmFrameOpts.variant === opt.id}
                  onClick={() => updateFilmFrame({ variant: opt.id })}
                >
                  {t(locale, opt.key)}
                </button>
              ))}
            </div>
          </div>

          {filmFrameOpts.variant === 'film-35mm' && (
            <>
              <div className="sf-field-col">
                <label htmlFor={`${idPrefix}-ff-label`} className="sf-label">
                  {t(locale, 'frame.filmStockLabel')}
                </label>
                <input
                  id={`${idPrefix}-ff-label`}
                  type="text"
                  className="sf-input sf-input-mono"
                  value={filmFrameOpts.filmStockLabel}
                  onChange={(e) => updateFilmFrame({ filmStockLabel: e.target.value })}
                />
              </div>

              <div className="sf-row">
                <label htmlFor={`${idPrefix}-ff-sprockets`} className="sf-label">
                  {t(locale, 'frame.showSprockets')}
                </label>
                <Switch
                  id={`${idPrefix}-ff-sprockets`}
                  checked={filmFrameOpts.showSprockets}
                  onCheckedChange={(checked) => updateFilmFrame({ showSprockets: checked })}
                />
              </div>

              <div className="sf-row">
                <label htmlFor={`${idPrefix}-ff-frames`} className="sf-label">
                  {t(locale, 'frame.showFrameNumbers')}
                </label>
                <Switch
                  id={`${idPrefix}-ff-frames`}
                  checked={filmFrameOpts.showFrameNumbers}
                  onCheckedChange={(checked) => updateFilmFrame({ showFrameNumbers: checked })}
                />
              </div>
            </>
          )}

          <SliderControl
            id={`${idPrefix}-ff-grain`}
            label={t(locale, 'frame.grainAmount')}
            value={filmFrameOpts.grainAmount}
            min={0}
            max={100}
            step={1}
            defaultValue={18}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updateFilmFrame({ grainAmount: val }, false)}
          />
        </CollapsibleSection>
      )}

      {config.layoutMode === 'liquid-glass' && (
        <CollapsibleSection title={t(locale, 'frame.sectionLiquidGlass')} defaultOpen>
          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.glassPosition')}</span>
            <div
              className="sf-segmented"
              role="group"
              aria-label={t(locale, 'frame.glassPosition')}
            >
              {(
                [
                  { id: 'bottom', key: 'frame.glassPosBottom' },
                  { id: 'bottom-left', key: 'frame.glassPosBottomLeft' },
                  { id: 'bottom-right', key: 'frame.glassPosBottomRight' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-segmented-btn"
                  data-active={liquidGlassOpts.position === opt.id}
                  onClick={() => updateLiquidGlass({ position: opt.id })}
                >
                  {t(locale, opt.key)}
                </button>
              ))}
            </div>
          </div>

          <SliderControl
            id={`${idPrefix}-lg-blur`}
            label={t(locale, 'frame.glassBlur')}
            value={liquidGlassOpts.blurRadius}
            min={8}
            max={60}
            step={1}
            unit="px"
            defaultValue={24}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updateLiquidGlass({ blurRadius: val }, false)}
          />

          <SliderControl
            id={`${idPrefix}-lg-tint`}
            label={t(locale, 'frame.glassTintOpacity')}
            value={Math.round(liquidGlassOpts.tintOpacity * 100)}
            min={5}
            max={60}
            step={1}
            unit="%"
            defaultValue={22}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updateLiquidGlass({ tintOpacity: Number((val / 100).toFixed(2)) }, false)}
          />

          <SliderControl
            id={`${idPrefix}-lg-border`}
            label={t(locale, 'frame.glassBorderGlow')}
            value={Math.round(liquidGlassOpts.borderOpacity * 100)}
            min={10}
            max={80}
            step={1}
            unit="%"
            defaultValue={38}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              updateLiquidGlass({ borderOpacity: Number((val / 100).toFixed(2)) }, false)
            }
          />

          <SliderControl
            id={`${idPrefix}-lg-width`}
            label={t(locale, 'frame.glassCardWidth')}
            value={liquidGlassOpts.cardWidthPercent}
            min={40}
            max={94}
            step={1}
            unit="%"
            defaultValue={86}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updateLiquidGlass({ cardWidthPercent: val }, false)}
          />

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-lg-logo`} className="sf-label">
              {t(locale, 'frame.showBrandLogo')}
            </label>
            <Switch
              id={`${idPrefix}-lg-logo`}
              checked={liquidGlassOpts.showBrandLogo}
              onCheckedChange={(checked) => updateLiquidGlass({ showBrandLogo: checked })}
            />
          </div>
        </CollapsibleSection>
      )}

      {config.layoutMode === 'corner-minimal' && (
        <CollapsibleSection title={t(locale, 'frame.sectionCornerMinimal')} defaultOpen>
          <div className="sf-field-col">
            <span className="sf-label">{t(locale, 'frame.cornerPosition')}</span>
            <div
              className="sf-corner-grid"
              role="group"
              aria-label={t(locale, 'frame.cornerPosition')}
            >
              {CORNER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="sf-layout-pill"
                  data-active={cornerMinimalOpts.corner === opt.id}
                  onClick={() => updateCornerMinimal({ corner: opt.id })}
                >
                  {t(locale, opt.labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-cm-scrim`} className="sf-label">
              {t(locale, 'frame.showScrim')}
            </label>
            <Switch
              id={`${idPrefix}-cm-scrim`}
              checked={cornerMinimalOpts.showScrim}
              onCheckedChange={(checked) => updateCornerMinimal({ showScrim: checked })}
            />
          </div>

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-cm-logo`} className="sf-label">
              {t(locale, 'frame.showBrandLogo')}
            </label>
            <Switch
              id={`${idPrefix}-cm-logo`}
              checked={cornerMinimalOpts.showBrandLogo}
              onCheckedChange={(checked) => updateCornerMinimal({ showBrandLogo: checked })}
            />
          </div>

          <SliderControl
            id={`${idPrefix}-cm-margin`}
            label={t(locale, 'frame.cornerMargin')}
            value={cornerMinimalOpts.marginPercent}
            min={1}
            max={10}
            step={0.5}
            unit="%"
            defaultValue={3.5}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) => updateCornerMinimal({ marginPercent: val }, false)}
          />
        </CollapsibleSection>
      )}

      {config.layoutMode === 'freeform' && (
        <CollapsibleSection title={t(locale, 'frame.sectionFreeform')} defaultOpen>
          <span className="sf-label-muted">{t(locale, 'viewport.freeformHint')}</span>

          <SliderControl
            id={`${idPrefix}-ff-pad`}
            label={t(locale, 'frame.freeformPadding')}
            value={freeformOpts.backgroundPaddingPercent}
            min={0}
            max={25}
            step={0.5}
            unit="%"
            defaultValue={8}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig(
                (prev) => ({
                  ...prev,
                  freeform: {
                    backgroundPaddingPercent: val,
                    layers: prev.freeform?.layers ?? [],
                  },
                }),
                false,
              )
            }
          />

          <div className="sf-ff-add-grid">
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              onClick={() => studioStore.addFreeformLayer('text')}
            >
              {t(locale, 'frame.freeformAddText')}
            </button>
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              onClick={() => studioStore.addFreeformLayer('brand-logo')}
            >
              {t(locale, 'frame.freeformAddLogo')}
            </button>
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              onClick={() => studioStore.addFreeformLayer('palette-strip')}
            >
              {t(locale, 'frame.freeformAddPalette')}
            </button>
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              onClick={() => studioStore.addFreeformLayer('seal')}
            >
              {t(locale, 'frame.freeformAddSeal')}
            </button>
          </div>

          {freeformOpts.layers.length === 0 ? (
            <span className="sf-label-muted">{t(locale, 'frame.freeformEmpty')}</span>
          ) : (
            <div className="sf-ff-layer-list">
              {freeformOpts.layers.map((layer) => {
                const active = layer.id === selectedFreeformLayerId
                const previewText =
                  layer.kind === 'text'
                    ? (layer.template || '').slice(0, 18)
                    : layer.kind === 'seal'
                      ? layer.sealText || '银盐'
                      : ''
                return (
                  <div key={layer.id} className="sf-ff-layer-item" data-active={active}>
                    <button
                      type="button"
                      className="sf-ff-layer-select"
                      onClick={() => studioStore.setSelectedFreeformLayerId(layer.id)}
                    >
                      <span className="sf-ff-layer-kind">{getFreeformKindLabel(layer.kind)}</span>
                      {previewText && <span className="sf-ff-layer-preview">{previewText}</span>}
                    </button>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      style={{ width: '22px', height: '22px' }}
                      title={t(locale, 'frame.freeformDuplicate')}
                      aria-label={t(locale, 'frame.freeformDuplicate')}
                      onClick={() => studioStore.duplicateFreeformLayer(layer.id)}
                    >
                      <DuplicateIcon size={11} />
                    </button>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      style={{ width: '22px', height: '22px' }}
                      title={t(locale, 'frame.freeformDelete')}
                      aria-label={t(locale, 'frame.freeformDelete')}
                      onClick={() => studioStore.removeFreeformLayer(layer.id)}
                    >
                      <TrashIcon size={11} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {selectedFreeformLayer && (
            <div className="sf-ff-layer-inspector">
              {selectedFreeformLayer.kind === 'text' && (
                <>
                  <div className="sf-field-col">
                    <label htmlFor={`${idPrefix}-ffl-tpl`} className="sf-label-muted">
                      {t(locale, 'frame.freeformTextTemplate')}
                    </label>
                    <input
                      id={`${idPrefix}-ffl-tpl`}
                      type="text"
                      className="sf-input sf-input-mono"
                      value={selectedFreeformLayer.template ?? ''}
                      onChange={(e) =>
                        studioStore.updateFreeformLayer(selectedFreeformLayer.id, {
                          template: e.target.value,
                        })
                      }
                    />
                  </div>

                  <SliderControl
                    id={`${idPrefix}-ffl-sz`}
                    label={t(locale, 'frame.freeformTextSize')}
                    value={selectedFreeformLayer.font?.sizePercent ?? 2.6}
                    min={1}
                    max={10}
                    step={0.1}
                    unit="%"
                    defaultValue={2.6}
                    resetTitle={resetHint}
                    onInteractionStart={snapshot}
                    onChange={(val) =>
                      studioStore.updateFreeformLayer(
                        selectedFreeformLayer.id,
                        { font: { sizePercent: val } },
                        false,
                      )
                    }
                  />

                  <div className="sf-row">
                    <label htmlFor={`${idPrefix}-ffl-bold`} className="sf-label">
                      {t(locale, 'frame.freeformTextBold')}
                    </label>
                    <Switch
                      id={`${idPrefix}-ffl-bold`}
                      checked={Boolean(selectedFreeformLayer.font?.bold)}
                      onCheckedChange={(checked) =>
                        studioStore.updateFreeformLayer(selectedFreeformLayer.id, {
                          font: { bold: checked },
                        })
                      }
                    />
                  </div>

                  <div className="sf-row">
                    <span className="sf-label">{t(locale, 'frame.freeformTextColor')}</span>
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                      <input
                        type="color"
                        className="sf-color-picker"
                        value={
                          selectedFreeformLayer.font?.color &&
                          /^#[0-9a-f]{6}$/i.test(selectedFreeformLayer.font.color)
                            ? selectedFreeformLayer.font.color
                            : '#18181b'
                        }
                        aria-label={t(locale, 'frame.freeformTextColor')}
                        onChange={(e) =>
                          studioStore.updateFreeformLayer(selectedFreeformLayer.id, {
                            font: { color: e.target.value },
                          })
                        }
                      />
                      <button
                        type="button"
                        className="sf-btn sf-btn-outline"
                        style={{ height: '24px', fontSize: '10.5px' }}
                        onClick={() =>
                          studioStore.updateFreeformLayer(selectedFreeformLayer.id, {
                            font: { color: 'auto' },
                          })
                        }
                      >
                        {t(locale, 'templates.autoColor')}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {selectedFreeformLayer.kind === 'seal' && (
                <>
                  <div className="sf-field-col">
                    <label htmlFor={`${idPrefix}-ffl-seal-text`} className="sf-label-muted">
                      {t(locale, 'frame.freeformSealText')}
                    </label>
                    <input
                      id={`${idPrefix}-ffl-seal-text`}
                      type="text"
                      maxLength={4}
                      className="sf-input"
                      value={selectedFreeformLayer.sealText ?? ''}
                      placeholder="银盐"
                      onChange={(e) =>
                        studioStore.updateFreeformLayer(selectedFreeformLayer.id, {
                          sealText: e.target.value.slice(0, 4),
                        })
                      }
                    />
                  </div>
                  <div className="sf-field-col">
                    <span className="sf-label-muted">{t(locale, 'frame.freeformSealStyle')}</span>
                    <div className="sf-segmented">
                      <button
                        type="button"
                        className="sf-segmented-btn"
                        data-active={selectedFreeformLayer.sealStyle !== 'baiwen'}
                        onClick={() =>
                          studioStore.updateFreeformLayer(selectedFreeformLayer.id, {
                            sealStyle: 'zhuwen',
                          })
                        }
                      >
                        {t(locale, 'seal.styleZhuwen')}
                      </button>
                      <button
                        type="button"
                        className="sf-segmented-btn"
                        data-active={selectedFreeformLayer.sealStyle === 'baiwen'}
                        onClick={() =>
                          studioStore.updateFreeformLayer(selectedFreeformLayer.id, {
                            sealStyle: 'baiwen',
                          })
                        }
                      >
                        {t(locale, 'seal.styleBaiwen')}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <SliderControl
                id={`${idPrefix}-ffl-scale`}
                label={t(locale, 'frame.freeformScale')}
                value={selectedFreeformLayer.scale ?? 1}
                min={0.2}
                max={3.0}
                step={0.05}
                unit="×"
                defaultValue={1}
                resetTitle={resetHint}
                onInteractionStart={snapshot}
                onChange={(val) =>
                  studioStore.updateFreeformLayer(selectedFreeformLayer.id, { scale: val }, false)
                }
              />

              <SliderControl
                id={`${idPrefix}-ffl-opacity`}
                label={t(locale, 'frame.freeformOpacity')}
                value={Math.round((selectedFreeformLayer.opacity ?? 1) * 100)}
                min={5}
                max={100}
                step={1}
                unit="%"
                defaultValue={100}
                resetTitle={resetHint}
                onInteractionStart={snapshot}
                onChange={(val) =>
                  studioStore.updateFreeformLayer(
                    selectedFreeformLayer.id,
                    { opacity: Number((val / 100).toFixed(2)) },
                    false,
                  )
                }
              />
            </div>
          )}
        </CollapsibleSection>
      )}

      <CollapsibleSection title={t(locale, 'frame.sectionGeometry')} defaultOpen={isClassicLayout}>
        <SliderControl
          id={`${idPrefix}-width`}
          label={t(locale, 'frame.imageWidth')}
          value={config.mainImageWidthRate}
          min={50}
          max={100}
          step={1}
          unit="%"
          defaultValue={90}
          resetTitle={resetHint}
          onInteractionStart={snapshot}
          onChange={(val) =>
            studioStore.setConfig((prev) => ({ ...prev, mainImageWidthRate: val }), false)
          }
        />

        {isClassicLayout && (
          <SliderControl
            id={`${idPrefix}-margin`}
            label={t(locale, 'frame.topBottomMargin')}
            value={config.minTopBottomMargin}
            min={0}
            max={30}
            step={0.5}
            unit="%"
            defaultValue={6}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig((prev) => ({ ...prev, minTopBottomMargin: val }), false)
            }
          />
        )}

        {config.layoutMode === 'centered' && (
          <SliderControl
            id={`${idPrefix}-text-margin`}
            label={t(locale, 'frame.textSpacing')}
            value={config.textMargin}
            min={0}
            max={10}
            step={0.1}
            unit="%"
            defaultValue={1.5}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig((prev) => ({ ...prev, textMargin: val }), false)
            }
          />
        )}

        <div className="sf-row">
          <label htmlFor={`${idPrefix}-radius-sw`} className="sf-label">
            {t(locale, 'frame.cornerRadius')}
          </label>
          <Switch
            id={`${idPrefix}-radius-sw`}
            checked={config.radiusEnabled}
            onCheckedChange={(checked) =>
              studioStore.setConfig((prev) => ({ ...prev, radiusEnabled: checked }))
            }
          />
        </div>

        {config.radiusEnabled && (
          <SliderControl
            id={`${idPrefix}-radius`}
            label={t(locale, 'frame.cornerRadiusAmount')}
            value={config.radius}
            min={0}
            max={100}
            step={1}
            unit="‰"
            defaultValue={20}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig((prev) => ({ ...prev, radius: val }), false)
            }
          />
        )}

        <div className="sf-row">
          <label htmlFor={`${idPrefix}-shadow-sw`} className="sf-label">
            {t(locale, 'frame.dropShadow')}
          </label>
          <Switch
            id={`${idPrefix}-shadow-sw`}
            checked={config.shadowEnabled}
            onCheckedChange={(checked) =>
              studioStore.setConfig((prev) => ({ ...prev, shadowEnabled: checked }))
            }
          />
        </div>

        {config.shadowEnabled && (
          <SliderControl
            id={`${idPrefix}-shadow`}
            label={t(locale, 'frame.dropShadowAmount')}
            value={config.shadow}
            min={0}
            max={100}
            step={1}
            defaultValue={25}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig((prev) => ({ ...prev, shadow: val }), false)
            }
          />
        )}

        <div className="sf-field-col">
          <div className="sf-row">
            <label htmlFor={`${idPrefix}-hq-resize-sw`} className="sf-label">
              {t(locale, 'frame.highQualityResize')}
            </label>
            <Switch
              id={`${idPrefix}-hq-resize-sw`}
              checked={Boolean(config.highQualityResize)}
              data-testid="toggle-hq-resize"
              onCheckedChange={(checked) =>
                studioStore.setConfig((prev) => ({ ...prev, highQualityResize: checked }))
              }
            />
          </div>
          <span className="sf-label-muted">{t(locale, 'frame.highQualityResizeHint')}</span>
        </div>
      </CollapsibleSection>

      {isClassicLayout && (
        <CollapsibleSection title={t(locale, 'frame.sectionAspect')} defaultOpen={false}>
          <div className="sf-row">
            <label htmlFor={`${idPrefix}-ar-sw`} className="sf-label">
              {t(locale, 'frame.aspectEnabled')}
            </label>
            <Switch
              id={`${idPrefix}-ar-sw`}
              checked={config.aspectRatioEnabled}
              onCheckedChange={(checked) =>
                studioStore.setConfig((prev) => ({ ...prev, aspectRatioEnabled: checked }))
              }
            />
          </div>

          {config.aspectRatioEnabled && (
            <>
              <div className="sf-ratio-grid">
                {ASPECT_PRESETS.map((preset) => {
                  const active =
                    config.aspectRatio.w === preset.w && config.aspectRatio.h === preset.h
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      className="sf-ratio-pill"
                      data-active={active}
                      onClick={() =>
                        studioStore.setConfig((prev) => ({
                          ...prev,
                          aspectRatio: { w: preset.w, h: preset.h },
                        }))
                      }
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>

              <div className="sf-ratio-custom">
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="sf-input sf-input-mono"
                  aria-label="Aspect width"
                  value={config.aspectRatio.w}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 1)
                    studioStore.setConfig((prev) => ({
                      ...prev,
                      aspectRatio: { ...prev.aspectRatio, w: val },
                    }))
                  }}
                />
                <span className="sf-label-muted sf-mono-num">:</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="sf-input sf-input-mono"
                  aria-label="Aspect height"
                  value={config.aspectRatio.h}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 1)
                    studioStore.setConfig((prev) => ({
                      ...prev,
                      aspectRatio: { ...prev.aspectRatio, h: val },
                    }))
                  }}
                />
                <button
                  type="button"
                  className="sf-icon-btn sf-btn-outline"
                  title={t(locale, 'frame.ratioSwap')}
                  aria-label={t(locale, 'frame.ratioSwap')}
                  onClick={() =>
                    studioStore.setConfig((prev) => ({
                      ...prev,
                      aspectRatio: { w: prev.aspectRatio.h, h: prev.aspectRatio.w },
                    }))
                  }
                >
                  <SwapIcon size={12} />
                </button>
              </div>
            </>
          )}

          <div className="sf-field-col">
            <div className="sf-row">
              <label htmlFor={`${idPrefix}-landscape-sw`} className="sf-label">
                {t(locale, 'frame.landscapeOutput')}
              </label>
              <Switch
                id={`${idPrefix}-landscape-sw`}
                checked={config.landscapeOutput}
                onCheckedChange={(checked) =>
                  studioStore.setConfig((prev) => ({ ...prev, landscapeOutput: checked }))
                }
              />
            </div>
            <span className="sf-label-muted">{t(locale, 'frame.landscapeHint')}</span>
          </div>
        </CollapsibleSection>
      )}

      {config.layoutMode === 'split-bar' && (
        <CollapsibleSection title={t(locale, 'frame.sectionSplitBar')} defaultOpen>
          <SliderControl
            id={`${idPrefix}-bar-h`}
            label={t(locale, 'frame.barHeight')}
            value={config.splitBar.barHeightPercent}
            min={5}
            max={25}
            step={0.5}
            unit="%"
            defaultValue={12}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig(
                (prev) => ({
                  ...prev,
                  splitBar: { ...prev.splitBar, barHeightPercent: val },
                }),
                false,
              )
            }
          />

          <SliderControl
            id={`${idPrefix}-bar-pad`}
            label={t(locale, 'frame.barPaddingX')}
            value={config.splitBar.paddingXPercent}
            min={0}
            max={15}
            step={0.5}
            unit="%"
            defaultValue={4}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig(
                (prev) => ({
                  ...prev,
                  splitBar: { ...prev.splitBar, paddingXPercent: val },
                }),
                false,
              )
            }
          />

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-sb-logo`} className="sf-label">
              {t(locale, 'frame.showBrandLogo')}
            </label>
            <Switch
              id={`${idPrefix}-sb-logo`}
              checked={config.splitBar.showBrandLogo}
              onCheckedChange={(checked) =>
                studioStore.setConfig((prev) => ({
                  ...prev,
                  splitBar: { ...prev.splitBar, showBrandLogo: checked },
                }))
              }
            />
          </div>

          <div className="sf-row">
            <label htmlFor={`${idPrefix}-sb-div`} className="sf-label">
              {t(locale, 'frame.showDivider')}
            </label>
            <Switch
              id={`${idPrefix}-sb-div`}
              checked={config.splitBar.showDivider}
              onCheckedChange={(checked) =>
                studioStore.setConfig((prev) => ({
                  ...prev,
                  splitBar: { ...prev.splitBar, showDivider: checked },
                }))
              }
            />
          </div>
        </CollapsibleSection>
      )}

      <LutSealPanel />
    </div>
  )
}
