import { describe, expect, it } from 'vitest'
import { computeGridSlices } from '../../src/layout'

describe('Grid Slicer Geometry (computeGridSlices)', () => {
  it('computes contiguous gap-free 2x2 and 3x3 slices with exact coverage on even and odd dimensions', () => {
    const slices2x2 = computeGridSlices(1000, 800, 2, 2)
    expect(slices2x2).toHaveLength(4)
    expect(slices2x2.map((s) => s.suffix)).toEqual(['_r1c1', '_r1c2', '_r2c1', '_r2c2'])
    expect(slices2x2.map((s) => s.index)).toEqual([0, 1, 2, 3])
    for (const s of slices2x2) {
      expect(s.sw).toBe(500)
      expect(s.sh).toBe(400)
    }

    // Odd dimensions (1001x777) split 3x3 must remain strictly contiguous with zero gaps/overlaps
    const slices3x3 = computeGridSlices(1001, 777, 3, 3)
    expect(slices3x3).toHaveLength(9)
    expect(slices3x3[0].suffix).toBe('_r1c1')
    expect(slices3x3[8].suffix).toBe('_r3c3')

    for (let r = 0; r < 3; r++) {
      let rowWidthSum = 0
      for (let c = 0; c < 3; c++) {
        const cur = slices3x3[r * 3 + c]
        expect(cur.row).toBe(r)
        expect(cur.col).toBe(c)
        expect(cur.sx).toBeGreaterThanOrEqual(0)
        expect(cur.sy).toBeGreaterThanOrEqual(0)
        expect(cur.sx + cur.sw).toBeLessThanOrEqual(1001)
        expect(cur.sy + cur.sh).toBeLessThanOrEqual(777)
        rowWidthSum += cur.sw
        if (c > 0) {
          const prev = slices3x3[r * 3 + (c - 1)]
          expect(prev.sx + prev.sw).toBe(cur.sx)
        }
        if (r > 0) {
          const above = slices3x3[(r - 1) * 3 + c]
          expect(above.sy + above.sh).toBe(cur.sy)
        }
      }
      expect(rowWidthSum).toBe(1001)
    }

    let colHeightSum = 0
    for (let r = 0; r < 3; r++) {
      colHeightSum += slices3x3[r * 3].sh
    }
    expect(colHeightSum).toBe(777)
  })

  it('applies custom 4:5 tile aspect ratio crop and X/Y pan offsets (-50..50) cleanly within bounds', () => {
    // 3x1 Instagram carousel with 4:5 (0.8) tiles on a 3000x2000 photo
    // Total aspect = 3 * 0.8 / 1 = 2.4 -> fits width 3000, cropH = round(3000 / 2.4) = 1250, slackY = 750
    const centered = computeGridSlices(3000, 2000, 3, 1, { aspectRatio: 4 / 5, offsetX: 0, offsetY: 0 })
    expect(centered).toHaveLength(3)
    expect(centered[0]).toMatchObject({ sx: 0, sy: 375, sw: 1000, sh: 1250, suffix: '_r1c1' })
    expect(centered[1]).toMatchObject({ sx: 1000, sy: 375, sw: 1000, sh: 1250, suffix: '_r1c2' })
    expect(centered[2]).toMatchObject({ sx: 2000, sy: 375, sw: 1000, sh: 1250, suffix: '_r1c3' })

    const topPanned = computeGridSlices(3000, 2000, 3, 1, { aspectRatio: 4 / 5, offsetY: -50 })
    expect(topPanned[0].sy).toBe(0)
    expect(topPanned[0].sh).toBe(1250)

    const bottomPanned = computeGridSlices(3000, 2000, 3, 1, { aspectRatio: 4 / 5, offsetY: 50 })
    expect(bottomPanned[0].sy).toBe(750)
    expect(bottomPanned[0].sy + bottomPanned[0].sh).toBe(2000)

    // Wide photo cropped horizontally (1x2 vertical 4:5 tiles -> totalAspect = 0.4 on 2000x2000 -> cropW = 800, slackX = 1200)
    const leftPanned = computeGridSlices(2000, 2000, 1, 2, { aspectRatio: 4 / 5, offsetX: -50 })
    const rightPanned = computeGridSlices(2000, 2000, 1, 2, { aspectRatio: 4 / 5, offsetX: 50 })
    expect(leftPanned[0].sx).toBe(0)
    expect(leftPanned[0].sw).toBe(800)
    expect(rightPanned[0].sx).toBe(1200)
    expect(rightPanned[0].sx + rightPanned[0].sw).toBe(2000)
  })

  it('clamps out-of-range cols/rows to 1..6 and never emits out-of-bounds rectangles', () => {
    const clampedMin = computeGridSlices(600, 400, 0, -3)
    expect(clampedMin).toHaveLength(1)
    expect(clampedMin[0]).toMatchObject({ index: 0, row: 0, col: 0, sx: 0, sy: 0, sw: 600, sh: 400 })

    const clampedMax = computeGridSlices(600, 600, 10, 9)
    expect(clampedMax).toHaveLength(36)
    for (const s of clampedMax) {
      expect(s.sx).toBeGreaterThanOrEqual(0)
      expect(s.sy).toBeGreaterThanOrEqual(0)
      expect(s.sw).toBeGreaterThanOrEqual(1)
      expect(s.sh).toBeGreaterThanOrEqual(1)
      expect(s.sx + s.sw).toBeLessThanOrEqual(600)
      expect(s.sy + s.sh).toBeLessThanOrEqual(600)
    }
  })
})
