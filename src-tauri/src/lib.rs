// The native side stays small: the core (parser, layout engine, PDF writer) is TypeScript in
// `src/core/`. Rust gets file access, watching the script for changes and, later, the archive.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_documents::init())
        .run(tauri::generate_context!())
        .expect("error while running Breakdown");
}
