// The native side stays small: the core (parser, layout engine, PDF writer) is TypeScript in
// `src/core/`. Rust gets file access, watching the script for changes and, later, the archive.

use std::time::Instant;

/// Spike `save-pdf`: writes the request's raw body to the path in the `path` header
/// (percent-encoded, since headers are ASCII). Raw bytes, no JSON array or base64.
#[tauri::command]
fn write_file(request: tauri::ipc::Request) -> Result<serde_json::Value, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw bytes".into());
    };
    let path = request
        .headers()
        .get("path")
        .ok_or("no path header")?
        .to_str()
        .map_err(|e| e.to_string())?;
    let path = percent_decode(path)?;
    let started = Instant::now();
    std::fs::write(&path, bytes).map_err(|e| format!("{path}: {e}"))?;
    Ok(serde_json::json!({
        "path": path,
        "bytes": bytes.len(),
        "writeMs": started.elapsed().as_secs_f64() * 1000.0,
    }))
}

fn percent_decode(s: &str) -> Result<String, String> {
    let mut out = Vec::with_capacity(s.len());
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).map_err(|e| e.to_string())?;
            out.push(u8::from_str_radix(hex, 16).map_err(|e| e.to_string())?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_documents::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![write_file])
        .run(tauri::generate_context!())
        .expect("error while running Breakdown");
}
