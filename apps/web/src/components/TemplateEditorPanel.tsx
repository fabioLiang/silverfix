import { useId, useMemo, useRef, useState } from 'react'
import {
  BUILTIN_EXIF_FIELDS,
  type CaseTransform,
  type FieldOverride,
  type SplitBarOptions,
  type TextTemplateLine,
  type VerticalAlign,
} from '@silverfix/core'
import { t } from '../i18n'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import { ChevronDownIcon, ChevronUpIcon, FontIcon, PlusIcon, TrashIcon } from './Icons'
import { CollapsibleSection } from './ui/CollapsibleSection'
import { SliderControl } from './ui/SliderControl'
import { Switch } from './ui/Switch'

type SplitTemplateFieldKey =
  | 'leftPrimaryTemplate'
  | 'leftSecondaryTemplate'
  | 'rightPrimaryTemplate'
  | 'rightSecondaryTemplate'

const BUILTIN_FONT_OPTIONS = [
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

const BUILTIN_CJK_FONT_OPTIONS = [
  {
    key: 'cjk-sans',
    labelKey: 'templates.cjkFontSans' as const,
    value: "'PingFang SC', 'Noto Sans CJK SC', 'Microsoft YaHei', sans-serif",
  },
  {
    key: 'cjk-serif',
    labelKey: 'templates.cjkFontSerif' as const,
    value: "'Songti SC', 'Noto Serif CJK SC', Georgia, serif",
  },
  {
    key: 'cjk-kai',
    labelKey: 'templates.cjkFontKai' as const,
    value: "'Kaiti SC', 'LXGW WenKai', cursive, serif",
  },
]

const SPLIT_SLOTS: ReadonlyArray<{
  fieldKey: SplitTemplateFieldKey
  labelKey:
    | 'frame.splitLeftPrimary'
    | 'frame.splitLeftSecondary'
    | 'frame.splitRightPrimary'
    | 'frame.splitRightSecondary'
}> = [
  { fieldKey: 'leftPrimaryTemplate', labelKey: 'frame.splitLeftPrimary' },
  { fieldKey: 'leftSecondaryTemplate', labelKey: 'frame.splitLeftSecondary' },
  { fieldKey: 'rightPrimaryTemplate', labelKey: 'frame.splitRightPrimary' },
  { fieldKey: 'rightSecondaryTemplate', labelKey: 'frame.splitRightSecondary' },
]

function insertTokenAtCaret(
  currentValue: string,
  token: string,
  inputEl: HTMLInputElement | null,
): string {
  if (inputEl && typeof inputEl.selectionStart === 'number' && typeof inputEl.selectionEnd === 'number') {
    const start = inputEl.selectionStart
    const end = inputEl.selectionEnd
    const before = currentValue.slice(0, start)
    const after = currentValue.slice(end)
    const needLeadSpace = before.length > 0 && !/\s$/.test(before)
    const needTrailSpace = after.length > 0 && !/^\s/.test(after)
    return `${before}${needLeadSpace ? ' ' : ''}${token}${needTrailSpace ? ' ' : ''}${after}`
  }
  return currentValue ? `${currentValue} ${token}` : token
}

function resolveFontOptionValue(
  fontFamily: string,
  customFonts: ReadonlyArray<{ family: string }>,
): string {
  const customMatch = customFonts.find(
    (f) => fontFamily === f.family || fontFamily.includes(`"${f.family}"`) || fontFamily.includes(`'${f.family}'`),
  )
  if (customMatch) {
    return `"${customMatch.family}", sans-serif`
  }
  const builtin = BUILTIN_FONT_OPTIONS.find((opt) => fontFamily.includes(opt.value.split(',')[0]))
  return builtin?.value ?? BUILTIN_FONT_OPTIONS[0].value
}

function resolveCjkFontOptionValue(
  cjkFontFamily: string | undefined,
  customFonts: ReadonlyArray<{ family: string }>,
): string {
  if (!cjkFontFamily || !cjkFontFamily.trim()) {
    return ''
  }
  const customMatch = customFonts.find(
    (f) =>
      cjkFontFamily === f.family ||
      cjkFontFamily.includes(`"${f.family}"`) ||
      cjkFontFamily.includes(`'${f.family}'`),
  )
  if (customMatch) {
    return `"${customMatch.family}", sans-serif`
  }
  const builtin = BUILTIN_CJK_FONT_OPTIONS.find(
    (opt) => cjkFontFamily === opt.value || cjkFontFamily.includes(opt.value.split(',')[0]),
  )
  return builtin?.value ?? ''
}

export function TemplateEditorPanel() {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore(selectActiveConfig)
  const customFonts = useStudioStore((s) => s.customFonts)

  const idPrefix = useId()
  const resetHint = t(locale, 'slider.resetHint')
  const snapshot = () => studioStore.pushHistorySnapshot()

  const [activeSplitField, setActiveSplitField] =
    useState<SplitTemplateFieldKey>('rightPrimaryTemplate')
  const [expandedOverrideKey, setExpandedOverrideKey] = useState<string | null>(null)
  const [customKeyDraft, setCustomKeyDraft] = useState('')
  const [customLabelDraft, setCustomLabelDraft] = useState('')
  const [customValueDraft, setCustomValueDraft] = useState('')

  const lineInputRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const splitInputRefs = useRef<Record<SplitTemplateFieldKey, HTMLInputElement | null>>({
    leftPrimaryTemplate: null,
    leftSecondaryTemplate: null,
    rightPrimaryTemplate: null,
    rightSecondaryTemplate: null,
  })

  const tokenList = useMemo(() => {
    const list: Array<{ key: string; label: string; isCustom: boolean }> = BUILTIN_EXIF_FIELDS.map(
      (f) => ({
        key: f.key,
        label: locale === 'zh-CN' ? f.labelZh : f.labelEn,
        isCustom: false,
      }),
    )
    const seen = new Set(list.map((item) => item.key))
    for (const cf of config.customFields) {
      if (cf.key && !seen.has(cf.key)) {
        seen.add(cf.key)
        list.push({
          key: cf.key,
          label: cf.label || cf.key,
          isCustom: true,
        })
      }
    }
    return list
  }, [locale, config.customFields])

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
        cjkFontFamily: config.defaultCjkFont,
        sizePercent: 2.0,
        bold: false,
        italic: false,
        color: 'auto',
        caseTransform: 'default',
      },
    }
    studioStore.setConfig((prev) => ({
      ...prev,
      templates: [...prev.templates, newLine],
    }))
  }

  const handleRemoveLine = (lineId: string) => {
    if (config.templates.length <= 1) {
      return
    }
    studioStore.setConfig((prev) => ({
      ...prev,
      templates: prev.templates.filter((line) => line.id !== lineId),
    }))
  }

  const handleSplitTokenClick = (tokenKey: string) => {
    const token = `{${tokenKey}}`
    const inputEl = splitInputRefs.current[activeSplitField]
    studioStore.setConfig((prev) => {
      const current = prev.splitBar[activeSplitField]
      const nextValue = insertTokenAtCaret(current, token, inputEl)
      return {
        ...prev,
        splitBar: {
          ...prev.splitBar,
          [activeSplitField]: nextValue,
        } satisfies SplitBarOptions,
      }
    })
    inputEl?.focus()
  }

  const updateFieldOverride = (
    key: string,
    defaultLabel: string,
    updater: (current: FieldOverride) => FieldOverride,
  ) => {
    studioStore.setConfig((prev) => {
      const existing: FieldOverride = prev.fieldOverrides[key] ?? {
        key,
        label: defaultLabel,
        visible: true,
        enabled: false,
        forceOverride: false,
        type: 'text',
        value: '',
      }
      return {
        ...prev,
        fieldOverrides: {
          ...prev.fieldOverrides,
          [key]: updater(existing),
        },
      }
    })
  }

  const handleAddCustomField = () => {
    const cleanKey = customKeyDraft.trim()
    if (!/^[\u4E00-\u9FA5a-zA-Z0-9_]+$/.test(cleanKey)) {
      studioStore.pushToast('error', t(locale, 'templates.customFieldInvalid'))
      return
    }
    const existsInBuiltin = BUILTIN_EXIF_FIELDS.some((f) => f.key === cleanKey)
    const existsInCustom = config.customFields.some((f) => f.key === cleanKey)
    if (existsInBuiltin || existsInCustom) {
      studioStore.pushToast('error', t(locale, 'templates.customFieldDuplicate', { key: cleanKey }))
      return
    }

    const newField: FieldOverride = {
      key: cleanKey,
      label: customLabelDraft.trim() || cleanKey,
      visible: true,
      enabled: true,
      forceOverride: true,
      type: 'text',
      value: customValueDraft.trim(),
    }

    studioStore.setConfig((prev) => ({
      ...prev,
      customFields: [...prev.customFields, newField],
    }))
    setCustomKeyDraft('')
    setCustomLabelDraft('')
    setCustomValueDraft('')
  }

  const renderFontOptions = (includeInherit = false) => (
    <>
      {includeInherit && <option value="__inherit__">{t(locale, 'templates.inheritFont')}</option>}
      {BUILTIN_FONT_OPTIONS.map((opt) => (
        <option key={opt.key} value={opt.value}>
          {t(locale, opt.labelKey)}
        </option>
      ))}
      {customFonts.map((font) => (
        <option key={font.id} value={`"${font.family}", sans-serif`}>
          {font.family}
        </option>
      ))}
    </>
  )

  const renderCjkFontOptions = (includeInherit = false) => (
    <>
      {includeInherit ? (
        <option value="__inherit__">{t(locale, 'templates.inheritCjkFont')}</option>
      ) : (
        <option value="">{t(locale, 'templates.cjkFontAuto')}</option>
      )}
      {BUILTIN_CJK_FONT_OPTIONS.map((opt) => (
        <option key={opt.key} value={opt.value}>
          {t(locale, opt.labelKey)}
        </option>
      ))}
      {customFonts.map((font) => (
        <option key={font.id} value={`"${font.family}", sans-serif`}>
          {font.family}
        </option>
      ))}
    </>
  )

  return (
    <div>
      <CollapsibleSection title={t(locale, 'templates.heading')} defaultOpen>
        <div className="sf-field-col">
          <div className="sf-row">
            <span className="sf-label">{t(locale, 'templates.defaultFont')}</span>
            <button
              type="button"
              className="sf-link-btn"
              onClick={() => studioStore.setActiveModal('fonts')}
              data-testid="template-manage-fonts-btn"
            >
              <FontIcon size={11} />
              <span>{t(locale, 'templates.manageFonts')}</span>
            </button>
          </div>

          <div className="sf-font-pair-grid">
            <div className="sf-field-col">
              <label htmlFor={`${idPrefix}-default-font`} className="sf-label-muted">
                {t(locale, 'templates.defaultLatinFont')}
              </label>
              <select
                id={`${idPrefix}-default-font`}
                className="sf-select"
                data-testid="default-latin-font-select"
                value={resolveFontOptionValue(config.defaultFont, customFonts)}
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
                {renderFontOptions(false)}
              </select>
            </div>

            <div className="sf-field-col">
              <label htmlFor={`${idPrefix}-default-cjk-font`} className="sf-label-muted">
                {t(locale, 'templates.defaultCjkFont')}
              </label>
              <select
                id={`${idPrefix}-default-cjk-font`}
                className="sf-select"
                data-testid="default-cjk-font-select"
                value={resolveCjkFontOptionValue(config.defaultCjkFont, customFonts)}
                onChange={(e) => {
                  const nextCjk = e.target.value || undefined
                  studioStore.setConfig((prev) => ({
                    ...prev,
                    defaultCjkFont: nextCjk,
                    templates: prev.templates.map((line) => ({
                      ...line,
                      font: {
                        ...line.font,
                        cjkFontFamily:
                          !line.font.cjkFontFamily || line.font.cjkFontFamily === prev.defaultCjkFont
                            ? nextCjk
                            : line.font.cjkFontFamily,
                      },
                    })),
                  }))
                }}
              >
                {renderCjkFontOptions(false)}
              </select>
            </div>
          </div>
        </div>

        {config.layoutMode === 'split-bar' ? (
          <div className="sf-template-list">
            <div className="sf-notice-banner">{t(locale, 'templates.splitBarModeNote')}</div>

            {SPLIT_SLOTS.map(({ fieldKey, labelKey }) => {
              const isActive = activeSplitField === fieldKey
              return (
                <div key={fieldKey} className="sf-split-slot-card" data-active={isActive}>
                  <label htmlFor={`${idPrefix}-${fieldKey}`} className="sf-label">
                    {t(locale, labelKey)}
                  </label>
                  <input
                    ref={(el) => {
                      splitInputRefs.current[fieldKey] = el
                    }}
                    id={`${idPrefix}-${fieldKey}`}
                    type="text"
                    className="sf-input sf-input-mono"
                    value={config.splitBar[fieldKey]}
                    onFocus={() => setActiveSplitField(fieldKey)}
                    onChange={(e) => {
                      const value = e.target.value
                      studioStore.setConfig((prev) => ({
                        ...prev,
                        splitBar: { ...prev.splitBar, [fieldKey]: value },
                      }))
                    }}
                  />
                </div>
              )
            })}

            <div className="sf-field-col">
              <span className="sf-label-muted">
                {t(locale, 'templates.splitActiveTarget', {
                  slot: t(
                    locale,
                    SPLIT_SLOTS.find((s) => s.fieldKey === activeSplitField)?.labelKey ??
                      'frame.splitRightPrimary',
                  ),
                })}
              </span>
              <div className="sf-token-bar" aria-label={t(locale, 'templates.insertToken')}>
                {tokenList.map((tok) => (
                  <button
                    key={tok.key}
                    type="button"
                    className="sf-token-chip"
                    title={tok.label}
                    onClick={() => handleSplitTokenClick(tok.key)}
                  >
                    {`{${tok.key}}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="sf-template-list">
            {config.templates.map((line, index) => {
              const canDelete = !line.isSystem || config.templates.length > 1
              const isAutoColor = !line.font.color || line.font.color.toLowerCase() === 'auto'
              const lineFontSelected = resolveFontOptionValue(
                line.font.fontFamily || config.defaultFont,
                customFonts,
              )
              const lineCjkSelected = resolveCjkFontOptionValue(
                line.font.cjkFontFamily,
                customFonts,
              )

              return (
                <div key={line.id} className="sf-template-card">
                  <div className="sf-template-card-head">
                    <span className="sf-template-name">{line.name}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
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
                      {canDelete && (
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
                        ref={(el) => {
                          lineInputRefs.current[line.id] = el
                        }}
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
                        {tokenList.map((tok) => (
                          <button
                            key={tok.key}
                            type="button"
                            className="sf-token-chip"
                            title={tok.label}
                            onClick={() => {
                              const inputEl = lineInputRefs.current[line.id] ?? null
                              updateLine(line.id, (prev) => ({
                                ...prev,
                                template: insertTokenAtCaret(
                                  prev.template,
                                  `{${tok.key}}`,
                                  inputEl,
                                ),
                              }))
                            }}
                          >
                            {`{${tok.key}}`}
                          </button>
                        ))}
                      </div>

                      <div className="sf-font-pair-grid">
                        <select
                          className="sf-select"
                          style={{ height: '26px', fontSize: '11.5px', minWidth: 0 }}
                          aria-label={`${line.name} ${t(locale, 'templates.lineFont')}`}
                          value={
                            line.font.fontFamily === config.defaultFont
                              ? '__inherit__'
                              : lineFontSelected
                          }
                          onChange={(e) => {
                            const nextFamily =
                              e.target.value === '__inherit__' ? config.defaultFont : e.target.value
                            updateLine(line.id, (prev) => ({
                              ...prev,
                              font: { ...prev.font, fontFamily: nextFamily },
                            }))
                          }}
                        >
                          {renderFontOptions(true)}
                        </select>

                        <select
                          className="sf-select"
                          style={{ height: '26px', fontSize: '11.5px', minWidth: 0 }}
                          aria-label={`${line.name} ${t(locale, 'templates.lineCjkFont')}`}
                          data-testid={`line-cjk-font-${line.id}`}
                          value={
                            !line.font.cjkFontFamily ||
                            line.font.cjkFontFamily === config.defaultCjkFont
                              ? '__inherit__'
                              : lineCjkSelected || '__inherit__'
                          }
                          onChange={(e) => {
                            const nextCjk =
                              e.target.value === '__inherit__'
                                ? config.defaultCjkFont
                                : e.target.value
                            updateLine(line.id, (prev) => ({
                              ...prev,
                              font: { ...prev.font, cjkFontFamily: nextCjk },
                            }))
                          }}
                        >
                          {renderCjkFontOptions(true)}
                        </select>
                      </div>

                      <SliderControl
                        label={t(locale, 'templates.sizePercent')}
                        value={line.font.sizePercent}
                        min={1}
                        max={6}
                        step={0.05}
                        unit="%"
                        defaultValue={index === 0 ? 2.5 : 2.0}
                        resetTitle={resetHint}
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

                      <div className="sf-row" style={{ flexWrap: 'wrap', gap: '4px' }}>
                        <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className={`sf-btn sf-btn-outline${line.font.bold ? ' is-active' : ''}`}
                            style={{ padding: '0 6px' }}
                            title={t(locale, 'templates.bold')}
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
                            style={{ fontStyle: 'italic', padding: '0 6px' }}
                            title={t(locale, 'templates.italic')}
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
                            style={{ width: '68px', height: '26px', fontSize: '11px', padding: '0 4px' }}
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

                          <button
                            type="button"
                            className="sf-btn sf-btn-outline"
                            style={{ padding: '0 6px', fontSize: '11px' }}
                            onClick={() =>
                              updateLine(line.id, (prev) => ({
                                ...prev,
                                verticalAlign: (prev.verticalAlign === 'center'
                                  ? 'baseline'
                                  : 'center') satisfies VerticalAlign,
                              }))
                            }
                          >
                            {line.verticalAlign === 'center'
                              ? t(locale, 'templates.alignCenter')
                              : t(locale, 'templates.alignBaseline')}
                          </button>
                        </div>

                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className={`sf-btn sf-btn-outline${isAutoColor ? ' is-active' : ''}`}
                            style={{ padding: '0 6px', fontSize: '11px' }}
                            onClick={() =>
                              updateLine(line.id, (prev) => ({
                                ...prev,
                                font: {
                                  ...prev.font,
                                  color: isAutoColor ? '#ffffff' : 'auto',
                                },
                              }))
                            }
                          >
                            {t(locale, 'templates.autoColor')}
                          </button>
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
                      </div>
                    </>
                  )}
                </div>
              )
            })}

            <button type="button" className="sf-btn sf-btn-outline" onClick={handleAddLine}>
              <PlusIcon size={12} />
              <span>{t(locale, 'templates.addLine')}</span>
            </button>
          </div>
        )}
      </CollapsibleSection>

      {/* Collapsible Field Overrides & Custom Fields */}
      <CollapsibleSection title={t(locale, 'templates.sectionOverrides')} defaultOpen={false}>
        <div className="sf-override-list">
          {BUILTIN_EXIF_FIELDS.map((fieldMeta) => {
            const label = locale === 'zh-CN' ? fieldMeta.labelZh : fieldMeta.labelEn
            const override = config.fieldOverrides[fieldMeta.key] ?? {
              key: fieldMeta.key,
              label,
              visible: true,
              enabled: false,
              forceOverride: false,
              type: 'text' as const,
              value: '',
            }
            const isExpanded = expandedOverrideKey === fieldMeta.key
            const hasFontOverride = Boolean(override.font?.enabled)

            return (
              <div key={fieldMeta.key} className="sf-override-card">
                <div className="sf-override-head">
                  <button
                    type="button"
                    className="sf-btn"
                    style={{ padding: 0, height: '20px', justifyContent: 'flex-start', minWidth: 0 }}
                    onClick={() =>
                      setExpandedOverrideKey((cur) => (cur === fieldMeta.key ? null : fieldMeta.key))
                    }
                  >
                    <span style={{ fontWeight: 500, color: 'var(--sf-text-primary)' }}>{label}</span>
                    <span className="sf-override-key">{`{${fieldMeta.key}}`}</span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span className="sf-label-muted">{t(locale, 'templates.visible')}</span>
                    <Switch
                      checked={override.visible !== false}
                      ariaLabel={`${label} ${t(locale, 'templates.visible')}`}
                      onCheckedChange={(checked) =>
                        updateFieldOverride(fieldMeta.key, label, (cur) => ({
                          ...cur,
                          visible: checked,
                        }))
                      }
                    />
                  </div>
                </div>

                {isExpanded && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div className="sf-override-controls">
                      <input
                        type="text"
                        className="sf-input sf-input-mono"
                        placeholder={t(locale, 'templates.fallbackPlaceholder')}
                        value={override.value}
                        onChange={(e) => {
                          const nextVal = e.target.value
                          updateFieldOverride(fieldMeta.key, label, (cur) => ({
                            ...cur,
                            type: 'text',
                            value: nextVal,
                            enabled: nextVal.trim().length > 0 || cur.forceOverride,
                          }))
                        }}
                      />
                      <button
                        type="button"
                        className={`sf-btn sf-btn-outline${override.forceOverride ? ' is-active' : ''}`}
                        onClick={() =>
                          updateFieldOverride(fieldMeta.key, label, (cur) => {
                            const nextForce = !cur.forceOverride
                            return {
                              ...cur,
                              forceOverride: nextForce,
                              enabled: nextForce || cur.value.trim().length > 0,
                            }
                          })
                        }
                      >
                        {t(locale, 'templates.forceOverride')}
                      </button>
                    </div>

                    <div className="sf-row">
                      <span className="sf-label-muted">{t(locale, 'templates.fieldStyle')}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Switch
                          checked={hasFontOverride}
                          ariaLabel={`${label} ${t(locale, 'templates.fieldStyle')}`}
                          onCheckedChange={(checked) =>
                            updateFieldOverride(fieldMeta.key, label, (cur) => ({
                              ...cur,
                              font: {
                                bold: cur.font?.bold ?? false,
                                italic: cur.font?.italic ?? false,
                                color: cur.font?.color ?? '#ffffff',
                                ...cur.font,
                                enabled: checked,
                              },
                            }))
                          }
                        />
                        {hasFontOverride && (
                          <>
                            <button
                              type="button"
                              className={`sf-btn sf-btn-outline${override.font?.bold ? ' is-active' : ''}`}
                              style={{ padding: '0 6px' }}
                              onClick={() =>
                                updateFieldOverride(fieldMeta.key, label, (cur) => ({
                                  ...cur,
                                  font: {
                                    ...cur.font,
                                    enabled: true,
                                    bold: !cur.font?.bold,
                                  },
                                }))
                              }
                            >
                              B
                            </button>
                            <button
                              type="button"
                              className={`sf-btn sf-btn-outline${override.font?.italic ? ' is-active' : ''}`}
                              style={{ fontStyle: 'italic', padding: '0 6px' }}
                              onClick={() =>
                                updateFieldOverride(fieldMeta.key, label, (cur) => ({
                                  ...cur,
                                  font: {
                                    ...cur.font,
                                    enabled: true,
                                    italic: !cur.font?.italic,
                                  },
                                }))
                              }
                            >
                              I
                            </button>
                            <input
                              type="color"
                              className="sf-color-picker"
                              value={
                                override.font?.color && /^#[0-9a-f]{6}$/i.test(override.font.color)
                                  ? override.font.color
                                  : '#ffffff'
                              }
                              onChange={(e) => {
                                const nextColor = e.target.value
                                updateFieldOverride(fieldMeta.key, label, (cur) => ({
                                  ...cur,
                                  font: {
                                    ...cur.font,
                                    enabled: true,
                                    color: nextColor,
                                  },
                                }))
                              }}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Custom Fields Builder */}
        <div className="sf-field-col" style={{ marginTop: '4px' }}>
          <span className="sf-eyebrow">{t(locale, 'templates.customFieldsHeading')}</span>

          {config.customFields.length === 0 ? (
            <div className="sf-notice-banner">{t(locale, 'templates.customFieldEmpty')}</div>
          ) : (
            <div className="sf-override-list" data-testid="custom-fields-list">
              {config.customFields.map((cf) => (
                <div key={cf.key} className="sf-override-card">
                  <div className="sf-override-head">
                    <span style={{ fontSize: '12px', fontWeight: 500 }}>
                      {cf.label}{' '}
                      <span className="sf-override-key">{`{${cf.key}}`}</span>
                    </span>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      aria-label={`Remove ${cf.key}`}
                      onClick={() =>
                        studioStore.setConfig((prev) => ({
                          ...prev,
                          customFields: prev.customFields.filter((item) => item.key !== cf.key),
                        }))
                      }
                    >
                      <TrashIcon size={11} />
                    </button>
                  </div>
                  <input
                    type="text"
                    className="sf-input sf-input-mono"
                    value={cf.value}
                    onChange={(e) => {
                      const nextVal = e.target.value
                      studioStore.setConfig((prev) => ({
                        ...prev,
                        customFields: prev.customFields.map((item) =>
                          item.key === cf.key ? { ...item, value: nextVal } : item,
                        ),
                      }))
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          <div className="sf-custom-field-form">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              <input
                type="text"
                className="sf-input sf-input-mono"
                placeholder={t(locale, 'templates.customKeyPlaceholder')}
                value={customKeyDraft}
                onChange={(e) => setCustomKeyDraft(e.target.value)}
                data-testid="custom-field-key-input"
              />
              <input
                type="text"
                className="sf-input"
                placeholder={t(locale, 'templates.customLabelPlaceholder')}
                value={customLabelDraft}
                onChange={(e) => setCustomLabelDraft(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type="text"
                className="sf-input sf-input-mono"
                style={{ flex: 1 }}
                placeholder={t(locale, 'templates.customValuePlaceholder')}
                value={customValueDraft}
                onChange={(e) => setCustomValueDraft(e.target.value)}
                data-testid="custom-field-value-input"
              />
              <button
                type="button"
                className="sf-btn sf-btn-outline"
                onClick={handleAddCustomField}
                data-testid="add-custom-field-btn"
              >
                <PlusIcon size={11} />
                <span>{t(locale, 'templates.addCustomField')}</span>
              </button>
            </div>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  )
}
