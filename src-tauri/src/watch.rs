use crate::error::{AppError, AppResult};
use crate::security::ScopeState;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct WatchState {
    sender: Mutex<Option<Sender<Event>>>,
    watcher: Mutex<Option<RecommendedWatcher>>,
}

#[derive(Clone, Serialize)]
pub struct FsChange {
    pub dirs: Vec<String>,
    pub paths: Vec<String>,
}

fn flush(app: &AppHandle, dirs: &mut HashSet<String>, paths: &mut HashSet<String>) {
    if dirs.is_empty() && paths.is_empty() {
        return;
    }
    let payload = FsChange {
        dirs: dirs.drain().collect(),
        paths: paths.drain().collect(),
    };
    let _ = app.emit("fs-change", payload);
}

pub fn init_emitter(app: AppHandle, state: &WatchState) -> AppResult<()> {
    let (sender, receiver) = channel::<Event>();
    {
        let mut slot = state
            .sender
            .lock()
            .map_err(|_| AppError::new("internal", "watcher lock failed"))?;
        *slot = Some(sender);
    }

    std::thread::spawn(move || {
        let mut dirs: HashSet<String> = HashSet::new();
        let mut paths: HashSet<String> = HashSet::new();
        let mut last_flush = Instant::now();
        loop {
            match receiver.recv_timeout(Duration::from_millis(160)) {
                Ok(event) => {
                    for path in event.paths {
                        if let Some(parent) = path.parent() {
                            dirs.insert(parent.to_string_lossy().to_string());
                        }
                        if path.is_dir() {
                            dirs.insert(path.to_string_lossy().to_string());
                        }
                        paths.insert(path.to_string_lossy().to_string());
                        if paths.len() > 400 {
                            break;
                        }
                    }
                    if last_flush.elapsed() > Duration::from_millis(220) {
                        flush(&app, &mut dirs, &mut paths);
                        last_flush = Instant::now();
                    }
                }
                Err(RecvTimeoutError::Timeout) => {
                    flush(&app, &mut dirs, &mut paths);
                    last_flush = Instant::now();
                }
                Err(RecvTimeoutError::Disconnected) => break,
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub fn set_watched(
    app: AppHandle,
    state: State<'_, WatchState>,
    paths: Vec<String>,
) -> AppResult<()> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    {
        let scope = app.state::<ScopeState>();
        for path in paths.into_iter().take(400) {
            let Ok(resolved) = scope.ensure_existing(Path::new(&path)) else {
                continue;
            };
            if resolved.is_dir() && !dirs.contains(&resolved) {
                dirs.push(resolved);
            }
        }
    }

    let sender = {
        let mut slot = state
            .watcher
            .lock()
            .map_err(|_| AppError::new("internal", "watcher lock failed"))?;
        *slot = None;
        state
            .sender
            .lock()
            .map_err(|_| AppError::new("internal", "watcher lock failed"))?
            .clone()
    };
    let Some(sender) = sender else {
        return Ok(());
    };

    let mut watcher = notify::recommended_watcher(move |result: notify::Result<Event>| {
        if let Ok(event) = result {
            let _ = sender.send(event);
        }
    })
    .map_err(|error| AppError::new("watch", error.to_string()))?;

    for directory in dirs {
        let _ = watcher.watch(&directory, RecursiveMode::NonRecursive);
    }

    let mut slot = state
        .watcher
        .lock()
        .map_err(|_| AppError::new("internal", "watcher lock failed"))?;
    *slot = Some(watcher);
    Ok(())
}
