use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebouncedEvent, Debouncer};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const WATCH_FILE_EVENT: &str = "silverfix://watch-file";
const WATCH_DEBOUNCE_MS: u64 = 500;

const SUPPORTED_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "heic", "heif", "dng", "cr2", "cr3", "nef", "arw", "raf", "orf",
    "rw2",
];

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WatchFilePayload {
    pub path: String,
    pub filename: String,
    pub output_dir: String,
}

struct ActiveWatcher {
    _debouncer: Debouncer<RecommendedWatcher>,
}

#[derive(Default)]
pub struct FolderWatcherState {
    active: Mutex<Option<ActiveWatcher>>,
}

/// Returns true when `path` has a supported raster/RAW image extension (case-insensitive).
pub fn is_supported_image_path(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| SUPPORTED_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Builds the serializable event payload for a detected image file.
pub fn build_watch_payload(path: &Path, output_dir: &str) -> Option<WatchFilePayload> {
    let filename = path.file_name()?.to_string_lossy().into_owned();
    if filename.is_empty() {
        return None;
    }
    Some(WatchFilePayload {
        path: path.to_string_lossy().into_owned(),
        filename,
        output_dir: output_dir.to_string(),
    })
}

impl FolderWatcherState {
    pub fn start(&self, app: AppHandle, input_dir: &str, output_dir: &str) -> Result<(), String> {
        let input_path = PathBuf::from(input_dir);
        if input_dir.trim().is_empty() || !input_path.exists() {
            return Err(format!("Watch input directory does not exist: {input_dir}"));
        }
        if !input_path.is_dir() {
            return Err(format!(
                "Watch input path is not a directory: {input_dir}"
            ));
        }
        if output_dir.trim().is_empty() {
            return Err("Watch output directory must not be empty".to_string());
        }
        let output_path = PathBuf::from(output_dir);
        if output_path.exists() && !output_path.is_dir() {
            return Err(format!(
                "Watch output path is not a directory: {output_dir}"
            ));
        }
        fs::create_dir_all(&output_path)
            .map_err(|err| format!("Failed to create watch output directory: {err}"))?;

        let mut guard = self
            .active
            .lock()
            .map_err(|_| "Folder watcher state lock poisoned".to_string())?;

        // Drop any previous watcher before starting a new one.
        guard.take();

        let output_dir_owned = output_dir.to_string();
        let mut debouncer = new_debouncer(
            Duration::from_millis(WATCH_DEBOUNCE_MS),
            move |res: Result<Vec<DebouncedEvent>, notify::Error>| {
                let Ok(events) = res else {
                    return;
                };
                let mut seen: BTreeSet<PathBuf> = BTreeSet::new();
                for event in events {
                    let path = event.path;
                    if !is_supported_image_path(&path) || !path.is_file() {
                        continue;
                    }
                    if !seen.insert(path.clone()) {
                        continue;
                    }
                    if let Some(payload) = build_watch_payload(&path, &output_dir_owned) {
                        let _ = app.emit(WATCH_FILE_EVENT, payload);
                    }
                }
            },
        )
        .map_err(|err| format!("Failed to initialize folder watcher: {err}"))?;

        debouncer
            .watcher()
            .watch(&input_path, RecursiveMode::NonRecursive)
            .map_err(|err| format!("Failed to watch directory {input_dir}: {err}"))?;

        *guard = Some(ActiveWatcher {
            _debouncer: debouncer,
        });
        Ok(())
    }

    pub fn stop(&self) -> Result<(), String> {
        let mut guard = self
            .active
            .lock()
            .map_err(|_| "Folder watcher state lock poisoned".to_string())?;
        guard.take();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_all_supported_image_extensions_case_insensitively() {
        let valid = [
            "a.jpg",
            "B.JPG",
            "c.jpeg",
            "D.JPEG",
            "e.png",
            "f.WebP",
            "g.heic",
            "h.HEIF",
            "i.dng",
            "j.CR2",
            "k.cr3",
            "l.NEF",
            "m.arw",
            "n.RAF",
            "o.orf",
            "p.RW2",
            "/some/dir/photo.JpG",
        ];

        for name in valid {
            assert!(
                is_supported_image_path(Path::new(name)),
                "expected supported extension for {name}"
            );
        }
    }

    #[test]
    fn rejects_unsupported_or_extensionless_paths() {
        let invalid = [
            "notes.txt",
            "image.jpg.tmp",
            "archive.zip",
            ".DS_Store",
            "README",
            "script.js",
            "photo.svg",
            "video.mp4",
            "",
        ];

        for name in invalid {
            assert!(
                !is_supported_image_path(Path::new(name)),
                "expected unsupported extension for {name}"
            );
        }
    }

    #[test]
    fn builds_camel_case_watch_payload() {
        let payload = build_watch_payload(Path::new("/in/DSC00042.ARW"), "/out")
            .expect("payload should be constructed");
        let json = serde_json::to_value(&payload).expect("payload should serialize");
        assert_eq!(
            json,
            serde_json::json!({
                "path": "/in/DSC00042.ARW",
                "filename": "DSC00042.ARW",
                "outputDir": "/out"
            })
        );
    }

    #[test]
    fn stop_is_idempotent_when_idle() {
        let state = FolderWatcherState::default();
        assert!(state.stop().is_ok());
        assert!(state.stop().is_ok());
    }
}
