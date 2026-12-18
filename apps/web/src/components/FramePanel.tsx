import { useId } from 'react'
import { t } from '../i18n'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import { SwapIcon } from './Icons'
import { CollapsibleSection } from './ui/CollapsibleSection'
import { SliderControl } from './ui/SliderControl'
import { Switch } from './ui/Switch'

const SOLID_SWATCHES = ['#ffffff', '#f4f2ec', '#18181b', '#121214', '#27272a']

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

export function FramePanel() {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore(selectActiveConfig)

  const idPrefix = useId()
  const resetHint = t(locale, 'slider.resetHint')
  const snapshot = () => studioStore.pushHistorySnapshot()

  return (
    <div>
      <CollapsibleSection title={t(locale, 'frame.sectionLayout')} defaultOpen>
        <div className="sf-field-col">
          <span className="sf-label">{t(locale, 'frame.layoutMode')}</span>
          <div className="sf-segmented" role="group" aria-label={t(locale, 'frame.layoutMode')}>
            <button
              type="button"
              className="sf-segmented-btn"
              data-active={config.layoutMode === 'centered'}
              onClick={() =>
                studioStore.setConfig((prev) => ({
                  ...prev,
                  layoutMode: 'centered',
                }))
              }
            >
              {t(locale, 'frame.layoutCentered')}
            </button>
            <button
              type="button"
              className="sf-segmented-btn"
              data-active={config.layoutMode === 'split-bar'}
              onClick={() =>
                studioStore.setConfig((prev) => ({
                  ...prev,
                  layoutMode: 'split-bar',
                }))
              }
            >
              {t(locale, 'frame.layoutSplitBar')}
            </button>
          </div>
        </div>

        <div className="sf-field-col">
          <span className="sf-label">{t(locale, 'frame.backgroundMode')}</span>
          <div className="sf-segmented" role="group" aria-label={t(locale, 'frame.backgroundMode')}>
            <button
              type="button"
              className="sf-segmented-btn"
              data-active={config.backgroundMode === 'blur'}
              onClick={() =>
                studioStore.setConfig((prev) => ({
                  ...prev,
                  backgroundMode: 'blur',
                }))
              }
            >
              {t(locale, 'frame.bgBlur')}
            </button>
            <button
              type="button"
              className="sf-segmented-btn"
              data-active={config.backgroundMode === 'solid'}
              onClick={() =>
                studioStore.setConfig((prev) => ({
                  ...prev,
                  backgroundMode: 'solid',
                }))
              }
            >
              {t(locale, 'frame.bgSolid')}
            </button>
          </div>
        </div>

        {config.backgroundMode === 'blur' ? (
          <SliderControl
            id={`${idPrefix}-blur`}
            label={t(locale, 'frame.blurIntensity')}
            value={config.bgBlur}
            min={0}
            max={100}
            step={1}
            defaultValue={60}
            resetTitle={resetHint}
            onInteractionStart={snapshot}
            onChange={(val) =>
              studioStore.setConfig((prev) => ({ ...prev, bgBlur: val }), false)
            }
          />
        ) : (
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

      <CollapsibleSection title={t(locale, 'frame.sectionGeometry')} defaultOpen>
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
      </CollapsibleSection>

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
    </div>
  )
}
