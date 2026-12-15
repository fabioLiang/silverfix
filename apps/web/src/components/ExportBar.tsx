import { useMemo, useState } from 'react'
import { t } from '../i18n'
import { exportSinglePhoto, getExportFileName } from '../services/export/single-export'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import type { ExportFormat } from '../types/studio'
import { DownloadIcon } from './Icons'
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
  const [exporting, setExporting] = useState(false)

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedPhotoId) ?? null,
    [photos, selectedPhotoId],
  )

  const handleExport = async () => {
    if (!selectedPhoto || exporting) {
      return
    }
    setExporting(true)
    try {
      const customFontPayloads = customFonts.map((f) => ({
        family: f.family,
        buffer: f.buffer,
      }))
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
        disabled={!selectedPhoto || exporting}
        onClick={() => void handleExport()}
        data-testid="export-cta"
      >
        <DownloadIcon size={13} />
        <span>
          {exporting ? t(locale, 'export.ctaExporting') : t(locale, 'export.ctaSingle')}
        </span>
      </button>
    </div>
  )
}
