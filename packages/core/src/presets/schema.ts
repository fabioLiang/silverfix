import type { SchemaVersion, WatermarkPreset } from '../types'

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
 * Serializes a WatermarkPreset to formatted JSON, emitting schemaVersion 2 when v2 or CJK font stacks are used.
 */
export function serializePreset(preset: WatermarkPreset): string {
  const hasCjkFont =
    isNonEmptyString(preset.config.defaultCjkFont) ||
    preset.config.templates.some((line) => isNonEmptyString(line.font.cjkFontFamily))
  const schemaVersion: SchemaVersion = preset.schemaVersion === 2 || hasCjkFont ? 2 : 1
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

  if (parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2) {
    return { ok: false, error: 'Unsupported or missing schemaVersion (expected 1 or 2).' }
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

  if (!isPlainObject(parsed.config)) {
    return { ok: false, error: 'Preset "config" must be an object.' }
  }

  const cfg = parsed.config

  if (cfg.layoutMode !== 'centered' && cfg.layoutMode !== 'split-bar') {
    return { ok: false, error: 'config.layoutMode must be "centered" or "split-bar".' }
  }
  if (cfg.backgroundMode !== 'blur' && cfg.backgroundMode !== 'solid') {
    return { ok: false, error: 'config.backgroundMode must be "blur" or "solid".' }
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

  return {
    ok: true,
    preset: parsed as unknown as WatermarkPreset,
  }
}
