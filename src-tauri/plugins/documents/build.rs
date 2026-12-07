const COMMANDS: &[&str] = &[
    "pick_files",
    "pick_folder",
    "list_folder",
    "describe",
    "stat",
    "read",
    "save_as",
    "share",
    "held",
    "release",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
