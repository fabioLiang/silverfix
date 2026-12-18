import type {
  BatchProgress,
  ExportFormat,
  ExportPipelineOptions,
  FrameConfig,
  PhotoItem,
  WorkerCustomFontPayload,
} from '../../types/studio'
import { renderFullResolution } from '../render-bridge'
import { getExportFileName, triggerBlobDownload } from './single-export'
import { createZipBlob } from './zip-writer'

interface WritableStreamLike {
  write(data: Blob | BufferSource | string): Promise<void>
  close(): Promise<void>
}

interface DirectoryHandleWithWriter {
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{ createWritable(): Promise<WritableStreamLike> }>
}

/**
 * Checks whether the File System Access API `showDirectoryPicker` is supported in the current browser.
 */
export function isDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  )
}

function buildDeduplicatedFileNames(photos: PhotoItem[], format: ExportFormat): string[] {
  const used = new Set<string>()
  const names: string[] = []

  for (const photo of photos) {
    const baseName = getExportFileName(photo.fileName, format)
    let candidate = baseName

    if (used.has(candidate.toLowerCase())) {
      const dotIndex = baseName.lastIndexOf('.')
      const stem = dotIndex > 0 ? baseName.slice(0, dotIndex) : baseName
      const ext = dotIndex > 0 ? baseName.slice(dotIndex) : ''

      let counter = 2
      while (used.has(`${stem} (${counter})${ext}`.toLowerCase())) {
        counter++
      }
      candidate = `${stem} (${counter})${ext}`
    }

    used.add(candidate.toLowerCase())
    names.push(candidate)
  }

  return names
}

function getBatchZipFileName(date = new Date()): string {
  const yyyy = String(date.getFullYear()).padStart(4, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `silverfix-batch-${yyyy}${mm}${dd}.zip`
}

function getBoundedConcurrency(maxLimit: number): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  return Math.min(Math.max(1, cores), maxLimit)
}

/**
 * Renders all photos in parallel (bounded concurrency up to 4), packages them into a standard
 * PKZIP archive with deduplicated filenames, and downloads `silverfix-batch-YYYYMMDD.zip`.
 */
export async function exportBatchAsZip(
  photos: PhotoItem[],
  config: FrameConfig,
  format: ExportFormat,
  quality: number,
  customFonts: WorkerCustomFontPayload[] | undefined,
  onProgress: (progress: BatchProgress) => void,
  signal: AbortSignal,
  exportOpts?: Partial<ExportPipelineOptions>,
): Promise<{ exported: number; cancelled: boolean }> {
  const total = photos.length

  if (signal.aborted) {
    onProgress({
      active: false,
      mode: 'zip',
      completed: 0,
      total,
      currentFileName: '',
      cancelled: true,
    })
    return { exported: 0, cancelled: true }
  }

  if (total === 0) {
    onProgress({
      active: false,
      mode: 'zip',
      completed: 0,
      total: 0,
      currentFileName: '',
      cancelled: false,
    })
    return { exported: 0, cancelled: false }
  }

  const outputNames = buildDeduplicatedFileNames(photos, format)
  const zipEntries: Array<{ name: string; data: Uint8Array } | undefined> = new Array(total)
  const concurrency = Math.min(total, getBoundedConcurrency(4))

  let nextIndex = 0
  let completed = 0

  onProgress({
    active: true,
    mode: 'zip',
    completed: 0,
    total,
    currentFileName: photos[0].fileName,
    cancelled: false,
  })

  const runWorker = async (): Promise<void> => {
    while (!signal.aborted) {
      const index = nextIndex++
      if (index >= total) {
        break
      }

      const photo = photos[index]
      onProgress({
        active: true,
        mode: 'zip',
        completed,
        total,
        currentFileName: photo.fileName,
        cancelled: false,
      })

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

      if (signal.aborted) {
        break
      }

      const arrayBuffer = await result.blob.arrayBuffer()
      if (signal.aborted) {
        break
      }

      zipEntries[index] = {
        name: outputNames[index],
        data: new Uint8Array(arrayBuffer),
      }
      completed++

      onProgress({
        active: true,
        mode: 'zip',
        completed,
        total,
        currentFileName: photo.fileName,
        cancelled: false,
      })
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runWorker()))

  if (signal.aborted) {
    onProgress({
      active: false,
      mode: 'zip',
      completed,
      total,
      currentFileName: '',
      cancelled: true,
    })
    return { exported: completed, cancelled: true }
  }

  const validEntries = zipEntries.filter(
    (entry): entry is { name: string; data: Uint8Array } => entry !== undefined,
  )

  if (validEntries.length === 0) {
    onProgress({
      active: false,
      mode: 'zip',
      completed: 0,
      total,
      currentFileName: '',
      cancelled: false,
    })
    return { exported: 0, cancelled: false }
  }

  const zipBlob = createZipBlob(validEntries)
  triggerBlobDownload(zipBlob, getBatchZipFileName())

  onProgress({
    active: false,
    mode: 'zip',
    completed: validEntries.length,
    total,
    currentFileName: '',
    cancelled: false,
  })

  return { exported: validEntries.length, cancelled: false }
}

/**
 * Prompts the user for a local directory via `showDirectoryPicker` and writes each rendered photo
 * directly into that directory with bounded concurrency (<= 2).
 */
export async function exportBatchToDirectory(
  photos: PhotoItem[],
  config: FrameConfig,
  format: ExportFormat,
  quality: number,
  customFonts: WorkerCustomFontPayload[] | undefined,
  onProgress: (progress: BatchProgress) => void,
  signal: AbortSignal,
  exportOpts?: Partial<ExportPipelineOptions>,
): Promise<{ exported: number; cancelled: boolean }> {
  const total = photos.length

  if (signal.aborted) {
    onProgress({
      active: false,
      mode: 'directory',
      completed: 0,
      total,
      currentFileName: '',
      cancelled: true,
    })
    return { exported: 0, cancelled: true }
  }

  let dirHandle: FileSystemDirectoryHandle
  try {
    dirHandle = await (
      window as unknown as {
        showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>
      }
    ).showDirectoryPicker({ mode: 'readwrite' })
  } catch (err) {
    if ((err as { name?: string } | null)?.name === 'AbortError') {
      onProgress({
        active: false,
        mode: 'directory',
        completed: 0,
        total,
        currentFileName: '',
        cancelled: true,
      })
      return { exported: 0, cancelled: true }
    }
    throw err
  }

  if (signal.aborted) {
    onProgress({
      active: false,
      mode: 'directory',
      completed: 0,
      total,
      currentFileName: '',
      cancelled: true,
    })
    return { exported: 0, cancelled: true }
  }

  if (total === 0) {
    onProgress({
      active: false,
      mode: 'directory',
      completed: 0,
      total: 0,
      currentFileName: '',
      cancelled: false,
    })
    return { exported: 0, cancelled: false }
  }

  const outputNames = buildDeduplicatedFileNames(photos, format)
  const writableDir = dirHandle as unknown as DirectoryHandleWithWriter
  const concurrency = Math.min(total, getBoundedConcurrency(2))

  let nextIndex = 0
  let completed = 0

  onProgress({
    active: true,
    mode: 'directory',
    completed: 0,
    total,
    currentFileName: photos[0].fileName,
    cancelled: false,
  })

  const runWorker = async (): Promise<void> => {
    while (!signal.aborted) {
      const index = nextIndex++
      if (index >= total) {
        break
      }

      const photo = photos[index]
      onProgress({
        active: true,
        mode: 'directory',
        completed,
        total,
        currentFileName: photo.fileName,
        cancelled: false,
      })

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

      if (signal.aborted) {
        break
      }

      const fileHandle = await writableDir.getFileHandle(outputNames[index], { create: true })
      const writable = await fileHandle.createWritable()
      try {
        await writable.write(result.blob)
      } finally {
        await writable.close()
      }

      completed++
      onProgress({
        active: true,
        mode: 'directory',
        completed,
        total,
        currentFileName: photo.fileName,
        cancelled: false,
      })
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runWorker()))

  const cancelled = signal.aborted
  onProgress({
    active: false,
    mode: 'directory',
    completed,
    total,
    currentFileName: '',
    cancelled,
  })

  return { exported: completed, cancelled }
}
