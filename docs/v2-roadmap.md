# SilverFix v2.0 Product & Architecture Roadmap (M5 – M7)

**Status**: Proposed & Locked for Phase 0 · **Target Milestones**: [M5 – M7 Ticket Board](./tickets/M5-M7.md)  
**Design Principle**: 100% client-side privacy, zero generational quality loss, strict **MIT clean-room** compliance, and progressive lazy-loading so initial bundle remains lean.

---

## 1. Competitive Benchmark Matrix

To guide SilverFix v2.0 without reinventing wheels or violating open-source licenses, we benchmarked 8 leading photography watermark & darkroom framing projects:

| Project | Stack / Runtime | License | Key Strengths Worth Absorbing | SilverFix v2.0 Absorption & Clean-Room Strategy |
| :--- | :--- | :--- | :--- | :--- |
| [`leslievan/semi-utils`](https://github.com/leslievan/semi-utils) | Python / Pillow (Desktop CLI/GUI) | Apache-2.0 | Rich classic split-bar variants, solid/blur frames, high-DPI text crispness | Already covered in v1.0; absorb refined typography rhythm & multi-step downsampling clarity in **M6** |
| [`ggchivalrous/yiyin`](https://github.com/ggchivalrous/yiyin) | Go / Web (Local App) | **GPLv3** | Original inspiration for centered blur frame, brightness-adaptive veil, 15 EXIF fields | **Clean-room only (zero GPL code copied)**; retain attribution in `README.md` |
| [`zhiweio/picseal`](https://github.com/zhiweio/picseal) | Web (Vue / Canvas) | MIT | Clean preset UX, instant brand logo matching, quick per-photo EXIF tweaking | Absorb fast preset gallery & frictionless per-photo style memory in **M5** |
| [`copicseal/copicseal`](https://github.com/copicseal/copicseal) | Web / Flutter | MIT / Open | Batch workflow, border/shadow ergonomics, ZIP drag-and-drop & slider reset UX | Absorb ZIP drag-and-drop import, slider double-click reset & batch per-photo overrides in **M5** |
| [`CakeAL/lumen-frame`](https://github.com/CakeAL/lumen-frame) | Web (Canvas / TypeScript) | MIT | **Display P3 wide gamut**, **lossless EXIF/ICC binary injection**, Ultra HDR Gain Map exploration | Core inspiration for **M5** (lossless EXIF/ICC + Orientation=1 reset, Display P3) and **M7** (lazy Ultra HDR Gain Map) |
| [`yuwenhan07/frame-studio`](https://github.com/yuwenhan07/frame-studio) | Web (React / Canvas) | MIT | **MMCQ dominant color palette bar**, Color Walk aesthetic, Film/Polaroid frames | Absorb MMCQ swatch extractor, Color Walk & Film/Polaroid layout engines in **M6** |
| [`lumos-1s/Qing-Frame-Shadow`](https://github.com/lumos-1s/Qing-Frame-Shadow) | Web (Canvas) | MIT | **Liquid Glass / frosted translucent frames**, minimalist corner overlays, social 9-grid slicing | Absorb Liquid Glass & corner minimal templates in **M6**; social grid cropper in **M7** |
| [`zhousodo/MarkLenscript`](https://github.com/zhousodo/MarkLenscript) | Web / Script | MIT | Dual CJK/Latin typography pairing, lens/focal formatting polish, offline GPS city labels | Absorb dual CJK/Latin font stack in **M5** and offline GPS reverse-geocoding in **M7** |

---

## 2. v2.0 Runtime Pipeline Architecture

```mermaid
flowchart LR
    Input["Input Files\n(JPEG / PNG / WebP / ZIP / Lazy HEIC & RAW)"]
    Input -->|"Main Thread / Worker"| Decode["Decoder Layer\n• Native ImageBitmap\n• Lazy WASM HEIC/RAW (M7)\n• Ultra HDR Gain Map Split (M7)"]
    Input -->|"Raw ArrayBuffer"| MetaExtract["Metadata & Color Extractor\n• exifr 15+ EXIF + GPS\n• Original APP1 (EXIF) & APP2 (ICC) Slices"]

    Decode & MetaExtract --> Core["@silverfix/core v2 (Framework-Free)"]
    subgraph CoreKernel["@silverfix/core v2 Pipeline"]
        ColorSpace["Color Space Manager\n(Display P3 when supported -> sRGB fallback)"]
        Palette["MMCQ Dominant Color Swatch (M6)"]
        Bg["Background Pass\n(3-Pass BoxBlur / Solid BT.709 / Liquid Glass / Film)"]
        Layout["Extended Layout Engine\n(centered | split-bar | palette-bar | color-walk | film | liquid-glass | corner)"]
        Downsample["Progressive Downsampling + Subtle Unsharp (M6)"]
        Typo["Dual CJK/Latin Font Stack + Vector Brand SVGs (M5)"]
        ColorSpace --> Bg --> Layout --> Downsample --> Typo
        Palette --> Layout
    end

    Core --> Encode["Single-Pass Canvas Encode\n(JPEG / PNG / WebP)"]
    Encode --> Inject["Pure-TS Lossless Binary Injector (M5 / M7)\n• Re-inject APP1 EXIF (Force Orientation=1)\n• Re-inject APP2 Display P3 / AdobeRGB ICC\n• Re-attach Ultra HDR Gain Map (M7)"]
    Inject --> Output["Export Adapters\n(Single / Batch PKZIP / FS Access / 9-Grid Slice)"]
```

---

## 3. MIT / Apache-2.0 Open-Source Library Reuse Policy

SilverFix v2.0 adheres strictly to **MIT / Apache-2.0 / BSD** dependencies (zero GPL/AGPL contamination) and **dynamic `import()` lazy-loading** for heavy decoders so initial page load stays fast:

| Capability | Recommended Reuse / Implementation | License | Loading Strategy | Target Milestone |
| :--- | :--- | :--- | :--- | :--- |
| EXIF & GPS Parsing | `exifr` (existing) | MIT | Core bundle | M1–M7 |
| JPEG APP1 (EXIF) & APP2 (ICC) Lossless Binary Injector | Pure-TS clean-room JPEG segment parser/injector in `@silverfix/core` (zero Canvas re-encoding; forces TIFF `Orientation = 1`) | MIT (in-house) | Core bundle (< 8 KB) | **M5** |
| Display P3 Color Space | Native `CanvasRenderingContext2DSettings.colorSpace = 'display-p3'` with runtime capability detection + sRGB fallback | Web Standard | Core bundle | **M5** |
| Dominant Color Extraction (MMCQ) | Pure-TS Median Cut (MMCQ) quantizer on downsampled `128px` buffer (or MIT `quantize`) | MIT | Core bundle (< 4 KB) | **M6** |
| Ultra HDR Gain Map (ISO 21496-1 / Google Ultra HDR) | `@monogrid/gainmap-js` | MIT | **Lazy `import()`** only when Gain Map detected | **M7** |
| HEIC / HEIF Client Decoding | `heic-to` / MIT-compatible WASM wrapper (verified license before install; fallback notice if unsupported) | MIT / BSD | **Lazy `import()`** on `.heic`/`.heif` input | **M7** |
| RAW Embedded Preview Extraction | Pure-TS TIFF/EXIF JPEG preview extractor (via `exifr.thumbnail()` / IFD offset reader) for instant zero-WASM RAW preview | MIT | Core / lazy chunk | **M7** |
| Offline GPS Reverse-Geocoding | Compact quantized GeoNames city index (CC-BY-4.0 / public-domain data chunk) + pure-TS spatial lookup | MIT + CC-BY-4.0 | **Lazy `import()`** only when GPS field enabled | **M7** |

---

## 4. Backward-Compatible TypeScript Contract Evolution (`schemaVersion: 1 | 2`)

All v1.0 `.silverfix.json` presets (`schemaVersion: 1`) MUST continue to load and validate cleanly without breaking changes. v2.0 extends `packages/core/src/types/index.ts` strictly via **additive optional fields**:

```ts
// Additive v2.0 contract extensions (frozen before M5/M6/M7 workers start)
export type SchemaVersion = 1 | 2;

export type LayoutMode =
  | 'centered'
  | 'split-bar'
  | 'palette-bar'    // M6: MMCQ color swatch footer
  | 'color-walk'     // M6: editorial color-block frame
  | 'film-frame'     // M6: 35mm / 120 film & Polaroid matte
  | 'liquid-glass'   // M6: frosted translucent glass card
  | 'corner-minimal'; // M6: unobtrusive corner EXIF overlay

export interface TypographyConfigV2 {
  latinFontFamily?: string;   // M5: e.g. 'IBM Plex Sans' / 'IBM Plex Mono'
  cjkFontFamily?: string;     // M5: e.g. 'Noto Sans SC' / system CJK fallback
}

export interface ExportMetadataOptions {
  preserveExif?: boolean;       // M5: default true; resets Orientation=1
  preserveIccProfile?: boolean; // M5: default true; preserves Display P3 / AdobeRGB ICC
  colorSpace?: 'srgb' | 'display-p3'; // M5: auto-detect Display P3 when supported
  preserveGainMap?: boolean;    // M7: Ultra HDR Gain Map re-attachment
}

export interface PhotoStyleOverride {
  photoId: string;
  configPatch: Partial<FrameConfig>; // M5: per-photo style memory
}
```

- `validatePresetJson()` accepts both `schemaVersion: 1` and `schemaVersion: 2`, normalizing missing v2 optional fields to safe v1-identical defaults.

---

## 5. Milestone Execution Summary (M5 → M6 → M7)

| Milestone | Theme | Core Deliverables | Ticket Board |
| :--- | :--- | :--- | :--- |
| **M5** | **Image Quality, Metadata Fidelity & Pro Ergonomics** | Lossless EXIF/ICC binary injection (`Orientation=1` reset), Display P3 wide-gamut canvas, dual CJK/Latin font stack, per-photo style memory, slider double-click reset, ZIP drag-and-drop import | [T5.1–T5.4](./tickets/M5-M7.md#milestone-5-m5-image-quality-lossless-exificc-display-p3--pro-ergonomics) |
| **M6** | **Editorial Frame Engines & Aesthetic Expansion** | MMCQ dominant color palette bar, Color Walk, Film/Polaroid frames, Liquid Glass, corner minimal overlay (18–24 total presets), progressive multi-step downsampling + subtle unsharp mask | [T6.1–T6.4](./tickets/M5-M7.md#milestone-6-m6-editorial-frame-engines-color-palettes--sharpness) |
| **M7** | **Next-Gen Formats, Ultra HDR & Social Workflows** | Ultra HDR Gain Map preservation (lazy `@monogrid/gainmap-js`), HEIC & RAW instant preview decoding, social 9-grid / multi-panel slicer, offline GPS city reverse-geocoding | [T7.1–T7.4](./tickets/M5-M7.md#milestone-7-m7-ultra-hdr-heicraw-decoding-social-slicer--offline-gps) |
