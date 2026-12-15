import { useMemo, useRef, useState } from 'react'
import { t } from '../i18n'
import {
  exportBatchAsZip,
  exportBatchToDirectory,
  isDirectoryPickerSupported,
} from '../services/export/batch-exporter'
import { exportSinglePhoto, getExportFileName } from '../services/export/single-export'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import type { ExportFormat } from '../types/studio'
import { ArchiveIcon, CloseIcon, DownloadIcon, FolderIcon } from './Icons'
import { SliderControl } from './ui/SliderControl'

const FORMAT_OPTIONS: ReadonlyArray<{ label: string; value: ExportFormat }> = [
  { label: 'JPEG', value: 'image/jpeg' },
  { label: 'PNG', value: 'image/png' },
  { label: 'WebP', value: 'image/webp' },
]

export function ExportBar() {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore((s) => s.config)
  const exportFormat = useStudioStore((s) => s.exportFormat)
  const exportQuality = useStudioStore((s) => s.exportQuality)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)
  const customFonts = useStudioStore((s) => s.customFonts)
  const batchProgress = useStudioStore((s) => s.batchProgress)

  const [exporting, setExporting] = useState(false)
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
        config,
        exportFormat,
        exportQuality,
        customFontPayloads.length > 0 ? customFontPayloads : undefined,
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
        config,
        exportFormat,
        exportQuality,
        customFontPayloads.length > 0 ? customFontPayloads : undefined,
        (progress) => studioStore.setBatchProgress(progress),
        controller.signal,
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
        disabled={exportFormat === 'image/png'}
        formatValue={(v) =>
          exportFormat === 'image/png' ? t(locale, 'export.lossless') : `${v}%`
        }
        onChange={(val) => studioStore.setExportQuality(val)}
      />

      <button
        type="button"
        className="sf-btn-primary"
        style={{ width: '100%' }}
        disabled={!selectedPhoto || exporting || batchActive}
        onClick={() => void handleExport()}
        data-testid="export-cta"
      >
        <DownloadIcon size={13} />
        <span>
          {exporting ? t(locale, 'export.ctaExporting') : t(locale, 'export.ctaSingle')}
        </span>
      </button>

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
        </div>
      )}
    </div>
  )
}
