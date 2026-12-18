import { extractTemplateTokens } from '../exif'
import { isLightColor, parseHexColor } from '../blur'
import type {
  BackgroundMode,
  BrandInfo,
  Canvas2DContextLike,
  CanvasFactory,
  CanvasLike,
  CaseTransform,
  ExifData,
  FieldOverride,
  FontStyle,
  FrameConfig,
  ImageDrawable,
  ResolvedColorSpace,
  TextTemplateLine,
} from '../types'
import { acquire2DContext } from './color-space'

export type TextSlot =
  | { type: 'text'; text: string; font: FontStyle }
  | { type: 'image'; imageUrl: string; font: FontStyle }

export interface TextScriptSegment {
  text: string
  script: 'cjk' | 'latin'
}

const CJK_CHAR_PATTERN =
  /[\u3000-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/
const TOKEN_SPLIT_PATTERN = /(\{[\u4E00-\u9FA5a-zA-Z0-9_]+\})/g
const GENERIC_FONT_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
  '-apple-system',
  'BlinkMacSystemFont',
])

export function getDrawableSize(drawable: ImageDrawable): { width: number; height: number } {
  if ('naturalWidth' in drawable && typeof drawable.naturalWidth === 'number') {
    const w = drawable.naturalWidth || drawable.width || 0
    const h = drawable.naturalHeight || drawable.height || 0
    return { width: w, height: h }
  }
  return {
    width: drawable.width || 0,
    height: drawable.height || 0,
  }
}

function normalizeFontFamilyParts(familySource: string): string[] {
  return familySource
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      if (GENERIC_FONT_FAMILIES.has(part) || /^['"].*['"]$/.test(part)) {
        return part
      }
      if (/[\s\d]/.test(part) && !/^[a-zA-Z_-]+$/.test(part)) {
        return `"${part.replace(/"/g, '\\"')}"`
      }
      return part
    })
}

export function buildCanvasFont(
  font: FontStyle,
  fontSizePx: number,
  defaultFont = 'sans-serif',
): string {
  const familySource = font.fontFamily || defaultFont || 'sans-serif'
  const normalizedFamily = normalizeFontFamilyParts(familySource).join(', ')

  const stylePrefix = `${font.italic ? 'italic ' : ''}${font.bold ? 'bold ' : ''}`
  const px = Math.max(1, Number.isFinite(fontSizePx) ? fontSizePx : 12)
  return `${stylePrefix}${px}px ${normalizedFamily || 'sans-serif'}`
}

/**
 * Splits text into contiguous 'cjk' and 'latin' runs.
 * Whitespace stays attached to 'cjk' only when bounded on both sides by CJK characters.
 */
export function splitTextByScript(text: string): TextScriptSegment[] {
  if (!text) {
    return []
  }

  const chars = Array.from(text)
  const segments: TextScriptSegment[] = []

  const pushSegment = (segmentText: string, script: 'cjk' | 'latin') => {
    const last = segments[segments.length - 1]
    if (last && last.script === script) {
      last.text += segmentText
    } else {
      segments.push({ text: segmentText, script })
    }
  }

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (CJK_CHAR_PATTERN.test(ch)) {
      pushSegment(ch, 'cjk')
      continue
    }

    if (/^\s$/.test(ch)) {
      let end = i + 1
      while (end < chars.length && /^\s$/.test(chars[end]) && !CJK_CHAR_PATTERN.test(chars[end])) {
        end++
      }
      const prevIsCjk = i > 0 && CJK_CHAR_PATTERN.test(chars[i - 1])
      const nextIsCjk = end < chars.length && CJK_CHAR_PATTERN.test(chars[end])
      const spaceScript: 'cjk' | 'latin' = prevIsCjk && nextIsCjk ? 'cjk' : 'latin'
      pushSegment(chars.slice(i, end).join(''), spaceScript)
      i = end - 1
      continue
    }

    pushSegment(ch, 'latin')
  }

  return segments
}

/**
 * Builds a Canvas font string tailored for either 'cjk' or 'latin' script runs.
 */
export function buildScriptCanvasFont(
  font: FontStyle,
  fontSizePx: number,
  script: 'cjk' | 'latin',
  defaultFont = 'sans-serif',
  defaultCjkFont?: string,
): string {
  const cjk = (font.cjkFontFamily || defaultCjkFont || '').trim()
  if (script === 'latin' || !cjk) {
    return buildCanvasFont(font, fontSizePx, defaultFont)
  }

  const cjkParts = normalizeFontFamilyParts(cjk)
  if (cjkParts.length === 0) {
    return buildCanvasFont(font, fontSizePx, defaultFont)
  }

  const latinParts = normalizeFontFamilyParts(font.fontFamily || defaultFont || 'sans-serif')
  const nonGenericCjk = cjkParts.filter((part) => !GENERIC_FONT_FAMILIES.has(part))
  const genericCjk = cjkParts.filter((part) => GENERIC_FONT_FAMILIES.has(part))
  const ordered =
    nonGenericCjk.length > 0
      ? [...nonGenericCjk, ...latinParts, ...genericCjk]
      : [...genericCjk, ...latinParts]

  const combined: string[] = []
  const seen = new Set<string>()
  for (const part of ordered) {
    const key = part.replace(/^['"]|['"]$/g, '').toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      combined.push(part)
    }
  }

  const stylePrefix = `${font.italic ? 'italic ' : ''}${font.bold ? 'bold ' : ''}`
  const px = Math.max(1, Number.isFinite(fontSizePx) ? fontSizePx : 12)
  return `${stylePrefix}${px}px ${combined.join(', ') || 'sans-serif'}`
}

export function resolveAutoContrastColor(
  color: string,
  backgroundMode: BackgroundMode,
  isDarkBg: boolean,
): string {
  const trimmed = (color || '').trim()
  if (!trimmed || trimmed.toLowerCase() === 'auto') {
    return isDarkBg ? '#ffffff' : '#18181b'
  }

  // Auto-invert neutral grayscale typography if it clashes with background luminance
  if (trimmed.startsWith('#')) {
    const { r, g, b } = parseHexColor(trimmed)
    const maxCh = Math.max(r, g, b)
    const minCh = Math.min(r, g, b)
    const isNeutral = maxCh - minCh < 25

    if (isNeutral) {
      const colorIsLight = isLightColor(trimmed)
      if (backgroundMode === 'solid') {
        if (!isDarkBg && colorIsLight) {
          return '#18181b'
        }
        if (isDarkBg && !colorIsLight) {
          return '#ffffff'
        }
      } else if (isDarkBg && !colorIsLight) {
        return '#ffffff'
      }
    }
  }

  return trimmed
}

function applyCaseTransform(text: string, transform: CaseTransform): string {
  if (transform === 'uppercase') {
    return text.toUpperCase()
  }
  if (transform === 'lowercase') {
    return text.toLowerCase()
  }
  return text
}

function mergeFontStyle(lineFont: FontStyle, overrideFont?: FieldOverride['font']): FontStyle {
  if (!overrideFont || !overrideFont.enabled) {
    return lineFont
  }
  return {
    fontFamily: overrideFont.fontFamily ?? lineFont.fontFamily,
    cjkFontFamily: overrideFont.cjkFontFamily ?? lineFont.cjkFontFamily,
    sizePercent: overrideFont.sizePercent ?? lineFont.sizePercent,
    bold: overrideFont.bold ?? lineFont.bold,
    italic: overrideFont.italic ?? lineFont.italic,
    color: overrideFont.color ?? lineFont.color,
    caseTransform: overrideFont.caseTransform ?? lineFont.caseTransform,
  }
}

function sameFontStyle(a: FontStyle, b: FontStyle): boolean {
  return (
    a.fontFamily === b.fontFamily &&
    (a.cjkFontFamily ?? '') === (b.cjkFontFamily ?? '') &&
    a.sizePercent === b.sizePercent &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.color === b.color &&
    a.caseTransform === b.caseTransform
  )
}

function findFieldOverride(key: string, config: FrameConfig): FieldOverride | undefined {
  if (config.fieldOverrides && config.fieldOverrides[key]) {
    return config.fieldOverrides[key]
  }
  if (Array.isArray(config.customFields)) {
    return config.customFields.find((f) => f.key === key || f.label === key)
  }
  return undefined
}

function stripLeadingBrandFromModel(
  model: string,
  make?: string,
  brandInfo?: BrandInfo | null,
): string {
  const trimmed = model.trim()
  if (!trimmed) {
    return ''
  }

  const candidates = new Set<string>()
  if (make?.trim()) {
    candidates.add(make.trim())
  }
  if (brandInfo?.displayName?.trim()) {
    candidates.add(brandInfo.displayName.trim())
  }
  if (brandInfo?.key?.trim()) {
    candidates.add(brandInfo.key.trim())
  }
  if (brandInfo?.aliases) {
    const brandWord = brandInfo.key.toLowerCase()
    for (const alias of brandInfo.aliases) {
      const a = alias.trim().toLowerCase()
      if (a && (a.startsWith(brandWord) || a === 'fuji' || a === 'om digital' || a === 'om digital solutions')) {
        candidates.add(alias.trim())
      }
    }
  }

  const sorted = Array.from(candidates).sort((a, b) => b.length - a.length)
  const lower = trimmed.toLowerCase()

  for (const prefix of sorted) {
    const pLower = prefix.toLowerCase()
    if (lower.startsWith(pLower)) {
      const rest = trimmed.slice(prefix.length)
      if (/^\s+/.test(rest) && rest.trim().length > 0) {
        return rest.trim()
      }
    }
  }

  return trimmed
}

type ResolvedTokenResult =
  | { kind: 'empty' }
  | { kind: 'text'; text: string; font: FontStyle }
  | { kind: 'image'; imageUrl: string; font: FontStyle }

function resolveSingleToken(
  key: string,
  lineFont: FontStyle,
  exif: ExifData,
  config: FrameConfig,
  isDarkBg: boolean,
  brandInfo: BrandInfo | null,
  dedupMakeInModel: boolean,
): ResolvedTokenResult {
  const override = findFieldOverride(key, config)
  if (override && override.visible === false) {
    return { kind: 'empty' }
  }

  const slotFont = mergeFontStyle(lineFont, override?.font)
  const rawExifVal = (exif[key] ?? (override ? exif[override.key] : undefined) ?? '').trim()
  const useOverride = Boolean(
    override && override.enabled && (override.forceOverride || !rawExifVal),
  )

  if (useOverride && override?.type === 'image') {
    const imageUrl = (
      !isDarkBg
        ? override.darkImageUrl || override.lightImageUrl || override.value
        : override.lightImageUrl || override.darkImageUrl || override.value
    ).trim()
    if (!imageUrl) {
      return { kind: 'empty' }
    }
    return { kind: 'image', imageUrl, font: slotFont }
  }

  if (key === 'Make' && !(useOverride && override?.type === 'text')) {
    if (override?.type === 'image' && override.enabled) {
      const customLogo = (
        !isDarkBg
          ? override.darkImageUrl || override.lightImageUrl || override.value
          : override.lightImageUrl || override.darkImageUrl || override.value
      ).trim()
      if (customLogo) {
        return { kind: 'image', imageUrl: customLogo, font: slotFont }
      }
    }

    if (brandInfo && (rawExifVal || useOverride)) {
      const logoPath = !isDarkBg ? brandInfo.darkLogoPath : brandInfo.lightLogoPath
      if (logoPath) {
        return { kind: 'image', imageUrl: logoPath, font: slotFont }
      }
    }
  }

  let textVal = useOverride ? (override?.value ?? '').trim() : rawExifVal
  if (!textVal) {
    return { kind: 'empty' }
  }

  if (key === 'Model' && dedupMakeInModel && !(useOverride && override?.forceOverride)) {
    textVal = stripLeadingBrandFromModel(textVal, exif.Make, brandInfo)
  }

  return { kind: 'text', text: textVal, font: slotFont }
}

/**
 * Resolves a template string against EXIF metadata, field overrides, custom fields,
 * brand logo mapping, Make/Model deduplication, case transforms, and empty-line collapsing.
 */
export function resolveTemplateSlots(
  template: string,
  lineFont: FontStyle,
  exif: ExifData,
  config: FrameConfig,
  isDarkBg: boolean,
  brandInfo: BrandInfo | null,
): TextSlot[] {
  if (!template || !template.trim()) {
    return []
  }

  const tokens = extractTemplateTokens(template)
  const hasPlaceholders = tokens.length > 0

  // Resolve Make first so we know if {Make} is visibly present in this line
  let makePresent = false
  if (tokens.some((t) => t.key === 'Make')) {
    const makeRes = resolveSingleToken('Make', lineFont, exif, config, isDarkBg, brandInfo, false)
    makePresent = makeRes.kind !== 'empty'
  }

  const resolvedMap = new Map<string, ResolvedTokenResult>()
  let resolvedPlaceholderCount = 0

  for (const token of tokens) {
    const res = resolveSingleToken(
      token.key,
      lineFont,
      exif,
      config,
      isDarkBg,
      brandInfo,
      makePresent,
    )
    resolvedMap.set(token.key, res)
    if (res.kind !== 'empty') {
      resolvedPlaceholderCount++
    }
  }

  // Collapse entire line when template has placeholders and every placeholder resolved empty
  if (hasPlaceholders && resolvedPlaceholderCount === 0) {
    return []
  }

  // Split template into whitespace and non-whitespace chunks so prefixes/suffixes
  // attached to empty placeholders (like "f/{FNumber}" or "ISO{ISO}") drop cleanly.
  const chunks = template.split(/(\s+)/)
  const rawSlots: Array<TextSlot | { type: 'space' }> = []

  for (const chunk of chunks) {
    if (!chunk) {
      continue
    }

    if (/^\s+$/.test(chunk)) {
      rawSlots.push({ type: 'space' })
      continue
    }

    const parts = chunk.split(TOKEN_SPLIT_PATTERN)
    const chunkTokenKeys: string[] = []
    for (const part of parts) {
      const m = part.match(/^\{([\u4E00-\u9FA5a-zA-Z0-9_]+)\}$/)
      if (m) {
        chunkTokenKeys.push(m[1])
      }
    }

    if (chunkTokenKeys.length > 0) {
      const anyResolved = chunkTokenKeys.some((k) => {
        const r = resolvedMap.get(k)
        return r !== undefined && r.kind !== 'empty'
      })
      if (!anyResolved) {
        continue
      }
    }

    for (const part of parts) {
      if (!part) {
        continue
      }
      const m = part.match(/^\{([\u4E00-\u9FA5a-zA-Z0-9_]+)\}$/)
      if (m) {
        const res = resolvedMap.get(m[1])
        if (!res || res.kind === 'empty') {
          continue
        }
        if (res.kind === 'image') {
          rawSlots.push({ type: 'image', imageUrl: res.imageUrl, font: res.font })
        } else {
          rawSlots.push({
            type: 'text',
            text: applyCaseTransform(res.text, res.font.caseTransform),
            font: res.font,
          })
        }
      } else {
        rawSlots.push({
          type: 'text',
          text: applyCaseTransform(part, lineFont.caseTransform),
          font: lineFont,
        })
      }
    }
  }

  // Normalize spaces and merge adjacent text slots sharing the same FontStyle
  const finalSlots: TextSlot[] = []
  let pendingSpace = false

  for (const item of rawSlots) {
    if (item.type === 'space') {
      if (finalSlots.length > 0) {
        pendingSpace = true
      }
      continue
    }

    if (item.type === 'image') {
      pendingSpace = false
      finalSlots.push(item)
      continue
    }

    const last = finalSlots[finalSlots.length - 1]
    if (!last) {
      pendingSpace = false
      finalSlots.push({ ...item })
    } else if (last.type === 'image') {
      pendingSpace = false
      finalSlots.push({ ...item })
    } else if (sameFontStyle(last.font, item.font)) {
      last.text += (pendingSpace ? ' ' : '') + item.text
      pendingSpace = false
    } else {
      if (pendingSpace) {
        last.text += ' '
      }
      pendingSpace = false
      finalSlots.push({ ...item })
    }
  }

  return finalSlots
}

interface MeasuredSlot {
  slot: TextSlot
  width: number
  height: number
  fontSizePx: number
  ascent: number
  descent: number
  image?: ImageDrawable
}

function measureTextMetrics(
  ctx: Canvas2DContextLike,
  text: string,
  fontSizePx: number,
): { width: number; ascent: number; descent: number } {
  const metrics = ctx.measureText(text)
  const ascent =
    typeof metrics.actualBoundingBoxAscent === 'number' && metrics.actualBoundingBoxAscent > 0
      ? metrics.actualBoundingBoxAscent
      : fontSizePx * 0.78
  const descent =
    typeof metrics.actualBoundingBoxDescent === 'number' && metrics.actualBoundingBoxDescent >= 0
      ? metrics.actualBoundingBoxDescent
      : fontSizePx * 0.22
  return {
    width: Math.max(0, metrics.width || 0),
    ascent,
    descent,
  }
}

/**
 * Measures and renders a single line of resolved TextSlots onto an isolated CanvasLike.
 * Scales inline SVG brand logos proportionally to cap-height and aligns via baseline or center.
 */
export async function measureAndRenderLine(
  slots: TextSlot[],
  line: TextTemplateLine,
  bgHeight: number,
  config: FrameConfig,
  isDarkBg: boolean,
  canvasFactory: CanvasFactory,
  loadAsset: (relPath: string) => Promise<ImageDrawable | null>,
  colorSpace: ResolvedColorSpace = 'srgb',
): Promise<{ canvas: CanvasLike; width: number; height: number } | null> {
  if (!slots || slots.length === 0) {
    return null
  }

  const measureCanvas = canvasFactory(1, 1)
  const { ctx: measureCtx } = acquire2DContext(measureCanvas, colorSpace)

  const lineFontSizePx = Math.max(1, bgHeight * (line.font.sizePercent / 100))
  const measured: MeasuredSlot[] = []

  for (const slot of slots) {
    const slotFontSizePx = Math.max(1, bgHeight * (slot.font.sizePercent / 100))

    if (slot.type === 'image') {
      const drawable = await loadAsset(slot.imageUrl)
      if (!drawable) {
        continue
      }
      const nat = getDrawableSize(drawable)
      if (nat.width <= 0 || nat.height <= 0) {
        continue
      }

      const aspect = nat.width / nat.height
      const targetH = Math.max(2, slotFontSizePx * (aspect < 1.35 ? 1.05 : 0.88))
      let drawW = targetH * aspect
      let drawH = targetH
      const maxLogoW = slotFontSizePx * 7.5
      if (drawW > maxLogoW) {
        const clampScale = maxLogoW / drawW
        drawW = maxLogoW
        drawH = drawH * clampScale
      }

      measured.push({
        slot,
        width: Math.max(1, Math.round(drawW)),
        height: Math.max(1, Math.round(drawH)),
        fontSizePx: slotFontSizePx,
        ascent: drawH,
        descent: 0,
        image: drawable,
      })
    } else {
      if (!slot.text) {
        continue
      }
      const hasCjkOverride = Boolean((slot.font.cjkFontFamily || config.defaultCjkFont || '').trim())
      if (hasCjkOverride) {
        const runs = splitTextByScript(slot.text)
        let widthSum = 0
        let maxAscent = 0
        let maxDescent = 0
        for (const run of runs) {
          measureCtx.font = buildScriptCanvasFont(
            slot.font,
            slotFontSizePx,
            run.script,
            config.defaultFont,
            config.defaultCjkFont,
          )
          const runMetrics = measureTextMetrics(measureCtx, run.text, slotFontSizePx)
          widthSum += runMetrics.width
          maxAscent = Math.max(maxAscent, runMetrics.ascent)
          maxDescent = Math.max(maxDescent, runMetrics.descent)
        }
        measured.push({
          slot,
          width: Math.ceil(widthSum),
          height: Math.ceil(maxAscent + maxDescent),
          fontSizePx: slotFontSizePx,
          ascent: maxAscent,
          descent: maxDescent,
        })
      } else {
        measureCtx.font = buildCanvasFont(slot.font, slotFontSizePx, config.defaultFont)
        const metrics = measureTextMetrics(measureCtx, slot.text, slotFontSizePx)
        measured.push({
          slot,
          width: Math.ceil(metrics.width),
          height: Math.ceil(metrics.ascent + metrics.descent),
          fontSizePx: slotFontSizePx,
          ascent: metrics.ascent,
          descent: metrics.descent,
        })
      }
    }
  }

  if (measured.length === 0) {
    return null
  }

  const imageSlotGap = Math.max(4, Math.round(lineFontSizePx * 0.42))
  let totalWidth = 0
  let maxTextAscent = 0
  let maxTextDescent = 0
  let maxImageHeight = 0
  let hasTextSlot = false

  for (let i = 0; i < measured.length; i++) {
    const item = measured[i]
    totalWidth += item.width
    if (i > 0) {
      const prev = measured[i - 1]
      if (prev.slot.type === 'image' || item.slot.type === 'image') {
        totalWidth += imageSlotGap
      }
    }
    if (item.slot.type === 'text') {
      hasTextSlot = true
      maxTextAscent = Math.max(maxTextAscent, item.ascent)
      maxTextDescent = Math.max(maxTextDescent, item.descent)
    } else {
      maxImageHeight = Math.max(maxImageHeight, item.height)
    }
  }

  if (!hasTextSlot) {
    maxTextAscent = maxImageHeight
    maxTextDescent = 0
  }

  const textSpan = maxTextAscent + maxTextDescent
  const padY = 2
  const padX = 2
  const canvasWidth = Math.max(1, Math.ceil(totalWidth) + padX * 2)
  const canvasHeight = Math.max(1, Math.ceil(Math.max(textSpan, maxImageHeight)) + padY * 2)

  const outCanvas = canvasFactory(canvasWidth, canvasHeight)
  const { ctx } = acquire2DContext(outCanvas, colorSpace)

  const baselineY = (canvasHeight - textSpan) / 2 + maxTextAscent
  let cursorX = padX

  for (let i = 0; i < measured.length; i++) {
    const item = measured[i]
    if (i > 0) {
      const prev = measured[i - 1]
      if (prev.slot.type === 'image' || item.slot.type === 'image') {
        cursorX += imageSlotGap
      }
    }

    if (item.slot.type === 'image' && item.image) {
      let imgY: number
      if (line.verticalAlign === 'baseline') {
        imgY = Math.round(baselineY - item.height * 0.94)
      } else {
        const capCenterY = baselineY - maxTextAscent * 0.48
        imgY = Math.round(capCenterY - item.height / 2)
      }
      imgY = Math.max(0, Math.min(canvasHeight - item.height, imgY))

      ctx.save()
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(item.image, cursorX, imgY, item.width, item.height)
      ctx.restore()
    } else if (item.slot.type === 'text') {
      const hasCjkOverride = Boolean(
        (item.slot.font.cjkFontFamily || config.defaultCjkFont || '').trim(),
      )
      ctx.save()
      ctx.fillStyle = resolveAutoContrastColor(item.slot.font.color, config.backgroundMode, isDarkBg)
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'left'
      if (hasCjkOverride) {
        const runs = splitTextByScript(item.slot.text)
        let runX = cursorX
        for (const run of runs) {
          ctx.font = buildScriptCanvasFont(
            item.slot.font,
            item.fontSizePx,
            run.script,
            config.defaultFont,
            config.defaultCjkFont,
          )
          ctx.fillText(run.text, runX, baselineY)
          runX += Math.max(0, ctx.measureText(run.text).width || 0)
        }
      } else {
        ctx.font = buildCanvasFont(item.slot.font, item.fontSizePx, config.defaultFont)
        ctx.fillText(item.slot.text, cursorX, baselineY)
      }
      ctx.restore()
    }

    cursorX += item.width
  }

  return {
    canvas: outCanvas,
    width: canvasWidth,
    height: canvasHeight,
  }
}
