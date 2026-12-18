import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { t } from '../i18n'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import type { PhotoItem } from '../types/studio'
import { PlusIcon, TrashIcon, CloseIcon, ImageIcon } from './Icons'

interface FilmstripSidebarProps {
  onImportFiles: (files: FileList | File[]) => void | Promise<void>
  onLoadSamples: () => void | Promise<void>
  loadingSamples?: boolean
}

function formatFilmstripCaption(photo: PhotoItem, index: number): string {
  const indexLabel = String(index + 1).padStart(2, '0')
  const norm = photo.parsedExif.normalized
  const overrides = photo.exifOverrides

  const model = (overrides.Model ?? norm.Model ?? '').trim()
  const focalRaw = (
    overrides.FocalLengthIn35mmFormat ??
    norm.FocalLengthIn35mmFormat ??
    overrides.FocalLength ??
    norm.FocalLength ??
    ''
  ).trim()
  const focal = focalRaw ? (/mm$/i.test(focalRaw) ? focalRaw : `${focalRaw}mm`) : ''
  const shutterRaw = (overrides.ExposureTime ?? norm.ExposureTime ?? '').trim()
  const shutter = shutterRaw ? (/s$/i.test(shutterRaw) ? shutterRaw : `${shutterRaw}s`) : ''

  const parts = [indexLabel, model, focal, shutter].filter(Boolean)
  if (parts.length <= 1) {
    return `${indexLabel} · ${photo.fileName}`
  }
  return parts.join(' · ')
}

export function FilmstripSidebar({
  onImportFiles,
  onLoadSamples,
  loadingSamples = false,
}: FilmstripSidebarProps) {
  const locale = useStudioStore((s) => s.locale)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [dragOver, setDragOver] = useState(false)

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      void onImportFiles(files)
    }
    e.target.value = ''
  }

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void onImportFiles(e.dataTransfer.files)
    }
  }

  return (
    <aside
      className="sf-filmstrip"
      aria-label={t(locale, 'filmstrip.title')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <div className="sf-filmstrip-header">
        <span className="sf-filmstrip-title">
          {t(locale, 'filmstrip.title')} [{photos.length}]
        </span>
        <button
          type="button"
          className="sf-filmstrip-import-btn"
          onClick={() => fileInputRef.current?.click()}
        >
          <PlusIcon size={11} />
          <span>{t(locale, 'filmstrip.import')}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif,.arw,.cr2,.cr3,.nef,.dng,.raf,.rw2,.orf,.pef,.srw,.zip,application/zip"
          multiple
          className="sf-sr-only"
          onChange={handleFileChange}
        />
      </div>

      <div
        className="sf-filmstrip-list"
        style={dragOver ? { outline: '1px dashed var(--sf-accent-bg)', outlineOffset: '-4px' } : undefined}
      >
        <button
          type="button"
          className="sf-mobile-filmstrip-import"
          onClick={() => fileInputRef.current?.click()}
          aria-label={t(locale, 'filmstrip.import')}
        >
          <PlusIcon size={14} />
          <span>{t(locale, 'filmstrip.import')}</span>
        </button>

        {photos.length === 0 ? (
          <div className="sf-filmstrip-empty">{t(locale, 'filmstrip.empty')}</div>
        ) : (
          photos.map((photo, index) => {
            const active = photo.id === selectedPhotoId
            const hasAnyExif =
              photo.parsedExif.hasExif || Object.values(photo.exifOverrides).some((v) => Boolean(v))
            const caption = formatFilmstripCaption(photo, index)

            return (
              <div
                key={photo.id}
                className="sf-filmstrip-item"
                data-active={active}
                data-photo-id={photo.id}
              >
                <div className="sf-filmstrip-thumb-wrap">
                  <button
                    type="button"
                    className="sf-filmstrip-thumb-trigger"
                    aria-pressed={active}
                    aria-label={caption}
                    onClick={() => studioStore.selectPhoto(photo.id)}
                  >
                    <img
                      src={photo.thumbnailUrl || photo.objectUrl}
                      alt={photo.fileName}
                      className="sf-filmstrip-thumb-img"
                      loading="lazy"
                      draggable={false}
                    />
                  </button>

                  <span
                    className="sf-filmstrip-exif-dot"
                    data-has-exif={hasAnyExif}
                    title={
                      hasAnyExif
                        ? t(locale, 'filmstrip.exifDetected')
                        : t(locale, 'filmstrip.exifMissing')
                    }
                  />

                  {(Boolean(photo.configOverride) ||
                    Boolean(photo.isWideGamut) ||
                    Boolean(photo.hasHdrGainMap) ||
                    photo.sourceFormat === 'raw' ||
                    photo.sourceFormat === 'heic') && (
                    <span className="sf-filmstrip-badges">
                      {Boolean(photo.configOverride) && (
                        <span
                          className="sf-filmstrip-badge sf-filmstrip-badge-override"
                          data-has-override="true"
                          title={t(locale, 'filmstrip.customStyleBadge')}
                        >
                          {t(locale, 'filmstrip.customStyleShort')}
                        </span>
                      )}
                      {Boolean(photo.isWideGamut) && (
                        <span
                          className="sf-filmstrip-badge sf-filmstrip-badge-p3"
                          data-wide-gamut="true"
                          title={t(locale, 'filmstrip.wideGamutBadge')}
                        >
                          P3
                        </span>
                      )}
                      {Boolean(photo.hasHdrGainMap) && (
                        <span
                          className="sf-filmstrip-badge sf-filmstrip-badge-hdr"
                          data-hdr="true"
                          title={t(locale, 'filmstrip.hdrBadge')}
                        >
                          HDR
                        </span>
                      )}
                      {photo.sourceFormat === 'raw' && (
                        <span
                          className="sf-filmstrip-badge sf-filmstrip-badge-raw"
                          data-source-format="raw"
                          title={t(locale, 'filmstrip.rawBadge')}
                        >
                          RAW
                        </span>
                      )}
                      {photo.sourceFormat === 'heic' && (
                        <span
                          className="sf-filmstrip-badge sf-filmstrip-badge-heic"
                          data-source-format="heic"
                          title={t(locale, 'filmstrip.heicBadge')}
                        >
                          HEIC
                        </span>
                      )}
                    </span>
                  )}

                  <button
                    type="button"
                    className="sf-filmstrip-remove"
                    aria-label={t(locale, 'filmstrip.removePhoto')}
                    title={t(locale, 'filmstrip.removePhoto')}
                    onClick={() => studioStore.removePhoto(photo.id)}
                  >
                    <CloseIcon size={10} />
                  </button>
                </div>

                <div className="sf-filmstrip-caption" title={caption}>
                  {caption}
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="sf-filmstrip-footer">
        <button
          type="button"
          className="sf-filmstrip-footer-btn"
          disabled={loadingSamples}
          onClick={() => void onLoadSamples()}
        >
          <ImageIcon size={12} />
          <span>{t(locale, 'filmstrip.loadSamples')}</span>
        </button>

        <button
          type="button"
          className="sf-filmstrip-footer-btn"
          disabled={photos.length === 0}
          onClick={() => studioStore.clearPhotos()}
        >
          <TrashIcon size={12} />
          <span>{t(locale, 'filmstrip.clear')}</span>
        </button>
      </div>
    </aside>
  )
}
