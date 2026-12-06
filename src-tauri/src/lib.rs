// The native side stays small: the core (parser, layout engine, PDF writer) is TypeScript in
// `src/core/`. Rust gets file access, watching the script for changes and, later, the archive.

mod spike;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(spike::Spike::default())
        .invoke_handler(tauri::generate_handler![
            spike::spike_start,
            spike::spike_stop,
            spike::spike_status,
            spike::spike_cpu_ms
        ])
        .run(tauri::generate_context!())
        .expect("error while running Breakdown");
}
