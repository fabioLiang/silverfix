# SilverFix Desktop (`apps/desktop` — Phase 2 Tauri v2 Roadmap)

**Status**: Planned for Phase 2 (after v1.0 Web Studio launch).

## Architectural Principle: Zero UI Duplication

`apps/desktop` wraps the compiled static output of `@silverfix/web` (`apps/web/dist`) inside a lightweight **Tauri v2** native shell (~8–12 MB binary), reusing 100% of `@silverfix/core` and React UI components without maintaining a separate desktop frontend.

```text
apps/desktop (Tauri v2 Rust Shell)
  ├── WebView Surface ──► apps/web/dist (React 19 + @silverfix/core)
  └── Native Bridges (tauri-plugin-fs / exiftool-rs / icc)
        ├── Zero-copy local folder batch ingestion & watch mode
        ├── Native RAW / DNG / HEIC container EXIF extraction
        └── Display P3 / AdobeRGB / sRGB ICC profile preservation on export
```

## Planned Phase 2 Milestones

1. **Tauri v2 Scaffold (`src-tauri/`)**:
   - Configure `frontendDist: "../../apps/web/dist"` and `beforeBuildCommand: "pnpm --filter @silverfix/web build"`.
   - Expose native file-drop paths, native directory watcher, and hardware-accelerated export queues cleanly alongside browser File System Access fallback.
2. **Native RAW & ICC Color Pipeline**:
   - Extract full MakerNote / RAW metadata for CR3, NEF, ARW, RAF, and DNG files before passing decoded bitmap + EXIF into `@silverfix/core`.
   - Embed source ICC color profiles (`Display P3`, `AdobeRGB`) back into encoded JPEG/PNG output chunks.
3. **Cross-Platform Packaging**:
   - Signed releases via GitHub Actions for macOS (Universal `.dmg`), Windows (`NSIS` / `.msi`), and Linux (`.AppImage` / `.deb`).

## Local Preview Command (Current Web Parity)

Until Phase 2 scaffolding lands, run SilverFix locally as an installable offline PWA directly via:

```bash
pnpm --filter @silverfix/web build
pnpm --filter @silverfix/web preview
```
