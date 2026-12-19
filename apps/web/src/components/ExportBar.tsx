import { useMemo, useRef, useState } from 'react'
import { t } from '../i18n'
import { copyBlobToClipboard } from '../services/clipboard'
import {
  exportBatchAsZip,
  exportBatchToDirectory,
  isDirectoryPickerSupported,
} from '../services/export/batch-exporter'
import { exportSinglePhoto, getExportFileName } from '../services/export/single-export'
import { renderFullResolution } from '../services/render-bridge'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import type { ColorSpaceMode, ExportFormat } from '../types/studio'
import { ArchiveIcon, CloseIcon, CopyIcon, DownloadIcon, FolderIcon, GridSliceIcon } from './Icons'
import { SliderControl } from './ui/SliderControl'
import { Switch } from './ui/Switch'

const FORMAT_OPTIONS: ReadonlyArray<{ label: string; value: ExportFormat }> = [
  { label: 'JPEG', value: 'image/jpeg' },
  { label: 'PNG', value: 'image/png' },
  { label: 'WebP', value: 'image/webp' },
]

const COLOR_SPACE_OPTIONS: ReadonlyArray<{
  value: ColorSpaceMode
  labelKey: 'export.colorSpaceAuto' | 'export.colorSpaceSrgb' | 'export.colorSpaceP3'
}> = [
  { value: 'auto', labelKey: 'export.colorSpaceAuto' },
  { value: 'srgb', labelKey: 'export.colorSpaceSrgb' },
  { value: 'display-p3', labelKey: 'export.colorSpaceP3' },
]

export function ExportBar() {
  const locale = useStudioStore((s) => s.locale)
  const activeConfig = useStudioStore(selectActiveConfig)
  const globalConfig = useStudioStore((s) => s.config)
  const exportFormat = useStudioStore((s) => s.exportFormat)
  const exportQuality = useStudioStore((s) => s.exportQuality)
  const exportOptions = useStudioStore((s) => s.exportOptions)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)
  const customFonts = useStudioStore((s) => s.customFonts)
  const batchProgress = useStudioStore((s) => s.batchProgress)

  const [exporting, setExporting] = useState(false)
  const [copying, setCopying] = useState(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const dirPickerSupported = useMemo(() => isDirectoryPickerSupported(), [])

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

  const handleExport = async () => {
    if (!selectedPhoto || exporting || batchProgress?.active) {
      return
    }
    setExporting(true)
    try {
      const result = await exportSinglePhoto(
        selectedPhoto,
        activeConfig,
        exportFormat,
        exportQuality,
        customFontPayloads.length > 0 ? customFontPayloads : undefined,
        exportOptions,
      )
      const fileName = getExportFileName(selectedPhoto.fileName, exportFormat)
      studioStore.pushToast(
        'success',
        t(locale, 'toast.exportDone', {
          fileName,
          width: result.width,
          height: result.height,
          ms: result.renderMs,
        }),
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'toast.exportFailed', { error: msg }))
    } finally {
      setExporting(false)
    }
  }

  const handleCopyImage = async () => {
    if (!selectedPhoto || exporting || copying || batchProgress?.active) {
      return
    }
    setCopying(true)
    try {
      const result = await renderFullResolution(selectedPhoto, activeConfig, {
        format: 'image/png',
        quality: 100,
        customFonts: customFontPayloads.length > 0 ? customFontPayloads : undefined,
        colorSpace: exportOptions.colorSpace,
        preserveExif: false,
        stripGps: true,
        preserveIccProfile: exportOptions.preserveIccProfile,
      })
      const copyRes = await copyBlobToClipboard(result.blob)
      if (copyRes.ok) {
        studioStore.pushToast('success', t(locale, 'export.copiedToast'))
      } else if (copyRes.reason === 'denied') {
        studioStore.pushToast('error', t(locale, 'export.copyDenied'))
      } else {
        studioStore.pushToast('error', t(locale, 'export.copyUnsupported'))
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'export.copyFailedToast', { error: msg }))
    } finally {
      setCopying(false)
    }
  }

  const handleBatchExport = async (mode: 'zip' | 'directory') => {
    if (photos.length === 0 || exporting || batchProgress?.active) {
      return
    }

    const controller = new AbortController()
    abortControllerRef.current = controller

    studioStore.setBatchProgress({
      active: true,
      mode,
      completed: 0,
      total: photos.length,
      currentFileName: photos[0]?.fileName ?? '',
      cancelled: false,
    })

    try {
      const runner = mode === 'zip' ? exportBatchAsZip : exportBatchToDirectory
      const res = await runner(
        photos,
        globalConfig,
        exportFormat,
        exportQuality,
        customFontPayloads.length > 0 ? customFontPayloads : undefined,
        (progress) => studioStore.setBatchProgress(progress),
        controller.signal,
        exportOptions,
      )

      if (res.cancelled) {
        studioStore.pushToast(
          'info',
          t(locale, 'export.batchCancelled', { count: res.exported }),
        )
      } else {
        studioStore.pushToast('success', t(locale, 'export.batchDone', { count: res.exported }))
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'export.batchFailed', { error: msg }))
    } finally {
      abortControllerRef.current = null
      studioStore.setBatchProgress(null)
    }
  }

  const batchActive = Boolean(batchProgress?.active)
  const progressPct = batchProgress?.total
    ? Math.max(0, Math.min(100, (batchProgress.completed / batchProgress.total) * 100))
    : 0

  return (
    <div className="sf-export-bar">
      <div className="sf-row">
        <span className="sf-label">{t(locale, 'export.format')}</span>
        <div
          className="sf-segmented"
          style={{ width: '174px' }}
          role="group"
          aria-label={t(locale, 'export.format')}
        >
          {FORMAT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="sf-segmented-btn sf-mono-num"
              data-active={exportFormat === opt.value}
              onClick={() => studioStore.setExportFormat(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <SliderControl
        label={t(locale, 'export.quality')}
        value={exportQuality}
        min={10}
        max={100}
        step={1}
        defaultValue={92}
        resetTitle={t(locale, 'slider.resetHint')}
        disabled={exportFormat === 'image/png'}
        formatValue={(v) =>
          exportFormat === 'image/png' ? t(locale, 'export.lossless') : `${v}%`
        }
        onChange={(val) => studioStore.setExportQuality(val)}
      />

      <div className="sf-export-meta-block">
        <div className="sf-export-switches-grid">
          <div className="sf-export-switch-row">
            <label htmlFor="sf-exp-exif" className="sf-export-switch-label">
              {t(locale, 'export.preserveExif')}
            </label>
            <Switch
              id="sf-exp-exif"
              checked={exportOptions.preserveExif}
              ariaLabel={t(locale, 'export.preserveExif')}
              data-testid="toggle-preserve-exif"
              onCheckedChange={(checked) =>
                studioStore.setExportOptions({ preserveExif: checked })
              }
            />
          </div>

          <div
            className="sf-export-switch-row"
            data-disabled={!exportOptions.preserveExif ? 'true' : undefined}
          >
            <label htmlFor="sf-exp-gps" className="sf-export-switch-label">
              {t(locale, 'export.stripGps')}
            </label>
            <Switch
              id="sf-exp-gps"
              checked={exportOptions.stripGps}
              disabled={!exportOptions.preserveExif}
              ariaLabel={t(locale, 'export.stripGps')}
              data-testid="toggle-strip-gps"
              onCheckedChange={(checked) =>
                studioStore.setExportOptions({ stripGps: checked })
              }
            />
          </div>

          <div className="sf-export-switch-row">
            <label htmlFor="sf-exp-icc" className="sf-export-switch-label">
              {t(locale, 'export.preserveIcc')}
            </label>
            <Switch
              id="sf-exp-icc"
              checked={exportOptions.preserveIccProfile}
              ariaLabel={t(locale, 'export.preserveIcc')}
              data-testid="toggle-preserve-icc"
              onCheckedChange={(checked) =>
                studioStore.setExportOptions({ preserveIccProfile: checked })
              }
            />
          </div>

          <div
            className="sf-export-switch-row"
            data-disabled={exportFormat !== 'image/jpeg' ? 'true' : undefined}
          >
            <label htmlFor="sf-exp-hdr" className="sf-export-switch-label">
              {t(locale, 'export.preserveGainMap')}
            </label>
            <Switch
              id="sf-exp-hdr"
              checked={exportOptions.preserveGainMap !== false}
              disabled={exportFormat !== 'image/jpeg'}
              ariaLabel={t(locale, 'export.preserveGainMap')}
              data-testid="toggle-preserve-gainmap"
              onCheckedChange={(checked) =>
                studioStore.setExportOptions({ preserveGainMap: checked })
              }
            />
          </div>
        </div>

        <div className="sf-row">
          <span className="sf-label-muted">{t(locale, 'export.colorSpace')}</span>
          <div
            className="sf-segmented"
            style={{ width: '174px' }}
            role="group"
            aria-label={t(locale, 'export.colorSpace')}
            data-testid="color-space-group"
          >
            {COLOR_SPACE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="sf-segmented-btn sf-mono-num"
                data-active={exportOptions.colorSpace === opt.value}
                onClick={() => studioStore.setExportOptions({ colorSpace: opt.value })}
              >
                {t(locale, opt.labelKey)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="sf-export-cta-row">
        <button
          type="button"
          className="sf-btn-primary"
          style={{ flex: '1 1 auto' }}
          disabled={!selectedPhoto || exporting || copying || batchActive}
          onClick={() => void handleExport()}
          data-testid="export-cta"
        >
          <DownloadIcon size={13} />
          <span>
            {exporting ? t(locale, 'export.ctaExporting') : t(locale, 'export.ctaSingle')}
          </span>
        </button>
        <button
          type="button"
          className="sf-btn sf-btn-outline sf-export-copy-btn"
          disabled={!selectedPhoto || exporting || copying || batchActive}
          onClick={() => void handleCopyImage()}
          title={t(locale, 'export.copyImage')}
          aria-label={t(locale, 'export.copyImage')}
          data-testid="export-copy-btn"
        >
          <CopyIcon size={12} />
          <span>{copying ? t(locale, 'export.copying') : t(locale, 'export.copyImage')}</span>
        </button>
      </div>

      {batchActive && batchProgress ? (
        <div className="sf-progress-box" data-testid="batch-progress">
          <div className="sf-progress-row">
            <span
              className="sf-mono-num"
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {t(locale, 'export.progress', {
                completed: batchProgress.completed,
                total: batchProgress.total,
                fileName: batchProgress.currentFileName,
              })}
            </span>
            <button
              type="button"
              className="sf-link-btn"
              onClick={() => abortControllerRef.current?.abort()}
              data-testid="batch-cancel-btn"
            >
              <CloseIcon size={10} />
              <span>{t(locale, 'export.cancel')}</span>
            </button>
          </div>
          <div className="sf-progress-track">
            <div className="sf-progress-fill" style={{ width: `${progressPct.toFixed(1)}%` }} />
          </div>
        </div>
      ) : (
        <div className="sf-batch-row">
          <button
            type="button"
            className="sf-btn sf-btn-outline sf-mono-num"
            disabled={photos.length === 0 || exporting}
            onClick={() => void handleBatchExport('zip')}
            data-testid="export-zip"
          >
            <ArchiveIcon size={12} />
            <span>{t(locale, 'export.zipBtn', { count: photos.length })}</span>
          </button>

          {dirPickerSupported && (
            <button
              type="button"
              className="sf-btn sf-btn-outline sf-mono-num"
              disabled={photos.length === 0 || exporting}
              onClick={() => void handleBatchExport('directory')}
              data-testid="export-dir"
            >
              <FolderIcon size={12} />
              <span>{t(locale, 'export.dirBtn', { count: photos.length })}</span>
            </button>
          )}

          <button
            type="button"
            className="sf-btn sf-btn-outline"
            disabled={!selectedPhoto || exporting}
            onClick={() => {
              studioStore.setMobileSheet('none')
              studioStore.setActiveModal('grid-slicer')
            }}
            data-testid="open-grid-slicer-btn"
          >
            <GridSliceIcon size={12} />
            <span>{t(locale, 'export.gridSlicerBtn')}</span>
          </button>
        </div>
      )}
    </div>
  )
}
