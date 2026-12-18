import type { GridSliceRect } from '../types'

export interface GridSliceOptions {
  offsetX?: number
  offsetY?: number
  aspectRatio?: number
}

/**
 * Computes contiguous integer grid slice rectangles (1..6 cols x 1..6 rows) for social carousel
 * / Instagram grid slicing with optional per-tile aspect ratio crop and X/Y pan offsets (-50..50).
 * Guarantees zero pixel gaps, zero overlaps, and strict clamping inside [0..width, 0..height].
 */
export function computeGridSlices(
  width: number,
  height: number,
  cols: number,
  rows: number,
  options?: GridSliceOptions,
): GridSliceRect[] {
  const safeW = Math.max(1, Math.round(Number.isFinite(width) ? width : 1))
  const safeH = Math.max(1, Math.round(Number.isFinite(height) ? height : 1))
  const safeCols = Math.min(6, Math.max(1, Math.round(Number.isFinite(cols) ? cols : 1)))
  const safeRows = Math.min(6, Math.max(1, Math.round(Number.isFinite(rows) ? rows : 1)))

  let cropX = 0
  let cropY = 0
  let cropW = safeW
  let cropH = safeH

  const tileAspect = options?.aspectRatio
  if (typeof tileAspect === 'number' && Number.isFinite(tileAspect) && tileAspect > 0) {
    const totalAspect = (safeCols * tileAspect) / safeRows
    const srcAspect = safeW / safeH

    if (srcAspect >= totalAspect) {
      cropH = safeH
      cropW = Math.max(1, Math.min(safeW, Math.round(safeH * totalAspect)))
    } else {
      cropW = safeW
      cropH = Math.max(1, Math.min(safeH, Math.round(safeW / totalAspect)))
    }

    const rawOffsetX = typeof options?.offsetX === 'number' && Number.isFinite(options.offsetX) ? options.offsetX : 0
    const rawOffsetY = typeof options?.offsetY === 'number' && Number.isFinite(options.offsetY) ? options.offsetY : 0
    const normX = (Math.max(-50, Math.min(50, rawOffsetX)) + 50) / 100
    const normY = (Math.max(-50, Math.min(50, rawOffsetY)) + 50) / 100

    const slackX = Math.max(0, safeW - cropW)
    const slackY = Math.max(0, safeH - cropH)

    cropX = Math.max(0, Math.min(slackX, Math.round(slackX * normX)))
    cropY = Math.max(0, Math.min(slackY, Math.round(slackY * normY)))
  }

  const colBounds: number[] = new Array(safeCols + 1)
  for (let c = 0; c <= safeCols; c++) {
    colBounds[c] = Math.max(0, Math.min(safeW, cropX + Math.round((c * cropW) / safeCols)))
  }

  const rowBounds: number[] = new Array(safeRows + 1)
  for (let r = 0; r <= safeRows; r++) {
    rowBounds[r] = Math.max(0, Math.min(safeH, cropY + Math.round((r * cropH) / safeRows)))
  }

  const slices: GridSliceRect[] = []
  for (let row = 0; row < safeRows; row++) {
    for (let col = 0; col < safeCols; col++) {
      const rawSx = colBounds[col]
      const rawSy = rowBounds[row]
      const rawSw = colBounds[col + 1] - rawSx
      const rawSh = rowBounds[row + 1] - rawSy

      const sx = Math.min(safeW - 1, Math.max(0, rawSx))
      const sy = Math.min(safeH - 1, Math.max(0, rawSy))
      const sw = Math.min(safeW - sx, Math.max(1, rawSw))
      const sh = Math.min(safeH - sy, Math.max(1, rawSh))

      slices.push({
        index: row * safeCols + col,
        row,
        col,
        sx,
        sy,
        sw,
        sh,
        suffix: `_r${row + 1}c${col + 1}`,
      })
    }
  }

  return slices
}
