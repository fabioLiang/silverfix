import type { LutConfig } from '../types'

export interface ParsedLut3D {
  title?: string
  size: number
  domainMin: [number, number, number]
  domainMax: [number, number, number]
  /** Flat RGB Float32Array of length size^3 * 3 in .cube order (R fastest, then G, then B). */
  data: Float32Array
}

function clamp01(value: number): number {
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

function parseTriple(tokens: string[], lineNumber: number, label: string): [number, number, number] {
  if (tokens.length !== 3) {
    throw new Error(`parseCubeLut: line ${lineNumber} (${label}) expected 3 numeric values, got ${tokens.length}`)
  }
  const a = Number(tokens[0])
  const b = Number(tokens[1])
  const c = Number(tokens[2])
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    throw new Error(`parseCubeLut: line ${lineNumber} (${label}) contains non-finite numeric value`)
  }
  return [a, b, c]
}

/**
 * Pure TypeScript Adobe `.cube` 3D LUT parser (Node & Worker safe).
 * Supports TITLE, LUT_3D_SIZE (2..65), DOMAIN_MIN, DOMAIN_MAX, `#` comments, and blank lines.
 */
export function parseCubeLut(text: string): ParsedLut3D {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('parseCubeLut: input must be a non-empty string')
  }

  let title: string | undefined
  let size: number | null = null
  let domainMin: [number, number, number] = [0, 0, 0]
  let domainMax: [number, number, number] = [1, 1, 1]
  let data: Float32Array | null = null
  let writeIndex = 0
  let expectedEntries = 0
  let extraEntries = 0

  const lines = text.split(/\r?\n/)

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1
    let line = lines[i].trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    // Strip inline comments outside quoted title strings
    if (!/^TITLE\b/i.test(line)) {
      const commentIdx = line.indexOf('#')
      if (commentIdx >= 0) {
        line = line.slice(0, commentIdx).trim()
        if (!line) {
          continue
        }
      }
    }

    const parts = line.split(/\s+/)
    const keyword = parts[0].toUpperCase()

    if (keyword === 'TITLE') {
      if (writeIndex > 0) {
        throw new Error(`parseCubeLut: line ${lineNumber} header keyword TITLE appeared after LUT data`)
      }
      const rawTitle = line.slice(parts[0].length).trim()
      const quoted = rawTitle.match(/^"(.*)"$/)
      title = quoted ? quoted[1] : rawTitle
      continue
    }

    if (keyword === 'LUT_1D_SIZE') {
      throw new Error(`parseCubeLut: line ${lineNumber} 1D LUTs (LUT_1D_SIZE) are not supported; expected LUT_3D_SIZE`)
    }

    if (keyword === 'LUT_3D_SIZE') {
      if (size !== null) {
        throw new Error(`parseCubeLut: line ${lineNumber} duplicate LUT_3D_SIZE declaration`)
      }
      if (writeIndex > 0) {
        throw new Error(`parseCubeLut: line ${lineNumber} LUT_3D_SIZE appeared after LUT data`)
      }
      if (parts.length !== 2) {
        throw new Error(`parseCubeLut: line ${lineNumber} LUT_3D_SIZE expected 1 integer value, got ${parts.length - 1}`)
      }
      const parsedSize = Number(parts[1])
      if (!Number.isInteger(parsedSize) || parsedSize < 2 || parsedSize > 65) {
        throw new Error(`parseCubeLut: line ${lineNumber} LUT_3D_SIZE must be an integer between 2 and 65, got "${parts[1]}"`)
      }
      size = parsedSize
      expectedEntries = size * size * size
      data = new Float32Array(expectedEntries * 3)
      continue
    }

    if (keyword === 'DOMAIN_MIN') {
      if (writeIndex > 0) {
        throw new Error(`parseCubeLut: line ${lineNumber} DOMAIN_MIN appeared after LUT data`)
      }
      domainMin = parseTriple(parts.slice(1), lineNumber, 'DOMAIN_MIN')
      continue
    }

    if (keyword === 'DOMAIN_MAX') {
      if (writeIndex > 0) {
        throw new Error(`parseCubeLut: line ${lineNumber} DOMAIN_MAX appeared after LUT data`)
      }
      domainMax = parseTriple(parts.slice(1), lineNumber, 'DOMAIN_MAX')
      continue
    }

    // Reject unknown alphabetic keywords explicitly
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(parts[0]) && !/^[+-]?\d/.test(parts[0])) {
      throw new Error(`parseCubeLut: line ${lineNumber} unrecognized keyword "${parts[0]}"`)
    }

    // Otherwise expect an RGB data tuple
    if (size === null || data === null) {
      throw new Error(`parseCubeLut: line ${lineNumber} encountered LUT data before LUT_3D_SIZE`)
    }

    const [r, g, b] = parseTriple(parts, lineNumber, 'RGB tuple')
    if (writeIndex >= expectedEntries) {
      extraEntries++
      continue
    }
    const offset = writeIndex * 3
    data[offset] = r
    data[offset + 1] = g
    data[offset + 2] = b
    writeIndex++
  }

  if (size === null || data === null) {
    throw new Error('parseCubeLut: missing required LUT_3D_SIZE header')
  }

  if (
    domainMin[0] >= domainMax[0] ||
    domainMin[1] >= domainMax[1] ||
    domainMin[2] >= domainMax[2]
  ) {
    throw new Error(
      `parseCubeLut: invalid domain range (DOMAIN_MIN [${domainMin.join(', ')}] must be strictly less than DOMAIN_MAX [${domainMax.join(', ')}])`,
    )
  }

  const totalFound = writeIndex + extraEntries
  if (totalFound !== expectedEntries) {
    throw new Error(
      `parseCubeLut: expected ${expectedEntries} RGB entries for ${size}^3 LUT, got ${totalFound}`,
    )
  }

  return {
    ...(title !== undefined ? { title } : {}),
    size,
    domainMin,
    domainMax,
    data,
  }
}

/**
 * Samples a 3D LUT using trilinear interpolation.
 * Both input and output channels are normalized to [0..1].
 */
export function sampleLut3D(
  lut: ParsedLut3D,
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const { size, domainMin, domainMax, data } = lut
  const maxIdx = size - 1

  const nr = clamp01((r - domainMin[0]) / (domainMax[0] - domainMin[0]))
  const ng = clamp01((g - domainMin[1]) / (domainMax[1] - domainMin[1]))
  const nb = clamp01((b - domainMin[2]) / (domainMax[2] - domainMin[2]))

  const rx = nr * maxIdx
  const gx = ng * maxIdx
  const bx = nb * maxIdx

  const r0 = Math.floor(rx)
  const g0 = Math.floor(gx)
  const b0 = Math.floor(bx)

  const r1 = r0 < maxIdx ? r0 + 1 : maxIdx
  const g1 = g0 < maxIdx ? g0 + 1 : maxIdx
  const b1 = b0 < maxIdx ? b0 + 1 : maxIdx

  const fr = rx - r0
  const fg = gx - g0
  const fb = bx - b0

  const rowStride = size * 3
  const planeStride = size * rowStride

  const b0Off = b0 * planeStride
  const b1Off = b1 * planeStride
  const g0Off = g0 * rowStride
  const g1Off = g1 * rowStride
  const r0Off = r0 * 3
  const r1Off = r1 * 3

  const i000 = b0Off + g0Off + r0Off
  const i100 = b0Off + g0Off + r1Off
  const i010 = b0Off + g1Off + r0Off
  const i110 = b0Off + g1Off + r1Off
  const i001 = b1Off + g0Off + r0Off
  const i101 = b1Off + g0Off + r1Off
  const i011 = b1Off + g1Off + r0Off
  const i111 = b1Off + g1Off + r1Off

  const c00r = data[i000] + (data[i100] - data[i000]) * fr
  const c00g = data[i000 + 1] + (data[i100 + 1] - data[i000 + 1]) * fr
  const c00b = data[i000 + 2] + (data[i100 + 2] - data[i000 + 2]) * fr

  const c10r = data[i010] + (data[i110] - data[i010]) * fr
  const c10g = data[i010 + 1] + (data[i110 + 1] - data[i010 + 1]) * fr
  const c10b = data[i010 + 2] + (data[i110 + 2] - data[i010 + 2]) * fr

  const c01r = data[i001] + (data[i101] - data[i001]) * fr
  const c01g = data[i001 + 1] + (data[i101 + 1] - data[i001 + 1]) * fr
  const c01b = data[i001 + 2] + (data[i101 + 2] - data[i001 + 2]) * fr

  const c11r = data[i011] + (data[i111] - data[i011]) * fr
  const c11g = data[i011 + 1] + (data[i111 + 1] - data[i011 + 1]) * fr
  const c11b = data[i011 + 2] + (data[i111 + 2] - data[i011 + 2]) * fr

  const c0r = c00r + (c10r - c00r) * fg
  const c0g = c00g + (c10g - c00g) * fg
  const c0b = c00b + (c10b - c00b) * fg

  const c1r = c01r + (c11r - c01r) * fg
  const c1g = c01g + (c11g - c01g) * fg
  const c1b = c01b + (c11b - c01b) * fg

  return [
    clamp01(c0r + (c1r - c0r) * fb),
    clamp01(c0g + (c1g - c0g) * fb),
    clamp01(c0b + (c1b - c0b) * fb),
  ]
}

/**
 * Applies a 3D LUT in-place to RGBA pixel data (Node & Worker safe).
 * intensityPercent in [0..100]: 0 is a no-op, 100 applies the full transform.
 * Alpha channel is preserved untouched.
 */
export function applyLutToRgbaData(
  data: Uint8ClampedArray,
  lut: ParsedLut3D,
  intensityPercent: number,
): void {
  const mix = Math.max(0, Math.min(100, Number.isFinite(intensityPercent) ? intensityPercent : 0)) / 100
  if (mix <= 0 || data.length < 4) {
    return
  }

  const limit = data.length - (data.length % 4)
  const inv255 = 1 / 255

  for (let i = 0; i < limit; i += 4) {
    const r = data[i] * inv255
    const g = data[i + 1] * inv255
    const b = data[i + 2] * inv255

    const [lr, lg, lb] = sampleLut3D(lut, r, g, b)

    data[i] = Math.round((r + (lr - r) * mix) * 255)
    data[i + 1] = Math.round((g + (lg - g) * mix) * 255)
    data[i + 2] = Math.round((b + (lb - b) * mix) * 255)
  }
}

/**
 * Resolves the active ParsedLut3D from a FrameConfig's LutConfig, returning null when
 * disabled, missing, or if custom `.cube` parsing fails.
 */
export function resolveActiveLutFromConfig(
  lutConfig: LutConfig | undefined | null,
  lookupBuiltin: (id: string) => ParsedLut3D | null,
): ParsedLut3D | null {
  if (!lutConfig?.enabled || !lutConfig.presetId) {
    return null
  }
  if (lutConfig.intensity <= 0) {
    return null
  }
  if (lutConfig.presetId === 'custom') {
    if (!lutConfig.customCubeText || !lutConfig.customCubeText.trim()) {
      return null
    }
    try {
      return parseCubeLut(lutConfig.customCubeText)
    } catch {
      return null
    }
  }
  return lookupBuiltin(lutConfig.presetId)
}
