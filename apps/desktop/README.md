# SilverFix Desktop (`apps/desktop` — Tauri v2 Native Shell)

**Status**: Available (Beta · `v3.0.0-beta.1`) — Download installers from [GitHub Releases](https://github.com/fabioLiang/silverfix/releases).

## Architectural Principle: Zero UI Duplication

`apps/desktop` wraps the compiled static output of `@silverfix/web` (`apps/web/dist`) inside a lightweight **Tauri v2** native shell, reusing 100% of `@silverfix/core` and the React 19 studio UI without maintaining a separate desktop frontend. On the web side, the `@tauri-apps/api` bridge is lazy-loaded only inside the desktop runtime so pure-web builds pay zero bundle overhead.

Configuration in `src-tauri/tauri.conf.json`:
- `beforeDevCommand`: `"pnpm --filter @silverfix/web dev"`
- `beforeBuildCommand`: `"pnpm --filter @silverfix/web build"`
- `frontendDist`: `"../../web/dist"`

```text
apps/desktop (Tauri v2 Rust Shell · v3.0.0-beta.1)
  ├── WebView Surface ──► apps/web/dist (React 19 + @silverfix/core)
  └── src-tauri/src/ Native Modules (tauri-plugin-dialog / tauri-plugin-fs)
        ├── fonts.rs      ──► System font enumeration via fontdb
        ├── watcher.rs    ──► Hot-folder auto-framing via notify + notify-debouncer-mini
        ├── fs_export.rs  ──► Atomic temp-file write w/ path-traversal guard & local reads
        └── lib.rs        ──► Tauri command registration & desktop runtime metadata
```

## Rust Backend Modules (`src-tauri/src/`)

| Module | Responsibility | Details |
| :--- | :--- | :--- |
| **`fonts.rs`** | Native System Fonts | Enumerates installed OS font families via `fontdb`, trims/filters empty names, deduplicates, and sorts alphabetically (case-insensitive primary order). |
| **`watcher.rs`** | Watch Folder Auto-Framing | Non-recursive directory watcher via `notify` + `notify-debouncer-mini` (500 ms debounce). Emits `silverfix://watch-file` payloads for `.jpg`, `.jpeg`, `.png`, `.webp`, `.heic`, `.heif`, `.dng`, `.cr2`, `.cr3`, `.nef`, `.arw`, `.raf`, `.orf`, and `.rw2` files. |
| **`fs_export.rs`** | Safe Atomic Export & Read | `write_exported_file_impl` creates missing output directories, writes to a sibling `.part` temp file, calls `sync_all()`, and atomically renames into place. `sanitize_output_filename` blocks empty names, `.`, `..`, path separators (`/` and `\`), null bytes, and control characters. |
| **`lib.rs`** | Command Surface | Registers `list_system_fonts`, `start_watch_folder`, `stop_watch_folder`, `read_local_file_bytes`, `write_exported_file`, and `get_desktop_info` alongside `tauri-plugin-dialog` and `tauri-plugin-fs`. |

## Local Development, Build & Tests

Prerequisites: Node.js 22, `pnpm@12.21.0`, Rust stable toolchain, and platform WebView dependencies (on Linux/Ubuntu: `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`).

```bash
# Launch desktop dev shell (starts @silverfix/web dev server automatically)
pnpm desktop:dev

# Build native desktop bundle (runs @silverfix/web build first)
pnpm desktop:build

# Run Rust backend unit tests (11/11 passing)
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

**Unit Test Coverage (`11/11` passing)**:
- `fonts.rs` (`2` tests): family trimming/dedup/sorting & live system font enumeration invariants
- `fs_export.rs` (`5` tests): traversal/separator/control-char rejection, valid filenames, atomic write/overwrite/read round-trip, traversal escape prevention, and missing/directory read rejection
- `watcher.rs` (`4` tests): case-insensitive raster/RAW extension matching, unsupported extension rejection, camelCase payload serialization, and idempotent `stop()` when idle

## Cross-Platform Release Workflow

Automated packaging runs via [`.github/workflows/desktop-release.yml`](../../.github/workflows/desktop-release.yml) on `v*` tag pushes or manual `workflow_dispatch`:

| Runner | Target | Artifacts |
| :--- | :--- | :--- |
| `macos-latest` | `aarch64-apple-darwin` (Apple Silicon) | `.dmg` |
| `windows-latest` | x64 | `.msi` / `.exe` |
| `ubuntu-22.04` | x64 | `.AppImage` / `.deb` |

Builds are published via `tauri-apps/tauri-action@v0` as prerelease assets under `v__VERSION__` on [GitHub Releases](https://github.com/fabioLiang/silverfix/releases).

## Related Docs

- [SilverFix README](../../README.md) · [简体中文 README](../../README.zh-CN.md)
- [M8–M10 Milestone Ledger](../../docs/tickets/M8-M10.md)
- [Technical Architecture](../../ARCHITECTURE.md)
