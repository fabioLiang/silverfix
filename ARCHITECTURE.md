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

## 5. v2.0 Architecture Evolution (M5 – M7)

SilverFix v2.0 extends the pure-frontend kernel without breaking v1.0 presets (`schemaVersion: 1 | 2`) or inflating the initial bundle. Full benchmark matrices, MIT/Apache-2.0 library selections, and TypeScript contract extensions are documented in [docs/v2-roadmap.md](./docs/v2-roadmap.md) and tracked in [docs/tickets/M5-M7.md](./docs/tickets/M5-M7.md):

- **Lossless Metadata & ICC Binary Injector (M5)**: Extracts original JPEG `APP1` (EXIF) and `APP2` (ICC) segments before Canvas compositing and re-injects them post-encode in pure TypeScript—preserving Display P3 / AdobeRGB profiles and camera metadata while resetting TIFF `Orientation = 1` to prevent double rotation. Paired with native `display-p3` Canvas context fallback and a dual CJK/Latin font stack.
- **Extended Editorial Layout Engines & Progressive Downsampling (M6)**: Adds `palette-bar` (MMCQ dominant color swatches), `color-walk`, `film-frame` (35mm/120 & Polaroid), `liquid-glass`, and `corner-minimal` layouts (expanding to 18–24 presets), alongside multi-step progressive downsampling and subtle unsharp masking for crisp web-sized exports.
- **Lazy Ultra HDR Gain Map & Next-Gen Decoders (M7)**: Dynamically `import()`s `@monogrid/gainmap-js` (MIT) only when Ultra HDR Gain Maps are detected, adds lazy HEIC decoding and zero-WASM RAW embedded preview extraction, plus social 9-grid slicing and lazy offline GPS city reverse-geocoding.
