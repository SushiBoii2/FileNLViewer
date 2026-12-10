use crate::error::{run_blocking, AppError, AppResult};
use crate::platform;
use crate::security::{self, ScopeState};
use serde::Serialize;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const LIST_LIMIT: usize = 5000;
const MAX_TEXT_BYTES: u64 = 4 * 1024 * 1024;
const MAX_WRITE_BYTES: usize = 32 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub home: String,
    pub sep: String,
    pub platform: String,
    pub version: String,
}

#[derive(Serialize)]
pub struct DriveInfo {
    pub name: String,
    pub path: String,
    pub kind: String,
}

#[derive(Serialize)]
pub struct QuickLocation {
    pub name: String,
    pub path: String,
    pub icon: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified: Option<u64>,
    pub created: Option<u64>,
    pub extension: String,
    pub kind: String,
    pub readonly: bool,
    pub hidden: bool,
}

#[derive(Serialize)]
pub struct DirListing {
    pub path: String,
    pub parent: Option<String>,
    pub canonical: String,
    pub entries: Vec<Entry>,
    pub truncated: bool,
    pub total: u64,
}

#[derive(Serialize)]
pub struct TextPayload {
    pub content: String,
    pub size: u64,
    pub truncated: bool,
    pub encoding: String,
    pub modified: Option<u64>,
}

#[derive(Serialize)]
pub struct RemoveError {
    pub path: String,
    pub message: String,
}

#[derive(Serialize)]
pub struct RemoveResult {
    pub removed: Vec<String>,
    pub errors: Vec<RemoveError>,
}

fn ms(time: std::io::Result<SystemTime>) -> Option<u64> {
    time.ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
}

fn extension_of(path: &Path) -> String {
    path.extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_lowercase()
}

fn file_kind(name: &str, extension: &str, is_dir: bool) -> &'static str {
    if is_dir {
        return "folder";
    }
    match extension {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" | "avif" | "tif"
        | "tiff" => "image",
        "mp4" | "webm" | "mov" | "m4v" | "ogv" | "avi" | "mkv" => "video",
        "mp3" | "wav" | "flac" | "ogg" | "m4a" | "aac" | "opus" | "wma" => "audio",
        "zip" | "tar" | "gz" | "tgz" | "bz2" | "xz" | "7z" | "rar" | "iso" => "archive",
        "js" | "jsx" | "mjs" | "cjs" | "ts" | "tsx" | "py" | "rs" | "c" | "h" | "cc" | "cpp"
        | "cxx" | "hpp" | "hh" | "cs" | "java" | "kt" | "kts" | "go" | "rb" | "php" | "swift"
        | "lua" | "sh" | "bash" | "zsh" | "fish" | "ps1" | "bat" | "cmd" | "sql" | "html"
        | "htm" | "css" | "scss" | "sass" | "less" | "vue" | "svelte" | "json" | "jsonc"
        | "yaml" | "yml" | "toml" | "xml" | "ini" | "cfg" | "conf" | "env" | "gradle" | "tf"
        | "hcl" | "graphql" | "proto" => "code",
        "txt" | "md" | "markdown" | "rst" | "log" | "csv" | "tsv" => "text",
        _ => {
            let lower = name.to_lowercase();
            if matches!(
                lower.as_str(),
                "dockerfile"
                    | "makefile"
                    | "license"
                    | "readme"
                    | "changelog"
                    | ".gitignore"
                    | ".gitattributes"
                    | ".editorconfig"
                    | ".npmrc"
                    | ".prettierrc"
                    | ".eslintrc"
                    | "cargo.lock"
                    | "package-lock.json"
            ) {
                "text"
            } else {
                "other"
            }
        }
    }
}

#[cfg(windows)]
fn has_hidden_attribute(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    fs::metadata(path)
        .map(|meta| meta.file_attributes() & 0x2 != 0)
        .unwrap_or(false)
}

#[cfg(not(windows))]
fn has_hidden_attribute(_path: &Path) -> bool {
    false
}

fn describe(path: &Path) -> Option<Entry> {
    let link_meta = fs::symlink_metadata(path).ok()?;
    let meta = fs::metadata(path).unwrap_or_else(|_| link_meta.clone());
    let is_symlink = link_meta.file_type().is_symlink();
    let is_dir = meta.is_dir();
    let name = path
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());
    let extension = if is_dir {
        String::new()
    } else {
        extension_of(path)
    };
    let hidden = name.starts_with('.') || has_hidden_attribute(path);
    Some(Entry {
        path: path.to_string_lossy().to_string(),
        name: name.clone(),
        is_dir,
        is_symlink,
        size: if is_dir { 0 } else { meta.len() },
        modified: ms(meta.modified()),
        created: ms(meta.created()),
        extension: extension.clone(),
        kind: file_kind(&name, &extension, is_dir).to_string(),
        readonly: meta.permissions().readonly(),
        hidden,
    })
}

fn run_command<T: Send + 'static, F>(task: F) -> impl std::future::Future<Output = AppResult<T>>
where
    F: FnOnce() -> AppResult<T> + Send + 'static,
{
    run_blocking(task)
}

#[tauri::command]
pub fn app_info(app: AppHandle) -> AppInfo {
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
    AppInfo {
        home: home.to_string_lossy().to_string(),
        sep: std::path::MAIN_SEPARATOR.to_string(),
        platform: std::env::consts::OS.to_string(),
        version: app.package_info().version.to_string(),
    }
}

#[tauri::command]
pub fn list_drives() -> Vec<DriveInfo> {
    #[cfg(windows)]
    {
        let mut drives = Vec::new();
        for letter in b'A'..=b'Z' {
            let root = format!("{}:\\", letter as char);
            if Path::new(&root).exists() {
                drives.push(DriveInfo {
                    name: format!("Disk {}:", letter as char),
                    path: root,
                    kind: "fixed".to_string(),
                });
            }
        }
        drives
    }
    #[cfg(not(windows))]
    {
        vec![DriveInfo {
            name: "File system".to_string(),
            path: "/".to_string(),
            kind: "fixed".to_string(),
        }]
    }
}

#[tauri::command]
pub fn quick_locations() -> Vec<QuickLocation> {
    let mut locations = Vec::new();
    let mut push = |name: &str, path: Option<PathBuf>, icon: &str| {
        if let Some(path) = path {
            if path.is_dir() {
                locations.push(QuickLocation {
                    name: name.to_string(),
                    path: path.to_string_lossy().to_string(),
                    icon: icon.to_string(),
                });
            }
        }
    };
    push("Home", dirs::home_dir(), "home");
    push("Desktop", dirs::desktop_dir(), "desktop");
    push("Documents", dirs::document_dir(), "document");
    push("Downloads", dirs::download_dir(), "download");
    push("Pictures", dirs::picture_dir(), "image");
    push("Music", dirs::audio_dir(), "audio");
    push("Videos", dirs::video_dir(), "video");
    locations
}

#[tauri::command]
pub fn authorize_path(app: AppHandle, path: String) -> AppResult<String> {
    let scope = app.state::<ScopeState>();
    let canonical = scope.authorize(Path::new(&path))?;
    let asset_scope = app.asset_protocol_scope();
    if canonical.is_dir() {
        asset_scope
            .allow_directory(&canonical, true)
            .map_err(|err| AppError::new("internal", err.to_string()))?;
    } else {
        asset_scope
            .allow_file(&canonical)
            .map_err(|err| AppError::new("internal", err.to_string()))?;
    }
    Ok(canonical.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn list_dir(app: AppHandle, path: String, include_hidden: bool) -> AppResult<DirListing> {
    let resolved = {
        let scope = app.state::<ScopeState>();
        scope.ensure_existing(Path::new(&path))?
    };
    run_command(move || list_dir_impl(&resolved, include_hidden)).await
}

fn list_dir_impl(dir: &Path, include_hidden: bool) -> AppResult<DirListing> {
    if !dir.is_dir() {
        return Err(AppError::invalid("invalid: this path is not a folder"));
    }
    let mut entries: Vec<Entry> = Vec::new();
    let mut truncated = false;
    let reader = fs::read_dir(dir)?;
    for item in reader {
        if entries.len() >= LIST_LIMIT {
            truncated = true;
            break;
        }
        let Ok(item) = item else { continue };
        let path = item.path();
        let Some(entry) = describe(&path) else {
            continue;
        };
        if entry.hidden && !include_hidden {
            continue;
        }
        entries.push(entry);
    }
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    let canonical = dunce::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    Ok(DirListing {
        path: dir.to_string_lossy().to_string(),
        parent: dir
            .parent()
            .map(|value| value.to_string_lossy().to_string()),
        canonical: canonical.to_string_lossy().to_string(),
        total: entries.len() as u64,
        entries,
        truncated,
    })
}

#[tauri::command]
pub async fn read_text(app: AppHandle, path: String) -> AppResult<TextPayload> {
    let resolved = {
        let scope = app.state::<ScopeState>();
        scope.ensure_existing(Path::new(&path))?
    };
    run_command(move || read_text_impl(&resolved)).await
}

fn read_text_impl(path: &Path) -> AppResult<TextPayload> {
    let meta = fs::metadata(path)?;
    if meta.is_dir() {
        return Err(AppError::invalid(
            "invalid: this path is a folder, not a file",
        ));
    }
    let truncated = meta.len() > MAX_TEXT_BYTES;
    let mut bytes = Vec::new();
    File::open(path)?
        .take(MAX_TEXT_BYTES)
        .read_to_end(&mut bytes)?;

    if bytes.iter().take(8192).any(|byte| *byte == 0) {
        return Err(AppError::binary());
    }
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        bytes.drain(0..3);
    }
    let content = match std::str::from_utf8(&bytes) {
        Ok(text) => text.to_string(),
        Err(error) if truncated && error.valid_up_to() > 0 => {
            String::from_utf8_lossy(&bytes[..error.valid_up_to()]).to_string()
        }
        Err(_) => return Err(AppError::binary()),
    };

    Ok(TextPayload {
        content,
        size: meta.len(),
        truncated,
        encoding: "utf-8".to_string(),
        modified: ms(meta.modified()),
    })
}

#[tauri::command]
pub async fn write_text(app: AppHandle, path: String, content: String) -> AppResult<Entry> {
    let resolved = {
        let scope = app.state::<ScopeState>();
        scope.ensure_existing(Path::new(&path))?
    };
    run_command(move || write_text_impl(&resolved, &content)).await
}

fn write_text_impl(path: &Path, content: &str) -> AppResult<Entry> {
    if content.len() > MAX_WRITE_BYTES {
        return Err(AppError::new("too large", "this file is too large to save"));
    }
    let meta = fs::symlink_metadata(path)?;
    if meta.is_dir() {
        return Err(AppError::invalid("invalid: this path is a folder"));
    }
    let parent = path
        .parent()
        .ok_or_else(|| AppError::invalid("invalid: this file has no parent folder"))?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent)?;
    temporary.write_all(content.as_bytes())?;
    temporary.as_file().sync_all()?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(existing) = fs::metadata(path) {
            let _ = fs::set_permissions(
                temporary.path(),
                fs::Permissions::from_mode(existing.permissions().mode()),
            );
        }
    }

    temporary
        .persist(path)
        .map_err(|error| AppError::io(&error.error))?;

    describe(path).ok_or_else(|| AppError::new("io", "could not read the file after saving"))
}

#[tauri::command]
pub async fn create_folder(app: AppHandle, dir: String, name: String) -> AppResult<Entry> {
    security::validate_name(&name)?;
    let parent = {
        let scope = app.state::<ScopeState>();
        scope.ensure_parent(Path::new(&dir))?
    };
    run_command(move || {
        let target = parent.join(&name);
        if fs::symlink_metadata(&target).is_ok() {
            return Err(AppError::conflict(target.to_string_lossy().to_string()));
        }
        fs::create_dir(&target).map_err(|error| {
            if error.kind() == std::io::ErrorKind::AlreadyExists {
                AppError::conflict(target.to_string_lossy().to_string())
            } else {
                AppError::io(&error)
            }
        })?;
        describe(&target)
            .ok_or_else(|| AppError::new("io", "the folder was created but could not be read"))
    })
    .await
}

#[tauri::command]
pub async fn create_file(
    app: AppHandle,
    dir: String,
    name: String,
    content: String,
) -> AppResult<Entry> {
    security::validate_name(&name)?;
    if content.len() > MAX_WRITE_BYTES {
        return Err(AppError::new(
            "too large",
            "the starting content is too large",
        ));
    }
    let parent = {
        let scope = app.state::<ScopeState>();
        scope.ensure_parent(Path::new(&dir))?
    };
    run_command(move || {
        let target = parent.join(&name);
        if fs::symlink_metadata(&target).is_ok() {
            return Err(AppError::conflict(target.to_string_lossy().to_string()));
        }
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)
            .map_err(|error| {
                if error.kind() == std::io::ErrorKind::AlreadyExists {
                    AppError::conflict(target.to_string_lossy().to_string())
                } else {
                    AppError::io(&error)
                }
            })?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
        drop(file);
        describe(&target)
            .ok_or_else(|| AppError::new("io", "the file was created but could not be read"))
    })
    .await
}

#[tauri::command]
pub async fn rename_path(app: AppHandle, path: String, new_name: String) -> AppResult<Entry> {
    security::validate_name(&new_name)?;
    let resolved = {
        let scope = app.state::<ScopeState>();
        let resolved = scope.ensure_existing(Path::new(&path))?;
        if scope.is_root(&resolved) {
            return Err(AppError::forbidden(
                "forbidden: an authorised root folder cannot be renamed",
            ));
        }
        resolved
    };
    run_command(move || rename_impl(&resolved, &new_name)).await
}

fn rename_impl(path: &Path, new_name: &str) -> AppResult<Entry> {
    let parent = path
        .parent()
        .ok_or_else(|| AppError::invalid("invalid: this path has no parent folder"))?;
    let target = parent.join(new_name);
    if let Ok(_) = fs::symlink_metadata(&target) {
        let same = if cfg!(windows) {
            path.to_string_lossy().to_lowercase() == target.to_string_lossy().to_lowercase()
        } else {
            path == target
        };
        if !same {
            return Err(AppError::conflict(target.to_string_lossy().to_string()));
        }
    }
    fs::rename(path, &target)?;
    describe(&target)
        .ok_or_else(|| AppError::new("io", "the item was renamed but could not be read"))
}

fn path_exists(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok()
}

fn split_name(name: &str) -> (String, String) {
    match name.rfind('.') {
        Some(index) if index > 0 => (name[..index].to_string(), name[index..].to_string()),
        _ => (name.to_string(), String::new()),
    }
}

fn unique_path(dir: &Path, preferred: &str) -> PathBuf {
    let candidate = dir.join(preferred);
    if !path_exists(&candidate) {
        return candidate;
    }
    let (stem, extension) = split_name(preferred);
    for index in 1..10_000 {
        let candidate = dir.join(format!("{stem} ({index}){extension}"));
        if !path_exists(&candidate) {
            return candidate;
        }
    }
    candidate
}

#[tauri::command]
pub async fn duplicate_path(app: AppHandle, path: String) -> AppResult<Entry> {
    let resolved = {
        let scope = app.state::<ScopeState>();
        let resolved = scope.ensure_existing(Path::new(&path))?;
        if scope.is_root(&resolved) {
            return Err(AppError::forbidden(
                "forbidden: an authorised root cannot be duplicated",
            ));
        }
        resolved
    };
    run_command(move || duplicate_impl(&resolved)).await
}

fn duplicate_impl(path: &Path) -> AppResult<Entry> {
    let parent = path
        .parent()
        .ok_or_else(|| AppError::invalid("invalid: this path has no parent folder"))?;
    let name = path
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .ok_or_else(|| AppError::invalid("invalid: this item has no name"))?;
    let preferred = if path.is_dir() {
        format!("{name} copy")
    } else {
        let (stem, extension) = split_name(&name);
        format!("{stem} copy{extension}")
    };
    let target = unique_path(parent, &preferred);
    copy_recursive(path, &target, 0)?;
    describe(&target)
        .ok_or_else(|| AppError::new("io", "the copy was created but could not be read"))
}

#[tauri::command]
pub async fn copy_path(app: AppHandle, src: String, dest_dir: String) -> AppResult<Entry> {
    let (source, destination) = {
        let scope = app.state::<ScopeState>();
        let source = scope.ensure_existing(Path::new(&src))?;
        let destination = scope.ensure_existing(Path::new(&dest_dir))?;
        if !destination.is_dir() {
            return Err(AppError::invalid(
                "invalid: the destination is not a folder",
            ));
        }
        if source.is_dir() && security::is_within(&destination, &source) {
            return Err(AppError::invalid(
                "invalid: a folder cannot be copied into itself",
            ));
        }
        if scope.is_root(&source) {
            return Err(AppError::forbidden(
                "forbidden: an authorised root cannot be copied",
            ));
        }
        (source, destination)
    };
    run_command(move || copy_impl(&source, &destination)).await
}

fn copy_impl(source: &Path, destination_dir: &Path) -> AppResult<Entry> {
    let name = source
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .ok_or_else(|| AppError::invalid("invalid: this item has no name"))?;
    let target = unique_path(destination_dir, &name);
    copy_recursive(source, &target, 0)?;
    describe(&target)
        .ok_or_else(|| AppError::new("io", "the copy was created but could not be read"))
}

fn copy_recursive(source: &Path, target: &Path, depth: usize) -> AppResult<()> {
    if depth > 64 {
        return Err(AppError::invalid(
            "invalid: this folder is nested too deeply to copy safely",
        ));
    }
    let meta = fs::symlink_metadata(source)?;
    if meta.file_type().is_symlink() {
        // Symlinks are skipped during copies so a link cannot create a loop.
        return Ok(());
    }
    if meta.is_dir() {
        fs::create_dir(target)?;
        for item in fs::read_dir(source)? {
            let Ok(item) = item else { continue };
            let child = item.path();
            let child_name = item.file_name();
            copy_recursive(&child, &target.join(child_name), depth + 1)?;
        }
        Ok(())
    } else {
        fs::copy(source, target)?;
        Ok(())
    }
}

#[cfg(windows)]
fn is_cross_device(error: &std::io::Error) -> bool {
    error.raw_os_error() == Some(17)
}

#[cfg(unix)]
fn is_cross_device(error: &std::io::Error) -> bool {
    error.raw_os_error() == Some(18)
}

#[cfg(not(any(windows, unix)))]
fn is_cross_device(_error: &std::io::Error) -> bool {
    false
}

#[tauri::command]
pub async fn move_path(app: AppHandle, src: String, dest_dir: String) -> AppResult<Entry> {
    let (source, destination) = {
        let scope = app.state::<ScopeState>();
        let source = scope.ensure_existing(Path::new(&src))?;
        let destination = scope.ensure_existing(Path::new(&dest_dir))?;
        if !destination.is_dir() {
            return Err(AppError::invalid(
                "invalid: the destination is not a folder",
            ));
        }
        if source.is_dir() && security::is_within(&destination, &source) {
            return Err(AppError::invalid(
                "invalid: a folder cannot be moved into itself",
            ));
        }
        if scope.is_root(&source) {
            return Err(AppError::forbidden(
                "forbidden: an authorised root cannot be moved",
            ));
        }
        (source, destination)
    };
    run_command(move || move_impl(&source, &destination)).await
}

fn move_impl(source: &Path, destination_dir: &Path) -> AppResult<Entry> {
    let name = source
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .ok_or_else(|| AppError::invalid("invalid: this item has no name"))?;
    let target = destination_dir.join(&name);
    if path_exists(&target) {
        if source == target {
            return describe(source)
                .ok_or_else(|| AppError::new("io", "the item could not be read"));
        }
        return Err(AppError::conflict(target.to_string_lossy().to_string()));
    }
    if source.is_dir() && security::is_within(destination_dir, source) {
        return Err(AppError::invalid(
            "invalid: a folder cannot be moved into itself",
        ));
    }
    match fs::rename(source, &target) {
        Ok(()) => {}
        Err(error) if is_cross_device(&error) => {
            copy_recursive(source, &target, 0)?;
            remove_permanent(source)?;
        }
        Err(error) => return Err(AppError::io(&error)),
    }
    describe(&target).ok_or_else(|| AppError::new("io", "the item was moved but could not be read"))
}

fn remove_permanent(path: &Path) -> AppResult<()> {
    let meta = fs::symlink_metadata(path)?;
    let file_type = meta.file_type();
    if file_type.is_symlink() {
        if path.is_dir() {
            fs::remove_dir(path)?;
        } else {
            fs::remove_file(path)?;
        }
    } else if file_type.is_dir() {
        fs::remove_dir_all(path)?;
    } else {
        fs::remove_file(path)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn remove_paths(
    app: AppHandle,
    paths: Vec<String>,
    permanent: bool,
) -> AppResult<RemoveResult> {
    let (resolved, mut errors) = {
        let scope = app.state::<ScopeState>();
        let mut resolved = Vec::new();
        let mut errors = Vec::new();
        for path in &paths {
            match scope.ensure_existing(Path::new(path)) {
                Ok(canonical) => {
                    if scope.is_root(&canonical) {
                        errors.push(RemoveError {
                            path: canonical.to_string_lossy().to_string(),
                            message: "protected: an authorised root folder cannot be deleted"
                                .to_string(),
                        });
                        continue;
                    }
                    resolved.push(canonical);
                }
                Err(error) => errors.push(RemoveError {
                    path: path.clone(),
                    message: error.message,
                }),
            }
        }
        (resolved, errors)
    };
    run_command(move || {
        let mut removed = Vec::new();
        for path in resolved {
            let result = if permanent {
                remove_permanent(&path)
            } else {
                trash::delete(&path).map_err(|error| AppError::new("io", error.to_string()))
            };
            match result {
                Ok(()) => removed.push(path.to_string_lossy().to_string()),
                Err(error) => errors.push(RemoveError {
                    path: path.to_string_lossy().to_string(),
                    message: error.message,
                }),
            }
        }
        Ok(RemoveResult { removed, errors })
    })
    .await
}

#[tauri::command]
pub async fn open_external(app: AppHandle, path: String) -> AppResult<()> {
    let resolved = {
        let scope = app.state::<ScopeState>();
        scope.ensure_existing(Path::new(&path))?
    };
    run_command(move || platform::open_path(&resolved)).await
}

#[tauri::command]
pub async fn reveal_path(app: AppHandle, path: String) -> AppResult<()> {
    let resolved = {
        let scope = app.state::<ScopeState>();
        scope.ensure_existing(Path::new(&path))?
    };
    run_command(move || platform::reveal(&resolved)).await
}
