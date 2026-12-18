# SilverFix Product Architecture & Technical Specification

## 1. Product Positioning

**SilverFix** (`SilverFix · Photo Watermark Studio` / `SilverFix · 在线摄影水印工具`) is a pure-frontend, privacy-first photography watermark and darkroom framing workbench. Every processing stage executes locally on the user's device, preserving original photo quality while delivering real-time interactive previews.

## 2. Runtime Dataflow Architecture

```text
User Browser (React + Zustand UI)
  ├── Local Persistence: IndexedDB (custom fonts, custom logos, saved presets) + localStorage (active config)
  ├── Preview Web Worker (debounced latest-wins queue, maxPreviewEdge <= 1600px, < 50ms target)
  └── Export Web Worker Pool (concurrency = min(hardwareConcurrency, 4), full resolution)
        │
        ▼
  @silverfix/core (Framework-free pure TypeScript kernel)
    1. EXIF Parser (exifr) & Brand/Model Normalizer
    2. Background Generator: 3-Pass O(W×H) Separable BoxBlur + Adaptive Overlay / Solid Fill
    3. Layout Geometry Engine: Centered Stack or Classic Split-Bar + Canvas Safety Guard
    4. Single-Pass Lossless Canvas2D / OffscreenCanvas Compositor
    5. Final Encoder: JPEG (adjustable quality) / PNG / WebP Blob
        │
        ▼
  Export Adapters: Single File Download | JSZip Archive | File System Access Directory Write
```

**Phase 2 Desktop Expansion (`apps/desktop`)**:
`apps/web` compiles to static HTML/JS/CSS and `@silverfix/core` is completely framework-agnostic, enabling seamless packaging with **Tauri v2** (~8–15 MB installers) while optionally bridging native RAW/HEIC decoding or native folder watchers later.

## 3. Core Technical Specifications

### 3.1 Pure-Frontend Rendering & Zero Generational Loss
- **Single-Pass Compositing**: Unlike legacy pipelines that encode intermediate JPEGs for the main image and background before final assembly, SilverFix draws directly from decoded `ImageDrawable` pixels into the final target canvas and encodes exactly once at export time.
- **Cross-Environment Canvas Abstraction**: `CanvasFactory` and `AssetLoader` allow identical execution on main-thread `HTMLCanvasElement` and Web Worker `OffscreenCanvas`.
- **Browser Memory Safety Guard (`applyCanvasSafetyGuard`)**: Automatically clamps output dimensions if either edge exceeds `maxCanvasEdge` (default `16384` px) or total pixels exceed `maxCanvasPixels` (default `100,000,000` px), scaling all geometry proportionally so mobile Safari / mobile Chrome never crash on ultra-high-megapixel exports.

### 3.2 Background Blur & Contrast Engine (`packages/core/src/blur/`)
- **Algorithm**: 3-pass separable horizontal + vertical sliding-window BoxBlur (`O(W×H)` time complexity independent of blur radius), executed on a normalized intermediate buffer (`384px` preview / `768px` export) then upscaled with `imageSmoothingQuality = 'high'`.
- **Adaptive Blur Overlay**: Samples average brightness (`0–255`) and applies a 4-tier readability veil:
  - `< 15`: `rgba(180, 180, 180, 0.2)`
  - `< 20`: `rgba(158, 158, 158, 0.2)`
  - `< 40`: `rgba(128, 128, 128, 0.2)`
  - `>= 40`: `rgba(0, 0, 0, 0.2)`
- **Solid Background Auto-Contrast**: Computes ITU-R BT.709 relative luminance (`0.2126R + 0.7152G + 0.0722B`). Colors with luminance `> 0.55` automatically select dark typography & dark brand SVG logos; darker solid colors automatically invert to crisp light typography & light brand logos unless explicitly overridden.

### 3.3 Dual Layout Geometry (`packages/core/src/layout/`)
- **Centered Stack (`centered`)**:
  - Resets target aspect ratio (`aspectRatioEnabled`), or swaps portrait dimensions to horizontal (`landscapeOutput`) when custom aspect ratio is disabled.
  - Enforces `mainImageWidthRate` (`50%–100%`, default `90%`).
  - Computes top/bottom margin from `max(minTopBottomMargin, shadowHeight)` and stacks multi-line templates bottom-up with configurable `textMargin` and bottom margin (`2.7%` of background height).
  - Draws drop shadow **before** rounded `ctx.clip()` so the outer elevation shadow is never clipped.
- **Classic Split-Bar (`split-bar`)**:
  - Supports both full-bleed edge-to-edge Leica/Xiaomi bottom bars (`mainImageWidthRate >= 99` + solid + no shadow/radius) and framed/blurred split-bar compositions.
  - Renders left primary/secondary text blocks and right brand SVG logo + hairline vertical divider + tabular EXIF parameters + lens subtitle, with automatic overflow scaling on narrow portraits.

### 3.4 EXIF Parsing & Brand Normalization (`packages/core/src/exif/`)
- **15 Built-in Fields**: `PersonalSign`, `Make`, `Model`, `LensMake`, `LensModel`, `ExposureTime`, `FNumber`, `ISO`, `FocalLength`, `FocalLengthIn35mmFormat`, `ExposureProgram`, `DateTimeOriginal`, `ExposureCompensation`, `MeteringMode`, `WhiteBalance`, plus unlimited user-defined custom fields.
- **Normalization Rules**:
  - Strips corporate suffixes (`CORPORATION`, `INC.`, `CO., LTD.`, `CAMERA AG`) from `Make`.
  - **Canon Deduplication**: Strips redundant leading `Canon ` from `Model` when `{Make}` is present in the same template line so `Canon Canon EOS R5` never occurs.
  - **Nikon Stylization**: Converts `Z` → `ℤ` and `_2`/`_3` suffixes → Roman numerals (`II`/`III`), e.g. `NIKON Z 6_2` → `ℤ 6 II`.
  - **Sony Stylization**: Formats `ILCE-` → `α` (e.g. `ILCE-7M4` → `α7M4`).
  - **Brand Assets**: 16+ vector brand pairs (`<brand>-dark.svg` & `<brand>-light.svg`) with explicit integer dimensions and `viewBox` for crisp Canvas rendering.

## 4. Package Boundary Rules

1. `@silverfix/core` MUST remain strictly framework-agnostic and free of React, Zustand, IndexedDB, or DOM global assumptions.
2. All `apps/web` public static asset lookups MUST resolve via `import.meta.env.BASE_URL` so both `/` and GitHub Pages `/silverfix/` subpaths work identically.
3. All exported presets MUST carry `schemaVersion: 1` (or backward-compatible `2` in v2.0) and pass `validatePresetJson` before entering application state.

## 5. v2.0 Architecture Evolution (M5 – M7 — Implemented)

SilverFix v2.0 extends the pure-frontend kernel while keeping full backward compatibility with v1.0 presets (`schemaVersion: 1 | 2`) and zero heavy WASM or GPL dependencies. Design rationale and completed milestone ledgers live in [docs/v2-roadmap.md](./docs/v2-roadmap.md) and [docs/tickets/M5-M7.md](./docs/tickets/M5-M7.md):

- **Pure-TS MIT Lossless EXIF, ICC & Display P3 Pipeline (M5)**: `packages/core/src/exif/metadata-injector.ts` extracts original JPEG `APP1` (EXIF) and `APP2` (ICC) segments before Canvas compositing and re-injects them post-encode in pure TypeScript—preserving Display P3 / AdobeRGB profiles and camera tags, resetting TIFF `Orientation = 1` to prevent double rotation, and supporting optional GPS privacy stripping. Paired with `packages/core/src/render/color-space.ts` (`display-p3` context preference with safe `srgb` fallback), a dual CJK/Latin typography stack, per-photo style overrides with `"Sync to All"`, slider double-click reset, and PKZIP drag-and-drop import (`apps/web/src/services/import/zip-reader.ts`).
- **7 Editorial Layout Engines, 20 Curated Presets & Progressive Sharpness (M6)**: Expands the layout architecture (`packages/core/src/layout/geometry.ts`, `packages/core/src/render/editorial-renderers.ts`, `packages/core/src/blur/palette.ts`) to **7 layout engines**—`centered`, `split-bar`, `palette-bar` (MMCQ dominant color swatches + interactive swatch overrides), `color-walk`, `film-frame` (35mm/120 film, Polaroid & gallery hairline), `liquid-glass`, and `corner-minimal`—shipping **20 curated built-in presets** validated under `schemaVersion: 1 | 2`, `palette-gradient` backdrops, deterministic film grain, and multi-step progressive downsampling with subtle unsharp masking (`packages/core/src/render/resample.ts`).
- **Pure-TS Ultra HDR, Zero-WASM RAW/HEIC, Offline 274-City GPS & Social Grid Slicer (M7)**:
  - **Lazy Ultra HDR Gain Map Preservation**: Pure-TS MIT MPF/XMP Gain Map parser & re-injector (`packages/core/src/exif/ultrahdr.ts`) loaded on demand via Vite dynamic code-splitting (`apps/web/src/services/hdr/ultrahdr-pipeline.ts` → lazy `ultrahdr-pipeline` chunk), preserving HDR highlight headroom with lossless SDR fallback.
  - **Zero-WASM RAW Previews & Native HEIC**: `packages/core/src/exif/raw-preview.ts` extracts embedded JPEG previews + EXIF directly from camera RAW formats (`CR2`, `NEF`, `ARW`, `DNG`, `RAF`, `ORF`) without WASM overhead, unified with native browser HEIC decoding inside `apps/web/src/services/decode/format-decoder.ts`.
  - **Lazy Offline 274-City GPS `{Location}` & Social Slicer**: Offline 274-city reverse-geocoding index (`packages/core/src/exif/geo.ts`, `geo-data.ts`) is dynamically code-split through `apps/web/src/services/decode/geo-resolver.ts` (lazy `geo-resolver` chunk) so the main studio bundle stays lean; `packages/core/src/layout/grid-slicer.ts` + `apps/web/src/services/export/grid-slicer-export.ts` power lossless 9-grid / multi-panel PKZIP exports.
