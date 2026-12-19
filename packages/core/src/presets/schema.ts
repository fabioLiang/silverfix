import type { BackgroundMode, LayoutMode, PresetCategory, SchemaVersion, WatermarkPreset } from '../types'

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

const VALID_FREEFORM_KINDS = new Set(['text', 'brand-logo', 'palette-strip', 'seal'])
const VALID_SEAL_STYLES = new Set(['zhuwen', 'baiwen'])
const VALID_SEAL_POSITIONS = new Set(['bottom-right', 'bottom-left', 'top-right', 'top-left'])

const VALID_BACKGROUND_MODES = new Set<BackgroundMode>(['blur', 'solid', 'palette-gradient'])

const VALID_PRESET_CATEGORIES = new Set<PresetCategory>([
  'classic',
  'palette',
  'editorial',
  'glass',
  'minimal',
])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

/**
 * Validates optional v3 config extensions (`freeform`, `lut`, `seal`).
 * Returns an error message string on invalid input, or null when valid.
 */
export function validateV3ConfigFields(cfg: Record<string, unknown>): string | null {
  if (cfg.freeform !== undefined) {
    if (!isPlainObject(cfg.freeform)) {
      return 'config.freeform must be an object when provided.'
    }
    const ff = cfg.freeform
    if (!isFiniteInRange(ff.backgroundPaddingPercent, 0, 40)) {
      return 'config.freeform.backgroundPaddingPercent must be between 0 and 40.'
    }
    if (!Array.isArray(ff.layers)) {
      return 'config.freeform.layers must be an array.'
    }
    for (let i = 0; i < ff.layers.length; i++) {
      const layer = ff.layers[i]
      if (!isPlainObject(layer)) {
        return `config.freeform.layers[${i}] must be an object.`
      }
      if (!isNonEmptyString(layer.id)) {
        return `config.freeform.layers[${i}].id must be a non-empty string.`
      }
      if (typeof layer.kind !== 'string' || !VALID_FREEFORM_KINDS.has(layer.kind)) {
        return `config.freeform.layers[${i}].kind must be one of "text", "brand-logo", "palette-strip", or "seal".`
      }
      if (!isFiniteInRange(layer.xPercent, 0, 100) || !isFiniteInRange(layer.yPercent, 0, 100)) {
        return `config.freeform.layers[${i}] coordinates must be between 0 and 100.`
      }
      if (!isFiniteInRange(layer.scale, 0.2, 3.0)) {
        return `config.freeform.layers[${i}].scale must be between 0.2 and 3.0.`
      }
      if (!isFiniteInRange(layer.opacity, 0, 1)) {
        return `config.freeform.layers[${i}].opacity must be between 0 and 1.`
      }
      if (layer.rotationDeg !== undefined && !isFiniteInRange(layer.rotationDeg, -360, 360)) {
        return `config.freeform.layers[${i}].rotationDeg must be between -360 and 360.`
      }
      if (layer.template !== undefined && typeof layer.template !== 'string') {
        return `config.freeform.layers[${i}].template must be a string when provided.`
      }
      if (layer.sealText !== undefined && typeof layer.sealText !== 'string') {
        return `config.freeform.layers[${i}].sealText must be a string when provided.`
      }
      if (
        layer.sealStyle !== undefined &&
        (typeof layer.sealStyle !== 'string' || !VALID_SEAL_STYLES.has(layer.sealStyle))
      ) {
        return `config.freeform.layers[${i}].sealStyle must be "zhuwen" or "baiwen".`
      }
      if (layer.sealImageUrl !== undefined && typeof layer.sealImageUrl !== 'string') {
        return `config.freeform.layers[${i}].sealImageUrl must be a string when provided.`
      }
      if (layer.font !== undefined) {
        if (!isPlainObject(layer.font)) {
          return `config.freeform.layers[${i}].font must be an object when provided.`
        }
        const f = layer.font
        if (
          (f.fontFamily !== undefined && typeof f.fontFamily !== 'string') ||
          (f.cjkFontFamily !== undefined && typeof f.cjkFontFamily !== 'string') ||
          (f.sizePercent !== undefined && !isFiniteInRange(f.sizePercent, 0.1, 50)) ||
          (f.bold !== undefined && typeof f.bold !== 'boolean') ||
          (f.italic !== undefined && typeof f.italic !== 'boolean') ||
          (f.color !== undefined && typeof f.color !== 'string') ||
          (f.caseTransform !== undefined &&
            f.caseTransform !== 'default' &&
            f.caseTransform !== 'uppercase' &&
            f.caseTransform !== 'lowercase')
        ) {
          return `config.freeform.layers[${i}].font contains invalid font properties.`
        }
      }
    }
  }

  if (cfg.lut !== undefined) {
    if (!isPlainObject(cfg.lut)) {
      return 'config.lut must be an object when provided.'
    }
    const lut = cfg.lut
    if (typeof lut.enabled !== 'boolean') {
      return 'config.lut.enabled must be a boolean.'
    }
    if (lut.presetId !== null && typeof lut.presetId !== 'string') {
      return 'config.lut.presetId must be a string or null.'
    }
    if (lut.customName !== undefined && typeof lut.customName !== 'string') {
      return 'config.lut.customName must be a string when provided.'
    }
    if (lut.customCubeText !== undefined && typeof lut.customCubeText !== 'string') {
      return 'config.lut.customCubeText must be a string when provided.'
    }
    if (!isFiniteInRange(lut.intensity, 0, 100)) {
      return 'config.lut.intensity must be between 0 and 100.'
    }
  }

  if (cfg.seal !== undefined) {
    if (!isPlainObject(cfg.seal)) {
      return 'config.seal must be an object when provided.'
    }
    const seal = cfg.seal
    if (typeof seal.enabled !== 'boolean') {
      return 'config.seal.enabled must be a boolean.'
    }
    if (typeof seal.text !== 'string') {
      return 'config.seal.text must be a string.'
    }
    if (typeof seal.style !== 'string' || !VALID_SEAL_STYLES.has(seal.style)) {
      return 'config.seal.style must be "zhuwen" or "baiwen".'
    }
    if (typeof seal.position !== 'string' || !VALID_SEAL_POSITIONS.has(seal.position)) {
      return 'config.seal.position must be "bottom-right", "bottom-left", "top-right", or "top-left".'
    }
    if (!isFiniteInRange(seal.sizePercent, 1, 40)) {
      return 'config.seal.sizePercent must be between 1 and 40.'
    }
    if (!isFiniteInRange(seal.opacity, 0, 1)) {
      return 'config.seal.opacity must be between 0 and 1.'
    }
    if (seal.imageUrl !== undefined && typeof seal.imageUrl !== 'string') {
      return 'config.seal.imageUrl must be a string when provided.'
    }
  }

  return null
}

/**
 * Serializes a WatermarkPreset to formatted JSON, emitting schemaVersion 3 when v3 features
 * (freeform, lut, seal) are used, 2 for v2 layouts/features, or 1 for classic presets.
 */
export function serializePreset(preset: WatermarkPreset): string {
  const cfg = preset.config
  const hasCjkFont =
    isNonEmptyString(cfg.defaultCjkFont) ||
    cfg.templates.some((line) => isNonEmptyString(line.font.cjkFontFamily))
  const hasV3Feature =
    cfg.layoutMode === 'freeform' ||
    cfg.freeform !== undefined ||
    cfg.lut !== undefined ||
    cfg.seal !== undefined
  const hasV2Feature =
    hasCjkFont ||
    (cfg.layoutMode !== 'centered' && cfg.layoutMode !== 'split-bar') ||
    cfg.backgroundMode === 'palette-gradient' ||
    cfg.grainAmount !== undefined ||
    cfg.highQualityResize !== undefined ||
    cfg.paletteBar !== undefined ||
    cfg.colorWalk !== undefined ||
    cfg.filmFrame !== undefined ||
    cfg.liquidGlass !== undefined ||
    cfg.cornerMinimal !== undefined

  const schemaVersion: SchemaVersion =
    preset.schemaVersion === 3 || hasV3Feature
      ? 3
      : preset.schemaVersion === 2 || hasV2Feature
        ? 2
        : 1

  const normalized: WatermarkPreset = {
    ...preset,
    schemaVersion,
  }
  return JSON.stringify(normalized, null, 2)
}

/**
 * Validates raw JSON string against the SilverFix WatermarkPreset v1/v2 schema.
 */
export function validatePresetJson(
  raw: string,
): { ok: true; preset: WatermarkPreset } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Preset JSON must be a non-empty string.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Preset root must be a JSON object.' }
  }

  if (parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2 && parsed.schemaVersion !== 3) {
    return { ok: false, error: 'Unsupported or missing schemaVersion (expected 1, 2, or 3).' }
  }

  if (!isNonEmptyString(parsed.id)) {
    return { ok: false, error: 'Preset "id" must be a non-empty string.' }
  }
  if (!isNonEmptyString(parsed.name)) {
    return { ok: false, error: 'Preset "name" must be a non-empty string.' }
  }
  if (typeof parsed.nameEn !== 'string') {
    return { ok: false, error: 'Preset "nameEn" must be a string.' }
  }
  if (typeof parsed.description !== 'string') {
    return { ok: false, error: 'Preset "description" must be a string.' }
  }
  if (typeof parsed.descriptionEn !== 'string') {
    return { ok: false, error: 'Preset "descriptionEn" must be a string.' }
  }
  if (
    parsed.category !== undefined &&
    (typeof parsed.category !== 'string' ||
      !VALID_PRESET_CATEGORIES.has(parsed.category as PresetCategory))
  ) {
    return {
      ok: false,
      error: 'Preset "category" must be one of "classic", "palette", "editorial", "glass", or "minimal".',
    }
  }

  if (!isPlainObject(parsed.config)) {
    return { ok: false, error: 'Preset "config" must be an object.' }
  }

  const cfg = parsed.config

  if (typeof cfg.layoutMode !== 'string' || !VALID_LAYOUT_MODES.has(cfg.layoutMode as LayoutMode)) {
    return {
      ok: false,
      error:
        'config.layoutMode must be one of "centered", "split-bar", "palette-bar", "color-walk", "film-frame", "liquid-glass", "corner-minimal", or "freeform".',
    }
  }
  if (
    typeof cfg.backgroundMode !== 'string' ||
    !VALID_BACKGROUND_MODES.has(cfg.backgroundMode as BackgroundMode)
  ) {
    return {
      ok: false,
      error: 'config.backgroundMode must be "blur", "solid", or "palette-gradient".',
    }
  }
  if (typeof cfg.solidColor !== 'string') {
    return { ok: false, error: 'config.solidColor must be a string.' }
  }

  if (!isFiniteInRange(cfg.mainImageWidthRate, 50, 100)) {
    return { ok: false, error: 'config.mainImageWidthRate must be between 50 and 100.' }
  }
  if (!isFiniteInRange(cfg.bgBlur, 0, 100)) {
    return { ok: false, error: 'config.bgBlur must be between 0 and 100.' }
  }
  if (!isFiniteInRange(cfg.radius, 0, 100)) {
    return { ok: false, error: 'config.radius must be between 0 and 100.' }
  }
  if (!isFiniteInRange(cfg.shadow, 0, 100)) {
    return { ok: false, error: 'config.shadow must be between 0 and 100.' }
  }
  if (!isFiniteInRange(cfg.minTopBottomMargin, 0, 50)) {
    return { ok: false, error: 'config.minTopBottomMargin must be between 0 and 50.' }
  }
  if (!isFiniteInRange(cfg.textMargin, 0, 30)) {
    return { ok: false, error: 'config.textMargin must be between 0 and 30.' }
  }

  if (
    typeof cfg.radiusEnabled !== 'boolean' ||
    typeof cfg.shadowEnabled !== 'boolean' ||
    typeof cfg.aspectRatioEnabled !== 'boolean' ||
    typeof cfg.landscapeOutput !== 'boolean'
  ) {
    return {
      ok: false,
      error:
        'config.radiusEnabled, shadowEnabled, aspectRatioEnabled, and landscapeOutput must be booleans.',
    }
  }

  if (typeof cfg.defaultFont !== 'string') {
    return { ok: false, error: 'config.defaultFont must be a string.' }
  }
  if (cfg.defaultCjkFont !== undefined && typeof cfg.defaultCjkFont !== 'string') {
    return { ok: false, error: 'config.defaultCjkFont must be a string when provided.' }
  }
  if (cfg.grainAmount !== undefined && !isFiniteInRange(cfg.grainAmount, 0, 100)) {
    return { ok: false, error: 'config.grainAmount must be between 0 and 100 when provided.' }
  }
  if (cfg.highQualityResize !== undefined && typeof cfg.highQualityResize !== 'boolean') {
    return { ok: false, error: 'config.highQualityResize must be a boolean when provided.' }
  }

  if (
    !isPlainObject(cfg.aspectRatio) ||
    !isFiniteInRange(cfg.aspectRatio.w, 0.01, 1000) ||
    !isFiniteInRange(cfg.aspectRatio.h, 0.01, 1000)
  ) {
    return { ok: false, error: 'config.aspectRatio must contain positive w and h numbers.' }
  }

  if (!Array.isArray(cfg.templates)) {
    return { ok: false, error: 'config.templates must be an array.' }
  }

  for (let i = 0; i < cfg.templates.length; i++) {
    const line = cfg.templates[i]
    if (!isPlainObject(line)) {
      return { ok: false, error: `config.templates[${i}] must be an object.` }
    }
    if (!isNonEmptyString(line.id) || typeof line.name !== 'string' || typeof line.template !== 'string') {
      return { ok: false, error: `config.templates[${i}] must have valid id, name, and template strings.` }
    }
    if (typeof line.enabled !== 'boolean') {
      return { ok: false, error: `config.templates[${i}].enabled must be a boolean.` }
    }
    if (line.verticalAlign !== 'baseline' && line.verticalAlign !== 'center') {
      return {
        ok: false,
        error: `config.templates[${i}].verticalAlign must be "baseline" or "center".`,
      }
    }
    if (!isPlainObject(line.font)) {
      return { ok: false, error: `config.templates[${i}].font must be an object.` }
    }
    const font = line.font
    if (
      typeof font.fontFamily !== 'string' ||
      (font.cjkFontFamily !== undefined && typeof font.cjkFontFamily !== 'string') ||
      !isFiniteInRange(font.sizePercent, 0.1, 50) ||
      typeof font.bold !== 'boolean' ||
      typeof font.italic !== 'boolean' ||
      typeof font.color !== 'string' ||
      (font.caseTransform !== 'default' &&
        font.caseTransform !== 'uppercase' &&
        font.caseTransform !== 'lowercase')
    ) {
      return { ok: false, error: `config.templates[${i}].font contains invalid font properties.` }
    }
  }

  if (!isPlainObject(cfg.fieldOverrides)) {
    return { ok: false, error: 'config.fieldOverrides must be an object.' }
  }
  if (!Array.isArray(cfg.customFields)) {
    return { ok: false, error: 'config.customFields must be an array.' }
  }

  if (!isPlainObject(cfg.splitBar)) {
    return { ok: false, error: 'config.splitBar must be an object.' }
  }
  const sb = cfg.splitBar
  if (
    typeof sb.leftPrimaryTemplate !== 'string' ||
    typeof sb.leftSecondaryTemplate !== 'string' ||
    typeof sb.rightPrimaryTemplate !== 'string' ||
    typeof sb.rightSecondaryTemplate !== 'string' ||
    typeof sb.showBrandLogo !== 'boolean' ||
    typeof sb.showDivider !== 'boolean' ||
    !isFiniteInRange(sb.barHeightPercent, 1, 50) ||
    !isFiniteInRange(sb.paddingXPercent, 0, 40)
  ) {
    return { ok: false, error: 'config.splitBar contains invalid properties or bounds.' }
  }

  // Optional v2 editorial engine options (omitted cleanly in v1 presets)
  if (cfg.paletteBar !== undefined) {
    if (!isPlainObject(cfg.paletteBar)) {
      return { ok: false, error: 'config.paletteBar must be an object when provided.' }
    }
    const pb = cfg.paletteBar
    if (
      !isFiniteInRange(pb.swatchCount, 2, 8) ||
      (pb.swatchShape !== 'circle' && pb.swatchShape !== 'square' && pb.swatchShape !== 'diamond') ||
      typeof pb.showHex !== 'boolean' ||
      (pb.sortBy !== 'area' && pb.sortBy !== 'luminance') ||
      !isFiniteInRange(pb.barHeightPercent, 6, 50) ||
      !isFiniteInRange(pb.borderWidthPercent, 0, 25) ||
      typeof pb.showCaption !== 'boolean' ||
      typeof pb.captionTemplate !== 'string'
    ) {
      return { ok: false, error: 'config.paletteBar contains invalid properties or bounds.' }
    }
  }

  if (cfg.colorWalk !== undefined) {
    if (!isPlainObject(cfg.colorWalk)) {
      return { ok: false, error: 'config.colorWalk must be an object when provided.' }
    }
    const cw = cfg.colorWalk
    if (
      (cw.headerMode !== 'solid' && cw.headerMode !== 'stripes') ||
      !isFiniteInRange(cw.stripeCount, 2, 8) ||
      !isFiniteInRange(cw.headerHeightPercent, 10, 80) ||
      typeof cw.headlineText !== 'string' ||
      typeof cw.sublineTemplate !== 'string' ||
      !isFiniteInRange(cw.textPositionPercent, 0, 100) ||
      (cw.textColorMode !== 'auto' && cw.textColorMode !== 'light' && cw.textColorMode !== 'dark') ||
      typeof cw.showStamp !== 'boolean'
    ) {
      return { ok: false, error: 'config.colorWalk contains invalid properties or bounds.' }
    }
  }

  if (cfg.filmFrame !== undefined) {
    if (!isPlainObject(cfg.filmFrame)) {
      return { ok: false, error: 'config.filmFrame must be an object when provided.' }
    }
    const ff = cfg.filmFrame
    if (
      (ff.variant !== 'film-35mm' && ff.variant !== 'polaroid' && ff.variant !== 'gallery-hairline') ||
      typeof ff.filmStockLabel !== 'string' ||
      typeof ff.showSprockets !== 'boolean' ||
      typeof ff.showFrameNumbers !== 'boolean' ||
      !isFiniteInRange(ff.grainAmount, 0, 100) ||
      typeof ff.captionTemplate !== 'string'
    ) {
      return { ok: false, error: 'config.filmFrame contains invalid properties or bounds.' }
    }
  }

  if (cfg.liquidGlass !== undefined) {
    if (!isPlainObject(cfg.liquidGlass)) {
      return { ok: false, error: 'config.liquidGlass must be an object when provided.' }
    }
    const lg = cfg.liquidGlass
    if (
      !isFiniteInRange(lg.blurRadius, 0, 80) ||
      !isFiniteInRange(lg.tintOpacity, 0, 1) ||
      !isFiniteInRange(lg.borderOpacity, 0, 1) ||
      (lg.position !== 'bottom' && lg.position !== 'bottom-left' && lg.position !== 'bottom-right') ||
      !isFiniteInRange(lg.cardWidthPercent, 20, 100) ||
      typeof lg.showBrandLogo !== 'boolean' ||
      typeof lg.primaryTemplate !== 'string' ||
      typeof lg.secondaryTemplate !== 'string'
    ) {
      return { ok: false, error: 'config.liquidGlass contains invalid properties or bounds.' }
    }
  }

  if (cfg.cornerMinimal !== undefined) {
    if (!isPlainObject(cfg.cornerMinimal)) {
      return { ok: false, error: 'config.cornerMinimal must be an object when provided.' }
    }
    const cm = cfg.cornerMinimal
    if (
      (cm.corner !== 'bottom-left' &&
        cm.corner !== 'bottom-right' &&
        cm.corner !== 'top-left' &&
        cm.corner !== 'top-right') ||
      typeof cm.showScrim !== 'boolean' ||
      typeof cm.showBrandLogo !== 'boolean' ||
      typeof cm.primaryTemplate !== 'string' ||
      typeof cm.secondaryTemplate !== 'string' ||
      !isFiniteInRange(cm.marginPercent, 0, 25)
    ) {
      return { ok: false, error: 'config.cornerMinimal contains invalid properties or bounds.' }
    }
  }

  const v3Error = validateV3ConfigFields(cfg)
  if (v3Error) {
    return { ok: false, error: v3Error }
  }

  return {
    ok: true,
    preset: parsed as unknown as WatermarkPreset,
  }
}

