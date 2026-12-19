<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/hero-light.svg" />
  <img alt="SilverFix — 100% Client-Side Photography EXIF Watermark & Darkroom Frame Studio" src="./docs/assets/hero-dark.svg" width="100%" />
</picture>

<br /><br />

[![Live Studio](https://img.shields.io/badge/Live_Studio-Launch-181A20?style=flat-square&logo=githubpages&logoColor=white)](https://fabioliang.github.io/silverfix/)
[![CI](https://img.shields.io/github/actions/workflow/status/fabioLiang/silverfix/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/fabioLiang/silverfix/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C9A87C?style=flat-square)](./LICENSE)
[![Privacy](https://img.shields.io/badge/Privacy-100%25_Client--Side-2EA043?style=flat-square)](#why-silverfix)
[![Brands](https://img.shields.io/badge/Brands-22_%C2%B7_44_SVGs-3D6B99?style=flat-square)](#brands)
[![Tests](https://img.shields.io/badge/Tests-89_Specs_Passing-2EA043?style=flat-square)](#technical-reference)
[![GitHub Stars](https://img.shields.io/github/stars/fabioLiang/silverfix?style=social)](https://github.com/fabioLiang/silverfix)

<p>
  Open-source, zero-upload photography EXIF watermark &amp; gallery frame studio — parse metadata, compute adaptive darkroom blur, and export lossless full-resolution composites entirely in your browser.
</p>

<p>
  <a href="https://fabioliang.github.io/silverfix/"><strong>Launch Live Studio</strong></a>
  &nbsp;·&nbsp;
  <a href="#showcase"><strong>Showcase</strong></a>
  &nbsp;·&nbsp;
  <a href="#recent-updates"><strong>Recent Updates</strong></a>
  &nbsp;·&nbsp;
  <a href="#brands"><strong>Brands</strong></a>
  &nbsp;·&nbsp;
  <a href="#quick-start"><strong>Quick Start</strong></a>
  &nbsp;·&nbsp;
  <a href="#roadmap"><strong>Roadmap</strong></a>
</p>

<p>
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

</div>

---

<a id="studio-preview"></a>

## Darkroom Studio Preview

Switch effortlessly between **18% matte gray darkroom** and **archival paper light** themes with real-time Web Worker rendering, zoom/pan, and a draggable Before/After curtain.

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/studio-dark.webp" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/studio-light.webp" />
    <img alt="SilverFix Darkroom Studio 3-pane interface" src="./docs/assets/studio-dark.webp" width="100%" />
  </picture>
</div>

<details>
  <summary><strong>📱 View Mobile Studio Layout (&lt;1024px Dock UI)</strong></summary>
  <br />
  <div align="center">
    <img alt="SilverFix mobile responsive dock UI" src="./docs/assets/studio-mobile.webp" width="260" />
    <br />
    <sub>Touch-friendly bottom dock with instant filmstrip switching, preset picker, inline EXIF editor, and export sheet.</sub>
  </div>
</details>

---

<a id="why-silverfix"></a>

## Why SilverFix?

| | | |
| :--- | :--- | :--- |
| **🔒 Zero-Upload Privacy**<br />All EXIF parsing, blur computation, typography, and Canvas compositing run strictly inside your browser via Web Workers &amp; IndexedDB. Photos never leave your device. | **🎞️ Lossless EXIF / ICC &amp; Ultra HDR**<br />Single-pass Canvas encoding with pure-TS binary `APP1` (EXIF, `Orientation=1` reset, optional GPS strip) &amp; `APP2` (ICC) re-injection, Display P3 wide gamut, and Ultra HDR Gain Map preservation. | **🖼️ 7 Frame Engines &amp; 20 Presets**<br />From classic blur mats and Leica/Xiaomi split bars to MMCQ dominant color palettes, 35mm film strips, Polaroid, gallery hairlines, Liquid Glass, and corner minimalism. |
| **🏷️ 22 Brands · 44 Vector SVGs**<br />Matched light &amp; dark canvas-safe SVG wordmarks for 22 camera, lens, drone, action-cam, and smartphone brands — plus local custom SVG/PNG logo uploads saved in IndexedDB. | **📦 Batch ZIP / Folder &amp; 9-Grid**<br />Import folders, PKZIP archives, HEIC, or fast zero-WASM RAW previews (`.CR3`/`.NEF`/`.ARW`/`.RAF`/`.DNG`). Export full-res batches via PKZIP, direct disk write, or 3×3 social slicer. | **🌐 Offline PWA &amp; Bilingual UI**<br />Installable offline-first Progressive Web App with instant `EN / 中文` switching, offline 274-city GPS `{Location}` resolver, dual CJK/Latin font pairing, and per-photo style memory. |

---

<a id="showcase"></a>

## Frame Engine Showcase

Real full-pipeline renders exported directly from SilverFix's built-in sample photographs:

<table>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-centered-blur.jpg" alt="Centered Blur Frame rendered with Sony α7M4" width="100%" /><br />
      <strong>Centered Blur Frame</strong><br />
      <sub>3-pass O(W×H) adaptive blur with rounded elevation shadow</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-split-bar.jpg" alt="Classic Split-Bar rendered with Canon EOS R5" width="100%" /><br />
      <strong>Classic Split-Bar</strong><br />
      <sub>Full-bleed Leica/Xiaomi-style bottom bar with crisp EXIF alignment</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-palette-bar.jpg" alt="Palette Bar rendered with Sony α7M4" width="100%" /><br />
      <strong>Palette Bar</strong><br />
      <sub>Interactive MMCQ dominant color swatches &amp; hex labels</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-film-35mm.jpg" alt="35mm Film Frame rendered with Nikon Z 6 II" width="100%" /><br />
      <strong>35mm Film Frame</strong><br />
      <sub>Sprocket perforation border, Kodak Portra stock tags &amp; subtle grain</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-liquid-glass.jpg" alt="Liquid Glass capsule rendered with Canon EOS R5" width="100%" /><br />
      <strong>Liquid Glass</strong><br />
      <sub>Translucent frosted capsule floating cleanly over high-res imagery</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-color-walk.jpg" alt="Color Walk header rendered with Sony α7M4" width="100%" /><br />
      <strong>Color Walk</strong><br />
      <sub>Editorial color-band strip pairing extracted tones with custom title</sub>
    </td>
  </tr>
</table>

<sub>Plus <strong>Corner Minimal</strong> — 7 layout engines and 20 curated presets in total, all customizable and exportable as validated <code>.silverfix.json</code> files.</sub>

---

<a id="brands"></a>

## Supported Brands (22 Brands · 44 Vector SVGs)

Every built-in brand ships paired **dark** and **light** canvas-safe vector SVGs that automatically adapt to background luminance via ITU-R BT.709 contrast detection:

| Category | Count | Included Vector Brand Marks |
| :--- | :---: | :--- |
| **Cameras** | `12` | Canon · Sony · Nikon · Fujifilm · Leica · Hasselblad · Panasonic · Olympus · Pentax · Ricoh · Sigma · Kodak |
| **Optics / Drone / Action** | `4` | ZEISS · DJI · Insta360 · GoPro |
| **Smartphones** | `6` | Apple · Xiaomi · vivo · OPPO · HUAWEI · Samsung |

> **Need another mark?** Upload any custom SVG or PNG emblem directly inside the Studio — it stays stored locally in IndexedDB and works identically across batch exports.

---

<a id="recent-updates"></a>

## Recent Updates

### v2.1 *(Latest)*
- **Release Date**: `2026-12-19`
- **What's New**:
  - **Build &amp; Bundle Optimization**: Added Rollup manual chunk splitting, reducing the main app chunk from `609 kB` down to `310 kB` with **zero Vite build warnings**.
  - **6 New Brand Vector Sets**: Added **HUAWEI (XMAGE)**, **Insta360**, **ZEISS**, **Samsung**, **GoPro**, and **Kodak**, expanding built-in coverage to **22 brands / 44 dark &amp; light SVGs**.
  - **Gallery-Grade GitHub Homepage**: Dual-theme vector hero banners, real dark/light/mobile studio captures, 6-engine showcase gallery, clean `<details>` technical reference, and M8–M10 ticket ledger.

### v2.0
- **Release Date**: `2026-12-18`
- **What's New**:
  - **7 Frame Engines &amp; 20 Curated Presets**: Added `Palette Bar` (interactive MMCQ swatches), `Color Walk`, `35mm Film / Polaroid / Gallery Hairline`, `Liquid Glass`, and `Corner Minimal`.
  - **Lossless Metadata &amp; Wide Gamut**: Pure-TS binary EXIF/ICC re-injection (`Orientation=1` reset, GPS privacy strip by default), Display P3 canvas pipeline, Ultra HDR Gain Map preservation, progressive downsampling sharpening, and deterministic film grain.
  - **Pro Ingest, Offline GPS &amp; Social Export**: Direct PKZIP import, zero-WASM camera RAW previews (`.CR3`/`.NEF`/`.ARW`/`.RAF`/`.DNG`), native HEIC decode, lazy offline 274-city GPS `{Location}` labels, and 3×3 social 9-grid ZIP slicer.
  - **Studio Ergonomics**: Dual CJK/Latin typography pairing, per-photo style override with **"Sync to All"**, and slider double-click reset.

<details>
  <summary><strong>v1.0</strong> — <code>2026-12-15</code> (Initial Release · M1–M4)</summary>
  <ul>
    <li><strong>100% Client-Side Darkroom Studio</strong>: Zero-upload browser pipeline with single-pass lossless Canvas2D compositing and 3-pass separable BoxBlur.</li>
    <li><strong>Dual Classic Engines &amp; 6 Built-in Presets</strong>: Centered Blur Frame &amp; Classic Split-Bar (Leica/Xiaomi style), 16 camera brands (32 SVGs), 15-field EXIF normalization &amp; inline live editor.</li>
    <li><strong>Custom Assets &amp; Batch Workflow</strong>: Visual template &amp; custom field editor, IndexedDB local persistence (fonts/logos/presets), multi-worker batch ZIP / File System Access folder export, bilingual UI, and mobile PWA.</li>
  </ul>
</details>

---

<a id="technical-reference"></a>

## Technical Reference

<details>
  <summary><strong>🏗️ Runtime Architecture Diagram</strong></summary>
  <br />

```mermaid
flowchart TD
    UI["Browser Studio UI<br/>(React 19 · CSS Design Tokens · useSyncExternalStore)"]
    IDB["IndexedDB + localStorage<br/>(Fonts · Logos · Presets · Config)"]
    PW["Preview Web Worker<br/>(Latest-wins · ≤1600px)"]
    EP["Export Worker Pool<br/>(min(cores, 4) · Full Resolution)"]
    CORE["@silverfix/core<br/>(Framework-free Pure TypeScript Kernel)"]
    EXIF["1. EXIF / RAW / ICC / Ultra HDR<br/>(exifr · Lossless Binary Injector)"]
    BLUR["2. Backdrop Engine<br/>(3-Pass BoxBlur · MMCQ · BT.709)"]
    GEO["3. 7 Layout Engines<br/>(+ Canvas Memory Safety Guard)"]
    COMP["4. Single-Pass Compositor<br/>(Display P3 / sRGB · Unsharp Mask)"]
    ENC["5. Final Encoder<br/>(JPEG / PNG / WebP Blob)"]
    OUT["Export Adapters<br/>Single File · Pure-TS PKZIP · FS Access · 9-Grid Slicer"]

    UI <--> IDB
    UI --> PW
    UI --> EP
    PW --> CORE
    EP --> CORE
    CORE --> EXIF --> BLUR --> GEO --> COMP --> ENC --> OUT
```

</details>

<details>
  <summary><strong>📁 Monorepo Structure</strong></summary>
  <br />

```text
silverfix/
├── .github/workflows/       # CI checks (ci.yml) & GitHub Pages deploy (deploy-pages.yml)
├── docs/
│   ├── agent-workflow/      # Agent workflow architecture decisions (v1.1)
│   ├── assets/              # Dual-theme SVG hero banners, studio captures & showcase exports
│   ├── tickets/             # Milestone tracking ledger (M1–M4, M5–M7, M8–M10)
│   └── v2-roadmap.md        # SilverFix v2.0 product & technical roadmap
├── scripts/                 # Unified Hard-Gate runner (verify-gates.sh) & read-only pulse script
├── packages/
│   └── core/                # @silverfix/core — Framework-free TS EXIF & Canvas engine
│       ├── src/types/       # Frozen shared contracts & preset schema (v1 | v2)
│       ├── src/exif/        # exifr parser, brand registry (22), lossless EXIF/ICC/Ultra HDR, RAW & offline GPS
│       ├── src/blur/        # 3-pass O(W×H) BoxBlur, MMCQ palette & BT.709 auto-contrast helpers
│       ├── src/layout/      # 7 layout engines, grid slicer & Canvas memory safety guards
│       ├── src/render/      # Editorial/split-bar/rich renderers, Display P3, resample & compositor
│       ├── src/presets/     # 20 built-in presets & validatePresetJson
│       └── tests/           # Vitest unit suites (89 passing specs)
├── apps/
│   ├── web/                 # @silverfix/web — React 19 + Vite 6 darkroom UI, Workers & PWA
│   │   └── public/logos/    # 44 canvas-safe dark/light SVG brand logos (22 brands)
│   └── desktop/             # [Phase 2 / M10] Tauri v2 native wrapper spec
├── DESIGN_SYSTEM.md         # Visual direction & CSS Design Token isolation
├── ARCHITECTURE.md          # Detailed product & technical design reference
├── AGENTS.md                # Multi-agent engineering & compliance guide
├── README.md
└── README.zh-CN.md
```

</details>

<a id="quick-start"></a>

<details open>
  <summary><strong>⚡ Quick Start &amp; Verification Commands</strong></summary>
  <br />

```bash
# Install workspace dependencies
pnpm install

# Start local studio dev server
pnpm --filter @silverfix/web dev

# Run all 4 Hard Gates (typecheck, core tests, root & /silverfix/ builds)
bash scripts/verify-gates.sh

# Or run individual commands:
pnpm -r typecheck
pnpm --filter @silverfix/core test
pnpm --filter @silverfix/web build
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build
```

</details>

<details>
  <summary><strong>📚 Documentation &amp; Engineering Links</strong></summary>
  <br />

- **Product &amp; Runtime Architecture**: [ARCHITECTURE.md](./ARCHITECTURE.md)
- **Visual Direction &amp; CSS Token Isolation**: [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) *(All theme colors &amp; font tokens live in [apps/web/src/styles/theme.css](./apps/web/src/styles/theme.css).)*
- **Agent Engineering Guide**: [AGENTS.md](./AGENTS.md)
- **Milestone Ledgers**: [M1–M4](./docs/tickets/M1-M4.md) · [M5–M7](./docs/tickets/M5-M7.md) · [M8–M10](./docs/tickets/M8-M10.md)
- **v2.0 Roadmap**: [docs/v2-roadmap.md](./docs/v2-roadmap.md)
- **Agent Workflow Spec**: [Fabio-Agent-Architecture-v1.1.md](./docs/agent-workflow/Fabio-Agent-Architecture-v1.1.md)
- **Desktop Wrapper Spec**: [apps/desktop/README.md](./apps/desktop/README.md)

</details>

---

<a id="roadmap"></a>

## Roadmap

- [x] **M1**: Monorepo scaffold, pure-frontend `@silverfix/core` engine, EXIF normalizer & vector brand logos
- [x] **M2**: Darkroom 3-pane studio UI (`dark`/`light` themes), `OffscreenCanvas` preview worker, Before/After curtain, inline EXIF editor & single export
- [x] **M3**: Visual template & custom field editor, IndexedDB assets, `.silverfix.json` presets, batch ZIP / folder export, `zh-CN`/`en-US` i18n, mobile UI & PWA
- [x] **M4**: End-to-end regression audit, bilingual docs, `/silverfix/` subpath verification & Phase 2 desktop spec
- [x] **M5**: Lossless EXIF/ICC binary injection (`Orientation=1`, GPS privacy strip), Display P3 wide gamut, dual CJK/Latin fonts, per-photo style memory & ZIP drag-and-drop
- [x] **M6**: 7 editorial frame engines, 20 curated presets, `palette-gradient`, deterministic film grain, MMCQ swatch editor & progressive sharpness
- [x] **M7**: Lazy-loaded Ultra HDR Gain Map preservation, zero-WASM RAW previews & HEIC ingest, 9-grid ZIP slicer & offline 274-city GPS `{Location}` labels
- [x] **M8**: Bundle chunk splitting (`609 kB → 310 kB`), 6 new brand vector sets (**22 brands / 44 SVGs**), and gallery-grade dual-theme GitHub homepage overhaul ([M8–M10 Ledger](./docs/tickets/M8-M10.md))
- [ ] **M9**: **Web v3.0 Creative Studio** — Freeform drag canvas, 3D LUT `.cube` grading, shareable URL/QR preset links, personal seal stamp, clipboard paste & keyboard shortcuts
- [ ] **M10 (Phase 2)**: **Tauri v2 Native Desktop** — Lightweight cross-platform app reusing `apps/web` build artifacts with native file watching & raw DNG/ICC workflows

---

## Acknowledgments &amp; License

Watermark layout concepts and darkroom framing aesthetics are inspired by [ggchivalrous/yiyin (壹印)](https://github.com/ggchivalrous/yiyin). SilverFix is an independent clean-room TypeScript/Canvas implementation released under the **[MIT License](./LICENSE)** © 2026 fabioLiang.

---

<div align="center">

### Support SilverFix ⭐

If **SilverFix** makes framing and sharing your photography more enjoyable, consider giving this repository a **⭐ Star** on GitHub!

[![GitHub Stars](https://img.shields.io/github/stars/fabioLiang/silverfix?style=social)](https://github.com/fabioLiang/silverfix)

</div>
