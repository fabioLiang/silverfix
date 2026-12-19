import { useEffect, useMemo, useState } from 'react'
import { BUILTIN_PRESETS, encodePresetShareHash } from '@silverfix/core'
import { t } from '../i18n'
import {
  selectActiveConfig,
  selectActivePresetId,
  studioStore,
  useStudioStore,
} from '../store/useStudioStore'
import { CheckIcon, CopyIcon } from './Icons'
import { Dialog } from './ui/Dialog'

export function SharePresetModal() {
  const locale = useStudioStore((s) => s.locale)
  const activeModal = useStudioStore((s) => s.activeModal)
  const config = useStudioStore(selectActiveConfig)
  const activePresetId = useStudioStore(selectActivePresetId)
  const userPresets = useStudioStore((s) => s.userPresets)

  const open = activeModal === 'share'

  const defaultName = useMemo(() => {
    if (!activePresetId) {
      return ''
    }
    const found =
      BUILTIN_PRESETS.find((p) => p.id === activePresetId) ??
      userPresets.find((p) => p.id === activePresetId)
    if (!found) {
      return ''
    }
    return locale === 'zh-CN' ? found.name : found.nameEn || found.name
  }, [activePresetId, locale, userPresets])

  const [label, setLabel] = useState('')
  const [qrSvgDataUrl, setQrSvgDataUrl] = useState<string | null>(null)
  const [qrError, setQrError] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (open) {
      setLabel(defaultName)
      setCopied(false)
    }
  }, [open, defaultName])

  const encoded = useMemo(() => {
    if (!open) {
      return null
    }
    return encodePresetShareHash(config, label.trim() || undefined)
  }, [open, config, label])

  const shareUrl = useMemo(() => {
    if (!encoded || typeof window === 'undefined') {
      return ''
    }
    return `${window.location.origin}${window.location.pathname}${window.location.search}${encoded.hash}`
  }, [encoded])

  useEffect(() => {
    if (!open || !shareUrl) {
      setQrSvgDataUrl(null)
      setQrError(false)
      return
    }
    let cancelled = false
    setQrError(false)
    setQrSvgDataUrl(null)

    const errorCorrectionLevel = shareUrl.length > 1200 ? 'L' : 'M'

    void import('qrcode')
      .then((mod) => {
        const QRCode = mod.default ?? mod
        return QRCode.toString(shareUrl, {
          type: 'svg',
          margin: 1,
          width: 180,
          errorCorrectionLevel,
          color: { dark: '#141518', light: '#FFFFFF' },
        })
      })
      .then((svgStr) => {
        if (!cancelled) {
          setQrSvgDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrSvgDataUrl(null)
          setQrError(true)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, shareUrl])

  const handleCopy = async () => {
    if (!shareUrl) {
      return
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl)
      } else {
        throw new Error('Clipboard API unavailable')
      }
      setCopied(true)
      studioStore.pushToast('success', t(locale, 'share.copiedToast'))
      setTimeout(() => setCopied(false), 2000)
    } catch {
      studioStore.pushToast('error', t(locale, 'share.copyFailed'))
    }
  }

  return (
    <Dialog
      open={open}
      title={t(locale, 'share.title')}
      maxWidth={440}
      onClose={() => studioStore.setActiveModal('none')}
    >
      <div className="sf-share-modal-body">
        <p className="sf-label-muted">{t(locale, 'share.desc')}</p>

        <div className="sf-field-col">
          <label htmlFor="sf-share-preset-name" className="sf-label">
            {t(locale, 'share.nameLabel')}
          </label>
          <input
            id="sf-share-preset-name"
            type="text"
            className="sf-input"
            value={label}
            placeholder={t(locale, 'share.namePlaceholder')}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>

        <div className="sf-share-qr-box">
          {qrError ? (
            <span className="sf-label-muted">{t(locale, 'share.qrError')}</span>
          ) : qrSvgDataUrl ? (
            <img
              src={qrSvgDataUrl}
              alt={t(locale, 'share.qrAlt')}
              width={180}
              height={180}
              className="sf-share-qr-img"
              data-testid="share-qr-img"
            />
          ) : (
            <span className="sf-label-muted">{t(locale, 'share.qrLoading')}</span>
          )}
        </div>

        <div className="sf-share-link-row">
          <input
            type="text"
            className="sf-input sf-input-mono"
            readOnly
            value={shareUrl}
            aria-label={t(locale, 'share.title')}
            data-testid="share-url-input"
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            type="button"
            className="sf-btn-primary"
            style={{ height: '28px', padding: '0 12px', flexShrink: 0 }}
            data-testid="share-copy-btn"
            onClick={() => void handleCopy()}
          >
            {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
            <span>{copied ? t(locale, 'share.copied') : t(locale, 'share.copyLink')}</span>
          </button>
        </div>

        {encoded?.omittedCustomData && (
          <div className="sf-notice-banner" data-testid="share-omitted-notice">
            {t(locale, 'share.omittedNotice')}
          </div>
        )}
      </div>
    </Dialog>
  )
}
