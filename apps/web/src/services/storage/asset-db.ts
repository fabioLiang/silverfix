import { parseCubeLut, type WatermarkPreset } from '@silverfix/core'
import type { StoredFontRecord, StoredLogoRecord } from '../../types/studio'

const DB_NAME = 'silverfix-assets-v1'
const DB_VERSION = 2
const STORE_FONTS = 'fonts'
const STORE_LOGOS = 'logos'
const STORE_PRESETS = 'presets'
const STORE_LUTS = 'luts'
const STORE_NAMES = [STORE_FONTS, STORE_LOGOS, STORE_PRESETS, STORE_LUTS] as const

type StoreName = (typeof STORE_NAMES)[number]

let openDbPromise: Promise<IDBDatabase | null> | null = null
const fontRegistrationPromises = new Map<string, Promise<boolean>>()

function normalizeFamilyName(family: string): string {
  return (family || '').trim().replace(/^['"]+|['"]+$/g, '').trim()
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (openDbPromise) {
    return openDbPromise
  }

  openDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null)
        return
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION)

      request.onupgradeneeded = () => {
        const db = request.result
        for (const storeName of STORE_NAMES) {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'id' })
          }
        }
      }

      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          openDbPromise = null
        }
        db.onclose = () => {
          openDbPromise = null
        }
        resolve(db)
      }

      request.onerror = () => {
        openDbPromise = null
        resolve(null)
      }

      request.onblocked = () => {
        openDbPromise = null
        resolve(null)
      }
    } catch {
      openDbPromise = null
      resolve(null)
    }
  })

  return openDbPromise
}

async function listRecords<T>(storeName: StoreName): Promise<T[]> {
  try {
    const db = await openDatabase()
    if (!db) {
      return []
    }

    return await new Promise<T[]>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const request = store.getAll()

        request.onsuccess = () => {
          const result = request.result
          resolve(Array.isArray(result) ? (result as T[]) : [])
        }
        request.onerror = () => resolve([])
        tx.onerror = () => resolve([])
        tx.onabort = () => resolve([])
      } catch {
        resolve([])
      }
    })
  } catch {
    return []
  }
}

async function putRecord<T>(storeName: StoreName, record: T): Promise<void> {
  try {
    const db = await openDatabase()
    if (!db) {
      return
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        store.put(record)

        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
      } catch {
        resolve()
      }
    })
  } catch {
    // Graceful no-op when IndexedDB is unavailable
  }
}

async function deleteRecord(storeName: StoreName, id: string): Promise<void> {
  try {
    const db = await openDatabase()
    if (!db) {
      return
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        store.delete(id)

        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
      } catch {
        resolve()
      }
    })
  } catch {
    // Graceful no-op when IndexedDB is unavailable
  }
}

export async function listFonts(): Promise<StoredFontRecord[]> {
  return listRecords<StoredFontRecord>(STORE_FONTS)
}

export async function saveFont(record: StoredFontRecord): Promise<void> {
  await putRecord(STORE_FONTS, record)
}

export async function deleteFont(id: string): Promise<void> {
  await deleteRecord(STORE_FONTS, id)
}

export async function listLogos(): Promise<StoredLogoRecord[]> {
  return listRecords<StoredLogoRecord>(STORE_LOGOS)
}

export async function saveLogo(record: StoredLogoRecord): Promise<void> {
  await putRecord(STORE_LOGOS, record)
}

export async function deleteLogo(id: string): Promise<void> {
  await deleteRecord(STORE_LOGOS, id)
}

export async function listPresets(): Promise<WatermarkPreset[]> {
  return listRecords<WatermarkPreset>(STORE_PRESETS)
}

export async function savePreset(preset: WatermarkPreset): Promise<void> {
  await putRecord(STORE_PRESETS, preset)
}

export async function deletePreset(id: string): Promise<void> {
  await deleteRecord(STORE_PRESETS, id)
}

export interface StoredCustomLut {
  id: string
  name: string
  cubeText: string
  createdAt: number
}

function generateLutId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `lut-${crypto.randomUUID()}`
  }
  return `lut-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Validates `.cube` 3D LUT syntax via `@silverfix/core` `parseCubeLut` and persists it in IndexedDB.
 * Throws if the `.cube` content is invalid so callers can surface a validation error.
 */
export async function saveCustomLut(name: string, cubeText: string): Promise<StoredCustomLut> {
  const parsed = parseCubeLut(cubeText)
  const resolvedName = name.trim() || parsed.title?.trim() || 'Custom LUT'
  const record: StoredCustomLut = {
    id: generateLutId(),
    name: resolvedName,
    cubeText,
    createdAt: Date.now(),
  }
  await putRecord(STORE_LUTS, record)
  return record
}

export async function listCustomLuts(): Promise<StoredCustomLut[]> {
  const records = await listRecords<StoredCustomLut>(STORE_LUTS)
  return records.sort((a, b) => b.createdAt - a.createdAt)
}

export async function deleteCustomLut(id: string): Promise<void> {
  await deleteRecord(STORE_LUTS, id)
}

function isFontFamilyLoadedInDocument(family: string): boolean {
  if (typeof document === 'undefined' || !document.fonts) {
    return false
  }
  for (const existing of document.fonts) {
    if (normalizeFamilyName(existing.family) === family && existing.status === 'loaded') {
      return true
    }
  }
  return false
}

/**
 * Registers a StoredFontRecord into document.fonts safely without duplicating already-loaded
 * families or detaching the stored ArrayBuffer.
 */
export async function registerFontInDocument(record: StoredFontRecord): Promise<boolean> {
  if (typeof document === 'undefined' || !document.fonts || typeof FontFace === 'undefined') {
    return false
  }

  const family = normalizeFamilyName(record.family)
  if (!family || !record.buffer || record.buffer.byteLength === 0) {
    return false
  }

  if (isFontFamilyLoadedInDocument(family)) {
    return true
  }

  const inFlight = fontRegistrationPromises.get(family)
  if (inFlight) {
    return inFlight
  }

  const task = (async (): Promise<boolean> => {
    try {
      const face = new FontFace(family, record.buffer.slice(0))
      const loaded = await face.load()
      if (!isFontFamilyLoadedInDocument(family)) {
        document.fonts.add(loaded)
      }
      return true
    } catch {
      return false
    } finally {
      fontRegistrationPromises.delete(family)
    }
  })()

  fontRegistrationPromises.set(family, task)
  return task
}

/**
 * Loads all user fonts stored in IndexedDB and registers each one in document.fonts.
 */
export async function loadAndRegisterAllFonts(): Promise<StoredFontRecord[]> {
  const records = await listFonts()
  await Promise.all(records.map((record) => registerFontInDocument(record)))
  return records
}
