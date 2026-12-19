# SilverFix — Agent Engineering & Architecture Guide (`AGENTS.md`)

This document is the primary entry specification for any AI agent or contributor working on **SilverFix** (`SilverFix · Photo Watermark Studio` / `SilverFix · 在线摄影水印工具`).
For deep-dive formulas, v2.0 architecture, milestone ticket status, and workflow governance, also see [ARCHITECTURE.md](./ARCHITECTURE.md), [docs/v2-roadmap.md](./docs/v2-roadmap.md), [docs/tickets/M1-M4.md](./docs/tickets/M1-M4.md), [docs/tickets/M5-M7.md](./docs/tickets/M5-M7.md), and [docs/agent-workflow/Fabio-Agent-Architecture-v1.1.md](./docs/agent-workflow/Fabio-Agent-Architecture-v1.1.md).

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
├── docs/
│   ├── agent-workflow/      # Agent workflow architecture decisions (v1.1)
│   ├── tickets/             # Super-Agent Ticket & Mandate boards (M1–M4, M5–M7 + Recoverable State)
│   └── v2-roadmap.md        # SilverFix v2.0 product & technical roadmap
├── scripts/                 # Hard-gate runner (verify-gates.sh) & read-only GitHub pulse (gh-pulse.sh)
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
- **Preset Schema**: Every exported preset carries `schemaVersion: 1` (or backward-compatible `2` in v2.0) and passes `validatePresetJson` bounds checks before entering state.
- **v2.0 Architecture Invariants (M5–M7)**:
  - **Lossless EXIF/ICC Injection & `Orientation=1` Reset**: Re-inject original JPEG `APP1` (EXIF) and `APP2` (ICC) segments via pure-TS binary slicing after Canvas encode, always resetting TIFF `Orientation = 1` so framed outputs never double-rotate.
  - **Display P3 & Dual CJK/Latin Font Stack**: Prefer `colorSpace: 'display-p3'` with safe `srgb` fallback; pair Latin/tabular fonts cleanly with CJK fallbacks.
  - **Lazy-Loaded Heavy Decoders**: Dynamically `import()` heavy WASM/HDR decoders (Ultra HDR `@monogrid/gainmap-js`, HEIC, offline GPS index) on demand so the initial studio bundle stays fast.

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
- SilverFix is licensed under **MIT**: all source code is independently written from scratch without copying GPLv3 code, and all third-party libraries (including v2.0 decoders) MUST be MIT / Apache-2.0 / BSD compatible (zero GPL/AGPL contamination); keep credit to `ggchivalrous/yiyin` in `README.md`.
- Built-in fonts and SVG brand assets must remain strictly open-source / commercially safe (or user-supplied locally at runtime into IndexedDB).
- **Reuse-First Engineering Principle**: Prefer mature, actively maintained MIT / Apache-2.0 / BSD / CC0 libraries over hand-rolling complex algorithms, parsers, or UI primitives from scratch; keep custom glue code minimal and well-tested.

---

## 3. Multi-Agent Working Structure (Super-Agent v1.1 Pattern)

SilverFix follows **Strict Control Plane vs. Execution Plane Separation** (full spec in [Fabio-Agent-Architecture-v1.1.md](./docs/agent-workflow/Fabio-Agent-Architecture-v1.1.md)):
- **Strict Separation Rule**: The **Coordinator (Main Session)** NEVER directly writes code/docs or runs heavy builds/tests. It clarifies goals, routes messages, freezes contracts, dispatches workers, and reports verified evidence. Even small fixes, scripts, or doc edits are delegated to `quick-worker` / `docs-worker`.
- **Message Router Discipline**: Classify every incoming user message into one of four lanes without corrupting active work: **Consult** (answer directly, keep plan intact), **Status** (read `docs/tickets/M5-M7.md` & verified evidence; separate verified vs. in-progress vs. unknown), **Scope Change** (update ticket acceptance criteria & explicitly notify affected workers), or **New Task** (create an independent ticket with disjoint Mandate).
- **Shared-Workspace Mandate Safety**: Because subagents share a workspace, ALWAYS freeze shared contracts (`packages/core/src/types/index.ts`, `packages/core/src/exif/index.ts`) before parallel dispatch and assign **strictly disjoint directory Mandates**. Workers MUST NOT modify files outside their Mandate Scope.
- **GitHub & Draft PR Safety Gate**: Any code change intended for GitHub MUST use a feature branch, pass all Hard Gates, and open a **Draft PR**. **NEVER push directly to `main`, merge PRs, or run external write actions without explicit user authorization.**

| Role | Mandate Scope (Exclusive Directories) | Responsibilities | Hard Gate |
| :--- | :--- | :--- | :--- |
| **Coordinator (Control Plane)** | **Read-only orchestration** (never edits repo directly) | Clarify goals, Message Router, contract freeze coordination, dispatch workers, Cron pulse review, user sign-off | Recoverable state in `docs/tickets/M5-M7.md` |
| **`quick-worker`** | `scripts/**`, single-file small fixes / ticket status updates | Lightweight fixes, `scripts/verify-gates.sh`, `scripts/gh-pulse.sh` read-only pulse runs | `bash scripts/verify-gates.sh` |
| **`docs-worker`** | `docs/**`, `AGENTS.md`, `ARCHITECTURE.md`, `README*.md` | Architecture docs, roadmaps, ticket boards, bilingual README sync | Valid relative links & bilingual alignment |
| **`engine-worker`** | `packages/core/src/{blur,layout,render,presets}/`, `packages/core/tests/engine/` | BoxBlur, Display P3, MMCQ/extended layouts, Canvas compositor, presets & schema | `pnpm --filter @silverfix/core test` |
| **`exif-assets-worker`** | `packages/core/src/exif/`, `packages/core/tests/exif/`, `apps/web/public/{logos,fonts,samples}/` | `exifr` wrapper, lossless EXIF/ICC injector, brand/model normalizer, SVG logos, samples | EXIF parser & injector Vitest suite |
| **`studio-ui-worker`** | `apps/web/src/{components,styles,store,i18n}/` | Darkroom 3-pane UI, themes, editors, per-photo overrides, responsive mobile UI | `pnpm --filter @silverfix/web build` |
| **`pipeline-worker`** | `apps/web/src/{workers,services}/`, PWA config | Preview/export Web Workers, IndexedDB, ZIP/FS Access, lazy Ultra HDR & HEIC/RAW | Worker/storage integration & PWA build |
| **`verifier-worker` / `qa-visual-verifier`** | **Strictly Read-only** + verification commands & live browser | Run `bash scripts/verify-gates.sh`, `gh-pulse.sh`, live browser QA, 0 console errors & screenshot audit | 4/4 Hard Gates + 0 console errors |

### Milestone Gate Loop (M1–M4 Done · M5–M7 Active)
1. **Contract Freeze & Ticket Setup** → 2. **Parallel Disjoint-Mandate Workers** → 3. **Automated Hard Gates (`verifier-worker`)** → 4. **Independent Live-Browser Visual QA** → 5. **User Checkpoint Approval (before any GitHub push / Draft PR / next milestone)**.

---

## 4. Required Verification Commands (Hard Gates)

Every milestone PR / commit must pass the unified gate runner from the repository root:

```bash
# Run all 4 Hard Gates in sequence (recommended)
bash scripts/verify-gates.sh

# Equivalent individual commands:
pnpm -r typecheck
pnpm --filter @silverfix/core test
pnpm --filter @silverfix/web build
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build
```

Plus **Live Browser QA**: start `apps/web` dev/preview server, confirm **0 console errors** and **0 page errors**, verify real EXIF sample rendering across presets, and visually audit desktop & mobile screenshots before reporting a milestone complete.
