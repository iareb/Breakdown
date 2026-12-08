// Reading the script's bytes for the core, which parses them. The script is read-only:
// nothing here, or anywhere in Breakdown, writes to it.

use std::fs;
use std::io::{Error, ErrorKind};
use tauri::ipc::Response;

/// The largest file read. The real scripts are about 30 KB: a file this big is not a script.
const MAX_BYTES: u64 = 50 * 1024 * 1024;

/// The file's bytes, or why they can't be read, as a code the interface puts in words:
/// `not-found`, `denied`, `too-large` or `unreadable`.
pub fn read_bytes(path: &str) -> Result<Vec<u8>, String> {
    let meta = fs::metadata(path).map_err(code)?;
    if !meta.is_file() {
        return Err("not-found".into());
    }
    if meta.len() > MAX_BYTES {
        return Err("too-large".into());
    }
    fs::read(path).map_err(code)
}

fn code(e: Error) -> String {
    match e.kind() {
        ErrorKind::NotFound => "not-found",
        ErrorKind::PermissionDenied => "denied",
        _ => "unreadable",
    }
    .into()
}

/// The bytes of the script at `path`, sent to the webview as they are (no JSON array of numbers).
#[tauri::command]
pub async fn read_script(path: String) -> Result<Response, String> {
    read_bytes(&path).map(Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("breakdown-files-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir.join(name)
    }

    #[test]
    fn reads_a_file_as_it_is() {
        let path = temp("script.docx");
        let bytes = [b'P', b'K', 3, 4, 0, 255];
        fs::write(&path, bytes).unwrap();
        assert_eq!(read_bytes(path.to_str().unwrap()).unwrap(), bytes);
    }

    #[test]
    fn says_when_the_file_is_missing() {
        let path = temp("missing.docx");
        assert_eq!(read_bytes(path.to_str().unwrap()), Err("not-found".into()));
    }

    #[test]
    fn refuses_a_folder() {
        let path = temp("folder");
        fs::create_dir_all(&path).unwrap();
        assert_eq!(read_bytes(path.to_str().unwrap()), Err("not-found".into()));
    }
}
