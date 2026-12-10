use crate::error::{run_blocking, AppError, AppResult};
use crate::security::ScopeState;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const MAX_SOURCE_BYTES: u64 = 64 * 1024 * 1024;

fn hash_key(value: &str) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in value.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    hash
}

fn modified_ms(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_millis() as u64)
}

fn to_data_url(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(bytes))
}

fn thumbnail_impl(path: &Path, size: u32, cache_dir: &Path) -> AppResult<String> {
    let metadata = fs::metadata(path)?;
    if !metadata.is_file() {
        return Err(AppError::invalid("invalid: thumbnails need a file"));
    }
    if metadata.len() > MAX_SOURCE_BYTES {
        return Err(AppError::new(
            "too large",
            "this image is too large for a thumbnail",
        ));
    }
    let size = size.clamp(32, 512);
    let modified = modified_ms(path).unwrap_or(0);
    let key = hash_key(&format!(
        "{}|{}|{}|{}",
        path.to_string_lossy(),
        modified,
        metadata.len(),
        size
    ));
    let cache_path: PathBuf = cache_dir.join(format!("{key:016x}.png"));

    if let Ok(bytes) = fs::read(&cache_path) {
        if !bytes.is_empty() {
            return Ok(to_data_url(&bytes));
        }
    }

    let reader = image::ImageReader::open(path)
        .map_err(|error| AppError::new("image", error.to_string()))?
        .with_guessed_format()
        .map_err(|error| AppError::new("image", error.to_string()))?;
    let image = reader
        .decode()
        .map_err(|error| AppError::new("image", error.to_string()))?;
    let thumbnail = image.thumbnail(size, size);

    fs::create_dir_all(cache_dir).ok();
    if thumbnail.save(&cache_path).is_ok() {
        if let Ok(bytes) = fs::read(&cache_path) {
            return Ok(to_data_url(&bytes));
        }
    }

    let mut bytes: Vec<u8> = Vec::new();
    thumbnail
        .write_to(
            &mut std::io::Cursor::new(&mut bytes),
            image::ImageFormat::Png,
        )
        .map_err(|error| AppError::new("image", error.to_string()))?;
    Ok(to_data_url(&bytes))
}

#[tauri::command]
pub async fn thumbnail(
    app: AppHandle,
    path: String,
    size: u32,
    modified: Option<u64>,
) -> AppResult<String> {
    let _ = modified;
    let resolved = {
        let scope = app.state::<ScopeState>();
        scope.ensure_existing(Path::new(&path))?
    };
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|error| AppError::new("io", error.to_string()))?
        .join("thumbnails");
    let _ = fs::create_dir_all(&cache_dir);
    run_blocking(move || thumbnail_impl(&resolved, size, &cache_dir)).await
}
