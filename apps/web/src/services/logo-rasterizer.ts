import {
  BRAND_REGISTRY,
  DEFAULT_COLOR_WALK_OPTIONS,
  DEFAULT_CORNER_MINIMAL_OPTIONS,
  DEFAULT_FILM_FRAME_OPTIONS,
  DEFAULT_LIQUID_GLASS_OPTIONS,
  DEFAULT_PALETTE_BAR_OPTIONS,
  extractTemplateTokens,
  resolveBrandInfo,
  type BrandInfo,
} from '@silverfix/core'
import type { ExifData, FrameConfig } from '../types/studio'

const MAX_RASTER_EDGE_PX = 1500
const DEFAULT_FALLBACK_WIDTH = 120
const DEFAULT_FALLBACK_HEIGHT = 40
const EXTERNAL_OR_INLINE_URL_RE = /^(data:|blob:|https?:\/\/)/i

const rasterizedAssetCache = new Map<string, Promise<Blob | null>>()

/**
 * Resolves a public static asset path against Vite's normalized BASE_URL,
 * preserving data:, blob:, http://, and https:// URLs unchanged.
 */
export function resolvePublicUrl(
  baseUrl: string = import.meta.env.BASE_URL || '/',
  assetPath = '',
): string {
  const trimmedPath = (assetPath ?? '').trim()
  if (!trimmedPath) {
    return ''
  }

  if (EXTERNAL_OR_INLINE_URL_RE.test(trimmedPath)) {
    return trimmedPath
  }

  const effectiveBase = (baseUrl || import.meta.env.BASE_URL || '/').trim() || '/'
  const trimmedBase = effectiveBase.replace(/\/+$/, '')
  const normalizedBase = trimmedBase ? `${trimmedBase}/` : '/'

  if (
    normalizedBase !== '/' &&
    (trimmedPath === trimmedBase || trimmedPath.startsWith(normalizedBase))
  ) {
    return trimmedPath
  }

  const normalizedAsset = trimmedPath.replace(/^\/+/, '')

  return `${normalizedBase}${normalizedAsset}`
}

function loadImageForRasterization(resolvedUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    if (/^https?:\/\//i.test(resolvedUrl)) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = resolvedUrl
  })
}

/**
 * Pre-rasterizes an image or SVG asset on the main thread to a crisp 3x PNG Blob
 * (capped at 1500px longest edge) so Web Workers can decode it cleanly via createImageBitmap.
 */
export async function rasterizeAssetToBlob(
  url: string,
  baseUrl: string = import.meta.env.BASE_URL || '/',
): Promise<Blob | null> {
  const resolvedUrl = resolvePublicUrl(baseUrl, url)
  if (!resolvedUrl) {
    return null
  }

  const cached = rasterizedAssetCache.get(resolvedUrl)
  if (cached) {
    return cached
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null
  }

  const task = (async (): Promise<Blob | null> => {
    try {
      const img = await loadImageForRasterization(resolvedUrl)
      if (!img) {
        return null
      }

      const naturalW = img.naturalWidth || DEFAULT_FALLBACK_WIDTH
      const naturalH = img.naturalHeight || DEFAULT_FALLBACK_HEIGHT

      let targetW = naturalW * 3
      let targetH = naturalH * 3
      const longest = Math.max(targetW, targetH)
      if (longest > MAX_RASTER_EDGE_PX) {
        const clampScale = MAX_RASTER_EDGE_PX / longest
        targetW = Math.max(1, Math.round(targetW * clampScale))
        targetH = Math.max(1, Math.round(targetH * clampScale))
      } else {
        targetW = Math.max(1, Math.round(targetW))
        targetH = Math.max(1, Math.round(targetH))
      }

      const canvas = document.createElement('canvas')
      canvas.width = targetW
      canvas.height = targetH

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        return null
      }

      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.clearRect(0, 0, targetW, targetH)
      ctx.drawImage(img, 0, 0, targetW, targetH)

      return await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((blob) => resolve(blob), 'image/png')
        } catch {
          resolve(null)
        }
      })
    } catch {
      return null
    }
  })()

  rasterizedAssetCache.set(resolvedUrl, task)
  return task
}

function enqueueBrandPaths(
  brand: BrandInfo | null | undefined,
  enqueue: (raw?: string) => void,
): void {
  if (!brand) {
    return
  }
  enqueue(brand.darkLogoPath)
  enqueue(brand.lightLogoPath)
}

function enqueueReferencedRegistryBrands(
  candidate: string | undefined,
  enqueue: (raw?: string) => void,
): void {
  const trimmed = (candidate ?? '').trim()
  if (!trimmed) {
    return
  }

  const direct = BRAND_REGISTRY[trimmed.toLowerCase()]
  if (direct) {
    enqueueBrandPaths(direct, enqueue)
    return
  }

  for (const [brandKey, brandInfo] of Object.entries(BRAND_REGISTRY)) {
    if (
      trimmed === brandInfo.darkLogoPath ||
      trimmed === brandInfo.lightLogoPath ||
      trimmed.endsWith(`/${brandInfo.darkLogoPath}`) ||
      trimmed.endsWith(`/${brandInfo.lightLogoPath}`) ||
      trimmed.includes(`logos/${brandKey}-`)
    ) {
      enqueueBrandPaths(brandInfo, enqueue)
    }
  }
}

/**
 * Collects and pre-rasterizes all logo/image assets referenced by the EXIF data and FrameConfig,
 * returning a map keyed by both raw asset strings and normalized resolved paths for worker lookup.
 */
export async function collectReferencedAssets(
  exif: ExifData,
  config: FrameConfig,
  baseUrl: string = import.meta.env.BASE_URL || '/',
): Promise<Record<string, Blob>> {
  const pendingByResolvedUrl = new Map<string, { rawUrl: string; keys: Set<string> }>()

  const enqueue = (raw?: string): void => {
    const trimmed = (raw ?? '').trim()
    if (!trimmed) {
      return
    }

    const resolved = resolvePublicUrl(baseUrl, trimmed)
    if (!resolved) {
      return
    }

    let entry = pendingByResolvedUrl.get(resolved)
    if (!entry) {
      entry = { rawUrl: trimmed, keys: new Set<string>() }
      pendingByResolvedUrl.set(resolved, entry)
    }

    entry.keys.add(trimmed)
    entry.keys.add(resolved)

    if (!EXTERNAL_OR_INLINE_URL_RE.test(trimmed)) {
      const strippedRaw = trimmed.replace(/^\/+/, '')
      if (strippedRaw) {
        entry.keys.add(strippedRaw)
      }
      const strippedResolved = resolved.replace(/^\/+/, '')
      if (strippedResolved) {
        entry.keys.add(strippedResolved)
      }
    }
  }

  const collectLayoutTemplates = (): string[] => {
    const list: string[] = []
    switch (config.layoutMode) {
      case 'centered':
        for (const line of config.templates || []) {
          if (line?.enabled && line.template) {
            list.push(line.template)
          }
        }
        break
      case 'split-bar':
        if (config.splitBar) {
          list.push(
            config.splitBar.leftPrimaryTemplate,
            config.splitBar.leftSecondaryTemplate,
            config.splitBar.rightPrimaryTemplate,
            config.splitBar.rightSecondaryTemplate,
          )
        }
        break
      case 'palette-bar':
        list.push(config.paletteBar?.captionTemplate ?? DEFAULT_PALETTE_BAR_OPTIONS.captionTemplate)
        break
      case 'color-walk':
        list.push(
          config.colorWalk?.headlineText ?? DEFAULT_COLOR_WALK_OPTIONS.headlineText,
          config.colorWalk?.sublineTemplate ?? DEFAULT_COLOR_WALK_OPTIONS.sublineTemplate,
        )
        break
      case 'film-frame':
        list.push(config.filmFrame?.captionTemplate ?? DEFAULT_FILM_FRAME_OPTIONS.captionTemplate)
        break
      case 'liquid-glass':
        list.push(
          config.liquidGlass?.primaryTemplate ?? DEFAULT_LIQUID_GLASS_OPTIONS.primaryTemplate,
          config.liquidGlass?.secondaryTemplate ?? DEFAULT_LIQUID_GLASS_OPTIONS.secondaryTemplate,
        )
        break
      case 'corner-minimal':
        list.push(
          config.cornerMinimal?.primaryTemplate ?? DEFAULT_CORNER_MINIMAL_OPTIONS.primaryTemplate,
          config.cornerMinimal?.secondaryTemplate ?? DEFAULT_CORNER_MINIMAL_OPTIONS.secondaryTemplate,
        )
        break
      case 'freeform':
        for (const layer of config.freeform?.layers || []) {
          if (layer?.kind === 'text' && layer.template) {
            list.push(layer.template)
          }
        }
        break
    }
    return list.filter((tpl): tpl is string => typeof tpl === 'string' && tpl.trim().length > 0)
  }

  const brandInfo = resolveBrandInfo(exif.Make, exif.Model)
  const overrideMake = config.fieldOverrides?.Make?.value
  const overrideModel = config.fieldOverrides?.Model?.value
  const overrideBrandInfo =
    overrideMake || overrideModel ? resolveBrandInfo(overrideMake, overrideModel) : null
  const mergedBrandInfo = resolveBrandInfo(overrideMake || exif.Make, overrideModel || exif.Model)

  const enqueueAllResolvedBrands = (): void => {
    enqueueBrandPaths(brandInfo, enqueue)
    enqueueBrandPaths(overrideBrandInfo, enqueue)
    enqueueBrandPaths(mergedBrandInfo, enqueue)
  }

  // Always enqueue resolved brand SVGs (both dark & light) across all 8 layout modes
  const hasFreeformBrandLogo =
    config.layoutMode === 'freeform' &&
    Boolean(config.freeform?.layers?.some((layer) => layer?.kind === 'brand-logo'))
  const needsExplicitBrandEmblem =
    (config.layoutMode === 'liquid-glass' && config.liquidGlass?.showBrandLogo !== false) ||
    (config.layoutMode === 'corner-minimal' && config.cornerMinimal?.showBrandLogo !== false) ||
    (config.layoutMode === 'split-bar' && config.splitBar?.showBrandLogo !== false) ||
    hasFreeformBrandLogo ||
    config.layoutMode === 'palette-bar' ||
    config.layoutMode === 'color-walk' ||
    config.layoutMode === 'film-frame' ||
    config.layoutMode === 'centered'

  if (needsExplicitBrandEmblem) {
    enqueueAllResolvedBrands()
  }

  // Enqueue custom seal stamp images (freeform seal layers & global seal overlay)
  if (config.layoutMode === 'freeform' && config.freeform?.layers) {
    for (const layer of config.freeform.layers) {
      if (layer?.kind === 'seal' && layer.sealImageUrl) {
        enqueue(layer.sealImageUrl)
      }
    }
  }
  if (config.seal?.enabled && config.seal.imageUrl) {
    enqueue(config.seal.imageUrl)
  }

  const allFieldOverrides = [
    ...Object.values(config.fieldOverrides || {}),
    ...(config.customFields || []),
  ]

  // Scan active layout templates (including defaults for palette-bar / color-walk / film-frame /
  // liquid-glass / corner-minimal) so any {Make} or custom image field token is pre-rasterized.
  const activeTemplates = collectLayoutTemplates()
  for (const template of activeTemplates) {
    enqueueReferencedRegistryBrands(template, enqueue)
    const tokens = extractTemplateTokens(template)
    for (const token of tokens) {
      if (token.key === 'Make') {
        enqueueAllResolvedBrands()
      }
      const field =
        config.fieldOverrides?.[token.key] ??
        config.customFields?.find((f) => f.key === token.key || f.label === token.key)
      if (field?.type === 'image') {
        enqueue(field.darkImageUrl)
        enqueue(field.lightImageUrl)
        enqueue(field.value)
      }
      const exifVal = exif[token.key]
      if (exifVal) {
        enqueueReferencedRegistryBrands(exifVal, enqueue)
      }
    }
  }

  for (const field of allFieldOverrides) {
    if (!field) {
      continue
    }
    if (field.type === 'image') {
      enqueue(field.darkImageUrl)
      enqueue(field.lightImageUrl)
      enqueue(field.value)
    }
    enqueueReferencedRegistryBrands(field.value, enqueue)
    enqueueReferencedRegistryBrands(field.darkImageUrl, enqueue)
    enqueueReferencedRegistryBrands(field.lightImageUrl, enqueue)
  }

  for (const val of Object.values(exif)) {
    enqueueReferencedRegistryBrands(val, enqueue)
  }

  const entries = Array.from(pendingByResolvedUrl.values())
  if (entries.length === 0) {
    return {}
  }

  const rasterized = await Promise.all(
    entries.map(async ({ rawUrl, keys }) => {
      const blob = await rasterizeAssetToBlob(rawUrl, baseUrl)
      return { blob, keys }
    }),
  )

  const result: Record<string, Blob> = {}
  for (const { blob, keys } of rasterized) {
    if (!blob) {
      continue
    }
    for (const key of keys) {
      result[key] = blob
    }
  }

  return result
}
