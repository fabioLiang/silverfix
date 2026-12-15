# SilverFix — Agent Engineering & Architecture Guide (`AGENTS.md`)

This document is the primary entry specification for any AI agent or contributor working on **SilverFix** (`SilverFix · Photo Watermark Studio` / `SilverFix · 在线摄影水印工具`).
For deep-dive formulas and milestone ticket status, also see [ARCHITECTURE.md](./ARCHITECTURE.md) and [docs/tickets/M1-M4.md](./docs/tickets/M1-M4.md).

---

## 1. Product Positioning & System Architecture

**SilverFix** is an open-source (**MIT**), **100% client-side** photography EXIF watermark & darkroom frame studio. All EXIF parsing, background blur computation, typography, and high-resolution compositing run strictly inside the user's browser with zero server uploads and zero generational quality loss.

### 1.1 Runtime Pipeline

```text
Browser UI (React 19 + Vanilla CSS Design Tokens + useSyncExternalStore)
  ├── Persistence: IndexedDB (custom fonts / logos / presets) + localStorage (active FrameConfig)
  ├── Preview Web Worker (debounced latest-wins queue, maxPreviewEdge <= 1600px, < 50ms target)
  └── Export Worker Pool (concurrency = min(hardwareConcurrency, 4), full resolution)
        │
        ▼
  @silverfix/core (Framework-free pure TypeScript kernel)
    1. EXIF Parser (exifr) & Brand/Model Normalizer
    2. Background Pass: 3-Pass O(W×H) Separable BoxBlur + Adaptive Overlay / Solid BT.709 Fill
    3. Geometry Engine: Centered Stack or Classic Split-Bar + Canvas Safety Guard
    4. Single-Pass Lossless Canvas2D / OffscreenCanvas Compositor
    5. Final Encoder: JPEG (quality 1–100) / PNG / WebP Blob
        │
        ▼
  Export Adapters: Single File Download | Pure-TS PKZIP Archive | File System Access Directory Write
```

### 1.2 Monorepo Structure & Reuse Boundaries

```text
silverfix/
├── .github/workflows/       # CI (typecheck/test/build) & GitHub Pages auto-deploy
├── docs/tickets/            # Super-Agent Ticket & Mandate tracking board
├── packages/
│   └── core/                # @silverfix/core — Framework-free TS rendering & EXIF kernel
│       ├── src/types/       # Frozen shared TypeScript contracts (single source of truth)
│       ├── src/exif/        # exifr parser, 15-field metadata, brand/model normalization
│       ├── src/blur/        # 3-pass O(W×H) BoxBlur, adaptive overlay & BT.709 contrast helpers
│       ├── src/layout/      # Centered & Split-Bar geometry + Canvas memory safety guard
│       ├── src/render/      # Text/logo rich line renderer, split-bar renderer & compositor
│       ├── src/presets/     # 6 curated built-in presets & JSON schema validator
│       └── tests/           # Vitest unit suites (engine + exif)
├── apps/
│   ├── web/                 # @silverfix/web — Darkroom 3-pane studio UI + Workers + PWA
│   │   ├── public/          # logos/ (32 dark/light brand SVGs), samples/ (EXIF JPEGs), icons/, manifest, sw.js
│   │   └── src/assets/      # Self-hosted IBM Plex Sans & Mono .woff2 assets
│   └── desktop/             # [Phase 2] Tauri v2 lightweight native wrapper reusing apps/web
├── ARCHITECTURE.md          # Detailed product & technical design reference
├── DESIGN_SYSTEM.md         # Visual direction & CSS Design Token lock
├── AGENTS.md                # This master agent guide
└── README.md                # Bilingual overview, roadmap, and acknowledgments
```

**Package Dependency Boundaries**:
- `@silverfix/core` MUST remain strictly framework-agnostic (zero React, Zustand, IndexedDB, or hard-coded DOM global assumptions; rendering uses injected `CanvasFactory` and `AssetLoader`).
- `apps/web` depends on `@silverfix/core` (`workspace:*`).
- Phase 2 `apps/desktop` (Tauri v2) reuses `apps/web` build artifacts unchanged.

---

## 2. Core Technical Specifications & Invariants

### 2.1 Tech Stack
- **Monorepo**: `pnpm@12.21.0` workspace + TypeScript `strict: true` (`tsconfig.base.json`)
- **Core Kernel (`packages/core`)**: Pure TypeScript, `exifr`, Vitest (`node` environment)
- **Web Studio (`apps/web`)**: React 19, Vite 6, Vanilla CSS Design Tokens (`src/styles/theme.css`), `useSyncExternalStore` reactive store, bundled self-hosted IBM Plex `.woff2` typography, pure-TS PKZIP writer, native Web App Manifest & Service Worker PWA

### 2.2 Rendering & Layout Invariants
- **Single-Pass Lossless Compositing**: Never encode intermediate JPEGs for the photo or background during assembly; draw directly from decoded `ImageDrawable` onto the destination canvas and encode once at export (`image/jpeg`, `image/png`, `image/webp`).
- **Elevation Shadow Ordering**: Draw rounded-rect drop shadow **before** `ctx.clip()` so the outer shadow is never clipped away.
- **3-Pass O(W×H) Separable BoxBlur**: Sliding-window horizontal + vertical accumulator on a normalized intermediate buffer (`384px` preview / `768px` export) upscaled with `imageSmoothingQuality = 'high'`.
- **Adaptive Blur Readability Overlay**: Sample average brightness (`0–255`) and apply a 4-tier veil (`< 15`: `rgba(180,180,180,0.2)`, `< 20`: `rgba(158,158,158,0.2)`, `< 40`: `rgba(128,128,128,0.2)`, `>= 40`: `rgba(0,0,0,0.2)`).
- **Solid Background Auto-Contrast**: Compute ITU-R BT.709 relative luminance; backgrounds `> 0.55` auto-select dark typography & dark brand SVGs, darker colors auto-invert to light typography & light SVGs unless overridden.
- **Canvas Memory Safety Guard (`applyCanvasSafetyGuard`)**: Clamp output proportionally within `maxEdge = 16384` and `maxPixels = 100_000_000` to prevent browser/mobile GPU OOM crashes.
- **Dual Layout Engines**:
  - `centered`: Aspect ratio reset / portrait-to-landscape (`landscapeOutput`), `mainImageWidthRate` (50–100%), margin/shadow clearance, bottom-up multi-line stacking (`2.7%` bottom margin).
  - `split-bar`: Full-bleed Leica/Xiaomi bottom bar (`solid` + `mainImageWidthRate >= 99` + no radius/shadow/aspectRatio) or framed split-bar, auto-scaling blocks on narrow portraits.
- **Preset Schema**: Every exported preset carries `schemaVersion: 1` and passes `validatePresetJson` bounds checks before entering state.

### 2.3 EXIF, Brand Assets & Subpath Safety
- **15 Built-in Fields + Unlimited Custom Fields**: `PersonalSign`, `Make`, `Model`, `LensMake`, `LensModel`, `ExposureTime`, `FNumber`, `ISO`, `FocalLength`, `FocalLengthIn35mmFormat`, `ExposureProgram`, `DateTimeOriginal`, `ExposureCompensation`, `MeteringMode`, `WhiteBalance`.
- **Normalization & Dedup Rules**:
  - Strip corporate suffixes (`CORPORATION`, `INC.`, `CO., LTD.`, `CAMERA AG`) from `Make`.
  - **Canon**: Strip redundant leading `Canon ` when `{Make}` is present—**never** strip model series tokens like `EOS` (must render `EOS R5`, not `R5`).
  - **Nikon**: Strip `NIKON `, convert `Z` → `ℤ`, convert `_2`/`_3` → Roman numerals (`II`/`III`).
  - **Sony**: Format `ILCE-` → `α`.
- **Canvas-Safe Brand SVGs**: Every logo in `apps/web/public/logos/` (`<brand>-dark.svg` & `<brand>-light.svg` for 16+ brands) MUST declare explicit `xmlns="http://www.w3.org/2000/svg"`, integer `width`, integer `height`, and matching `viewBox`.
- **Subpath Asset Safety**: Always resolve public static assets (`logos/`, `samples/`, `fonts/`, `favicon.svg`) via `import.meta.env.BASE_URL` (never hardcode root `/logos/...`) so both `/` and GitHub Pages `/silverfix/` resolve identically.

### 2.4 MIT Clean-Room Compliance Boundary
- Original inspiration [`ggchivalrous/yiyin`](https://github.com/ggchivalrous/yiyin) is licensed under **GNU GPLv3**.
- SilverFix is licensed under **MIT**: all source code is independently written from scratch without copying GPLv3 code; keep credit to `ggchivalrous/yiyin` in `README.md`.
- Built-in fonts and SVG brand assets must remain strictly open-source / commercially safe (or user-supplied locally at runtime into IndexedDB).

---

## 3. Multi-Agent Working Structure (Super-Agent Pattern)

SilverFix follows an **Orchestrator (Router) + Specialized Workers + Hard Gates** workflow inspired by DeepSeek Super-Agent (`dsh-superagent`):
- **Router / Worker Separation**: The Orchestrator freezes contracts, routes tickets, integrates code, and runs milestone checkpoints; specialized workers execute inside strictly isolated directory mandates.
- **Contract Freeze Rule**: `packages/core/src/types/index.ts` and `packages/core/src/exif/index.ts` exports are locked before parallel workers start. Workers MUST NOT modify files outside their Mandate Scope.

| Role | Mandate Scope (Exclusive Directories) | Responsibilities | Hard Gate |
| :--- | :--- | :--- | :--- |
| **Orchestrator (Router)** | Root configs, `.github/workflows/`, `packages/core/src/types/`, `packages/core/src/index.ts`, `docs/tickets/` | Repo/CI setup, contract freeze, ticket routing, integration, milestone checkpoints | `pnpm -r typecheck` |
| **`engine-worker`** | `packages/core/src/{blur,layout,render,presets}/`, `packages/core/tests/engine/` | BoxBlur, brightness/contrast engine, dual layout geometry, Canvas compositor, presets & schema | `pnpm --filter @silverfix/core test` |
| **`exif-assets-worker`** | `packages/core/src/exif/`, `packages/core/tests/exif/`, `apps/web/public/{logos,fonts,samples}/` | `exifr` wrapper, 15-field metadata, brand/model normalization, 32 dark/light SVG logos, EXIF samples | EXIF parser & normalizer Vitest suite |
| **`studio-ui-worker`** *(M2–M3)* | `apps/web/src/{components,styles,store,i18n}/` | Darkroom 3-pane UI, dark/light themes, zoom/Before-After viewport, editors, responsive mobile UI | `pnpm --filter @silverfix/web build` |
| **`pipeline-worker`** *(M2–M3)* | `apps/web/src/{workers,services}/`, PWA config | Debounced preview Web Worker, concurrent export pool, IndexedDB store, JSZip/FS Access, PWA | Worker/storage integration & PWA build |
| **`qa-visual-verifier`** | **Read-only code** + live browser QA | Independent end-to-end verification in real browser with real EXIF photos, 0 console errors & screenshot audit | 0 console errors + visual inspection |

### Milestone Gate Loop (M1 → M4)
1. **Contract & Ticket Setup** → 2. **Parallel Worker Implementation** → 3. **Automated Hard Gates** → 4. **Independent Live-Browser Visual QA & Internal Revisions** → 5. **Git Commit/Push + User Checkpoint Approval** before advancing to the next milestone.

---

## 4. Required Verification Commands (Hard Gates)

Every milestone PR / commit must pass all commands below from `/home/antigravity/fabioLiang/silverfix`:

```bash
# 1. Workspace TypeScript strict check
pnpm -r typecheck

# 2. Core engine + EXIF unit test suite
pnpm --filter @silverfix/core test

# 3. Production build (root path & GitHub Pages subpath)
pnpm --filter @silverfix/web build
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build
```

Plus **Live Browser QA**: start `apps/web` dev/preview server, confirm **0 console errors** and **0 page errors**, verify real EXIF sample rendering across presets, and visually audit desktop & mobile screenshots before reporting a milestone complete.
