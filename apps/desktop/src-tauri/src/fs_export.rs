use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Validate that `filename` is a single safe file name that cannot escape `output_dir`.
///
/// Rejects empty/whitespace-only names, `.`, `..`, any `..` sequence, path separators
/// (`/` or `\`), null bytes, and control characters.
pub fn sanitize_output_filename(filename: &str) -> Result<String, String> {
    if filename.trim().is_empty() {
        return Err("Output filename must not be empty".to_string());
    }
    if filename == "." || filename == ".." || filename.contains("..") {
        return Err(format!(
            "Output filename must not contain parent-directory traversal: {filename}"
        ));
    }
    if filename.contains('/') || filename.contains('\\') {
        return Err(format!(
            "Output filename must not contain path separators: {filename}"
        ));
    }
    if filename.chars().any(|ch| ch == '\0' || ch.is_control()) {
        return Err("Output filename must not contain null or control characters".to_string());
    }
    Ok(filename.to_string())
}

/// Write exported bytes into `output_dir/<filename>`, creating `output_dir` if needed.
/// Uses a temporary sibling file followed by rename so consumers never observe partial files.
pub fn write_exported_file_impl(
    output_dir: &Path,
    filename: &str,
    bytes: &[u8],
) -> Result<String, String> {
    if output_dir.as_os_str().is_empty() {
        return Err("Output directory must not be empty".to_string());
    }
    let safe_name = sanitize_output_filename(filename)?;

    fs::create_dir_all(output_dir)
        .map_err(|err| format!("Failed to create output directory: {err}"))?;
    if !output_dir.is_dir() {
        return Err(format!(
            "Output path is not a directory: {}",
            output_dir.display()
        ));
    }

    let final_path = output_dir.join(&safe_name);
    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let temp_name = format!(".silverfix-tmp-{}-{}-{}.part", std::process::id(), seq, safe_name);
    let temp_path = output_dir.join(temp_name);

    let write_result = (|| -> std::io::Result<()> {
        let mut file = File::create(&temp_path)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_result {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("Failed to write temporary export file: {err}"));
    }

    if let Err(err) = fs::rename(&temp_path, &final_path) {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("Failed to finalize export file: {err}"));
    }

    Ok(final_path.to_string_lossy().into_owned())
}

/// Read raw bytes from an existing regular file on disk.
pub fn read_local_file_bytes_impl(path: &Path) -> Result<Vec<u8>, String> {
    if path.as_os_str().is_empty() {
        return Err("File path must not be empty".to_string());
    }
    if !path.exists() {
        return Err(format!("File does not exist: {}", path.display()));
    }
    if !path.is_file() {
        return Err(format!("Path is not a regular file: {}", path.display()));
    }
    fs::read(path).map_err(|err| format!("Failed to read file {}: {err}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn sanitize_rejects_traversal_separators_and_control_chars() {
        let bad_names = [
            "",
            "   ",
            ".",
            "..",
            "../evil.jpg",
            "..\\evil.jpg",
            "a/../b.jpg",
            "sub/file.jpg",
            "sub\\file.jpg",
            "/etc/passwd",
            "bad\0name.jpg",
            "bad\nname.jpg",
            "bad\rname.jpg",
            "photo..jpg",
        ];

        for name in bad_names {
            assert!(
                sanitize_output_filename(name).is_err(),
                "expected rejection for {name:?}"
            );
        }
    }

    #[test]
    fn sanitize_accepts_valid_filenames() {
        let valid_names = [
            "IMG_0001_silverfix.jpg",
            "Leica Q3 - 2026.png",
            "framed.webp",
            "银盐相框_01.jpg",
        ];

        for name in valid_names {
            assert_eq!(sanitize_output_filename(name).as_deref(), Ok(name));
        }
    }

    #[test]
    fn write_and_read_round_trip_creates_missing_output_dir() {
        let tmp = tempdir().expect("create tempdir");
        let output_dir = tmp.path().join("exports").join("nested");
        let payload = b"silverfix-binary-payload-v3";

        let written_path = write_exported_file_impl(&output_dir, "sample.jpg", payload)
            .expect("write should succeed");
        assert!(Path::new(&written_path).is_file());

        let read_back =
            read_local_file_bytes_impl(Path::new(&written_path)).expect("read should succeed");
        assert_eq!(read_back, payload);

        // Overwrite cleanly on subsequent export
        let updated = b"updated-payload";
        let overwritten = write_exported_file_impl(&output_dir, "sample.jpg", updated)
            .expect("overwrite should succeed");
        assert_eq!(overwritten, written_path);
        assert_eq!(
            read_local_file_bytes_impl(Path::new(&written_path)).expect("read updated"),
            updated
        );
    }

    #[test]
    fn write_blocks_path_traversal_outside_output_dir() {
        let tmp = tempdir().expect("create tempdir");
        let output_dir = tmp.path().join("exports");

        let res = write_exported_file_impl(&output_dir, "../escaped.jpg", b"nope");
        assert!(res.is_err());
        assert!(!tmp.path().join("escaped.jpg").exists());

        let sub = write_exported_file_impl(&output_dir, "sub/file.jpg", b"nope");
        assert!(sub.is_err());
    }

    #[test]
    fn read_rejects_missing_and_directory_paths() {
        let tmp = tempdir().expect("create tempdir");
        assert!(read_local_file_bytes_impl(&tmp.path().join("missing.jpg")).is_err());
        assert!(read_local_file_bytes_impl(tmp.path()).is_err());
    }
}
