import { useId, useMemo, useState } from 'react'
import { computeGridSlices } from '@silverfix/core'
import { t } from '../i18n'
import { exportGridSlicedZip } from '../services/export/grid-slicer-export'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import { ArchiveIcon } from './Icons'
import { Dialog } from './ui/Dialog'
import { SliderControl } from './ui/SliderControl'

interface GridPreset {
  id: string
  labelKey:
    | 'gridSlicer.preset2x2'
    | 'gridSlicer.preset3x3'
    | 'gridSlicer.preset2x1'
    | 'gridSlicer.preset3x1'
    | 'gridSlicer.preset4x5x2'
  cols: number
  rows: number
  tileAspectRatio: number
}

const GRID_PRESETS: ReadonlyArray<GridPreset> = [
  { id: '2x2', labelKey: 'gridSlicer.preset2x2', cols: 2, rows: 2, tileAspectRatio: 1 },
  { id: '3x3', labelKey: 'gridSlicer.preset3x3', cols: 3, rows: 3, tileAspectRatio: 1 },
  { id: '2x1', labelKey: 'gridSlicer.preset2x1', cols: 2, rows: 1, tileAspectRatio: 1 },
  { id: '3x1', labelKey: 'gridSlicer.preset3x1', cols: 3, rows: 1, tileAspectRatio: 1 },
  { id: '4x5x2', labelKey: 'gridSlicer.preset4x5x2', cols: 2, rows: 1, tileAspectRatio: 4 / 5 },
]

const TILE_RATIO_OPTIONS: ReadonlyArray<{
  id: string
  label: string
  value: number | undefined
}> = [
  { id: 'auto', label: 'auto', value: undefined },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '4:5', label: '4:5', value: 4 / 5 },
  { id: '3:4', label: '3:4', value: 3 / 4 },
]

function clampGridDim(val: number): number {
  if (!Number.isFinite(val)) {
    return 1
  }
  return Math.max(1, Math.min(6, Math.round(val)))
}

export function GridSlicerModal() {
  const locale = useStudioStore((s) => s.locale)
  const activeModal = useStudioStore((s) => s.activeModal)
  const activeConfig = useStudioStore(selectActiveConfig)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)
  const exportFormat = useStudioStore((s) => s.exportFormat)
  const exportQuality = useStudioStore((s) => s.exportQuality)
  const exportOptions = useStudioStore((s) => s.exportOptions)
  const customFonts = useStudioStore((s) => s.customFonts)

  const [cols, setCols] = useState(3)
  const [rows, setRows] = useState(3)
  const [tileAspectRatio, setTileAspectRatio] = useState<number | undefined>(1)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)
  const [exporting, setExporting] = useState(false)

  const idPrefix = useId()
  const resetHint = t(locale, 'slider.resetHint')

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedPhotoId) ?? null,
    [photos, selectedPhotoId],
  )

  const customFontPayloads = useMemo(
    () =>
      customFonts.map((f) => ({
        family: f.family,
        buffer: f.buffer,
      })),
    [customFonts],
  )

  const imgW = Math.max(1, selectedPhoto?.width ?? 1200)
  const imgH = Math.max(1, selectedPhoto?.height ?? 800)

  const slices = useMemo(
    () =>
      computeGridSlices(imgW, imgH, cols, rows, {
        offsetX,
        offsetY,
        aspectRatio: tileAspectRatio,
      }),
    [imgW, imgH, cols, rows, offsetX, offsetY, tileAspectRatio],
  )

  const cropBounds = useMemo(() => {
    if (slices.length === 0) {
      return { x: 0, y: 0, w: imgW, h: imgH }
    }
    const first = slices[0]
    const last = slices[slices.length - 1]
    return {
      x: first.sx,
      y: first.sy,
      w: Math.max(1, last.sx + last.sw - first.sx),
      h: Math.max(1, last.sy + last.sh - first.sy),
    }
  }, [slices, imgW, imgH])

  const verticalDividers = useMemo(() => {
    const xs: number[] = []
    for (let c = 1; c < cols; c++) {
      const tile = slices[c]
      if (tile) {
        xs.push(tile.sx)
      }
    }
    return xs
  }, [slices, cols])

  const horizontalDividers = useMemo(() => {
    const ys: number[] = []
    for (let r = 1; r < rows; r++) {
      const tile = slices[r * cols]
      if (tile) {
        ys.push(tile.sy)
      }
    }
    return ys
  }, [slices, cols, rows])

  const handleApplyPreset = (preset: GridPreset) => {
    setCols(preset.cols)
    setRows(preset.rows)
    setTileAspectRatio(preset.tileAspectRatio)
    setOffsetX(0)
    setOffsetY(0)
  }

  const handleExportGrid = async () => {
    if (!selectedPhoto || exporting) {
      return
    }
    setExporting(true)
    try {
      const result = await exportGridSlicedZip(selectedPhoto, activeConfig, {
        cols,
        rows,
        offsetX,
        offsetY,
        tileAspectRatio,
        format: exportFormat,
        quality: exportQuality,
        customFonts: customFontPayloads.length > 0 ? customFontPayloads : undefined,
        exportOpts: exportOptions,
      })
      studioStore.pushToast(
        'success',
        t(locale, 'toast.gridExportDone', {
          count: result.tileCount,
          fileName: result.fileName,
        }),
      )
      studioStore.setActiveModal('none')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'toast.gridExportFailed', { error: msg }))
    } finally {
      setExporting(false)
    }
  }

  const strokeUnit = Math.max(1.5, Math.min(imgW, imgH) * 0.0032)
  const dashUnit = strokeUnit * 3.5
  const labelFontSize = Math.max(12, Math.min(imgW, imgH) * 0.036)
  const sampleTile = slices[0]

  return (
    <Dialog
      open={activeModal === 'grid-slicer'}
      title={t(locale, 'gridSlicer.title')}
      maxWidth={580}
      onClose={() => studioStore.setActiveModal('none')}
    >
      {!selectedPhoto ? (
        <div className="sf-notice-banner">{t(locale, 'gridSlicer.noPhoto')}</div>
      ) : (
        <div className="sf-manager-stack" data-testid="grid-slicer-modal">
          {/* Live Overlay Preview */}
          <div className="sf-grid-preview-stage">
            <div className="sf-grid-preview-frame">
              <img
                src={selectedPhoto.objectUrl}
                alt={selectedPhoto.fileName}
                className="sf-grid-preview-img"
                draggable={false}
              />
              <svg
                className="sf-grid-preview-svg"
                viewBox={`0 0 ${imgW} ${imgH}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {/* Dimmed outside-crop margin rects */}
                {cropBounds.y > 0 && (
                  <rect x={0} y={0} width={imgW} height={cropBounds.y} fill="rgba(0,0,0,0.52)" />
                )}
                {cropBounds.y + cropBounds.h < imgH && (
                  <rect
                    x={0}
                    y={cropBounds.y + cropBounds.h}
                    width={imgW}
                    height={imgH - (cropBounds.y + cropBounds.h)}
                    fill="rgba(0,0,0,0.52)"
                  />
                )}
                {cropBounds.x > 0 && (
                  <rect
                    x={0}
                    y={cropBounds.y}
                    width={cropBounds.x}
                    height={cropBounds.h}
                    fill="rgba(0,0,0,0.52)"
                  />
                )}
                {cropBounds.x + cropBounds.w < imgW && (
                  <rect
                    x={cropBounds.x + cropBounds.w}
                    y={cropBounds.y}
                    width={imgW - (cropBounds.x + cropBounds.w)}
                    height={cropBounds.h}
                    fill="rgba(0,0,0,0.52)"
                  />
                )}

                {/* Crisp outer crop frame */}
                <rect
                  x={cropBounds.x}
                  y={cropBounds.y}
                  width={cropBounds.w}
                  height={cropBounds.h}
                  fill="none"
                  stroke="rgba(0,0,0,0.55)"
                  strokeWidth={strokeUnit * 1.8}
                />
                <rect
                  x={cropBounds.x}
                  y={cropBounds.y}
                  width={cropBounds.w}
                  height={cropBounds.h}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={strokeUnit}
                />

                {/* Dashed internal slice dividers */}
                {verticalDividers.map((x) => (
                  <g key={`v-${x}`}>
                    <line
                      x1={x}
                      y1={cropBounds.y}
                      x2={x}
                      y2={cropBounds.y + cropBounds.h}
                      stroke="rgba(0,0,0,0.55)"
                      strokeWidth={strokeUnit * 1.6}
                    />
                    <line
                      x1={x}
                      y1={cropBounds.y}
                      x2={x}
                      y2={cropBounds.y + cropBounds.h}
                      stroke="#ffffff"
                      strokeWidth={strokeUnit}
                      strokeDasharray={`${dashUnit} ${dashUnit * 0.85}`}
                    />
                  </g>
                ))}
                {horizontalDividers.map((y) => (
                  <g key={`h-${y}`}>
                    <line
                      x1={cropBounds.x}
                      y1={y}
                      x2={cropBounds.x + cropBounds.w}
                      y2={y}
                      stroke="rgba(0,0,0,0.55)"
                      strokeWidth={strokeUnit * 1.6}
                    />
                    <line
                      x1={cropBounds.x}
                      y1={y}
                      x2={cropBounds.x + cropBounds.w}
                      y2={y}
                      stroke="#ffffff"
                      strokeWidth={strokeUnit}
                      strokeDasharray={`${dashUnit} ${dashUnit * 0.85}`}
                    />
                  </g>
                ))}

                {/* Subtle tile numbers */}
                {slices.map((tile) => (
                  <text
                    key={tile.suffix}
                    x={tile.sx + tile.sw / 2}
                    y={tile.sy + tile.sh / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="rgba(255,255,255,0.88)"
                    stroke="rgba(0,0,0,0.65)"
                    strokeWidth={strokeUnit * 0.9}
                    paintOrder="stroke"
                    fontSize={labelFontSize}
                    fontFamily="IBM Plex Mono, monospace"
                    fontWeight="600"
                  >
                    {String(tile.index + 1).padStart(2, '0')}
                  </text>
                ))}
              </svg>
            </div>
          </div>

          {/* Preset Pills */}
          <div className="sf-field-col">
            <span className="sf-eyebrow">{t(locale, 'gridSlicer.presets')}</span>
            <div className="sf-grid-presets-row" role="group" aria-label={t(locale, 'gridSlicer.presets')}>
              {GRID_PRESETS.map((preset) => {
                const active =
                  cols === preset.cols &&
                  rows === preset.rows &&
                  tileAspectRatio !== undefined &&
                  Math.abs(tileAspectRatio - preset.tileAspectRatio) < 0.001
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className="sf-ratio-pill"
                    data-active={active}
                    data-testid={`grid-preset-${preset.id}`}
                    onClick={() => handleApplyPreset(preset)}
                  >
                    {t(locale, preset.labelKey)}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Custom Cols / Rows & Tile Ratio */}
          <div className="sf-grid-dims-row">
            <div className="sf-field-col">
              <label htmlFor={`${idPrefix}-cols`} className="sf-label-muted">
                {t(locale, 'gridSlicer.cols')} (1–6)
              </label>
              <input
                id={`${idPrefix}-cols`}
                type="number"
                min={1}
                max={6}
                className="sf-input sf-input-mono"
                value={cols}
                onChange={(e) => setCols(clampGridDim(Number(e.target.value)))}
              />
            </div>

            <div className="sf-field-col">
              <label htmlFor={`${idPrefix}-rows`} className="sf-label-muted">
                {t(locale, 'gridSlicer.rows')} (1–6)
              </label>
              <input
                id={`${idPrefix}-rows`}
                type="number"
                min={1}
                max={6}
                className="sf-input sf-input-mono"
                value={rows}
                onChange={(e) => setRows(clampGridDim(Number(e.target.value)))}
              />
            </div>

            <div className="sf-field-col">
              <span className="sf-label-muted">{t(locale, 'gridSlicer.tileAspect')}</span>
              <div className="sf-segmented" role="group" aria-label={t(locale, 'gridSlicer.tileAspect')}>
                {TILE_RATIO_OPTIONS.map((opt) => {
                  const active =
                    opt.value === undefined
                      ? tileAspectRatio === undefined
                      : tileAspectRatio !== undefined && Math.abs(tileAspectRatio - opt.value) < 0.001
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className="sf-segmented-btn sf-mono-num"
                      data-active={active}
                      onClick={() => setTileAspectRatio(opt.value)}
                    >
                      {opt.id === 'auto' ? t(locale, 'gridSlicer.tileAspectAuto') : opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* X / Y Pan Offsets */}
          <div className="sf-grid-offsets-row">
            <SliderControl
              id={`${idPrefix}-ox`}
              label={t(locale, 'gridSlicer.offsetX')}
              value={offsetX}
              min={-50}
              max={50}
              step={1}
              unit="%"
              defaultValue={0}
              resetTitle={resetHint}
              disabled={tileAspectRatio === undefined}
              onChange={(val) => setOffsetX(val)}
            />
            <SliderControl
              id={`${idPrefix}-oy`}
              label={t(locale, 'gridSlicer.offsetY')}
              value={offsetY}
              min={-50}
              max={50}
              step={1}
              unit="%"
              defaultValue={0}
              resetTitle={resetHint}
              disabled={tileAspectRatio === undefined}
              onChange={(val) => setOffsetY(val)}
            />
          </div>

          {/* Footer Summary & Export CTA */}
          <div className="sf-grid-footer">
            <span className="sf-label-muted sf-mono-num">
              {t(locale, 'gridSlicer.summary', {
                tiles: slices.length,
                width: sampleTile?.sw ?? 0,
                height: sampleTile?.sh ?? 0,
              })}
            </span>
            <button
              type="button"
              className="sf-btn-primary"
              disabled={exporting}
              onClick={() => void handleExportGrid()}
              data-testid="export-grid-zip-btn"
            >
              <ArchiveIcon size={13} />
              <span>
                {exporting
                  ? t(locale, 'gridSlicer.exporting')
                  : t(locale, 'gridSlicer.exportBtn', { tiles: slices.length })}
              </span>
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
