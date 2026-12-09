// The storyboards' files: one JSON file each in the app's data folder, written by the core and
// only stored here. A file is written whole beside the old one and then takes its place, so a
// crash leaves the old one or the new one, never half of one. Nothing here deletes a storyboard.

use std::fs::{self, File};
use std::io::{ErrorKind, Result, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Debug, PartialEq)]
pub struct StoredFile {
    id: String,
    /// `None` when the file is there but can't be read.
    text: Option<String>,
}

/// Every stored file. The folder missing means none yet; any other failure is an error, because
/// taken for "none" it would start a storyboard over.
pub fn list(dir: &Path) -> Result<Vec<StoredFile>> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e),
    };
    let mut files = vec![];
    for entry in entries {
        let path = entry?.path();
        if path.extension().is_none_or(|x| x != "json") {
            continue;
        }
        if let Some(id) = path.file_stem().and_then(|s| s.to_str()) {
            files.push(StoredFile {
                id: id.into(),
                text: fs::read_to_string(&path).ok(),
            });
        }
    }
    files.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(files)
}

/// The id is a file's name: letters, digits and hyphens only, so it can't lead out of the folder.
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

pub fn save(dir: &Path, id: &str, text: &str) -> Result<()> {
    if !valid_id(id) {
        return Err(ErrorKind::InvalidInput.into());
    }
    fs::create_dir_all(dir)?;
    let temp = dir.join(format!("{id}.tmp"));
    let mut file = File::create(&temp)?;
    file.write_all(text.as_bytes())?;
    // On the disk before the rename, or a power cut could leave the new name on an empty file
    file.sync_all()?;
    drop(file);
    fs::rename(&temp, dir.join(format!("{id}.json")))
}

fn folder(app: &AppHandle) -> std::result::Result<PathBuf, String> {
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(data.join("storyboards"))
}

#[tauri::command]
pub async fn list_storyboards(app: AppHandle) -> std::result::Result<Vec<StoredFile>, String> {
    list(&folder(&app)?).map_err(|e| e.to_string())
}

/// Not async: it runs on the main thread, so saves happen in the order they were asked for and
/// the window can't finish closing in the middle of one.
#[tauri::command]
pub fn save_storyboard(
    app: AppHandle,
    id: String,
    text: String,
) -> std::result::Result<(), String> {
    save(&folder(&app)?, &id, &text).map_err(|e| e.to_string())
}

/// Whether a script is gone from where it was. Only a sure "not found" counts: a disk that
/// doesn't answer is not a moved file.
#[tauri::command]
pub async fn script_gone(path: String) -> bool {
    gone(Path::new(&path))
}

fn gone(path: &Path) -> bool {
    matches!(path.try_exists(), Ok(false))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "breakdown-storyboards-{}-{name}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn stored(id: &str, text: &str) -> StoredFile {
        StoredFile {
            id: id.into(),
            text: Some(text.into()),
        }
    }

    #[test]
    fn saves_and_lists() {
        let dir = temp("list");
        assert_eq!(list(&dir).unwrap(), vec![]);
        save(&dir, "b", "{\"title\":\"Perché\"}").unwrap();
        save(&dir, "a", "1").unwrap();
        save(&dir, "a", "2").unwrap();
        assert_eq!(
            list(&dir).unwrap(),
            vec![stored("a", "2"), stored("b", "{\"title\":\"Perché\"}")]
        );
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_write_cut_short_leaves_the_storyboard_as_it_was() {
        let dir = temp("cut");
        save(&dir, "a", "whole").unwrap();
        fs::write(dir.join("a.tmp"), "ha").unwrap();
        assert_eq!(list(&dir).unwrap(), vec![stored("a", "whole")]);
        save(&dir, "a", "next").unwrap();
        assert_eq!(list(&dir).unwrap(), vec![stored("a", "next")]);
        assert!(!dir.join("a.tmp").exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_file_that_is_not_text_is_listed_without_it() {
        let dir = temp("bytes");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("a.json"), [0xff, 0xfe, 0]).unwrap();
        let listed = list(&dir).unwrap();
        assert_eq!((listed[0].id.as_str(), &listed[0].text), ("a", &None));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn an_id_can_not_leave_the_folder() {
        let dir = temp("ids");
        for id in ["", "..", "../x", "a/b", r"a\b", "C:x", "a.b"] {
            assert!(save(&dir, id, "").is_err(), "{id}");
        }
        assert!(!dir.exists());
    }

    #[test]
    fn says_when_a_script_is_gone() {
        let dir = temp("gone");
        save(&dir, "a", "").unwrap();
        assert!(!gone(&dir.join("a.json")));
        assert!(gone(&dir.join("b.json")));
        fs::remove_dir_all(dir).unwrap();
    }
}
