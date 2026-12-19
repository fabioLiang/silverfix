import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { BUILTIN_LUTS, parseCubeLut, type SealStampOptions } from '@silverfix/core'
import { t, type TranslationKey } from '../i18n'
import {
  deleteCustomLut,
  listCustomLuts,
  saveCustomLut,
  type StoredCustomLut,
} from '../services/storage/asset-db'
import {
  DEFAULT_LUT_CONFIG,
  DEFAULT_SEAL_OPTIONS,
  selectActiveConfig,
  studioStore,
  useStudioStore,
} from '../store/useStudioStore'
import { TrashIcon, UploadIcon } from './Icons'
import { CollapsibleSection } from './ui/CollapsibleSection'
import { SliderControl } from './ui/SliderControl'
import { Switch } from './ui/Switch'

const LUT_NAME_KEYS: Record<string, TranslationKey> = {
  'classic-chrome': 'lut.name.classic-chrome',
  'portra-400': 'lut.name.portra-400',
  'cinestill-800t': 'lut.name.cinestill-800t',
  'kodachrome-64': 'lut.name.kodachrome-64',
  'ilford-hp5': 'lut.name.ilford-hp5',
  'ricoh-positive': 'lut.name.ricoh-positive',
}

const SEAL_POSITIONS: ReadonlyArray<{
  id: SealStampOptions['position']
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

export function LutSealPanel() {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore(selectActiveConfig)
  const idPrefix = useId()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [customLuts, setCustomLuts] = useState<StoredCustomLut[]>([])

  const lut = {
    ...DEFAULT_LUT_CONFIG,
    ...config.lut,
  }
  const seal = {
    ...DEFAULT_SEAL_OPTIONS,
    ...config.seal,
  }

  const snapshot = () => studioStore.pushHistorySnapshot()
  const resetHint = t(locale, 'slider.resetHint')

  useEffect(() => {
    let cancelled = false
    void listCustomLuts().then((records) => {
      if (!cancelled) {
        setCustomLuts(records)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const handleUploadCube = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) {
      return
    }
    try {
      const cubeText = await file.text()
      const parsed = parseCubeLut(cubeText)
      const baseName = file.name.replace(/\.cube$/i, '').trim()
      const record = await saveCustomLut(parsed.title?.trim() || baseName || 'Custom LUT', cubeText)
      const nextList = await listCustomLuts()
      setCustomLuts(nextList)
      studioStore.updateLut({
        enabled: true,
        presetId: 'custom',
        customName: record.name,
        customCubeText: record.cubeText,
      })
      studioStore.pushToast('success', t(locale, 'lut.savedToast', { name: record.name }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'lut.invalidCube', { error: msg }))
    }
  }

  const handleDeleteCustomLut = async (record: StoredCustomLut) => {
    await deleteCustomLut(record.id)
    const nextList = await listCustomLuts()
    setCustomLuts(nextList)
    if (lut.presetId === 'custom' && lut.customName === record.name) {
      studioStore.updateLut({
        presetId: 'classic-chrome',
        customName: undefined,
        customCubeText: undefined,
      })
    }
    studioStore.pushToast('info', t(locale, 'lut.deletedToast', { name: record.name }))
  }

  return (
    <>
      <CollapsibleSection title={t(locale, 'lut.sectionTitle')} defaultOpen={false}>
        <div className="sf-row">
          <label htmlFor={`${idPrefix}-lut-en`} className="sf-label">
            {t(locale, 'lut.enable')}
          </label>
          <Switch
            id={`${idPrefix}-lut-en`}
            checked={lut.enabled}
            data-testid="toggle-lut"
            onCheckedChange={(checked) => studioStore.updateLut({ enabled: checked })}
          />
        </div>

        <div className="sf-field-col">
          <span className="sf-label-muted">{t(locale, 'lut.builtins')}</span>
          <div className="sf-lut-grid" role="group" aria-label={t(locale, 'lut.builtins')}>
            {BUILTIN_LUTS.map((meta) => {
              const active = lut.presetId === meta.id
              const nameKey = LUT_NAME_KEYS[meta.id]
              const displayName = nameKey
                ? t(locale, nameKey)
                : locale === 'zh-CN'
                  ? meta.name
                  : meta.nameEn
              const desc = locale === 'zh-CN' ? meta.description : meta.descriptionEn
              return (
                <button
                  key={meta.id}
                  type="button"
                  className="sf-lut-chip"
                  data-active={active && lut.enabled}
                  data-selected={active}
                  data-testid={`lut-chip-${meta.id}`}
                  title={desc}
                  onClick={() =>
                    studioStore.updateLut({
                      enabled: true,
                      presetId: meta.id,
                      customName: undefined,
                      customCubeText: undefined,
                    })
                  }
                >
                  {displayName}
                </button>
              )
            })}
          </div>
        </div>

        <SliderControl
          id={`${idPrefix}-lut-int`}
          label={t(locale, 'lut.intensity')}
          value={lut.intensity}
          min={0}
          max={100}
          step={1}
          unit="%"
          defaultValue={100}
          disabled={!lut.enabled}
          resetTitle={resetHint}
          onInteractionStart={snapshot}
          onChange={(val) => studioStore.updateLut({ intensity: val }, false)}
        />

        <div className="sf-field-col">
          <div className="sf-row">
            <span className="sf-label-muted">{t(locale, 'lut.customTitle')}</span>
            <button
              type="button"
              className="sf-link-btn"
              data-testid="lut-upload-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIcon size={11} />
              <span>{t(locale, 'lut.uploadCube')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".cube,text/plain"
              className="sf-sr-only"
              onChange={(e) => void handleUploadCube(e)}
            />
          </div>

          {customLuts.length === 0 ? (
            <span className="sf-label-muted">{t(locale, 'lut.emptyCustom')}</span>
          ) : (
            <div className="sf-custom-lut-list">
              {customLuts.map((record) => {
                const active =
                  lut.enabled && lut.presetId === 'custom' && lut.customName === record.name
                return (
                  <div key={record.id} className="sf-custom-lut-item" data-active={active}>
                    <button
                      type="button"
                      className="sf-custom-lut-select"
                      onClick={() =>
                        studioStore.updateLut({
                          enabled: true,
                          presetId: 'custom',
                          customName: record.name,
                          customCubeText: record.cubeText,
                        })
                      }
                    >
                      {record.name}
                    </button>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      style={{ width: '22px', height: '22px', flexShrink: 0 }}
                      title={t(locale, 'lut.deleteCustom')}
                      aria-label={t(locale, 'lut.deleteCustom')}
                      onClick={() => void handleDeleteCustomLut(record)}
                    >
                      <TrashIcon size={11} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title={t(locale, 'seal.sectionTitle')} defaultOpen={false}>
        <div className="sf-row">
          <label htmlFor={`${idPrefix}-seal-en`} className="sf-label">
            {t(locale, 'seal.enable')}
          </label>
          <Switch
            id={`${idPrefix}-seal-en`}
            checked={seal.enabled}
            data-testid="toggle-seal"
            onCheckedChange={(checked) => studioStore.updateSeal({ enabled: checked })}
          />
        </div>

        <div className="sf-field-col">
          <span className="sf-label">{t(locale, 'seal.style')}</span>
          <div className="sf-segmented" role="group" aria-label={t(locale, 'seal.style')}>
            <button
              type="button"
              className="sf-segmented-btn"
              data-active={seal.style === 'zhuwen'}
              data-testid="seal-style-zhuwen"
              onClick={() => studioStore.updateSeal({ style: 'zhuwen', enabled: true })}
            >
              {t(locale, 'seal.styleZhuwen')}
            </button>
            <button
              type="button"
              className="sf-segmented-btn"
              data-active={seal.style === 'baiwen'}
              data-testid="seal-style-baiwen"
              onClick={() => studioStore.updateSeal({ style: 'baiwen', enabled: true })}
            >
              {t(locale, 'seal.styleBaiwen')}
            </button>
          </div>
        </div>

        <div className="sf-field-col">
          <label htmlFor={`${idPrefix}-seal-text`} className="sf-label">
            {t(locale, 'seal.text')}
          </label>
          <input
            id={`${idPrefix}-seal-text`}
            type="text"
            maxLength={4}
            className="sf-input"
            value={seal.text}
            placeholder={t(locale, 'seal.textPlaceholder')}
            data-testid="seal-text-input"
            onChange={(e) => studioStore.updateSeal({ text: e.target.value.slice(0, 4) })}
          />
        </div>

        <div className="sf-field-col">
          <span className="sf-label">{t(locale, 'seal.position')}</span>
          <div className="sf-corner-grid" role="group" aria-label={t(locale, 'seal.position')}>
            {SEAL_POSITIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="sf-layout-pill"
                data-active={seal.position === opt.id}
                onClick={() => studioStore.updateSeal({ position: opt.id })}
              >
                {t(locale, opt.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <SliderControl
          id={`${idPrefix}-seal-size`}
          label={t(locale, 'seal.size')}
          value={seal.sizePercent}
          min={3}
          max={18}
          step={0.5}
          unit="%"
          defaultValue={7}
          disabled={!seal.enabled}
          resetTitle={resetHint}
          onInteractionStart={snapshot}
          onChange={(val) => studioStore.updateSeal({ sizePercent: val }, false)}
        />

        <SliderControl
          id={`${idPrefix}-seal-opacity`}
          label={t(locale, 'seal.opacity')}
          value={Math.round(seal.opacity * 100)}
          min={10}
          max={100}
          step={1}
          unit="%"
          defaultValue={88}
          disabled={!seal.enabled}
          resetTitle={resetHint}
          onInteractionStart={snapshot}
          onChange={(val) =>
            studioStore.updateSeal({ opacity: Number((val / 100).toFixed(2)) }, false)
          }
        />
      </CollapsibleSection>
    </>
  )
}
