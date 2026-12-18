import type { PaletteSwatch } from '../types'
import { computeRelativeLuminance, parseHexColor } from './box-blur'

interface ColorBin {
  qr: number
  qg: number
  qb: number
  sumR: number
  sumG: number
  sumB: number
  count: number
  avgR: number
  avgG: number
  avgB: number
}

interface ColorBucket {
  bins: ColorBin[]
  population: number
  minR: number
  maxR: number
  minG: number
  maxG: number
  minB: number
  maxB: number
  maxRange: number
  widestAxis: 'r' | 'g' | 'b'
}

const TARGET_SAMPLE_COUNT = 4096

function clampByte(value: number): number {
  if (value <= 0) return 0
  if (value >= 255) return 255
  return Math.round(value)
}

function rgbToHex(r: number, g: number, b: number): string {
  const hr = clampByte(r).toString(16).padStart(2, '0')
  const hg = clampByte(g).toString(16).padStart(2, '0')
  const hb = clampByte(b).toString(16).padStart(2, '0')
  return `#${hr}${hg}${hb}`
}

function createBucket(bins: ColorBin[]): ColorBucket {
  let population = 0
  let minR = 255
  let maxR = 0
  let minG = 255
  let maxG = 0
  let minB = 255
  let maxB = 0

  for (let i = 0; i < bins.length; i++) {
    const bin = bins[i]
    population += bin.count
    if (bin.avgR < minR) minR = bin.avgR
    if (bin.avgR > maxR) maxR = bin.avgR
    if (bin.avgG < minG) minG = bin.avgG
    if (bin.avgG > maxG) maxG = bin.avgG
    if (bin.avgB < minB) minB = bin.avgB
    if (bin.avgB > maxB) maxB = bin.avgB
  }

  const rRange = maxR - minR
  const gRange = maxG - minG
  const bRange = maxB - minB

  let maxRange = rRange
  let widestAxis: 'r' | 'g' | 'b' = 'r'
  if (gRange > maxRange) {
    maxRange = gRange
    widestAxis = 'g'
  }
  if (bRange > maxRange) {
    maxRange = bRange
    widestAxis = 'b'
  }

  return {
    bins,
    population,
    minR,
    maxR,
    minG,
    maxG,
    minB,
    maxB,
    maxRange,
    widestAxis,
  }
}

function splitBucket(bucket: ColorBucket): [ColorBucket, ColorBucket] | null {
  if (bucket.bins.length <= 1 || bucket.maxRange <= 0) {
    return null
  }

  const axis = bucket.widestAxis
  const sorted = bucket.bins.slice().sort((a, b) => {
    const primary =
      axis === 'r' ? a.avgR - b.avgR : axis === 'g' ? a.avgG - b.avgG : a.avgB - b.avgB
    if (primary !== 0) return primary
    if (a.avgR !== b.avgR) return a.avgR - b.avgR
    if (a.avgG !== b.avgG) return a.avgG - b.avgG
    if (a.avgB !== b.avgB) return a.avgB - b.avgB
    return a.qr - b.qr || a.qg - b.qg || a.qb - b.qb
  })

  const halfPop = bucket.population / 2
  let cumulative = 0
  let splitIdx = 1

  for (let i = 0; i < sorted.length; i++) {
    cumulative += sorted[i].count
    if (cumulative >= halfPop) {
      splitIdx = i + 1
      break
    }
  }

  splitIdx = Math.max(1, Math.min(sorted.length - 1, splitIdx))

  return [createBucket(sorted.slice(0, splitIdx)), createBucket(sorted.slice(splitIdx))]
}

/**
 * Deterministic pure-TS Median Cut (MMCQ) dominant palette extraction from RGBA pixel data.
 * Uniformly samples up to ~4096 pixels, skips near-transparent pixels (alpha < 32),
 * quantizes into 5-bit RGB bins, and splits buckets by (population * maxChannelRange).
 */
export function extractDominantPalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  count = 5,
  sortBy: 'area' | 'luminance' = 'area',
): PaletteSwatch[] {
  const w = Math.trunc(width)
  const h = Math.trunc(height)
  if (w <= 0 || h <= 0 || !rgba || rgba.length < 4) {
    return []
  }

  const maxPixels = Math.min(w * h, Math.floor(rgba.length / 4))
  if (maxPixels <= 0) {
    return []
  }

  const targetCount = Math.min(8, Math.max(2, Math.round(Number.isFinite(count) ? count : 5)))
  const histogram = new Map<number, ColorBin>()
  let totalSampled = 0

  const recordPixel = (pixelIndex: number): void => {
    const byteOffset = pixelIndex * 4
    if (byteOffset + 3 >= rgba.length) {
      return
    }
    const a = rgba[byteOffset + 3]
    if (a < 32) {
      return
    }
    const r = rgba[byteOffset]
    const g = rgba[byteOffset + 1]
    const b = rgba[byteOffset + 2]
    const qr = r >> 3
    const qg = g >> 3
    const qb = b >> 3
    const key = (qr << 10) | (qg << 5) | qb

    const existing = histogram.get(key)
    if (existing) {
      existing.sumR += r
      existing.sumG += g
      existing.sumB += b
      existing.count += 1
    } else {
      histogram.set(key, {
        qr,
        qg,
        qb,
        sumR: r,
        sumG: g,
        sumB: b,
        count: 1,
        avgR: r,
        avgG: g,
        avgB: b,
      })
    }
    totalSampled += 1
  }

  if (maxPixels <= TARGET_SAMPLE_COUNT) {
    for (let i = 0; i < maxPixels; i++) {
      recordPixel(i)
    }
  } else {
    let sampleCols = Math.min(w, Math.max(1, Math.round(Math.sqrt(TARGET_SAMPLE_COUNT * (w / h)))))
    let sampleRows = Math.min(h, Math.max(1, Math.round(TARGET_SAMPLE_COUNT / sampleCols)))
    if (sampleCols < w && sampleCols * sampleRows < TARGET_SAMPLE_COUNT) {
      sampleCols = Math.min(w, Math.max(sampleCols, Math.round(TARGET_SAMPLE_COUNT / sampleRows)))
    }
    if (sampleRows < h && sampleCols * sampleRows < TARGET_SAMPLE_COUNT) {
      sampleRows = Math.min(h, Math.max(sampleRows, Math.round(TARGET_SAMPLE_COUNT / sampleCols)))
    }

    for (let sy = 0; sy < sampleRows; sy++) {
      const y = Math.min(h - 1, Math.floor(((sy + 0.5) * h) / sampleRows))
      const rowStart = y * w
      for (let sx = 0; sx < sampleCols; sx++) {
        const x = Math.min(w - 1, Math.floor(((sx + 0.5) * w) / sampleCols))
        const pixelIndex = rowStart + x
        if (pixelIndex < maxPixels) {
          recordPixel(pixelIndex)
        }
      }
    }
  }

  if (totalSampled === 0 || histogram.size === 0) {
    return []
  }

  const bins: ColorBin[] = []
  for (const bin of histogram.values()) {
    bin.avgR = bin.sumR / bin.count
    bin.avgG = bin.sumG / bin.count
    bin.avgB = bin.sumB / bin.count
    bins.push(bin)
  }

  const buckets: ColorBucket[] = [createBucket(bins)]

  while (buckets.length < targetCount) {
    let bestIndex = -1
    let bestScore = 0

    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i]
      if (b.bins.length <= 1 || b.maxRange <= 0) {
        continue
      }
      const score = b.population * b.maxRange
      if (score > bestScore) {
        bestScore = score
        bestIndex = i
      }
    }

    if (bestIndex < 0) {
      break
    }

    const split = splitBucket(buckets[bestIndex])
    if (!split) {
      break
    }

    buckets.splice(bestIndex, 1, split[0], split[1])
  }

  const swatches: PaletteSwatch[] = buckets.map((bucket) => {
    let sumR = 0
    let sumG = 0
    let sumB = 0
    for (let i = 0; i < bucket.bins.length; i++) {
      sumR += bucket.bins[i].sumR
      sumG += bucket.bins[i].sumG
      sumB += bucket.bins[i].sumB
    }
    const r = clampByte(sumR / bucket.population)
    const g = clampByte(sumG / bucket.population)
    const b = clampByte(sumB / bucket.population)
    const hex = rgbToHex(r, g, b)
    return {
      hex,
      r,
      g,
      b,
      area: bucket.population / totalSampled,
      luminance: computeRelativeLuminance(hex),
    }
  })

  if (sortBy === 'luminance') {
    swatches.sort((a, b) => a.luminance - b.luminance || b.area - a.area || a.hex.localeCompare(b.hex))
  } else {
    swatches.sort((a, b) => b.area - a.area || a.luminance - b.luminance || a.hex.localeCompare(b.hex))
  }

  return swatches
}

function hue2rgb(p: number, q: number, tInput: number): number {
  let t = tInput
  if (t < 0) t += 1
  if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
  return p
}

/**
 * Produces a softened, archival editorial header color from a dominant hex swatch:
 * preserves hue, lifts luminance by min(0.035, (1 - l) * 0.07) capped at 0.95, and scales saturation to 0.90.
 */
export function createMutedWalkColor(hex: string): string {
  const { r: r0, g: g0, b: b0 } = parseHexColor(hex)
  const r = r0 / 255
  const g = g0 / 255
  const b = b0 / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2

  let h = 0
  let s = 0
  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) {
      h = ((g - b) / d + (g < b ? 6 : 0)) / 6
    } else if (max === g) {
      h = ((b - r) / d + 2) / 6
    } else {
      h = ((r - g) / d + 4) / 6
    }
  }

  const nextL = Math.min(0.95, l + Math.min(0.035, (1 - l) * 0.07))
  const nextS = Math.max(0, Math.min(1, s * 0.9))

  let outR: number
  let outG: number
  let outB: number

  if (nextS === 0) {
    outR = nextL
    outG = nextL
    outB = nextL
  } else {
    const q = nextL < 0.5 ? nextL * (1 + nextS) : nextL + nextS - nextL * nextS
    const p = 2 * nextL - q
    outR = hue2rgb(p, q, h + 1 / 3)
    outG = hue2rgb(p, q, h)
    outB = hue2rgb(p, q, h - 1 / 3)
  }

  return rgbToHex(outR * 255, outG * 255, outB * 255)
}

/**
 * Applies deterministic integer-hash monochrome film grain (amount 0..100) to RGBA pixels in place.
 * Leaves the alpha channel unchanged.
 */
export function applyDeterministicFilmGrain(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number,
): void {
  const w = Math.trunc(width)
  const h = Math.trunc(height)
  const clampedAmount = Number.isFinite(amount) ? Math.max(0, Math.min(100, amount)) : 0
  if (w <= 0 || h <= 0 || clampedAmount <= 0 || !rgba || rgba.length < 4) {
    return
  }

  const amplitude = (clampedAmount / 100) * 38
  const maxBytes = Math.min(w * h * 4, rgba.length - (rgba.length % 4))

  for (let y = 0; y < h; y++) {
    const rowByte = y * w * 4
    if (rowByte >= maxBytes) {
      break
    }
    const yHash = Math.imul(y + 1, 668265263)
    for (let x = 0; x < w; x++) {
      const idx = rowByte + x * 4
      if (idx + 2 >= maxBytes) {
        break
      }

      let hash = (Math.imul(x + 1, 374761393) + yHash) | 0
      hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
      hash = hash ^ (hash >>> 16)

      // Triangular distribution in [-1, 1] for organic monochrome film grain
      const u1 = (hash & 0xffff) / 65535 - 0.5
      const u2 = ((hash >>> 16) & 0xffff) / 65535 - 0.5
      const delta = Math.round((u1 + u2) * amplitude)

      rgba[idx] = rgba[idx] + delta
      rgba[idx + 1] = rgba[idx + 1] + delta
      rgba[idx + 2] = rgba[idx + 2] + delta
    }
  }
}
