# SilverFix

**English** | [简体中文](./README.zh-CN.md)

> **SilverFix · Photo Watermark Studio**  
> **Live Web Studio (GitHub Pages)**: <https://fabioliang.github.io/silverfix/>

An open-source (**MIT**), **100% client-side** photography EXIF watermark and darkroom frame studio. All EXIF parsing, adaptive blur computation, template typography, and full-resolution image compositing run strictly inside your browser—with zero server uploads, real-time preview, and zero generational quality loss.

---

## Highlights & Feature Matrix

- **100% Client-Side & Private**: Powered by `OffscreenCanvas` / `Canvas2D`, `exifr`, Web Workers, and IndexedDB. Your photographs never leave your device.
- **Single-Pass Lossless Compositing**: Renders directly from original decoded pixels onto the destination canvas and encodes once on export (`JPEG`, `PNG`, or `WebP`), eliminating intermediate JPEG compression loss.
- **3-Pass O(W×H) Adaptive Blur & Solid Matte Engine**:
  - Fast sliding-window separable Gaussian-approximation blur (`384px` live preview / `768px` export normalization) + 4-tier brightness-adaptive readability veil.
  - ITU-R BT.709 solid paper contrast auto-detection automatically switches dark/light typography and 32 vector camera brand SVGs (`16+` brands).
- **Dual Frame Engines**:
  - **Centered Stack**: Rounded corners, drop shadow (drawn pre-clip), aspect ratio lock + swap (`1:1`, `4:3`, `3:2`, `16:9`, `4:5`, `9:16`), and one-click portrait-to-landscape expansion.
  - **Classic Split-Bar**: Full-bleed or framed Leica / Xiaomi bottom footer with left model/timestamp, vector emblem, hairline divider, and tabular EXIF specs.
- **Darkroom Workbench & Six Major v1.0 Upgrades**:
  1. **Real-Time 3-Pane Studio**: Calibrated 18% matte gray dark theme (Direction C+A contact-sheet filmstrip) & archival museum paper light theme (Direction B), plus zoom/pan & draggable Before/After split compare.
  2. **6 Curated Presets + JSON Import/Export**: IndexedDB custom presets + schema-validated (`.silverfix.json`) sharing.
  3. **Visual Template & Custom Field Editor**: Multi-line reordering, clickable `{Field}` token chips across all 15 EXIF tags + user-defined custom fields, per-line/per-field font & style overrides, and custom `.ttf/.otf/.woff2` font uploads.
  4. **Inline Per-Photo EXIF & Brand Overrides**: Inspect, edit, copy, or override EXIF tags and custom brand SVGs/PNGs per photo cleanly.
  5. **Concurrent Batch Export**: Built-in zero-dependency PKZIP writer (`ZIP`), File System Access local folder export (`showDirectoryPicker`), and high-DPI JPEG / PNG / WebP output.
  6. **Bilingual & Mobile-Ready PWA**: Instant `中文 / EN` switching, responsive mobile `<1024px` bottom dock/sheet UI, and offline-capable Service Worker.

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
├── docs/tickets/            # Milestone tracking ledger (M1–M4)
├── packages/
│   └── core/                # @silverfix/core — Framework-free TS EXIF & Canvas engine
│       ├── src/types/       # Frozen shared interfaces & preset schema
│       ├── src/exif/        # exifr parser, normalizer & 16-brand vector registry
│       ├── src/blur/        # 3-pass O(W×H) BoxBlur & BT.709 auto-contrast helpers
│       ├── src/layout/      # Centered & Split-Bar geometry + memory safety guards
│       ├── src/render/      # Rich slot renderer, split-bar renderer & compositor
│       ├── src/presets/     # 6 built-in presets & validatePresetJson
│       └── tests/           # Vitest unit suites (39 passing specs)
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
- [ ] **M5**: Lossless EXIF/ICC binary injection (`Orientation=1` reset), Display P3 wide gamut, dual CJK/Latin font stack, per-photo style memory, slider double-click reset & ZIP drag-and-drop import ([v2.0 Roadmap](./docs/v2-roadmap.md) · [Tickets](./docs/tickets/M5-M7.md))
- [ ] **M6**: MMCQ dominant color palette bar, Color Walk, Film/Polaroid, Liquid Glass & corner minimal engines (18–24 presets) + progressive downsampling sharpness
- [ ] **M7**: Lazy-loaded Ultra HDR Gain Map preservation, HEIC & RAW instant preview decoding, social 9-grid slicer & offline GPS city labels
- [ ] **Phase 2**: Tauri v2 native desktop app reusing `apps/web` build artifacts (RAW/DNG EXIF + ICC color profile preservation)

## Acknowledgments

Watermark layout concepts and darkroom framing aesthetics are inspired by [ggchivalrous/yiyin (壹印)](https://github.com/ggchivalrous/yiyin). SilverFix is an independent clean-room TypeScript/Canvas re-implementation released under the MIT License.

## License

[MIT](./LICENSE) © 2026 fabioLiang
