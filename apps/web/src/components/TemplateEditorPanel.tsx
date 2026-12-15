import { useId } from 'react'
import type { CaseTransform, TextTemplateLine } from '@silverfix/core'
import { t } from '../i18n'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, TrashIcon } from './Icons'
import { CollapsibleSection } from './ui/CollapsibleSection'
import { SliderControl } from './ui/SliderControl'
import { Switch } from './ui/Switch'

const QUICK_TOKENS = [
  '{Make}',
  '{Model}',
  '{LensModel}',
  '{FocalLengthIn35mmFormat}',
  '{FNumber}',
  '{ExposureTime}',
  '{ISO}',
  '{DateTimeOriginal}',
  '{PersonalSign}',
]

const FONT_STACK_OPTIONS = [
  {
    key: 'sans',
    labelKey: 'templates.fontSans' as const,
    value: "'IBM Plex Sans', 'Noto Sans CJK SC', sans-serif",
  },
  {
    key: 'mono',
    labelKey: 'templates.fontMono' as const,
    value: "'IBM Plex Mono', 'Noto Sans Mono CJK SC', monospace",
  },
  {
    key: 'serif',
    labelKey: 'templates.fontSerif' as const,
    value: "Georgia, 'Noto Serif CJK SC', 'Songti SC', serif",
  },
  {
    key: 'system',
    labelKey: 'templates.fontSystem' as const,
    value: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
]

export function TemplateEditorPanel() {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore((s) => s.config)
  const idPrefix = useId()
  const snapshot = () => studioStore.pushHistorySnapshot()

  const updateLine = (
    lineId: string,
    updater: (line: TextTemplateLine) => TextTemplateLine,
    recordHistory = true,
  ) => {
    studioStore.setConfig(
      (prev) => ({
        ...prev,
        templates: prev.templates.map((line) => (line.id === lineId ? updater(line) : line)),
      }),
      recordHistory,
    )
  }

  const moveLine = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= config.templates.length) {
      return
    }
    studioStore.setConfig((prev) => {
      const next = [...prev.templates]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return { ...prev, templates: next }
    })
  }

  const handleAddLine = () => {
    const index = config.templates.length + 1
    const newLine: TextTemplateLine = {
      id: `tpl-custom-${Date.now()}`,
      name: t(locale, 'templates.newLineName', { n: index }),
      template: '{LensModel}',
      enabled: true,
      isSystem: false,
      verticalAlign: 'baseline',
      font: {
        fontFamily: config.defaultFont,
        sizePercent: 2.0,
        bold: false,
        italic: false,
        color: '#e4e4e7',
        caseTransform: 'default',
      },
    }
    studioStore.setConfig((prev) => ({
      ...prev,
      templates: [...prev.templates, newLine],
    }))
  }

  const handleRemoveLine = (lineId: string) => {
    studioStore.setConfig((prev) => ({
      ...prev,
      templates: prev.templates.filter((line) => line.id !== lineId),
    }))
  }

  return (
    <div>
      <CollapsibleSection title={t(locale, 'templates.heading')} defaultOpen>
        <div className="sf-field-col">
          <label htmlFor={`${idPrefix}-default-font`} className="sf-label">
            {t(locale, 'templates.defaultFont')}
          </label>
          <select
            id={`${idPrefix}-default-font`}
            className="sf-select"
            value={
              FONT_STACK_OPTIONS.find((opt) => config.defaultFont.includes(opt.value.split(',')[0]))
                ?.value ?? FONT_STACK_OPTIONS[0].value
            }
            onChange={(e) => {
              const nextFont = e.target.value
              studioStore.setConfig((prev) => ({
                ...prev,
                defaultFont: nextFont,
                templates: prev.templates.map((line) => ({
                  ...line,
                  font: { ...line.font, fontFamily: nextFont },
                })),
              }))
            }}
          >
            {FONT_STACK_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.value}>
                {t(locale, opt.labelKey)}
              </option>
            ))}
          </select>
        </div>

        {config.layoutMode === 'split-bar' ? (
          <div className="sf-template-list">
            <div className="sf-notice-banner">{t(locale, 'templates.splitBarModeNote')}</div>

            {(
              [
                ['leftPrimaryTemplate', 'frame.splitLeftPrimary'],
                ['leftSecondaryTemplate', 'frame.splitLeftSecondary'],
                ['rightPrimaryTemplate', 'frame.splitRightPrimary'],
                ['rightSecondaryTemplate', 'frame.splitRightSecondary'],
              ] as const
            ).map(([fieldKey, labelKey]) => (
              <div key={fieldKey} className="sf-field-col">
                <label htmlFor={`${idPrefix}-${fieldKey}`} className="sf-label">
                  {t(locale, labelKey)}
                </label>
                <input
                  id={`${idPrefix}-${fieldKey}`}
                  type="text"
                  className="sf-input sf-input-mono"
                  value={config.splitBar[fieldKey]}
                  onChange={(e) => {
                    const value = e.target.value
                    studioStore.setConfig((prev) => ({
                      ...prev,
                      splitBar: { ...prev.splitBar, [fieldKey]: value },
                    }))
                  }}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="sf-template-list">
            {config.templates.map((line, index) => (
              <div key={line.id} className="sf-template-card">
                <div className="sf-template-card-head">
                  <span className="sf-template-name">{line.name}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      disabled={index === 0}
                      title={t(locale, 'templates.moveUp')}
                      aria-label={t(locale, 'templates.moveUp')}
                      onClick={() => moveLine(index, -1)}
                    >
                      <ChevronUpIcon size={11} />
                    </button>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      disabled={index === config.templates.length - 1}
                      title={t(locale, 'templates.moveDown')}
                      aria-label={t(locale, 'templates.moveDown')}
                      onClick={() => moveLine(index, 1)}
                    >
                      <ChevronDownIcon size={11} />
                    </button>
                    {!line.isSystem && (
                      <button
                        type="button"
                        className="sf-icon-btn"
                        title={t(locale, 'templates.removeLine')}
                        aria-label={t(locale, 'templates.removeLine')}
                        onClick={() => handleRemoveLine(line.id)}
                      >
                        <TrashIcon size={11} />
                      </button>
                    )}
                    <Switch
                      checked={line.enabled}
                      ariaLabel={line.name}
                      onCheckedChange={(checked) =>
                        updateLine(line.id, (prev) => ({ ...prev, enabled: checked }))
                      }
                    />
                  </div>
                </div>

                {line.enabled && (
                  <>
                    <input
                      type="text"
                      className="sf-input sf-input-mono"
                      aria-label={`${line.name} ${t(locale, 'templates.lineLabel')}`}
                      value={line.template}
                      onChange={(e) => {
                        const val = e.target.value
                        updateLine(line.id, (prev) => ({ ...prev, template: val }))
                      }}
                    />

                    <div className="sf-token-bar" aria-label={t(locale, 'templates.insertToken')}>
                      {QUICK_TOKENS.map((token) => (
                        <button
                          key={token}
                          type="button"
                          className="sf-token-chip"
                          onClick={() =>
                            updateLine(line.id, (prev) => ({
                              ...prev,
                              template: prev.template ? `${prev.template} ${token}` : token,
                            }))
                          }
                        >
                          {token}
                        </button>
                      ))}
                    </div>

                    <SliderControl
                      label={t(locale, 'templates.sizePercent')}
                      value={line.font.sizePercent}
                      min={1}
                      max={6}
                      step={0.05}
                      unit="%"
                      onInteractionStart={snapshot}
                      onChange={(val) =>
                        updateLine(
                          line.id,
                          (prev) => ({
                            ...prev,
                            font: { ...prev.font, sizePercent: val },
                          }),
                          false,
                        )
                      }
                    />

                    <div className="sf-row">
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        <button
                          type="button"
                          className={`sf-btn sf-btn-outline${line.font.bold ? ' is-active' : ''}`}
                          onClick={() =>
                            updateLine(line.id, (prev) => ({
                              ...prev,
                              font: { ...prev.font, bold: !prev.font.bold },
                            }))
                          }
                        >
                          B
                        </button>
                        <button
                          type="button"
                          className={`sf-btn sf-btn-outline${line.font.italic ? ' is-active' : ''}`}
                          style={{ fontStyle: 'italic' }}
                          onClick={() =>
                            updateLine(line.id, (prev) => ({
                              ...prev,
                              font: { ...prev.font, italic: !prev.font.italic },
                            }))
                          }
                        >
                          I
                        </button>
                        <select
                          className="sf-select"
                          style={{ width: '82px', height: '26px', fontSize: '11px' }}
                          aria-label={t(locale, 'templates.caseLabel')}
                          value={line.font.caseTransform}
                          onChange={(e) => {
                            const nextCase = e.target.value as CaseTransform
                            updateLine(line.id, (prev) => ({
                              ...prev,
                              font: { ...prev.font, caseTransform: nextCase },
                            }))
                          }}
                        >
                          <option value="default">{t(locale, 'templates.caseDefault')}</option>
                          <option value="uppercase">{t(locale, 'templates.caseUpper')}</option>
                          <option value="lowercase">{t(locale, 'templates.caseLower')}</option>
                        </select>
                      </div>

                      <input
                        type="color"
                        className="sf-color-picker"
                        aria-label={`${line.name} ${t(locale, 'templates.color')}`}
                        value={
                          /^#[0-9a-f]{6}$/i.test(line.font.color) ? line.font.color : '#ffffff'
                        }
                        onChange={(e) => {
                          const color = e.target.value
                          updateLine(line.id, (prev) => ({
                            ...prev,
                            font: { ...prev.font, color },
                          }))
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            ))}

            <button type="button" className="sf-btn sf-btn-outline" onClick={handleAddLine}>
              <PlusIcon size={12} />
              <span>{t(locale, 'templates.addLine')}</span>
            </button>
          </div>
        )}

        <div className="sf-notice-banner">{t(locale, 'templates.m3Note')}</div>
      </CollapsibleSection>
    </div>
  )
}
