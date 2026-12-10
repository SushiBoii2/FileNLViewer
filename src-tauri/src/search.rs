use crate::error::{run_blocking, AppResult};
use crate::security::ScopeState;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const MAX_DEPTH: usize = 20;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub kind: String,
    pub parent: String,
    pub modified: Option<u64>,
    pub size: u64,
}

fn ms(time: std::io::Result<SystemTime>) -> Option<u64> {
    time.ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
}

fn skip_directory(name: &str) -> bool {
    matches!(
        name,
        ".git"
            | ".svn"
            | ".hg"
            | "node_modules"
            | "target"
            | "dist"
            | "build"
            | ".venv"
            | "venv"
            | "__pycache__"
            | "$RECYCLE.BIN"
            | "System Volume Information"
            | ".Trash"
    )
}

fn kind_for(name: &str, is_dir: bool) -> &'static str {
    if is_dir {
        return "folder";
    }
    let extension = name
        .rsplit_once('.')
        .map(|(_, value)| value.to_lowercase())
        .unwrap_or_default();
    match extension.as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" | "avif" => "image",
        "mp4" | "webm" | "mov" | "m4v" | "ogv" | "avi" | "mkv" => "video",
        "mp3" | "wav" | "flac" | "ogg" | "m4a" | "aac" | "opus" => "audio",
        "zip" | "tar" | "gz" | "tgz" | "bz2" | "xz" | "7z" | "rar" | "iso" => "archive",
        "js" | "jsx" | "mjs" | "cjs" | "ts" | "tsx" | "py" | "rs" | "c" | "h" | "cc" | "cpp"
        | "cxx" | "hpp" | "cs" | "java" | "kt" | "go" | "rb" | "php" | "swift" | "lua" | "sh"
        | "bash" | "ps1" | "html" | "htm" | "css" | "scss" | "json" | "jsonc" | "yaml" | "yml"
        | "toml" | "xml" | "ini" | "cfg" | "conf" | "sql" | "vue" | "svelte" => "code",
        "txt" | "md" | "markdown" | "rst" | "log" | "csv" | "tsv" => "text",
        _ => "other",
    }
}

fn search_impl(root: &Path, query: &str, limit: usize) -> AppResult<Vec<SearchHit>> {
    let needle = query.to_lowercase();
    let mut results = Vec::new();
    let mut stack: Vec<(PathBuf, usize)> = vec![(root.to_path_buf(), 0)];

    while let Some((directory, depth)) = stack.pop() {
        if results.len() >= limit {
            break;
        }
        if depth > MAX_DEPTH {
            continue;
        }
        let Ok(reader) = fs::read_dir(&directory) else {
            continue;
        };
        for item in reader {
            let Ok(item) = item else { continue };
            let path = item.path();
            let Ok(link_meta) = fs::symlink_metadata(&path) else {
                continue;
            };
            let is_symlink = link_meta.file_type().is_symlink();
            let name = item.file_name().to_string_lossy().to_string();
            let is_dir = link_meta.is_dir();

            if name.to_lowercase().contains(&needle) && !is_symlink {
                results.push(SearchHit {
                    path: path.to_string_lossy().to_string(),
                    name: name.clone(),
                    is_dir,
                    kind: kind_for(&name, is_dir).to_string(),
                    parent: directory.to_string_lossy().to_string(),
                    modified: ms(link_meta.modified()),
                    size: if is_dir { 0 } else { link_meta.len() },
                });
                if results.len() >= limit {
                    break;
                }
            }

            if is_dir && !is_symlink && !skip_directory(&name) {
                stack.push((path, depth + 1));
            }
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn search_files(
    app: AppHandle,
    root: String,
    query: String,
    limit: Option<u32>,
) -> AppResult<Vec<SearchHit>> {
    let resolved = {
        let scope = app.state::<ScopeState>();
        scope.ensure_existing(Path::new(&root))?
    };
    let query = query.trim().to_string();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let limit = limit.unwrap_or(200).clamp(1, 1000) as usize;
    run_blocking(move || search_impl(&resolved, &query, limit)).await
}
