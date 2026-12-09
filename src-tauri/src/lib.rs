// The native side stays small: the core (parser, layout engine, PDF writer) is TypeScript in
// `src/core/`. Rust reads the script, stores the storyboards' files and, later, watches the
// script for changes.

mod files;
mod storyboards;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            files::read_script,
            storyboards::list_storyboards,
            storyboards::save_storyboard,
            storyboards::script_gone,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Breakdown");
}
