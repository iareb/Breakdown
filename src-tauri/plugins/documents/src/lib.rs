//! Files and folders the reader chose on Android, kept readable after the app closes.
//!
//! The dialog plugin asks Android for a file with `ACTION_GET_CONTENT`, whose address
//! can stop working once the app is gone. This plugin asks with `ACTION_OPEN_DOCUMENT`
//! and `ACTION_OPEN_DOCUMENT_TREE`, keeps the permission the system grants, and lists
//! the files of a folder. On other platforms its commands fail: the desktop has paths.

use serde::Deserialize;
use serde_json::Value;
use tauri::{
    AppHandle, Runtime,
    plugin::{Builder, TauriPlugin},
};

#[cfg(target_os = "android")]
struct Documents<R: Runtime>(tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("documents")
        .invoke_handler(tauri::generate_handler![
            pick_files,
            pick_folder,
            list_folder,
            describe,
            stat,
            read,
            save_as,
            share,
            held,
            release
        ])
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin(
                    "io.github.iareb.breakdown.documents",
                    "DocumentsPlugin",
                )?;
                _app.manage(Documents(handle));
            }
            Ok(())
        })
        .build()
}

/// A file directly in a folder.
#[derive(Debug, Clone, Deserialize)]
pub struct Child {
    pub name: String,
    pub uri: String,
    pub size: u64,
}

#[cfg(target_os = "android")]
#[derive(Deserialize)]
struct Children {
    folder: bool,
    files: Vec<Child>,
}

/// The files directly in the folder at `uri` (a kept folder, or a folder inside one),
/// or None when `uri` is not a folder. For Rust, not the page. Blocking: it waits
/// for the Kotlin side, so never on the main thread.
pub fn children<R: Runtime>(app: &AppHandle<R>, uri: &str) -> Result<Option<Vec<Child>>, String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        let answer: Children = app
            .state::<Documents<R>>()
            .0
            .run_mobile_plugin("children", serde_json::json!({ "uri": uri }))
            .map_err(|e| e.to_string())?;
        Ok(answer.folder.then_some(answer.files))
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, uri);
        Err("Only on Android.".to_string())
    }
}

/// Runs a command of the Kotlin side, off the async runtime: a picker waits for the reader.
async fn run<R: Runtime>(
    app: AppHandle<R>,
    command: &'static str,
    args: Value,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        {
            use tauri::Manager;
            app.state::<Documents<R>>()
                .0
                .run_mobile_plugin::<Value>(command, args)
                .map_err(|e| e.to_string())
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = (app, command, args);
            Err("Only on Android.".to_string())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Picks files: `{ action: "open" | "get", multiple, mime }`. Each file comes with its name,
/// its size and whether the permission to read it was kept.
#[tauri::command]
async fn pick_files<R: Runtime>(app: AppHandle<R>, args: Value) -> Result<Value, String> {
    run(app, "pickFiles", args).await
}

/// Picks a folder and keeps the permission to read everything in it.
#[tauri::command]
async fn pick_folder<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    run(app, "pickFolder", Value::Null).await
}

/// Every file in a picked folder and its subfolders: `{ uri }`.
#[tauri::command]
async fn list_folder<R: Runtime>(app: AppHandle<R>, uri: String) -> Result<Value, String> {
    run(app, "listFolder", serde_json::json!({ "uri": uri })).await
}

/// Name and size of a file, and whether it can be read now.
#[tauri::command]
async fn describe<R: Runtime>(app: AppHandle<R>, uri: String) -> Result<Value, String> {
    run(app, "describe", serde_json::json!({ "uri": uri })).await
}

/// Size and last change of a file as its provider reports them: `{ size, modified, us }`.
#[tauri::command]
async fn stat<R: Runtime>(app: AppHandle<R>, uri: String) -> Result<Value, String> {
    run(app, "stat", serde_json::json!({ "uri": uri })).await
}

/// Reads a whole file: `{ bytes, fingerprint, ms }`.
#[tauri::command]
async fn read<R: Runtime>(app: AppHandle<R>, uri: String) -> Result<Value, String> {
    run(app, "read", serde_json::json!({ "uri": uri })).await
}

/// "Save to…": `{ name, mime, data }` with the bytes in base64; the system asks where.
#[tauri::command]
async fn save_as<R: Runtime>(app: AppHandle<R>, args: Value) -> Result<Value, String> {
    run(app, "saveAs", args).await
}

/// "Share": `{ name, mime, data }`; the system's share sheet offers the file to other apps.
#[tauri::command]
async fn share<R: Runtime>(app: AppHandle<R>, args: Value) -> Result<Value, String> {
    run(app, "share", args).await
}

/// The permissions the app keeps.
#[tauri::command]
async fn held<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    run(app, "held", Value::Null).await
}

/// Gives a kept permission back.
#[tauri::command]
async fn release<R: Runtime>(app: AppHandle<R>, uri: String) -> Result<Value, String> {
    run(app, "release", serde_json::json!({ "uri": uri })).await
}
