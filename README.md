# SilverFix

**English** | [简体中文](./README.zh-CN.md)

> **SilverFix · Photo Watermark Studio**  
> **Live Web Studio (GitHub Pages)**: <https://fabioliang.github.io/silverfix/>

An open-source (**MIT**), **100% client-side** photography EXIF watermark and darkroom frame studio. All EXIF parsing, adaptive blur computation, template typography, and full-resolution image compositing run strictly inside your browser—with zero server uploads, real-time preview, and zero generational quality loss.

---

## Recent Updates

### v2.0 (Latest)
- **Release Date**: `2026-12-18`
- **What's New**:
  - **7 Frame Engines & 20 Categorized Presets** (Classic, Palette, Editorial, Glass, Minimal): added Palette Bar with interactive MMCQ swatch customization, Color Walk, 35mm Film / Polaroid / Gallery Hairline, Liquid Glass, and Corner Minimal.
  - **Image Quality & Color Pipeline**: lossless binary EXIF & ICC profile re-injection (JPEG / PNG / WebP) with `Orientation=1` reset and GPS stripped by default; Display P3 wide gamut; Ultra HDR Gain Map preservation; progressive downsampling/sharpening and deterministic film grain.
  - **Pro Ingest & Social Export**: direct ZIP archive import, zero-WASM fast RAW preview (`.CR3` / `.NEF` / `.ARW` / `.RAF` / `.DNG`, etc.) & native HEIC decode, offline 274-city GPS `{Location}` resolver, and 3×3 social 9-grid slicer with ZIP bundle export.
  - **Typography & Studio Ergonomics**: dual CJK/Latin font pairing, per-photo style override with **"Sync to All"**, slider double-click reset, and 88 core unit specs.

### v1.0 (Initial Release · M1–M4)
- **Release Date**: `2026-12-15`
- **What's New**:
  - **100% Client-Side Darkroom Studio**: zero-upload browser pipeline with single-pass lossless Canvas2D compositing and 3-pass separable BoxBlur.
  - **Dual Classic Engines & 6 Built-in Presets**: Centered Blur Frame & Classic Split-Bar (Leica/Xiaomi style), 32 vector SVG brand logos across 16+ camera makers, 15-field EXIF normalization & inline live editor.
  - **Custom Assets & Batch Workflow**: visual watermark template & custom field editor, IndexedDB local persistence (custom fonts/logos/presets), multi-worker batch ZIP / File System Access folder export, bilingual UI, and mobile PWA.

---

## Highlights & Feature Matrix (v2.0)

- **100% Client-Side & Private**: Powered by `OffscreenCanvas` / `Canvas2D`, `exifr`, Web Workers, and IndexedDB. Your photographs never leave your device.
- **Single-Pass Lossless Compositing, EXIF/ICC & Ultra HDR Preservation**:
  - Renders directly from original decoded pixels onto the destination canvas with progressive multi-step downsampling + subtle sharpness and encodes once on export (`JPEG`, `PNG`, or `WebP`).
  - Pure-TypeScript MIT lossless JPEG `APP1` (EXIF, with mandatory `Orientation=1` reset & optional GPS privacy strip), `APP2` (ICC Profile), Display P3 wide-gamut canvas pipeline, and lazy-loaded Ultra HDR Gain Map preservation.
- **7 Editorial Frame Engines & 20 Curated Presets**:
  - `Centered` (aspect ratio lock/swap & portrait-to-landscape expansion), `Split-Bar` (classic Leica / Xiaomi bottom bar), `Palette Bar` (MMCQ dominant color swatches), `Color Walk`, `Film / Polaroid / Gallery Hairline`, `Liquid Glass`, and `Corner Minimal`.
  - 3-pass O(W×H) adaptive blur, ITU-R BT.709 solid paper contrast auto-detection (32 vector brand SVGs across 16+ brands), `palette-gradient` backdrops, and deterministic film grain.
- **Pro Darkroom Workbench & Typography**:
  - Real-time 3-pane studio (`dark` 18% matte gray & `light` archival paper), zoom/pan & draggable Before/After curtain, dual CJK/Latin typography stack, custom `.ttf/.otf/.woff2` uploads, and schema-validated (`.silverfix.json`, `schemaVersion: 1 | 2`) preset sharing.
  - Visual multi-line template & custom field editor, interactive MMCQ swatch editor, per-photo independent style overrides & **"Sync to All"**, inline per-photo EXIF/logo overrides, and slider double-click reset.
- **Multi-Format Ingest, Offline GPS & Social Export**:
  - Ingest JPEG / PNG / WebP, drag-and-drop PKZIP archives, zero-WASM camera RAW embedded previews (`CR2` / `NEF` / `ARW` / `DNG` / `RAF` / `ORF`), and native HEIC.
  - Lazy-loaded offline 274-city GPS `{Location}` reverse-geocoding, concurrent batch PKZIP / File System Access directory export, Social 9-Grid / multi-panel ZIP slicer, instant `中文 / EN` switching, responsive mobile `<1024px` dock UI, and offline PWA.

---

## Architecture & Design Docs

- **Product & Runtime Architecture**: [ARCHITECTURE.md](./ARCHITECTURE.md)
- **Visual Direction & CSS Token Isolation**: [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) *(All theme colors and font tokens live inside [apps/web/src/styles/theme.css](./apps/web/src/styles/theme.css) for effortless skin/font swapping.)*
- **Agent Engineering Guide**: [AGENTS.md](./AGENTS.md)
- **Milestone Ledger (M1–M4)**: [docs/tickets/M1-M4.md](./docs/tickets/M1-M4.md)
- **v2.0 Roadmap & Ticket Board (M5–M7)**: [docs/v2-roadmap.md](./docs/v2-roadmap.md) · [docs/tickets/M5-M7.md](./docs/tickets/M5-M7.md)
- **Phase 2 Native Desktop Roadmap**: [apps/desktop/README.md](./apps/desktop/README.md)

## Monorepo Structure

```text
silverfix/
├── .github/workflows/       # CI checks & GitHub Pages deployment
├── docs/tickets/            # Milestone tracking ledger (M1–M7)
├── packages/
│   └── core/                # @silverfix/core — Framework-free TS EXIF & Canvas engine
│       ├── src/types/       # Frozen shared interfaces & preset schema (v1 | v2)
│       ├── src/exif/        # exifr parser, lossless EXIF/ICC/Ultra HDR, RAW preview & offline 274-city GPS
│       ├── src/blur/        # 3-pass O(W×H) BoxBlur, MMCQ palette & BT.709 auto-contrast helpers
│       ├── src/layout/      # 7 layout engines, grid slicer & Canvas memory safety guards
│       ├── src/render/      # Editorial/split-bar/rich renderers, Display P3, resample & compositor
│       ├── src/presets/     # 20 built-in presets & validatePresetJson
│       └── tests/           # Vitest unit suites (88 passing specs)
├── apps/
│   ├── web/                 # @silverfix/web — React 19 + Vite studio UI, Workers & PWA
│   └── desktop/             # [Phase 2] Tauri v2 native wrapper spec
├── DESIGN_SYSTEM.md
├── ARCHITECTURE.md
├── AGENTS.md
├── README.md
└── README.zh-CN.md
```

## Quick Start

```bash
# Install workspace dependencies
pnpm install

# Workspace TypeScript check
pnpm -r typecheck

# Run core engine & EXIF unit tests
pnpm --filter @silverfix/core test

# Start local studio dev server
pnpm --filter @silverfix/web dev

# Production builds (root & /silverfix/ subpath)
pnpm --filter @silverfix/web build
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build
```

## Roadmap

- [x] **M1**: Monorepo scaffold, pure-frontend `@silverfix/core` engine, EXIF normalizer & 32 vector brand logos
- [x] **M2**: Darkroom 3-pane studio UI (`dark`/`light` themes), `OffscreenCanvas` preview worker, Before/After curtain, inline EXIF editor & single export
- [x] **M3**: Visual template & custom field editor, IndexedDB fonts/logos/presets, `.silverfix.json` import/export, batch ZIP / directory export, `zh-CN`/`en-US` i18n, mobile UI & PWA
- [x] **M4**: End-to-end regression audit, bilingual docs, `/silverfix/` subpath verification & Phase 2 desktop spec
- [x] **M5**: Lossless EXIF/ICC binary injection (`Orientation=1` reset + GPS privacy strip), Display P3 wide gamut, dual CJK/Latin font stack, per-photo style memory & "Sync to All", slider double-click reset & ZIP drag-and-drop import ([v2.0 Roadmap](./docs/v2-roadmap.md) · [Tickets](./docs/tickets/M5-M7.md))
- [x] **M6**: 7 editorial frame engines (`Palette Bar`, `Color Walk`, `Film / Polaroid / Gallery Hairline`, `Liquid Glass`, `Corner Minimal`), 20 curated presets, `palette-gradient` & deterministic film grain, interactive MMCQ swatch editor & progressive multi-step sharpness
- [x] **M7**: Lazy-loaded pure-TS MIT Ultra HDR Gain Map preservation, zero-WASM camera RAW embedded previews & native HEIC ingest, social 9-grid / multi-panel ZIP slicer & lazy offline 274-city GPS `{Location}` labels
- [ ] **Phase 2**: Tauri v2 native desktop app reusing `apps/web` build artifacts (RAW/DNG EXIF + ICC color profile preservation)

## Acknowledgments

Watermark layout concepts and darkroom framing aesthetics are inspired by [ggchivalrous/yiyin (壹印)](https://github.com/ggchivalrous/yiyin). SilverFix is an independent clean-room TypeScript/Canvas re-implementation released under the MIT License.

## License

[MIT](./LICENSE) © 2026 fabioLiang

---

## Support SilverFix ⭐

If you find **SilverFix** or the live web studio helpful for your photography workflow, please consider giving this repository a **⭐ Star** on GitHub — it really helps support ongoing development and maintenance!

[![GitHub Stars](https://img.shields.io/github/stars/fabioLiang/silverfix?style=social)](https://github.com/fabioLiang/silverfix)
