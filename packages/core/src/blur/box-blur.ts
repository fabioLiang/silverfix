export interface RgbColor {
  r: number
  g: number
  b: number
}

/**
 * Performs a multi-pass separable O(W*H) BoxBlur on RGBA pixel data.
 * Time complexity is independent of radius, and edge pixels are clamped
 * to avoid dark vignette artifacts along canvas borders.
 */
export function boxBlurRGBA(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  passes = 3,
): Uint8ClampedArray {
  const w = Math.trunc(width)
  const h = Math.trunc(height)
  const r = Math.round(radius)
  const pCount = Math.trunc(passes)

  if (w <= 0 || h <= 0 || r <= 0 || pCount <= 0) {
    return new Uint8ClampedArray(data)
  }

  const expectedLength = w * h * 4
  if (data.length < expectedLength) {
    throw new RangeError(
      `boxBlurRGBA: expected at least ${expectedLength} bytes for ${w}x${h} RGBA image, got ${data.length}`,
    )
  }

  const src = new Uint8ClampedArray(data.subarray(0, expectedLength))
  const tmp = new Uint8ClampedArray(expectedLength)

  const div = r * 2 + 1
  const halfDiv = div >> 1
  const stride = w * 4

  for (let pass = 0; pass < pCount; pass++) {
    // 1. Horizontal sliding-window pass: src -> tmp
    const hRightInitEnd = Math.min(r, w - 1)
    const hRightExtra = Math.max(0, r - (w - 1))

    for (let y = 0; y < h; y++) {
      const rowOffset = y * stride
      const firstR = src[rowOffset]
      const firstG = src[rowOffset + 1]
      const firstB = src[rowOffset + 2]
      const firstA = src[rowOffset + 3]

      let sumR = firstR * (r + 1)
      let sumG = firstG * (r + 1)
      let sumB = firstB * (r + 1)
      let sumA = firstA * (r + 1)

      for (let k = 1; k <= hRightInitEnd; k++) {
        const idx = rowOffset + k * 4
        sumR += src[idx]
        sumG += src[idx + 1]
        sumB += src[idx + 2]
        sumA += src[idx + 3]
      }

      if (hRightExtra > 0) {
        const lastIdx = rowOffset + (w - 1) * 4
        sumR += src[lastIdx] * hRightExtra
        sumG += src[lastIdx + 1] * hRightExtra
        sumB += src[lastIdx + 2] * hRightExtra
        sumA += src[lastIdx + 3] * hRightExtra
      }

      tmp[rowOffset] = ((sumR + halfDiv) / div) | 0
      tmp[rowOffset + 1] = ((sumG + halfDiv) / div) | 0
      tmp[rowOffset + 2] = ((sumB + halfDiv) / div) | 0
      tmp[rowOffset + 3] = ((sumA + halfDiv) / div) | 0

      for (let x = 1; x < w; x++) {
        const leaveX = x - 1 - r
        const enterX = x + r
        const leaveIdx = rowOffset + (leaveX < 0 ? 0 : leaveX) * 4
        const enterIdx = rowOffset + (enterX >= w ? w - 1 : enterX) * 4

        sumR += src[enterIdx] - src[leaveIdx]
        sumG += src[enterIdx + 1] - src[leaveIdx + 1]
        sumB += src[enterIdx + 2] - src[leaveIdx + 2]
        sumA += src[enterIdx + 3] - src[leaveIdx + 3]

        const outIdx = rowOffset + x * 4
        tmp[outIdx] = ((sumR + halfDiv) / div) | 0
        tmp[outIdx + 1] = ((sumG + halfDiv) / div) | 0
        tmp[outIdx + 2] = ((sumB + halfDiv) / div) | 0
        tmp[outIdx + 3] = ((sumA + halfDiv) / div) | 0
      }
    }

    // 2. Vertical sliding-window pass: tmp -> src
    const vBottomInitEnd = Math.min(r, h - 1)
    const vBottomExtra = Math.max(0, r - (h - 1))

    for (let x = 0; x < w; x++) {
      const colOffset = x * 4
      const firstR = tmp[colOffset]
      const firstG = tmp[colOffset + 1]
      const firstB = tmp[colOffset + 2]
      const firstA = tmp[colOffset + 3]

      let sumR = firstR * (r + 1)
      let sumG = firstG * (r + 1)
      let sumB = firstB * (r + 1)
      let sumA = firstA * (r + 1)

      for (let k = 1; k <= vBottomInitEnd; k++) {
        const idx = k * stride + colOffset
        sumR += tmp[idx]
        sumG += tmp[idx + 1]
        sumB += tmp[idx + 2]
        sumA += tmp[idx + 3]
      }

      if (vBottomExtra > 0) {
        const lastIdx = (h - 1) * stride + colOffset
        sumR += tmp[lastIdx] * vBottomExtra
        sumG += tmp[lastIdx + 1] * vBottomExtra
        sumB += tmp[lastIdx + 2] * vBottomExtra
        sumA += tmp[lastIdx + 3] * vBottomExtra
      }

      src[colOffset] = ((sumR + halfDiv) / div) | 0
      src[colOffset + 1] = ((sumG + halfDiv) / div) | 0
      src[colOffset + 2] = ((sumB + halfDiv) / div) | 0
      src[colOffset + 3] = ((sumA + halfDiv) / div) | 0

      for (let y = 1; y < h; y++) {
        const leaveY = y - 1 - r
        const enterY = y + r
        const leaveIdx = (leaveY < 0 ? 0 : leaveY) * stride + colOffset
        const enterIdx = (enterY >= h ? h - 1 : enterY) * stride + colOffset

        sumR += tmp[enterIdx] - tmp[leaveIdx]
        sumG += tmp[enterIdx + 1] - tmp[leaveIdx + 1]
        sumB += tmp[enterIdx + 2] - tmp[leaveIdx + 2]
        sumA += tmp[enterIdx + 3] - tmp[leaveIdx + 3]

        const outIdx = y * stride + colOffset
        src[outIdx] = ((sumR + halfDiv) / div) | 0
        src[outIdx + 1] = ((sumG + halfDiv) / div) | 0
        src[outIdx + 2] = ((sumB + halfDiv) / div) | 0
        src[outIdx + 3] = ((sumA + halfDiv) / div) | 0
      }
    }
  }

  return src
}

/**
 * Computes mean RGB brightness in [0, 255] over RGBA pixel data.
 */
export function computeAverageBrightness(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): number {
  const pixelCount = Math.min(
    Math.max(0, Math.trunc(width) * Math.trunc(height)),
    Math.floor(data.length / 4),
  )
  if (pixelCount <= 0) {
    return 0
  }

  let total = 0
  const byteLimit = pixelCount * 4
  for (let i = 0; i < byteLimit; i += 4) {
    total += data[i] + data[i + 1] + data[i + 2]
  }

  return total / (pixelCount * 3)
}

/**
 * Selects the 4-tier adaptive readability veil for blurred photo backdrops.
 */
export function getAdaptiveBlurOverlay(avgBrightness: number): string {
  if (avgBrightness < 15) {
    return 'rgba(180, 180, 180, 0.2)'
  }
  if (avgBrightness < 20) {
    return 'rgba(158, 158, 158, 0.2)'
  }
  if (avgBrightness < 40) {
    return 'rgba(128, 128, 128, 0.2)'
  }
  return 'rgba(0, 0, 0, 0.2)'
}

/**
 * Parses 3/4/6/8-digit hex color strings into RGB channels.
 * Falls back to white (#ffffff) on invalid inputs.
 */
export function parseHexColor(hex: string): RgbColor {
  if (typeof hex !== 'string') {
    return { r: 255, g: 255, b: 255 }
  }

  const trimmed = hex.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3,4}$/.test(trimmed)) {
    const r = parseInt(trimmed[0] + trimmed[0], 16)
    const g = parseInt(trimmed[1] + trimmed[1], 16)
    const b = parseInt(trimmed[2] + trimmed[2], 16)
    return { r, g, b }
  }

  if (/^[0-9a-fA-F]{6}$/.test(trimmed) || /^[0-9a-fA-F]{8}$/.test(trimmed)) {
    const r = parseInt(trimmed.slice(0, 2), 16)
    const g = parseInt(trimmed.slice(2, 4), 16)
    const b = parseInt(trimmed.slice(4, 6), 16)
    return { r, g, b }
  }

  return { r: 255, g: 255, b: 255 }
}

/**
 * Computes ITU-R BT.709 relative luminance in [0, 1].
 */
export function computeRelativeLuminance(hex: string): number {
  const { r, g, b } = parseHexColor(hex)
  return 0.2126 * (r / 255) + 0.7152 * (g / 255) + 0.0722 * (b / 255)
}

/**
 * Determines whether a hex color is light enough to require dark typography.
 */
export function isLightColor(hex: string): boolean {
  return computeRelativeLuminance(hex) > 0.55
}
