# SilverFix Design System (`DESIGN_SYSTEM.md`)

SilverFix rejects generic "AI dark SaaS" tropes (purple gradients, glowing neon outlines, floating glassmorphism cards, default `Inter`/`Geist` typography). Every surface, border, slider, and typographic scale is modeled on calibrated photographic darkroom hardware and museum print tables.

---

## 1. Visual Aesthetic Direction

- **Default Dark Theme — Merged Direction C + Direction A**:
  - **Main Workbench & Right Inspector (Direction C — Capture One / Hasselblad Phocus 18% Neutral Matte Gray)**: Color-neutral mid-dark gray chrome (`#1F2022` canvas well, `#28292C` panels, `#35363A` 1px hairline borders) stays completely out of the way so photographic tones are judged accurately without color cast.
  - **Left Filmstrip Sidebar (Direction A — Braun / Leica Contact Sheet)**: `228px` contact-sheet rail (`FILMSTRIP [N]`), full-width rectangular photo thumbnails (`2px` sharp corners), `1.5px` crisp `#EAECEF` active selection outline, and **one single-line tabular monospace EXIF caption** directly beneath (`01 · α7M4 · 35mm · 1/1250s`).
  - **Primary CTA**: Solid high-contrast monochrome button (`#EAECEF` fill / `#141517` ink in dark mode), zero glowing shadows.

- **Light Theme — Direction B (Swiss Editorial / Archival Museum Paper)**:
  - Warm unbleached archival paper backdrop (`#ECEAE4` canvas well, `#F8F7F4` off-white panels, `#DAD6CE` 1px Swiss architectural grid lines, `#161615` deep carbon ink). Ideal for inspecting `Gallery White` and `Master Split White` matte prints.

---

## 2. CSS Design Tokens (`apps/web/src/styles/theme.css`)

All visual tokens are strictly isolated inside CSS custom properties in `apps/web/src/styles/theme.css` (and referenced by components via CSS vars or semantic utility classes), enabling future font or skin updates with zero component/logic refactoring:

| Token | Dark (`:root`) | Light (`[data-theme="light"]`) | Purpose |
| :--- | :--- | :--- | :--- |
| `--sf-bg-canvas` | `#1F2022` | `#ECEAE4` | Center viewport backdrop |
| `--sf-bg-panel` | `#28292C` | `#F8F7F4` | Header, filmstrip, inspector surface |
| `--sf-bg-elevated` | `#2F3034` | `#FFFFFF` | Cards, hover buttons, modals |
| `--sf-bg-input` | `#1B1C1E` | `#EFECE6` | Numeric readouts, text inputs, well |
| `--sf-border` | `#35363A` | `#DAD6CE` | Primary 1px hairline structural dividers |
| `--sf-border-subtle` | `#2E2F34` | `#E6E2DA` | Inner section hairlines |
| `--sf-text-primary` | `#EAECEF` | `#161615` | Primary labels & headings |
| `--sf-text-secondary` | `#B4B7BF` | `#494742` | Parameter names & secondary copy |
| `--sf-text-muted` | `#84878F` | `#78756E` | Section uppercase captions & hints |
| `--sf-accent-bg` | `#EAECEF` | `#161615` | Primary action button & active preset pill |
| `--sf-accent-text` | `#141517` | `#F8F7F4` | Text inside primary action button |
| `--sf-status-ok` | `#4ADE80` | `#15803D` | EXIF detected / ready indicator |
| `--sf-status-warn` | `#E5A04B` | `#B45309` | Missing EXIF / fallback indicator |

---

## 3. Typography Tokens

Self-hosted via bundled `IBM Plex Sans` & `IBM Plex Mono` `.woff2` assets in `apps/web/src/assets/fonts/` (zero `Inter`, `Geist`, or `Roboto`, zero external CDN dependency):

- `--sf-font-sans: 'IBM Plex Sans', 'Noto Sans CJK SC', 'PingFang SC', 'Microsoft YaHei', sans-serif`
- `--sf-font-mono: 'IBM Plex Mono', 'Noto Sans Mono CJK SC', ui-monospace, SFMono-Regular, monospace`
- Every photographic parameter (`f/1.4`, `1/1250s`, `1675×1116`, `44%`, `90%`) MUST apply `font-variant-numeric: tabular-nums` and `--sf-font-mono` so numbers align rigidly without layout jitter while dragging sliders.

---

## 4. Forbidden Design Clichés

1. No purple/violet accents or gradients on dark backgrounds.
2. No glowing borders, neon focus halos, or `backdrop-filter` glassmorphism cards.
3. No oversized rounded corners (`> 4px` on structural panels or thumbnails; `2px–4px` keeps optical precision).
4. No multi-line boxed cards in the left filmstrip — keep the clean Direction A thumbnail + single monospace index line.
