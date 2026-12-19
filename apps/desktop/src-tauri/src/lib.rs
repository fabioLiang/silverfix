mod fonts;
mod fs_export;
mod watcher;

use std::path::Path;

use serde::Serialize;
use tauri::{AppHandle, State};

use watcher::FolderWatcherState;

#[derive(Debug, Clone, Serialize)]
pub struct DesktopInfo {
    pub version: String,
    pub os: String,
    pub arch: String,
}

#[tauri::command]
fn list_system_fonts() -> Vec<String> {
    fonts::enumerate_system_fonts()
}

#[tauri::command]
fn start_watch_folder(
    app: AppHandle,
    state: State<'_, FolderWatcherState>,
    input_dir: String,
    output_dir: String,
) -> Result<(), String> {
    state.start(app, &input_dir, &output_dir)
}

#[tauri::command]
fn stop_watch_folder(state: State<'_, FolderWatcherState>) -> Result<(), String> {
    state.stop()
}

#[tauri::command]
fn read_local_file_bytes(path: String) -> Result<Vec<u8>, String> {
    fs_export::read_local_file_bytes_impl(Path::new(&path))
}

#[tauri::command]
fn write_exported_file(
    output_dir: String,
    filename: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    fs_export::write_exported_file_impl(Path::new(&output_dir), &filename, &bytes)
}

#[tauri::command]
fn get_desktop_info() -> DesktopInfo {
    DesktopInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(FolderWatcherState::default())
        .invoke_handler(tauri::generate_handler![
            list_system_fonts,
            start_watch_folder,
            stop_watch_folder,
            read_local_file_bytes,
            write_exported_file,
            get_desktop_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running SilverFix desktop application");
}
