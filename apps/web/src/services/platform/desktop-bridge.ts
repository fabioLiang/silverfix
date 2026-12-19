/**
 * Zero-overhead Tauri v2 Desktop Runtime Bridge.
 *
 * All `@tauri-apps/api/*` modules are loaded lazily via dynamic `import()`
 * strictly inside `isTauriDesktop()` guards so pure Web / PWA builds pay
 * zero runtime cost and never touch Tauri globals outside the desktop shell.
 */

export const WATCH_FILE_EVENT = 'silverfix://watch-file';

export interface WatchFileEvent {
  path: string;
  filename: string;
  outputDir: string;
}

export interface DesktopInfo {
  version: string;
  os: string;
  arch: string;
}

/**
 * Returns true when running inside a Tauri v2 desktop webview.
 */
export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function assertTauriDesktop(operation: string): void {
  if (!isTauriDesktop()) {
    throw new Error(`${operation} is only available in the SilverFix desktop runtime.`);
  }
}

/**
 * Retrieves desktop shell metadata (`version`, `os`, `arch`).
 * Returns `null` when running in a standard browser / PWA.
 */
export async function getDesktopInfo(): Promise<DesktopInfo | null> {
  if (!isTauriDesktop()) {
    return null;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<DesktopInfo>('get_desktop_info');
}

/**
 * Enumerates installed system font family names via the desktop shell.
 * Returns `[]` when running in a standard browser / PWA.
 */
export async function listSystemFonts(): Promise<string[]> {
  if (!isTauriDesktop()) {
    return [];
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string[]>('list_system_fonts');
}

/**
 * Opens a native directory picker when running inside Tauri with the
 * registered `plugin:dialog|open` command (no `@tauri-apps/plugin-dialog`
 * JS package required). Returns `null` outside Tauri, on cancel, or if
 * the dialog command is unavailable so callers can fall back to manual path input.
 */
export async function pickDesktopDirectory(title?: string): Promise<string | null> {
  if (!isTauriDesktop()) {
    return null;
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const selected = await invoke<string | string[] | null>('plugin:dialog|open', {
      options: {
        directory: true,
        multiple: false,
        ...(title ? { title } : {}),
      },
    });
    if (typeof selected === 'string') {
      return selected;
    }
    if (Array.isArray(selected) && typeof selected[0] === 'string') {
      return selected[0];
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Starts watching `inputDir` for newly added photos and invokes `onNewFile`
 * for each debounced `silverfix://watch-file` event.
 *
 * Returns an idempotent, async-safe cleanup function that unsubscribes the
 * event listener and stops the Rust folder watcher. Returns a no-op outside Tauri.
 */
export async function startDesktopWatchFolder(
  inputDir: string,
  outputDir: string,
  onNewFile: (event: WatchFileEvent) => void,
): Promise<() => void> {
  if (!isTauriDesktop()) {
    return () => {};
  }

  const [{ invoke }, { listen }] = await Promise.all([
    import('@tauri-apps/api/core'),
    import('@tauri-apps/api/event'),
  ]);

  const unlisten = await listen<WatchFileEvent>(WATCH_FILE_EVENT, (event) => {
    onNewFile(event.payload);
  });

  try {
    await invoke<void>('start_watch_folder', { inputDir, outputDir });
  } catch (err) {
    unlisten();
    throw err;
  }

  let stopped = false;
  return () => {
    if (stopped) {
      return;
    }
    stopped = true;
    try {
      unlisten();
    } catch {
      // Ignore teardown errors if the webview/listener is already closed.
    }
    void invoke<void>('stop_watch_folder').catch(() => {
      // Ignore stop errors if the watcher was already stopped or replaced.
    });
  };
}

/**
 * Stops the active desktop folder watcher if running.
 * Safe no-op outside Tauri.
 */
export async function stopDesktopWatchFolder(): Promise<void> {
  if (!isTauriDesktop()) {
    return;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke<void>('stop_watch_folder');
}

/**
 * Reads raw bytes from a local filesystem path via the desktop shell.
 * Throws outside the Tauri desktop runtime.
 */
export async function readDesktopFileBytes(path: string): Promise<Uint8Array> {
  assertTauriDesktop('readDesktopFileBytes');
  const { invoke } = await import('@tauri-apps/api/core');
  const bytes = await invoke<number[]>('read_local_file_bytes', { path });
  return new Uint8Array(bytes);
}

/**
 * Atomically writes exported image bytes to `outputDir/<filename>` via the
 * desktop shell and returns the finalized absolute file path.
 * Throws outside the Tauri desktop runtime.
 */
export async function writeDesktopExport(
  outputDir: string,
  filename: string,
  bytes: Uint8Array,
): Promise<string> {
  assertTauriDesktop('writeDesktopExport');
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('write_exported_file', {
    outputDir,
    filename,
    bytes: Array.from(bytes),
  });
}
