import LZString from 'lz-string'
import type { BackgroundMode, FrameConfig, LayoutMode } from '../types'
import { createDefaultFrameConfig } from './builtin-presets'
import { validateV3ConfigFields } from './schema'

const SHARE_HASH_PREFIX = '#preset='
const SHARE_QUERY_PREFIX = 'preset='

const VALID_LAYOUT_MODES = new Set<LayoutMode>([
  'centered',
  'split-bar',
  'palette-bar',
  'color-walk',
  'film-frame',
  'liquid-glass',
  'corner-minimal',
  'freeform',
])

const VALID_BACKGROUND_MODES = new Set<BackgroundMode>(['blur', 'solid', 'palette-gradient'])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDataUrl(value: unknown): boolean {
  return typeof value === 'string' && /^data:/i.test(value.trim())
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!jsonEqual(a[i], b[i])) return false
    }
    return true
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a).filter((k) => a[k] !== undefined)
    const keysB = Object.keys(b).filter((k) => b[k] !== undefined)
    if (keysA.length !== keysB.length) return false
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, k) || b[k] === undefined) return false
      if (!jsonEqual(a[k], b[k])) return false
    }
    return true
  }
  return false
}

function compactTemplates(
  templates: FrameConfig['templates'],
  defaultTemplates: FrameConfig['templates'],
): Array<Record<string, unknown>> {
  const defaultMap = new Map(defaultTemplates.map((tpl) => [tpl.id, tpl]))
  return templates.map((tpl) => {
    const base = defaultMap.get(tpl.id)
    if (!base) {
      return {
        ...tpl,
        font: { ...tpl.font },
      }
    }
    // If a non-undefined default property was cleared, keep the full object to preserve fidelity
    if (tpl.isSystem === undefined && base.isSystem !== undefined) {
      return {
        ...tpl,
        font: { ...tpl.font },
      }
    }
    const patch: Record<string, unknown> = { id: tpl.id }
    if (tpl.name !== base.name) patch.name = tpl.name
    if (tpl.template !== base.template) patch.template = tpl.template
    if (tpl.enabled !== base.enabled) patch.enabled = tpl.enabled
    if (tpl.isSystem !== base.isSystem) patch.isSystem = tpl.isSystem
    if (tpl.verticalAlign !== base.verticalAlign) patch.verticalAlign = tpl.verticalAlign

    const fontPatch: Record<string, unknown> = {}
    if (tpl.font.fontFamily !== base.font.fontFamily) fontPatch.fontFamily = tpl.font.fontFamily
    if (tpl.font.cjkFontFamily !== base.font.cjkFontFamily) {
      if (tpl.font.cjkFontFamily === undefined && base.font.cjkFontFamily !== undefined) {
        return {
          ...tpl,
          font: { ...tpl.font },
        }
      }
      fontPatch.cjkFontFamily = tpl.font.cjkFontFamily
    }
    if (tpl.font.sizePercent !== base.font.sizePercent) fontPatch.sizePercent = tpl.font.sizePercent
    if (tpl.font.bold !== base.font.bold) fontPatch.bold = tpl.font.bold
    if (tpl.font.italic !== base.font.italic) fontPatch.italic = tpl.font.italic
    if (tpl.font.color !== base.font.color) fontPatch.color = tpl.font.color
    if (tpl.font.caseTransform !== base.font.caseTransform) {
      fontPatch.caseTransform = tpl.font.caseTransform
    }
    if (Object.keys(fontPatch).length > 0) {
      patch.font = fontPatch
    }
    return patch
  })
}

function hydrateTemplates(
  rawTemplates: unknown[],
  defaultTemplates: FrameConfig['templates'],
): FrameConfig['templates'] | null {
  const defaultMap = new Map(defaultTemplates.map((tpl) => [tpl.id, tpl]))
  const result: FrameConfig['templates'] = []

  for (const item of rawTemplates) {
    if (!isPlainObject(item)) {
      return null
    }
    const base = typeof item.id === 'string' ? defaultMap.get(item.id) : undefined
    if (!base) {
      result.push(item as unknown as FrameConfig['templates'][number])
      continue
    }
    const rawFont = item.font
    if (rawFont !== undefined && !isPlainObject(rawFont)) {
      return null
    }
    result.push({
      ...base,
      ...item,
      font: {
        ...base.font,
        ...(rawFont ? (rawFont as Partial<FrameConfig['templates'][number]['font']>) : {}),
      },
    } as FrameConfig['templates'][number])
  }

  return result
}

export interface EncodedPresetShare {
  hash: string
  token: string
  omittedCustomData: boolean
}

export interface DecodedPresetShare {
  configPatch: Partial<FrameConfig>
  name?: string
}

/**
 * Compresses a FrameConfig diff (against createDefaultFrameConfig) into a compact URL hash token
 * (`#preset=...`) using `lz-string` so shared links fit comfortably in scannable QR codes.
 * Drops large inline/binary payloads (`customCubeText`, `data:` URLs on custom logos/seals)
 * and sets `omittedCustomData: true` when any custom data was stripped.
 */
export function encodePresetShareHash(
  config: FrameConfig,
  name?: string,
): EncodedPresetShare {
  let omittedCustomData = false
  const defaults = createDefaultFrameConfig()

  const compact: Record<string, unknown> = {
    layoutMode: config.layoutMode,
  }

  // Scalar fields — omit when identical to default
  if (config.backgroundMode !== defaults.backgroundMode) compact.backgroundMode = config.backgroundMode
  if (config.solidColor !== defaults.solidColor) compact.solidColor = config.solidColor
  if (config.bgBlur !== defaults.bgBlur) compact.bgBlur = config.bgBlur
  if (config.mainImageWidthRate !== defaults.mainImageWidthRate) {
    compact.mainImageWidthRate = config.mainImageWidthRate
  }
  if (config.minTopBottomMargin !== defaults.minTopBottomMargin) {
    compact.minTopBottomMargin = config.minTopBottomMargin
  }
  if (config.textMargin !== defaults.textMargin) compact.textMargin = config.textMargin
  if (config.radiusEnabled !== defaults.radiusEnabled) compact.radiusEnabled = config.radiusEnabled
  if (config.radius !== defaults.radius) compact.radius = config.radius
  if (config.shadowEnabled !== defaults.shadowEnabled) compact.shadowEnabled = config.shadowEnabled
  if (config.shadow !== defaults.shadow) compact.shadow = config.shadow
  if (config.aspectRatioEnabled !== defaults.aspectRatioEnabled) {
    compact.aspectRatioEnabled = config.aspectRatioEnabled
  }
  if (
    config.aspectRatio.w !== defaults.aspectRatio.w ||
    config.aspectRatio.h !== defaults.aspectRatio.h
  ) {
    compact.aspectRatio = { w: config.aspectRatio.w, h: config.aspectRatio.h }
  }
  if (config.landscapeOutput !== defaults.landscapeOutput) {
    compact.landscapeOutput = config.landscapeOutput
  }
  if (config.defaultFont !== defaults.defaultFont) compact.defaultFont = config.defaultFont
  if (config.defaultCjkFont !== undefined && config.defaultCjkFont !== defaults.defaultCjkFont) {
    compact.defaultCjkFont = config.defaultCjkFont
  }
  if (config.grainAmount !== undefined && config.grainAmount !== defaults.grainAmount) {
    compact.grainAmount = config.grainAmount
  }
  if (
    config.highQualityResize !== undefined &&
    config.highQualityResize !== defaults.highQualityResize
  ) {
    compact.highQualityResize = config.highQualityResize
  }

  // Templates — only used by `centered` layout; omit when unchanged or inactive
  if (config.layoutMode === 'centered' && !jsonEqual(config.templates, defaults.templates)) {
    compact.templates = compactTemplates(config.templates, defaults.templates)
  }

  // Layout sub-objects — include only the one active for config.layoutMode (and differing from default)
  if (config.layoutMode === 'split-bar' && !jsonEqual(config.splitBar, defaults.splitBar)) {
    compact.splitBar = { ...config.splitBar }
  }
  if (config.layoutMode === 'palette-bar' && config.paletteBar !== undefined) {
    compact.paletteBar = { ...config.paletteBar }
  }
  if (config.layoutMode === 'color-walk' && config.colorWalk !== undefined) {
    compact.colorWalk = { ...config.colorWalk }
  }
  if (config.layoutMode === 'film-frame' && config.filmFrame !== undefined) {
    compact.filmFrame = { ...config.filmFrame }
  }
  if (config.layoutMode === 'liquid-glass' && config.liquidGlass !== undefined) {
    compact.liquidGlass = { ...config.liquidGlass }
  }
  if (config.layoutMode === 'corner-minimal' && config.cornerMinimal !== undefined) {
    compact.cornerMinimal = { ...config.cornerMinimal }
  }

  // Strip data: URLs from fieldOverrides and omit entries identical to defaults
  if (config.fieldOverrides) {
    const cleanOverrides: FrameConfig['fieldOverrides'] = {}
    let hasChangedOverride = false
    for (const [key, override] of Object.entries(config.fieldOverrides)) {
      const copy = { ...override }
      if (isDataUrl(copy.darkImageUrl)) {
        delete copy.darkImageUrl
        omittedCustomData = true
      }
      if (isDataUrl(copy.lightImageUrl)) {
        delete copy.lightImageUrl
        omittedCustomData = true
      }
      if (copy.type === 'image' && isDataUrl(copy.value)) {
        copy.value = ''
        omittedCustomData = true
      }
      const defaultOverride = defaults.fieldOverrides[key]
      if (!defaultOverride || !jsonEqual(copy, defaultOverride)) {
        cleanOverrides[key] = copy
        hasChangedOverride = true
      }
    }
    if (hasChangedOverride) {
      compact.fieldOverrides = cleanOverrides
    }
  }

  if (Array.isArray(config.customFields) && config.customFields.length > 0) {
    compact.customFields = config.customFields.map((field) => {
      const copy = { ...field }
      if (isDataUrl(copy.darkImageUrl)) {
        delete copy.darkImageUrl
        omittedCustomData = true
      }
      if (isDataUrl(copy.lightImageUrl)) {
        delete copy.lightImageUrl
        omittedCustomData = true
      }
      if (copy.type === 'image' && isDataUrl(copy.value)) {
        copy.value = ''
        omittedCustomData = true
      }
      return copy
    })
  }

  if (config.layoutMode === 'freeform' && config.freeform !== undefined) {
    compact.freeform = {
      backgroundPaddingPercent: config.freeform.backgroundPaddingPercent,
      layers: config.freeform.layers.map((layer) => {
        const copy = {
          ...layer,
          ...(layer.font ? { font: { ...layer.font } } : {}),
        }
        if (isDataUrl(copy.sealImageUrl)) {
          delete copy.sealImageUrl
          omittedCustomData = true
        }
        return copy
      }),
    }
  }

  if (config.lut?.enabled) {
    const lutCopy = { ...config.lut }
    if (lutCopy.customCubeText && lutCopy.customCubeText.length > 0) {
      delete lutCopy.customCubeText
      omittedCustomData = true
    }
    compact.lut = lutCopy
  }

  if (config.seal?.enabled) {
    const sealCopy = { ...config.seal }
    if (isDataUrl(sealCopy.imageUrl)) {
      delete sealCopy.imageUrl
      omittedCustomData = true
    }
    compact.seal = sealCopy
  }

  const payload: { v: 3; n?: string; c: Record<string, unknown> } = {
    v: 3,
    c: compact,
  }
  const trimmedName = typeof name === 'string' ? name.trim() : ''
  if (trimmedName) {
    payload.n = trimmedName
  }

  const token = LZString.compressToEncodedURIComponent(JSON.stringify(payload))
  return {
    hash: `${SHARE_HASH_PREFIX}${token}`,
    token,
    omittedCustomData,
  }
}

/**
 * Decodes and validates a shared preset URL hash (`#preset=...`, `preset=...`, or raw token).
 * Never throws: returns `null` cleanly on malformed, truncated, or out-of-bounds payloads.
 */
export function decodePresetShareHash(hashOrToken: string): DecodedPresetShare | null {
  try {
    if (typeof hashOrToken !== 'string') {
      return null
    }
    let token = hashOrToken.trim()
    if (!token) {
      return null
    }
    if (token.startsWith(SHARE_HASH_PREFIX)) {
      token = token.slice(SHARE_HASH_PREFIX.length)
    } else if (token.startsWith('#')) {
      token = token.slice(1)
      if (token.startsWith(SHARE_QUERY_PREFIX)) {
        token = token.slice(SHARE_QUERY_PREFIX.length)
      }
    } else if (token.startsWith(SHARE_QUERY_PREFIX)) {
      token = token.slice(SHARE_QUERY_PREFIX.length)
    }
    if (!token) {
      return null
    }

    const decompressed = LZString.decompressFromEncodedURIComponent(token)
    if (!decompressed || !decompressed.trim()) {
      return null
    }

    const parsed: unknown = JSON.parse(decompressed)
    if (!isPlainObject(parsed)) {
      return null
    }
    if (parsed.v !== 3 && parsed.v !== 2 && parsed.v !== 1) {
      return null
    }
    if (!isPlainObject(parsed.c)) {
      return null
    }

    const cfg = parsed.c

    // Validate core bounded fields when present
    if (
      cfg.layoutMode !== undefined &&
      (typeof cfg.layoutMode !== 'string' || !VALID_LAYOUT_MODES.has(cfg.layoutMode as LayoutMode))
    ) {
      return null
    }
    if (
      cfg.backgroundMode !== undefined &&
      (typeof cfg.backgroundMode !== 'string' ||
        !VALID_BACKGROUND_MODES.has(cfg.backgroundMode as BackgroundMode))
    ) {
      return null
    }
    if (cfg.solidColor !== undefined && typeof cfg.solidColor !== 'string') return null
    if (cfg.mainImageWidthRate !== undefined && !isFiniteInRange(cfg.mainImageWidthRate, 50, 100)) return null
    if (cfg.bgBlur !== undefined && !isFiniteInRange(cfg.bgBlur, 0, 100)) return null
    if (cfg.radius !== undefined && !isFiniteInRange(cfg.radius, 0, 100)) return null
    if (cfg.shadow !== undefined && !isFiniteInRange(cfg.shadow, 0, 100)) return null
    if (cfg.minTopBottomMargin !== undefined && !isFiniteInRange(cfg.minTopBottomMargin, 0, 50)) return null
    if (cfg.textMargin !== undefined && !isFiniteInRange(cfg.textMargin, 0, 30)) return null
    if (cfg.grainAmount !== undefined && !isFiniteInRange(cfg.grainAmount, 0, 100)) return null
    if (cfg.radiusEnabled !== undefined && typeof cfg.radiusEnabled !== 'boolean') return null
    if (cfg.shadowEnabled !== undefined && typeof cfg.shadowEnabled !== 'boolean') return null
    if (cfg.aspectRatioEnabled !== undefined && typeof cfg.aspectRatioEnabled !== 'boolean') return null
    if (cfg.landscapeOutput !== undefined && typeof cfg.landscapeOutput !== 'boolean') return null
    if (cfg.highQualityResize !== undefined && typeof cfg.highQualityResize !== 'boolean') return null
    if (cfg.defaultFont !== undefined && typeof cfg.defaultFont !== 'string') return null
    if (cfg.defaultCjkFont !== undefined && typeof cfg.defaultCjkFont !== 'string') return null

    if (cfg.aspectRatio !== undefined) {
      if (
        !isPlainObject(cfg.aspectRatio) ||
        !isFiniteInRange(cfg.aspectRatio.w, 0.01, 1000) ||
        !isFiniteInRange(cfg.aspectRatio.h, 0.01, 1000)
      ) {
        return null
      }
    }

    if (cfg.templates !== undefined) {
      if (!Array.isArray(cfg.templates)) {
        return null
      }
      const hydrated = hydrateTemplates(cfg.templates, createDefaultFrameConfig().templates)
      if (!hydrated) {
        return null
      }
      cfg.templates = hydrated
    }
    if (cfg.fieldOverrides !== undefined && !isPlainObject(cfg.fieldOverrides)) {
      return null
    }
    if (cfg.customFields !== undefined && !Array.isArray(cfg.customFields)) {
      return null
    }
    if (cfg.splitBar !== undefined && !isPlainObject(cfg.splitBar)) {
      return null
    }
    if (cfg.paletteBar !== undefined && !isPlainObject(cfg.paletteBar)) return null
    if (cfg.colorWalk !== undefined && !isPlainObject(cfg.colorWalk)) return null
    if (cfg.filmFrame !== undefined && !isPlainObject(cfg.filmFrame)) return null
    if (cfg.liquidGlass !== undefined && !isPlainObject(cfg.liquidGlass)) return null
    if (cfg.cornerMinimal !== undefined && !isPlainObject(cfg.cornerMinimal)) return null

    // Reuse schema.ts v3 validator for freeform, lut, and seal bounds
    if (validateV3ConfigFields(cfg) !== null) {
      return null
    }

    const result: DecodedPresetShare = {
      configPatch: cfg as Partial<FrameConfig>,
    }
    if (typeof parsed.n === 'string' && parsed.n.trim()) {
      result.name = parsed.n.trim()
    }
    return result
  } catch {
    return null
  }
}
