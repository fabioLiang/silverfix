# SilverFix

> **SilverFix · Photo Watermark Studio** / **SilverFix · 在线摄影水印工具**

An open-source (MIT), **100% pure-frontend** photography EXIF watermark & darkroom frame studio. All EXIF parsing, blur computation, typography, and high-resolution image compositing run locally inside your browser—zero server uploads, real-time preview, and zero generational quality loss.

## Highlights

- **100% Client-Side & Private**: Powered by `Canvas2D` / `OffscreenCanvas`, `exifr`, and a custom 3-pass `O(W×H)` separable BoxBlur engine. Photos never leave the user's device.
- **Zero Generational Loss**: Single-pass memory compositing directly from original source pixels to final JPEG / PNG / WebP export.
- **Dual Frame Layouts**:
  - **Centered Stack**: Full feature parity with classic blurred/solid photo borders, corner radius, elevation shadow, adaptive brightness overlay, custom aspect ratios, and portrait-to-landscape expansion.
  - **Classic Split-Bar**: Leica / Xiaomi style bottom information bar with left model/timestamp and right vector brand logo, hairline divider, and tabular EXIF specs.
- **Smart EXIF Normalization**: Automatic brand dedup (e.g., Canon `Canon EOS R5`), Nikon `ℤ` & Roman numeral stylization, Sony `α` formatting, 15 built-in fields, custom fields, and per-photo in-place EXIF overrides.
- **Darkroom 3-Pane Studio UI** *(M2–M3)*: Filmstrip queue, live zoom/pan + Before/After viewport, 6 curated presets with JSON import/export, Web Worker batch ZIP / local directory export, IndexedDB custom fonts/logos, zh-CN / en-US i18n, responsive mobile view, and PWA offline support.

## Architecture & Engineering Docs

- **Product & Technical Architecture**: See [ARCHITECTURE.md](./ARCHITECTURE.md) for runtime pipeline, rendering/EXIF specifications, canvas memory safety guards, and Phase 2 Tauri v2 desktop reuse boundaries.
- **Multi-Agent Workflow & Mandates**: See [AGENTS.md](./AGENTS.md) for the Super-Agent-inspired Router/Worker collaboration rules, exclusive directory mandates, and hard verification gates.
- **Milestone Ticket Ledger**: See [docs/tickets/M1-M4.md](./docs/tickets/M1-M4.md) and [docs/tickets/README.md](./docs/tickets/README.md).

## Workspace Structure

```text
silverfix/
├── .github/workflows/       # CI checks & GitHub Pages auto-deployment
├── docs/tickets/            # Super-Agent Ticket & Mandate tracking ledger
├── packages/
│   └── core/                # @silverfix/core — Framework-free TS rendering & EXIF kernel
│       ├── src/types/       # Frozen shared interfaces & schemas
│       ├── src/exif/        # exifr parser, brand normalizer, 15-field registry
│       ├── src/blur/        # 3-pass O(W×H) BoxBlur & brightness/contrast helpers
│       ├── src/layout/      # Centered & Split-Bar geometry + canvas safety guards
│       ├── src/render/      # Text/logo rich line renderer & lossless compositor
│       ├── src/presets/     # 6 curated built-in presets & JSON validation
│       └── tests/           # Vitest unit test suites
├── apps/
│   ├── web/                 # @silverfix/web — React + Vite darkroom studio + PWA
│   └── desktop/             # [Phase 2] Tauri v2 lightweight native desktop wrapper
├── ARCHITECTURE.md          # Product architecture & technical specification
├── AGENTS.md                # Multi-agent collaboration & hard gate rules
└── README.md
```

## Quick Start

```bash
# Install dependencies
pnpm install

# Run unit tests (core engine + EXIF)
pnpm test

# Typecheck across workspace
pnpm typecheck

# Start local dev server
pnpm dev

# Production build (root base or GitHub Pages base)
pnpm build
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build
```

## Roadmap

- [x] **M1**: Monorepo scaffold, pure-frontend `@silverfix/core` engine, EXIF normalizer & vector brand/sample assets *(Completed)*
- [ ] **M2**: Darkroom 3-pane studio UI, real-time preview Web Worker, Before/After compare, in-place EXIF editor & single export
- [ ] **M3**: Visual template/field editor, IndexedDB custom fonts/presets, preset JSON import/export, batch ZIP/FS Access export, zh-CN/en-US i18n, mobile & PWA
- [ ] **M4**: Full QA regression, bilingual documentation & GitHub Pages launch, plus Phase 2 `apps/desktop` (Tauri v2)

## Acknowledgments

Watermark layout concepts and parameter aesthetics are inspired by [ggchivalrous/yiyin (壹印)](https://github.com/ggchivalrous/yiyin). SilverFix is independently re-implemented from scratch under the MIT License for the modern web.

## License

[MIT](./LICENSE) © 2026 fabioLiang
