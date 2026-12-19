import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { t } from '../i18n'
import { isTauriDesktop, listSystemFonts } from '../services/platform/desktop-bridge'
import {
  deleteFont,
  listFonts,
  registerFontInDocument,
  saveFont,
} from '../services/storage/asset-db'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import type { StoredFontRecord } from '../types/studio'
import { TrashIcon, UploadIcon } from './Icons'
import { Dialog } from './ui/Dialog'

const MAX_VISIBLE_SYSTEM_FONTS = 120

function sanitizeFontFamilyName(family: string): string {
  return family.replace(/["'\\]+/g, '').trim()
}

function deriveFontFamily(fileName: string): string {
  const withoutExt = fileName.replace(/\.(ttf|otf|woff2?)$/i, '').trim()
  const cleaned = withoutExt.replace(/['",;]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || 'CustomFont'
}

export function FontManagerModal() {
  const locale = useStudioStore((s) => s.locale)
  const activeModal = useStudioStore((s) => s.activeModal)
  const customFonts = useStudioStore((s) => s.customFonts)
  const activeConfig = useStudioStore(selectActiveConfig)
  const isDesktop = useMemo(() => isTauriDesktop(), [])

  const [familyInput, setFamilyInput] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [systemFonts, setSystemFonts] = useState<string[] | null>(null)
  const [systemLoading, setSystemLoading] = useState(false)
  const [systemError, setSystemError] = useState<string | null>(null)
  const [systemQuery, setSystemQuery] = useState('')

  useEffect(() => {
    if (!isDesktop || activeModal !== 'fonts' || systemFonts !== null || systemLoading) {
      return
    }
    let cancelled = false
    setSystemLoading(true)
    setSystemError(null)
    void listSystemFonts()
      .then((list) => {
        if (!cancelled) {
          const unique = Array.from(
            new Set(list.map((name) => name.trim()).filter((name) => name.length > 0)),
          ).sort((a, b) => a.localeCompare(b))
          setSystemFonts(unique)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSystemError(err instanceof Error ? err.message : String(err))
          setSystemFonts([])
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSystemLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [isDesktop, activeModal, systemFonts, systemLoading])

  const filteredSystemFonts = useMemo(() => {
    if (!systemFonts) {
      return []
    }
    const q = systemQuery.trim().toLowerCase()
    if (!q) {
      return systemFonts
    }
    return systemFonts.filter((name) => name.toLowerCase().includes(q))
  }, [systemFonts, systemQuery])

  const visibleSystemFonts = useMemo(
    () => filteredSystemFonts.slice(0, MAX_VISIBLE_SYSTEM_FONTS),
    [filteredSystemFonts],
  )

  const handleApplySystemFont = (rawFamily: string) => {
    const family = sanitizeFontFamilyName(rawFamily)
    if (!family) {
      return
    }
    const nextFont = `"${family}", sans-serif`
    studioStore.setConfig((prev) => ({
      ...prev,
      defaultFont: nextFont,
      templates: prev.templates.map((line) => ({
        ...line,
        font: { ...line.font, fontFamily: nextFont },
      })),
    }))
    studioStore.pushToast('success', t(locale, 'fonts.systemApplied', { family }))
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || busy) {
      return
    }

    setBusy(true)
    try {
      const buffer = await file.arrayBuffer()
      const explicitFamily = familyInput.replace(/['",;]+/g, ' ').trim()
      const family = explicitFamily || deriveFontFamily(file.name)
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `font-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

      const record: StoredFontRecord = {
        id,
        family,
        fileName: file.name,
        buffer,
        createdAt: Date.now(),
      }

      const registered = await registerFontInDocument(record)
      if (!registered) {
        throw new Error('Browser could not parse font file')
      }

      await saveFont(record)
      const nextFonts = await listFonts()
      studioStore.setCustomFonts(nextFonts)
      setFamilyInput('')
      studioStore.pushToast('success', t(locale, 'fonts.uploaded', { family }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'fonts.failed', { error: msg }))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (font: StoredFontRecord) => {
    try {
      await deleteFont(font.id)
      const nextFonts = await listFonts()
      studioStore.setCustomFonts(nextFonts)
      studioStore.pushToast('info', t(locale, 'fonts.deleted', { family: font.family }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'fonts.failed', { error: msg }))
    }
  }

  return (
    <Dialog
      open={activeModal === 'fonts'}
      title={t(locale, 'fonts.title')}
      maxWidth={520}
      onClose={() => studioStore.setActiveModal('none')}
    >
      <div className="sf-manager-stack">
        <div className="sf-notice-banner">{t(locale, 'fonts.uploadHint')}</div>

        <div className="sf-manager-section">
          <label htmlFor="sf-font-family-input" className="sf-label">
            {t(locale, 'fonts.familyLabel')}
          </label>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              id="sf-font-family-input"
              type="text"
              className="sf-input"
              style={{ flex: '1 1 180px' }}
              value={familyInput}
              placeholder={t(locale, 'fonts.familyPlaceholder')}
              onChange={(e) => setFamilyInput(e.target.value)}
            />
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              style={{ height: '28px' }}
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              data-testid="upload-font-btn"
            >
              <UploadIcon size={12} />
              <span>{t(locale, 'fonts.selectFile')}</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2"
            className="sf-sr-only"
            onChange={(e) => void handleFileChange(e)}
          />
        </div>

        <div className="sf-manager-section">
          {customFonts.length === 0 ? (
            <div className="sf-notice-banner">{t(locale, 'fonts.empty')}</div>
          ) : (
            <div className="sf-manager-list" data-testid="custom-fonts-list">
              {customFonts.map((font) => (
                <div key={font.id} className="sf-manager-item">
                  <div className="sf-manager-item-top">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{font.family}</div>
                      <div className="sf-override-key">{font.fileName}</div>
                    </div>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      title={t(locale, 'fonts.delete')}
                      aria-label={t(locale, 'fonts.delete')}
                      onClick={() => void handleDelete(font)}
                    >
                      <TrashIcon size={12} />
                    </button>
                  </div>

                  <div
                    className="sf-font-specimen"
                    style={{ fontFamily: `"${font.family}", var(--sf-font-sans)` }}
                  >
                    {t(locale, 'fonts.specimen')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {isDesktop && (
          <div className="sf-manager-section sf-sysfont-divider" data-testid="system-fonts-section">
            <div className="sf-sysfont-header">
              <span className="sf-label">{t(locale, 'fonts.systemTitle')}</span>
              {systemFonts !== null && (
                <span className="sf-sysfont-count sf-mono-num">
                  {t(locale, 'fonts.systemCount', {
                    shown: visibleSystemFonts.length,
                    total: filteredSystemFonts.length,
                  })}
                </span>
              )}
            </div>

            <div className="sf-notice-banner">{t(locale, 'fonts.systemHint')}</div>

            <input
              type="search"
              className="sf-input"
              value={systemQuery}
              placeholder={t(locale, 'fonts.systemSearchPlaceholder')}
              aria-label={t(locale, 'fonts.systemSearchPlaceholder')}
              data-testid="system-fonts-search"
              onChange={(e) => setSystemQuery(e.target.value)}
            />

            {systemLoading ? (
              <div className="sf-notice-banner">{t(locale, 'fonts.systemLoading')}</div>
            ) : systemError ? (
              <div className="sf-notice-banner">
                {t(locale, 'fonts.systemLoadError', { error: systemError })}
              </div>
            ) : !systemFonts || systemFonts.length === 0 ? (
              <div className="sf-notice-banner">{t(locale, 'fonts.systemEmpty')}</div>
            ) : visibleSystemFonts.length === 0 ? (
              <div className="sf-notice-banner">{t(locale, 'fonts.systemNoMatch')}</div>
            ) : (
              <div className="sf-sysfont-list" data-testid="system-fonts-list">
                {visibleSystemFonts.map((family) => {
                  const safeFamily = sanitizeFontFamilyName(family)
                  const activeValue = `"${safeFamily}", sans-serif`
                  const isActive =
                    activeConfig.defaultFont === activeValue ||
                    activeConfig.defaultFont === safeFamily
                  return (
                    <div key={family} className="sf-sysfont-item">
                      <span
                        className="sf-sysfont-name"
                        title={family}
                        style={{ fontFamily: `"${safeFamily}", var(--sf-font-sans)` }}
                      >
                        {family}
                      </span>
                      <button
                        type="button"
                        className={`sf-btn sf-btn-outline sf-sysfont-apply-btn${isActive ? ' is-active' : ''}`}
                        onClick={() => handleApplySystemFont(family)}
                      >
                        {isActive
                          ? t(locale, 'fonts.systemActive')
                          : t(locale, 'fonts.systemApply')}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
