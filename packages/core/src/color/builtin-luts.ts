import type { ParsedLut3D } from './lut'

export interface BuiltinLutMeta {
  id: string
  name: string
  nameEn: string
  description: string
  descriptionEn: string
}

const BUILTIN_LUT_SIZE = 17

export const BUILTIN_LUTS: BuiltinLutMeta[] = [
  {
    id: 'classic-chrome',
    name: '经典正片',
    nameEn: 'Classic Chrome',
    description: '低饱和青蓝与绿色，利落 S 型反差，呈现纪实胶片质感。',
    descriptionEn: 'Muted blues and greens with crisp S-curve contrast for documentary depth.',
  },
  {
    id: 'portra-400',
    name: '柯达人像暖调',
    nameEn: 'Portra 400',
    description: '柔润奶油高光与微抬暗部，温和暖调修饰肤色。',
    descriptionEn: 'Warm creamy highlights, gently lifted shadows, and flattering skin tones.',
  },
  {
    id: 'cinestill-800t',
    name: '电影夜景冷青橙',
    nameEn: 'CineStill 800T',
    description: '暗部冷青、高光钨丝暖橙，还原霓虹夜色电影感。',
    descriptionEn: 'Cool teal shadows paired with warm tungsten highlights for nocturnal cinema.',
  },
  {
    id: 'kodachrome-64',
    name: '复古暖金',
    nameEn: 'Kodachrome 64',
    description: '醇厚红琥珀与暖金色调，层次分明的复古正片反差。',
    descriptionEn: 'Rich warm reds and ambers with bold nostalgic slide-film contrast.',
  },
  {
    id: 'ilford-hp5',
    name: '经典黑白',
    nameEn: 'Ilford HP5',
    description: 'BT.709 影调单色映射，柔和 S 型曲线保留宽广灰阶。',
    descriptionEn: 'Balanced BT.709 monochrome luminance with a gentle tonal S-curve.',
  },
  {
    id: 'ricoh-positive',
    name: '理光正片街头',
    nameEn: 'Ricoh Positive',
    description: '明快街头反差与微冷暖分离，色彩紧凑富有张力。',
    descriptionEn: 'Punchy street contrast with subtle cool-warm separation and crisp pop.',
  },
]

function clamp01(value: number): number {
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

function luma709(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function sCurve(x: number, strength: number): number {
  const c = clamp01(x)
  const smooth = c * c * (3 - 2 * c)
  return clamp01(c + (smooth - c) * strength)
}

function saturate(
  r: number,
  g: number,
  b: number,
  factor: number,
): [number, number, number] {
  const l = luma709(r, g, b)
  return [
    l + (r - l) * factor,
    l + (g - l) * factor,
    l + (b - l) * factor,
  ]
}

type ColorTransformFn = (r: number, g: number, b: number) => [number, number, number]

const LUT_TRANSFORMS: Record<string, ColorTransformFn> = {
  'classic-chrome': (r, g, b) => {
    // Crisp subtle S-curve with gentle shadow lift
    let cr = 0.025 + 0.955 * sCurve(r, 0.36)
    let cg = 0.025 + 0.955 * sCurve(g, 0.36)
    let cb = 0.028 + 0.952 * sCurve(b, 0.34)

    // Muted saturation, extra dampening in cyan/blue/green ranges
    const l = luma709(cr, cg, cb)
    const blueGreenWeight = Math.max(0, Math.max(cb - cr, cg - cr))
    const satFactor = 0.80 - 0.16 * clamp01(blueGreenWeight * 1.4)
    cr = l + (cr - l) * satFactor
    cg = l + (cg - l) * satFactor
    cb = l + (cb - l) * satFactor

    // Very subtle warm mid-highlight / cool-neutral deep shadow shift
    const shadow = (1 - l) * (1 - l)
    const highlight = l * l
    cr += highlight * 0.018 - shadow * 0.008
    cg += highlight * 0.012
    cb += shadow * 0.010 - highlight * 0.018

    return [clamp01(cr), clamp01(cg), clamp01(cb)]
  },

  'portra-400': (r, g, b) => {
    // Lifted creamy shadows + gentle highlight roll-off
    let cr = 0.04 + 0.91 * sCurve(r, 0.18)
    let cg = 0.036 + 0.912 * sCurve(g, 0.18)
    let cb = 0.032 + 0.90 * sCurve(b, 0.2)

    // Soften high-key green slightly and warm overall palette
    ;[cr, cg, cb] = saturate(cr, cg, cb, 0.92)

    const l = luma709(cr, cg, cb)
    const skinMid = 4 * l * (1 - l)
    cr += 0.032 * skinMid + 0.024 * l
    cg += 0.016 * skinMid + 0.012 * l
    cb += -0.018 * skinMid - 0.028 * l + 0.012 * (1 - l)

    // Cream highlight roll-off
    cr = cr * 0.97 + 0.02
    cg = cg * 0.965 + 0.016
    cb = cb * 0.955 + 0.008

    return [clamp01(cr), clamp01(cg), clamp01(cb)]
  },

  'cinestill-800t': (r, g, b) => {
    // Moody filmic contrast curve
    let cr = 0.012 + 0.965 * sCurve(r, 0.42)
    let cg = 0.022 + 0.958 * sCurve(g, 0.38)
    let cb = 0.032 + 0.952 * sCurve(b, 0.35)

    ;[cr, cg, cb] = saturate(cr, cg, cb, 1.06)

    const l = luma709(cr, cg, cb)
    const shadow = Math.pow(1 - l, 1.5)
    const highlight = Math.pow(l, 1.45)

    // Cool teal/cyan shadows
    cr -= shadow * 0.075
    cg += shadow * 0.018
    cb += shadow * 0.095

    // Warm tungsten amber highlights
    cr += highlight * 0.082
    cg += highlight * 0.022
    cb -= highlight * 0.068

    return [clamp01(cr), clamp01(cg), clamp01(cb)]
  },

  'kodachrome-64': (r, g, b) => {
    // Bold nostalgic slide contrast with deep toe
    let cr = sCurve(r, 0.48)
    let cg = sCurve(g, 0.46)
    let cb = sCurve(b, 0.5)

    // Rich warm reds and ambers
    ;[cr, cg, cb] = saturate(cr, cg, cb, 1.12)

    const l = luma709(cr, cg, cb)
    const mid = 4 * l * (1 - l)
    const redWarmth = Math.max(0, cr - cb)

    cr += 0.045 * mid + 0.035 * redWarmth + 0.018 * l
    cg += 0.016 * mid + 0.012 * l
    cb -= 0.042 * mid + 0.03 * l + 0.018 * redWarmth

    return [clamp01(cr), clamp01(cg), clamp01(cb)]
  },

  'ilford-hp5': (r, g, b) => {
    // Classic BT.709 monochrome with lifted silver toe and gentle S-curve
    const lum = luma709(r, g, b)
    const curved = sCurve(lum, 0.34)
    const silver = clamp01(0.035 + curved * 0.93)
    return [silver, silver, silver]
  },

  'ricoh-positive': (r, g, b) => {
    // Punchy street contrast with subtle cool-shadow / warm-highlight separation
    let cr = sCurve(r, 0.52)
    let cg = sCurve(g, 0.50)
    let cb = sCurve(b, 0.50)

    ;[cr, cg, cb] = saturate(cr, cg, cb, 1.16)

    const l = luma709(cr, cg, cb)
    const shadow = (1 - l) * (1 - l)
    const highlight = l * l

    cr += highlight * 0.032 - shadow * 0.022
    cg += highlight * 0.014 - shadow * 0.006
    cb += shadow * 0.030 - highlight * 0.028

    return [clamp01(cr), clamp01(cg), clamp01(cb)]
  },
}

function buildBuiltinLut(meta: BuiltinLutMeta, transform: ColorTransformFn): ParsedLut3D {
  const size = BUILTIN_LUT_SIZE
  const data = new Float32Array(size * size * size * 3)
  const denom = size - 1
  let offset = 0

  for (let b = 0; b < size; b++) {
    const nb = b / denom
    for (let g = 0; g < size; g++) {
      const ng = g / denom
      for (let r = 0; r < size; r++) {
        const nr = r / denom
        const [or, og, ob] = transform(nr, ng, nb)
        data[offset++] = clamp01(or)
        data[offset++] = clamp01(og)
        data[offset++] = clamp01(ob)
      }
    }
  }

  return {
    title: meta.nameEn,
    size,
    domainMin: [0, 0, 0],
    domainMax: [1, 1, 1],
    data,
  }
}

const lutCache = new Map<string, ParsedLut3D>()

/**
 * Returns a lazily constructed and cached 17^3 built-in film simulation LUT by ID,
 * or null if the ID is unknown.
 */
export function getBuiltinLut(id: string | null | undefined): ParsedLut3D | null {
  if (!id) {
    return null
  }
  const cached = lutCache.get(id)
  if (cached) {
    return cached
  }
  const meta = BUILTIN_LUTS.find((entry) => entry.id === id)
  const transform = LUT_TRANSFORMS[id]
  if (!meta || !transform) {
    return null
  }
  const lut = buildBuiltinLut(meta, transform)
  lutCache.set(id, lut)
  return lut
}
