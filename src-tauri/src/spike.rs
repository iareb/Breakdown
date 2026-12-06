// Spike `follow-file` (throwaway, branch spike/follow-file): follows one file in two ways at
// once, to compare them on a real disk with real saves from Word.
//
// - notify: the operating system's change notifications (ReadDirectoryChangesW on Windows), on
//   the file's folder, because Word saves by writing a temporary file and replacing the original.
// - poll: reads the file's date and size every `interval_ms`; a change counts as ready once two
//   checks in a row agree, then the file is read whole to time it.
//
// Every event goes to the window and to a JSON lines log in the app's data folder.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Serialize)]
pub struct Entry {
    /// Milliseconds since the session started.
    t: f64,
    source: &'static str,
    kind: String,
    detail: String,
}

#[derive(Clone, Default, Serialize)]
pub struct PollStats {
    checks: u64,
    total_us: u64,
    max_us: u64,
    errors: u64,
    changes: u64,
    ready: u64,
}

struct Session {
    stop: Arc<AtomicBool>,
    _watcher: Option<RecommendedWatcher>,
    started: Instant,
    cpu_at_start: Duration,
    stats: Arc<Mutex<PollStats>>,
}

#[derive(Default)]
pub struct Spike(Mutex<Option<Session>>);

#[derive(Serialize)]
pub struct Status {
    running: bool,
    seconds: f64,
    /// CPU time used by the whole app process since the session started.
    cpu_ms: f64,
    poll: PollStats,
    log_path: String,
}

struct Logger {
    app: AppHandle,
    started: Instant,
    file: Mutex<Option<File>>,
}

impl Logger {
    fn log(&self, source: &'static str, kind: impl Into<String>, detail: impl Into<String>) {
        let entry = Entry {
            t: self.started.elapsed().as_secs_f64() * 1000.0,
            source,
            kind: kind.into(),
            detail: detail.into(),
        };
        if let Ok(mut f) = self.file.lock()
            && let Some(f) = f.as_mut()
            && let Ok(line) = serde_json::to_string(&entry)
        {
            let _ = writeln!(f, "{line}");
        }
        let _ = self.app.emit("spike-log", entry);
    }
}

fn log_path(app: &AppHandle) -> PathBuf {
    let dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir());
    let _ = fs::create_dir_all(&dir);
    dir.join("spike-follow-file.jsonl")
}

fn process_cpu() -> Duration {
    cpu_time::ProcessTime::try_now()
        .map(|t| t.as_duration())
        .unwrap_or_default()
}

fn stamp(path: &Path) -> std::io::Result<(SystemTime, u64)> {
    let m = fs::metadata(path)?;
    Ok((m.modified()?, m.len()))
}

fn describe(stamp: &(SystemTime, u64)) -> String {
    let secs = stamp
        .0
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);
    format!("modified {secs:.3}, {} bytes", stamp.1)
}

#[tauri::command]
pub fn spike_start(
    app: AppHandle,
    state: State<Spike>,
    path: String,
    interval_ms: u64,
) -> Result<String, String> {
    let mut session = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(old) = session.take() {
        old.stop.store(true, Ordering::Relaxed);
    }
    let target = PathBuf::from(path.trim().trim_matches('"'));
    let first = stamp(&target).map_err(|e| format!("Cannot read {}: {e}", target.display()))?;
    let folder = target
        .parent()
        .ok_or("The file has no folder")?
        .to_path_buf();
    let name = target
        .file_name()
        .ok_or("No file name")?
        .to_string_lossy()
        .into_owned();

    let started = Instant::now();
    let log_file = log_path(&app);
    let logger = Arc::new(Logger {
        app: app.clone(),
        started,
        file: Mutex::new(
            OpenOptions::new()
                .create(true)
                .append(true)
                .open(&log_file)
                .ok(),
        ),
    });
    logger.log(
        "session",
        "start",
        format!(
            "{} · poll every {interval_ms} ms · {}",
            target.display(),
            describe(&first)
        ),
    );

    // notify: every event in the file's folder, with the names it concerns
    let watcher = {
        let events = logger.clone();
        let name = name.clone();
        let mut w =
            notify::recommended_watcher(move |res: notify::Result<notify::Event>| match res {
                Ok(event) => {
                    let names: Vec<String> = event
                        .paths
                        .iter()
                        .filter_map(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
                        .collect();
                    let ours = names.iter().any(|n| n == &name);
                    events.log(
                        "notify",
                        if ours { "target" } else { "other" },
                        format!("{:?} {}", event.kind, names.join(" → ")),
                    );
                }
                Err(e) => events.log("notify", "error", e.to_string()),
            });
        let watching = match w.as_mut() {
            Ok(w) => w.watch(&folder, RecursiveMode::NonRecursive),
            Err(e) => Err(notify::Error::generic(&e.to_string())),
        };
        match watching {
            Ok(()) => w.ok(),
            Err(e) => {
                logger.log("notify", "error", format!("cannot watch: {e}"));
                None
            }
        }
    };

    // poll: date and size, then a whole read once the file stops changing
    let stop = Arc::new(AtomicBool::new(false));
    let stats = Arc::new(Mutex::new(PollStats::default()));
    {
        let stop = stop.clone();
        let stats = stats.clone();
        let logger = logger.clone();
        let target = target.clone();
        std::thread::spawn(move || {
            let mut last = Some(first);
            let mut pending = false;
            while !stop.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(interval_ms));
                if stop.load(Ordering::Relaxed) {
                    break;
                }
                let t0 = Instant::now();
                let now = stamp(&target);
                let us = t0.elapsed().as_micros() as u64;
                let mut s = stats.lock().unwrap();
                s.checks += 1;
                s.total_us += us;
                s.max_us = s.max_us.max(us);
                match now {
                    Err(e) => {
                        s.errors += 1;
                        drop(s);
                        logger.log("poll", "error", format!("{e} ({us} µs)"));
                        last = None;
                        pending = true;
                    }
                    Ok(cur) => {
                        if last.as_ref() != Some(&cur) {
                            s.changes += 1;
                            drop(s);
                            logger.log("poll", "changed", format!("{} ({us} µs)", describe(&cur)));
                            last = Some(cur);
                            pending = true;
                        } else if pending {
                            s.ready += 1;
                            drop(s);
                            let t1 = Instant::now();
                            let read = fs::read(&target);
                            let ms = t1.elapsed().as_secs_f64() * 1000.0;
                            match read {
                                Ok(bytes) => logger.log(
                                    "poll",
                                    "ready",
                                    format!(
                                        "stable for two checks; read {} bytes in {ms:.1} ms",
                                        bytes.len()
                                    ),
                                ),
                                Err(e) => logger.log("poll", "error", format!("read failed: {e}")),
                            }
                            pending = false;
                        }
                    }
                }
            }
            logger.log("session", "stop", "");
        });
    }

    *session = Some(Session {
        stop,
        _watcher: watcher,
        started,
        cpu_at_start: process_cpu(),
        stats,
    });
    Ok(log_file.display().to_string())
}

#[tauri::command]
pub fn spike_stop(state: State<Spike>) {
    if let Ok(mut s) = state.0.lock()
        && let Some(old) = s.take()
    {
        old.stop.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn spike_status(app: AppHandle, state: State<Spike>) -> Status {
    let s = state.0.lock().unwrap();
    let log_path = log_path(&app).display().to_string();
    match s.as_ref() {
        Some(s) => Status {
            running: true,
            seconds: s.started.elapsed().as_secs_f64(),
            cpu_ms: (process_cpu().saturating_sub(s.cpu_at_start)).as_secs_f64() * 1000.0,
            poll: s.stats.lock().unwrap().clone(),
            log_path,
        },
        None => Status {
            running: false,
            seconds: 0.0,
            cpu_ms: 0.0,
            poll: PollStats::default(),
            log_path,
        },
    }
}

/// CPU time of the whole process so far, to measure the app at rest without any session.
#[tauri::command]
pub fn spike_cpu_ms() -> f64 {
    process_cpu().as_secs_f64() * 1000.0
}
