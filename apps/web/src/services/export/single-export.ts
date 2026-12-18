import type { RenderResult } from '@silverfix/core'
import type {
  ExportFormat,
  ExportPipelineOptions,
  FrameConfig,
  PhotoItem,
  WorkerCustomFontPayload,
} from '../../types/studio'
import { renderFullResolution } from '../render-bridge'

const FORMAT_EXTENSION: Record<ExportFormat, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/**
 * Builds a clean output file name with `_silverfix.<ext>` suffix matching the chosen ExportFormat.
 */
export function getExportFileName(originalName: string, format: ExportFormat): string {
  const ext = FORMAT_EXTENSION[format] || 'jpg'
  const cleaned = (originalName || '').trim()
  const leaf = cleaned.split(/[\\/]/).pop() || 'photo'
  const stem = leaf.replace(/\.[^.]+$/, '') || 'photo'
  return `${stem}_silverfix.${ext}`
}

/**
 * Triggers a browser file download for a rendered Blob and safely revokes its temporary object URL.
 */
export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') {
    return
  }

  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.style.display = 'none'

  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    document.body.removeChild(anchor)
    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 1000)
  }
}

/**
 * Renders a single PhotoItem at full native resolution and downloads it to the user's device.
 */
export async function exportSinglePhoto(
  photo: PhotoItem,
  config: FrameConfig,
  format: ExportFormat,
  quality: number,
  customFonts?: WorkerCustomFontPayload[],
  exportOpts?: Partial<ExportPipelineOptions>,
): Promise<RenderResult> {
  const result = await renderFullResolution(photo, config, {
    format,
    quality,
    customFonts,
    colorSpace: exportOpts?.colorSpace,
    preserveExif: exportOpts?.preserveExif,
    stripGps: exportOpts?.stripGps,
    preserveIccProfile: exportOpts?.preserveIccProfile,
    preserveGainMap: exportOpts?.preserveGainMap,
  })
  const fileName = getExportFileName(photo.fileName, format)
  triggerBlobDownload(result.blob, fileName)
  return result
}
