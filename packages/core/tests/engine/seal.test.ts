import { describe, expect, it } from 'vitest'
import { drawSealStamp } from '../../src/render'
import type { Canvas2DContextLike } from '../../src/types'

interface RecordedText {
  text: string
  x: number
  y: number
  font: string
  fillStyle: string
  globalAlpha: number
}

function createMockSealContext() {
  const ops: string[] = []
  const texts: RecordedText[] = []
  const fills: string[] = []
  const strokes: Array<{ strokeStyle: string; lineWidth: number }> = []

  const ctx = {
    font: '12px sans-serif',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    _stack: [] as Array<{ globalAlpha: number; fillStyle: string; strokeStyle: string }>,
    save() {
      this._stack.push({
        globalAlpha: this.globalAlpha,
        fillStyle: String(this.fillStyle),
        strokeStyle: String(this.strokeStyle),
      })
      ops.push('save')
    },
    restore() {
      const prev = this._stack.pop()
      if (prev) {
        this.globalAlpha = prev.globalAlpha
        this.fillStyle = prev.fillStyle
        this.strokeStyle = prev.strokeStyle
      }
      ops.push('restore')
    },
    beginPath() {
      ops.push('beginPath')
    },
    closePath() {
      ops.push('closePath')
    },
    rect() {
      ops.push('rect')
    },
    moveTo() {
      ops.push('moveTo')
    },
    lineTo() {
      ops.push('lineTo')
    },
    quadraticCurveTo() {
      ops.push('quadraticCurveTo')
    },
    fill() {
      fills.push(String(this.fillStyle))
      ops.push('fill')
    },
    stroke() {
      strokes.push({
        strokeStyle: String(this.strokeStyle),
        lineWidth: this.lineWidth,
      })
      ops.push('stroke')
    },
    fillText(text: string, x: number, y: number) {
      texts.push({
        text,
        x,
        y,
        font: String(this.font),
        fillStyle: String(this.fillStyle),
        globalAlpha: this.globalAlpha,
      })
      ops.push(`fillText:${text}`)
    },
  }

  return {
    ctx: ctx as unknown as Canvas2DContextLike,
    ops,
    texts,
    fills,
    strokes,
  }
}

describe('Chinese Seal / Stamp Renderer (drawSealStamp)', () => {
  it('is a no-op for empty/whitespace text or non-positive size', () => {
    const mock = createMockSealContext()
    drawSealStamp(mock.ctx, 10, 10, 64, { text: '   ', style: 'zhuwen' })
    drawSealStamp(mock.ctx, 10, 10, 0, { text: '银盐', style: 'baiwen' })
    drawSealStamp(mock.ctx, 10, 10, 64, { text: '银盐', style: 'zhuwen', opacity: 0 })
    expect(mock.ops).toHaveLength(0)
    expect(mock.texts).toHaveLength(0)
  })

  it('draws zhuwen (朱文) with vermilion border and vermilion centered 1-char text', () => {
    const mock = createMockSealContext()
    drawSealStamp(mock.ctx, 10, 20, 100, { text: '印', style: 'zhuwen', opacity: 0.85 })

    expect(mock.strokes).toHaveLength(1)
    expect(mock.strokes[0].strokeStyle.toUpperCase()).toBe('#B82924')
    expect(mock.texts).toHaveLength(1)
    expect(mock.texts[0].text).toBe('印')
    expect(mock.texts[0].fillStyle.toUpperCase()).toBe('#B82924')
    expect(mock.texts[0].x).toBeCloseTo(60, 1) // 10 + 50
    expect(mock.texts[0].y).toBeCloseTo(70, 1) // 20 + 50
    expect(mock.texts[0].globalAlpha).toBeCloseTo(0.85, 3)
  })

  it('draws baiwen (白文) with solid vermilion background and warm white carved characters', () => {
    const mock = createMockSealContext()
    drawSealStamp(mock.ctx, 0, 0, 100, { text: '银盐', style: 'baiwen' })

    expect(mock.strokes).toHaveLength(0)
    expect(mock.fills[0].toUpperCase()).toBe('#B82924')
    expect(mock.texts).toHaveLength(2)
    expect(mock.texts[0].fillStyle.toUpperCase()).toBe('#F8F4EC')
    expect(mock.texts[1].fillStyle.toUpperCase()).toBe('#F8F4EC')
    // 2 chars stacked vertically top-to-bottom on center X
    expect(mock.texts[0].text).toBe('银')
    expect(mock.texts[1].text).toBe('盐')
    expect(mock.texts[0].x).toBeCloseTo(mock.texts[1].x, 1)
    expect(mock.texts[0].y).toBeLessThan(mock.texts[1].y)
  })

  it('arranges 3-char seals with right column 2 chars and left column 1 centered char', () => {
    const mock = createMockSealContext()
    drawSealStamp(mock.ctx, 0, 0, 100, { text: '摄影印', style: 'zhuwen' })

    expect(mock.texts).toHaveLength(3)
    const [c0, c1, c2] = mock.texts
    expect(c0.text).toBe('摄')
    expect(c1.text).toBe('影')
    expect(c2.text).toBe('印')
    // Right column has larger x than left column
    expect(c0.x).toBeCloseTo(c1.x, 1)
    expect(c0.x).toBeGreaterThan(c2.x)
    expect(c0.y).toBeLessThan(c1.y)
    // Left char vertically centered between c0 and c1
    expect(c2.y).toBeCloseTo((c0.y + c1.y) / 2, 1)
  })

  it('arranges 4-char seals in traditional 2x2 right-to-left order and uses CJK serif stack', () => {
    const mock = createMockSealContext()
    drawSealStamp(mock.ctx, 0, 0, 100, { text: '银盐手作Extra', style: 'baiwen' })

    // Clamped to 4 chars max
    expect(mock.texts).toHaveLength(4)
    const [tr, br, tl, bl] = mock.texts
    expect([tr.text, br.text, tl.text, bl.text]).toEqual(['银', '盐', '手', '作'])
    // Right column > left column
    expect(tr.x).toBeCloseTo(br.x, 1)
    expect(tl.x).toBeCloseTo(bl.x, 1)
    expect(tr.x).toBeGreaterThan(tl.x)
    // Top row < bottom row
    expect(tr.y).toBeCloseTo(tl.y, 1)
    expect(br.y).toBeCloseTo(bl.y, 1)
    expect(tr.y).toBeLessThan(br.y)
    expect(tr.font).toContain('Noto Serif SC')
  })
})
