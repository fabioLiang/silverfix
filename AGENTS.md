# SilverFix Multi-Agent Engineering & Workflow Specification

SilverFix adopts an **Orchestrator + Specialized Workers** workflow inspired by DeepSeek Super-Agent (`dsh-superagent`), combining:
- **Router / Worker Separation**: Central coordinator handles architecture contracts, ticket routing, integration, and milestone checkpoints; worker sub-agents execute inside isolated domain directories.
- **Ticket + Mandate Contracts**: Every task ticket defines an explicit, non-overlapping directory ownership boundary (`Mandate Scope`) to eliminate concurrent edit conflicts.
- **Hard Verification Gates**: Worker self-reports are never sufficient on their own; every milestone passes strict automated typecheck/unit-test/build gates plus independent live-browser visual QA before checkpoint review.

## Team Roster & Exclusive Mandates

| Role | Mandate Scope (Owned Directories) | Responsibilities | Hard Gate |
| :--- | :--- | :--- | :--- |
| **Orchestrator (Router)** | Root configs, `.github/workflows/`, `packages/core/src/types/`, `packages/core/src/index.ts`, `docs/tickets/` | Repo/CI setup, shared contract freeze, ticket routing, integration, milestone checkpoint reporting | `pnpm -r typecheck` |
| **`engine-worker`** | `packages/core/src/{blur,layout,render,presets}/`, `packages/core/tests/engine/` | BoxBlur, brightness/contrast engine, dual layout geometry, Canvas2D/OffscreenCanvas compositor, 6 presets & schema | `pnpm --filter @silverfix/core test` |
| **`exif-assets-worker`** | `packages/core/src/exif/`, `packages/core/tests/exif/`, `apps/web/public/{logos,fonts,samples}/` | `exifr` wrapper, 15-field metadata, brand/model normalization, 16+ dark/light SVG logos, EXIF sample fixtures | EXIF parser & normalizer Vitest suite |
| **`studio-ui-worker`** *(M2–M3)* | `apps/web/src/{components,styles,store,i18n}/` | Darkroom 3-pane workspace, dark/light themes, live zoom/Before-After viewport, editors, responsive mobile UI | `pnpm --filter @silverfix/web build` |
| **`pipeline-worker`** *(M2–M3)* | `apps/web/src/{workers,services}/`, PWA config | Debounced preview Web Worker, concurrent export pool, IndexedDB font/preset/logo store, JSZip/FS Access, PWA | Worker/storage integration & PWA build |
| **`qa-visual-verifier`** | **Read-only code** + live browser verification | Independent verification via live dev server, real sample EXIF photos, console error check, and visual screenshot audit | 0 console errors + visual screenshot audit |

## Execution Rules

1. **Freeze Contracts First**: `packages/core/src/types/index.ts` and `packages/core/src/exif/index.ts` exports are locked before parallel workers start. Workers must never edit outside their Mandate Scope.
2. **Subpath Safety**: Always use `import.meta.env.BASE_URL` for runtime public assets so both `/` and `/silverfix/` (GitHub Pages) resolve identically.
3. **Milestone Gate Loop (M1 → M4)**: Each milestone completes implementation → hard gates → independent visual QA + fixes → git commit/push → user checkpoint approval before starting the next milestone.
