import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { BRAND_REGISTRY, BUILTIN_EXIF_FIELDS } from '@silverfix/core'
import { t } from '../i18n'
import { rasterizeAssetToBlob } from '../services/logo-rasterizer'
import { resolveEffectivePhotoRender } from '../services/render-bridge'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import { CopyIcon, ResetIcon, UploadIcon } from './Icons'
import { CollapsibleSection } from './ui/CollapsibleSection'

const BRAND_LIST = Object.values(BRAND_REGISTRY)

export function ExifEditorPanel() {
  const locale = useStudioStore((s) => s.locale)
  const theme = useStudioStore((s) => s.theme)
  const config = useStudioStore((s) => s.config)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)
  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const [resolvedPreviewSrc, setResolvedPreviewSrc] = useState<string | null>(null)
  const [imgFailed, setImgFailed] = useState(false)

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedPhotoId) ?? null,
    [photos, selectedPhotoId],
  )

  const baseUrl = import.meta.env.BASE_URL || '/'
  const resolvedBrandKey = selectedPhoto
    ? selectedPhoto.customBrandKey === 'none'
      ? 'none'
      : selectedPhoto.customBrandKey || ''
    : ''

  const activeBrandKey = selectedPhoto
    ? selectedPhoto.customBrandKey === 'none'
      ? null
      : selectedPhoto.customBrandKey || selectedPhoto.parsedExif.brandKey
    : null

  const activeBrandInfo =
    activeBrandKey && BRAND_REGISTRY[activeBrandKey] ? BRAND_REGISTRY[activeBrandKey] : null

  const rawPreviewPath = (() => {
    if (!selectedPhoto) {
      return null
    }
    if (selectedPhoto.customLogoUrl) {
      return selectedPhoto.customLogoUrl
    }
    if (!activeBrandInfo) {
      return null
    }
    return theme === 'dark' ? activeBrandInfo.lightLogoPath : activeBrandInfo.darkLogoPath
  })()

  useEffect(() => {
    setImgFailed(false)
    if (!rawPreviewPath) {
      setResolvedPreviewSrc(null)
      return
    }
    if (/^(data:|blob:)/i.test(rawPreviewPath)) {
      setResolvedPreviewSrc(rawPreviewPath)
      return
    }

    let cancelled = false
    let objectUrl: string | null = null

    void rasterizeAssetToBlob(rawPreviewPath, baseUrl).then((blob) => {
      if (cancelled) {
        return
      }
      if (blob) {
        objectUrl = URL.createObjectURL(blob)
        setResolvedPreviewSrc(objectUrl)
      } else {
        const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
        setResolvedPreviewSrc(`${normalizedBase}${rawPreviewPath.replace(/^\/+/, '')}`)
      }
    })

    return () => {
      cancelled = true
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [rawPreviewPath, baseUrl])

  if (!selectedPhoto) {
    return (
      <div style={{ padding: '16px 12px' }}>
        <div className="sf-notice-banner">{t(locale, 'exif.noPhoto')}</div>
      </div>
    )
  }

  const handleUploadLogo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) {
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result) {
        studioStore.setPhotoBrandOverride(selectedPhoto.id, null, reader.result)
        studioStore.pushToast('success', t(locale, 'toast.logoUploaded'))
      }
    }
    reader.readAsDataURL(file)
  }

  const handleCopyExif = async () => {
    const { exif } = resolveEffectivePhotoRender(selectedPhoto, config)
    const lines: string[] = []
    for (const field of BUILTIN_EXIF_FIELDS) {
      const val = (exif[field.key] ?? '').trim()
      if (val) {
        const label = locale === 'zh-CN' ? field.labelZh : field.labelEn
        lines.push(`${label}: ${val}`)
      }
    }
    const payload = lines.length > 0 ? lines.join('\n') : selectedPhoto.fileName
    try {
      await navigator.clipboard.writeText(payload)
      studioStore.pushToast('success', t(locale, 'toast.exifCopied'))
    } catch {
      studioStore.pushToast('error', t(locale, 'toast.exifCopyFailed'))
    }
  }

  const handleResetPhoto = () => {
    studioStore.resetPhotoExif(selectedPhoto.id)
    studioStore.pushToast('info', t(locale, 'toast.exifReset'))
  }

  const autoBrandName = selectedPhoto.parsedExif.brandKey
    ? BRAND_REGISTRY[selectedPhoto.parsedExif.brandKey]?.displayName ??
      selectedPhoto.parsedExif.brandKey
    : null

  return (
    <div>
      <CollapsibleSection title={t(locale, 'exif.sectionBrand')} defaultOpen>
        <div className="sf-field-col">
          <select
            className="sf-select"
            aria-label={t(locale, 'exif.sectionBrand')}
            value={selectedPhoto.customLogoUrl ? '__custom__' : resolvedBrandKey}
            onChange={(e) => {
              const val = e.target.value
              if (val === '__custom__') {
                return
              }
              studioStore.setPhotoBrandOverride(selectedPhoto.id, val || null, null)
            }}
          >
            <option value="">
              {t(locale, 'exif.brandAuto')}
              {autoBrandName ? ` (${autoBrandName})` : ''}
            </option>
            <option value="none">{t(locale, 'exif.brandNone')}</option>
            {selectedPhoto.customLogoUrl && (
              <option value="__custom__">{t(locale, 'exif.brandCustom')}</option>
            )}
            {BRAND_LIST.map((brand) => (
              <option key={brand.key} value={brand.key}>
                {brand.displayName}
              </option>
            ))}
          </select>

          <div className="sf-brand-preview-row">
            <div className="sf-brand-logo-box">
              {resolvedPreviewSrc && !imgFailed ? (
                <img
                  src={resolvedPreviewSrc}
                  alt={activeBrandInfo?.displayName || 'Brand emblem'}
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <span className="sf-label-muted">{activeBrandInfo?.displayName || '—'}</span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                className="sf-btn sf-btn-outline"
                onClick={() => logoInputRef.current?.click()}
              >
                <UploadIcon size={11} />
                <span>{t(locale, 'exif.uploadLogo')}</span>
              </button>
              {selectedPhoto.customLogoUrl && (
                <button
                  type="button"
                  className="sf-btn"
                  onClick={() => studioStore.setPhotoBrandOverride(selectedPhoto.id, null, null)}
                >
                  {t(locale, 'exif.clearLogo')}
                </button>
              )}
            </div>
          </div>

          <input
            ref={logoInputRef}
            type="file"
            accept="image/svg+xml,image/png,image/webp,image/jpeg"
            className="sf-sr-only"
            onChange={handleUploadLogo}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection title={t(locale, 'exif.sectionFields')} defaultOpen>
        <div className="sf-exif-actions">
          <button
            type="button"
            className="sf-btn sf-btn-outline"
            onClick={() => void handleCopyExif()}
          >
            <CopyIcon size={12} />
            <span>{t(locale, 'exif.copyExif')}</span>
          </button>
          <button type="button" className="sf-btn sf-btn-outline" onClick={handleResetPhoto}>
            <ResetIcon size={12} />
            <span>{t(locale, 'exif.resetExif')}</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {BUILTIN_EXIF_FIELDS.map((field) => {
            const hasOverride = Object.prototype.hasOwnProperty.call(
              selectedPhoto.exifOverrides,
              field.key,
            )
            const autoVal = selectedPhoto.parsedExif.normalized[field.key] ?? ''
            const value = hasOverride ? (selectedPhoto.exifOverrides[field.key] ?? '') : autoVal
            const label = locale === 'zh-CN' ? field.labelZh : field.labelEn

            return (
              <div key={field.key} className="sf-exif-field-row">
                <label
                  htmlFor={`exif-input-${field.key}`}
                  className="sf-exif-field-label"
                  title={`${label} (${field.key})`}
                  style={hasOverride ? { color: 'var(--sf-text-primary)', fontWeight: 500 } : undefined}
                >
                  {label}
                </label>
                <input
                  id={`exif-input-${field.key}`}
                  type="text"
                  className="sf-input sf-input-mono"
                  value={value}
                  placeholder={autoVal || t(locale, 'exif.rawPlaceholder')}
                  onChange={(e) =>
                    studioStore.updatePhotoExif(selectedPhoto.id, {
                      [field.key]: e.target.value,
                    })
                  }
                />
              </div>
            )
          })}
        </div>
      </CollapsibleSection>
    </div>
  )
}
