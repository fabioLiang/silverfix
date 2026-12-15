import { useEffect, useState } from 'react'
import {
  BUILTIN_PRESETS,
  createDefaultAssetLoader,
  parseExifFromBuffer,
  renderWatermark,
  type ParsedExifResult,
} from '@silverfix/core'

interface ShowcaseCase {
  id: string
  title: string
  sampleFile: string
  presetId: string
  note: string
}

interface RenderedCard extends ShowcaseCase {
  imageUrl: string
  width: number
  height: number
  originalWidth: number
  originalHeight: number
  renderMs: number
  exif: ParsedExifResult
  presetName: string
  presetNameEn: string
}

const SHOWCASE_CASES: ShowcaseCase[] = [
  {
    id: 'sony-classic-blur',
    title: 'Sony Sunset · Classic Blur Centered',
    sampleFile: 'samples/sample-sunset-sony.jpg',
    presetId: 'classic-blur',
    note: '3-Pass BoxBlur + 自适应蒙层 + Sony α7M4 矢量徽标',
  },
  {
    id: 'canon-cinema-landscape',
    title: 'Canon Portrait · Cinema Landscape (竖转横)',
    sampleFile: 'samples/sample-portrait-canon.jpg',
    presetId: 'cinema-landscape',
    note: '竖图自动扩展横向画布 + Canon 品牌前缀去重',
  },
  {
    id: 'nikon-night-blur',
    title: 'Nikon Night · Adaptive Dark Blur',
    sampleFile: 'samples/sample-night-nikon.jpg',
    presetId: 'classic-blur',
    note: '暗调夜景自适应亮度蒙层 + NIKON Z 6_2 -> ℤ 6 II',
  },
  {
    id: 'canon-gallery-white',
    title: 'Canon Portrait · Gallery White',
    sampleFile: 'samples/sample-portrait-canon.jpg',
    presetId: 'gallery-white',
    note: '纯白相纸装裱 + ITU-R BT.709 深色墨迹与暗色徽标自动反色',
  },
  {
    id: 'sony-split-white',
    title: 'Sony Sunset · Master Split White',
    sampleFile: 'samples/sample-sunset-sony.jpg',
    presetId: 'master-split-white',
    note: '经典徕卡/小米风无边框纯白左右双栏',
  },
  {
    id: 'nikon-split-dark',
    title: 'Nikon Night · Master Split Dark',
    sampleFile: 'samples/sample-night-nikon.jpg',
    presetId: 'master-split-dark',
    note: '经典暗房炭黑左右双栏 + 浅色矢量徽标与分割线',
  },
]

function joinBase(base: string, rel: string): string {
  const b = base.endsWith('/') ? base : `${base}/`
  const r = rel.startsWith('/') ? rel.slice(1) : rel
  return `${b}${r}`
}

async function decodeImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Failed to decode sample JPEG'))
      img.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function App() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMsg, setErrorMsg] = useState<string>('')
  const [cards, setCards] = useState<RenderedCard[]>([])

  useEffect(() => {
    let cancelled = false
    const createdUrls: string[] = []

    async function runShowcase() {
      try {
        const baseUrl = import.meta.env.BASE_URL || '/'
        const assetLoader = createDefaultAssetLoader(baseUrl)

        const sampleCache = new Map<
          string,
          { exif: ParsedExifResult; img: HTMLImageElement }
        >()

        const results: RenderedCard[] = []

        for (const item of SHOWCASE_CASES) {
          let loaded = sampleCache.get(item.sampleFile)
          if (!loaded) {
            const resp = await fetch(joinBase(baseUrl, item.sampleFile))
            if (!resp.ok) {
              throw new Error(`HTTP ${resp.status} loading ${item.sampleFile}`)
            }
            const buf = await resp.arrayBuffer()
            const exif = await parseExifFromBuffer(buf)
            const img = await decodeImageFromBlob(new Blob([buf], { type: 'image/jpeg' }))
            loaded = { exif, img }
            sampleCache.set(item.sampleFile, loaded)
          }

          const preset = BUILTIN_PRESETS.find((p) => p.id === item.presetId)
          if (!preset) {
            throw new Error(`Preset not found: ${item.presetId}`)
          }

          const rendered = await renderWatermark(loaded.img, loaded.exif.normalized, preset.config, {
            format: 'image/jpeg',
            quality: 94,
            maxPreviewEdge: 1400,
            assetBaseUrl: baseUrl,
            assetLoader,
          })

          const outUrl = URL.createObjectURL(rendered.blob)
          createdUrls.push(outUrl)

          results.push({
            ...item,
            imageUrl: outUrl,
            width: rendered.width,
            height: rendered.height,
            originalWidth: rendered.originalWidth,
            originalHeight: rendered.originalHeight,
            renderMs: rendered.renderMs,
            exif: loaded.exif,
            presetName: preset.name,
            presetNameEn: preset.nameEn,
          })
        }

        if (!cancelled) {
          setCards(results)
          setStatus('ready')
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : String(err))
          setStatus('error')
        }
      }
    }

    runShowcase()

    return () => {
      cancelled = true
      for (const u of createdUrls) {
        URL.revokeObjectURL(u)
      }
    }
  }, [])

  return (
    <div
      data-m1-status={status}
      style={{
        minHeight: '100vh',
        backgroundColor: '#0C0D10',
        color: '#ECEEF2',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        padding: '28px 32px 48px',
        boxSizing: 'border-box',
      }}
    >
      <header
        style={{
          maxWidth: '1440px',
          margin: '0 auto 24px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          borderBottom: '1px solid #23262F',
          paddingBottom: '18px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
            <span style={{ fontSize: '22px', fontWeight: 700, letterSpacing: '-0.02em' }}>
              SilverFix
            </span>
            <span style={{ fontSize: '13px', color: '#E5A04B', fontWeight: 600 }}>
              M1 Core Engine Visual Showcase
            </span>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: '13px', color: '#9CA3AF' }}>
            100% 浏览器本地 Canvas2D 单次无损合成 · 实时实测 6 组自带真实 EXIF 样片输出
          </p>
        </div>

        <div
          style={{
            fontSize: '12px',
            padding: '6px 12px',
            borderRadius: '6px',
            backgroundColor: '#14161B',
            border: '1px solid #23262F',
            color: status === 'ready' ? '#4ADE80' : status === 'error' ? '#F87171' : '#E5A04B',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {status === 'ready'
            ? `READY · ${cards.length}/6 Rendered`
            : status === 'error'
              ? `ERROR · ${errorMsg}`
              : 'Rendering sample pipeline...'}
        </div>
      </header>

      {status === 'error' && (
        <div
          style={{
            maxWidth: '1440px',
            margin: '0 auto 20px',
            padding: '14px 16px',
            borderRadius: '8px',
            backgroundColor: 'rgba(248,113,113,0.12)',
            border: '1px solid rgba(248,113,113,0.35)',
            color: '#FCA5A5',
            fontSize: '13px',
          }}
        >
          {errorMsg}
        </div>
      )}

      <main
        style={{
          maxWidth: '1440px',
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
          gap: '22px',
        }}
      >
        {cards.map((card) => (
          <article
            key={card.id}
            data-showcase-card={card.id}
            style={{
              backgroundColor: '#14161B',
              border: '1px solid #23262F',
              borderRadius: '12px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                backgroundColor: '#08090B',
                padding: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '320px',
              }}
            >
              <img
                src={card.imageUrl}
                alt={card.title}
                style={{
                  maxWidth: '100%',
                  maxHeight: '420px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            </div>

            <div style={{ padding: '14px 16px', borderTop: '1px solid #23262F' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '6px',
                }}
              >
                <strong style={{ fontSize: '14px', color: '#ECEEF2' }}>{card.title}</strong>
                <span
                  style={{
                    fontSize: '11px',
                    color: '#E5A04B',
                    backgroundColor: 'rgba(229,160,75,0.12)',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {card.presetName} · {card.renderMs}ms
                </span>
              </div>

              <div style={{ fontSize: '12px', color: '#9CA3AF', marginBottom: '8px' }}>
                {card.note}
              </div>

              <div
                style={{
                  fontSize: '11px',
                  color: '#71717A',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontVariantNumeric: 'tabular-nums',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '10px',
                }}
              >
                <span>
                  Orig: {card.originalWidth}×{card.originalHeight} → Out: {card.width}×{card.height}
                </span>
                <span>
                  EXIF: {card.exif.normalized.Make} / {card.exif.normalized.Model} ·{' '}
                  {card.exif.normalized.FocalLengthIn35mmFormat}mm f/{card.exif.normalized.FNumber}{' '}
                  {card.exif.normalized.ExposureTime}s ISO{card.exif.normalized.ISO}
                </span>
              </div>
            </div>
          </article>
        ))}
      </main>
    </div>
  )
}
