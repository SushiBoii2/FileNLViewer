use crate::error::{AppError, AppResult};
use std::path::{Path, PathBuf};
use std::sync::RwLock;

/// Session-scoped allow list of filesystem roots. Every command resolves the
/// request and checks that the real path lives under one of these roots.
#[derive(Default)]
pub struct ScopeState {
    roots: RwLock<Vec<PathBuf>>,
}

impl ScopeState {
    pub fn authorize(&self, path: &Path) -> AppResult<PathBuf> {
        let canonical = resolve(path)?;
        let mut roots = self
            .roots
            .write()
            .map_err(|_| AppError::new("internal", "scope lock failed"))?;
        if !roots.iter().any(|root| is_within(&canonical, root)) && !roots.contains(&canonical) {
            roots.push(canonical.clone());
        }
        Ok(canonical)
    }

    pub fn roots(&self) -> Vec<PathBuf> {
        self.roots
            .read()
            .map(|roots| roots.clone())
            .unwrap_or_default()
    }

    pub fn is_root(&self, path: &Path) -> bool {
        let target = path_key(path);
        self.roots().iter().any(|root| path_key(root) == target)
    }

    pub fn is_allowed(&self, path: &Path) -> bool {
        let key = path_key(path);
        self.roots
            .read()
            .map(|roots| roots.iter().any(|root| within_key(&key, &path_key(root))))
            .unwrap_or(false)
    }

    /// Resolve an existing path and confirm it is inside the allow list.
    pub fn ensure_existing(&self, path: &Path) -> AppResult<PathBuf> {
        let canonical = resolve(path)?;
        if !self.is_allowed(&canonical) {
            return Err(AppError::forbidden(
                "forbidden: this location has not been authorised in this session",
            ));
        }
        Ok(canonical)
    }

    /// Resolve the parent of a path that is about to be created.
    pub fn ensure_parent(&self, dir: &Path) -> AppResult<PathBuf> {
        let canonical = resolve(dir)?;
        if !canonical.is_dir() {
            return Err(AppError::invalid(
                "invalid: the parent path is not a folder",
            ));
        }
        if !self.is_allowed(&canonical) {
            return Err(AppError::forbidden(
                "forbidden: this location has not been authorised in this session",
            ));
        }
        Ok(canonical)
    }
}

/// Canonicalise without the Windows `\\?\` verbatim prefix, so paths match
/// what Windows Explorer and the frontend display.
pub fn resolve(path: &Path) -> AppResult<PathBuf> {
    dunce::canonicalize(path).map_err(|err| match err.kind() {
        std::io::ErrorKind::NotFound => AppError::not_found(path.to_string_lossy().to_string()),
        _ => {
            if path.exists() {
                AppError::io(&err)
            } else {
                AppError::not_found(path.to_string_lossy().to_string())
            }
        }
    })
}

#[cfg(windows)]
fn path_key(path: &Path) -> String {
    path.to_string_lossy().replace('/', "\\").to_lowercase()
}

#[cfg(not(windows))]
fn path_key(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

#[cfg(windows)]
fn within_key(path: &str, root: &str) -> bool {
    let root = root.trim_end_matches('\\');
    if path == root {
        true
    } else {
        path.starts_with(&format!("{root}\\"))
    }
}

#[cfg(not(windows))]
fn within_key(path: &str, root: &str) -> bool {
    let root = if root == "/" {
        "/"
    } else {
        root.trim_end_matches('/')
    };
    if path == root {
        true
    } else if root == "/" {
        path.starts_with('/')
    } else {
        path.starts_with(&format!("{root}/"))
    }
}

pub fn is_within(path: &Path, root: &Path) -> bool {
    within_key(&path_key(path), &path_key(root))
}

/// Reject names that could escape the parent folder or that Windows cannot use.
pub fn validate_name(name: &str) -> AppResult<()> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 255 {
        return Err(AppError::invalid(
            "invalid: enter a name of 1 to 255 characters",
        ));
    }
    if trimmed == "." || trimmed == ".." {
        return Err(AppError::invalid("invalid: that name is reserved"));
    }
    if name.contains('/') || name.contains('\\') || name.contains('\0') {
        return Err(AppError::invalid("invalid: a name cannot contain / or \\"));
    }

    #[cfg(windows)]
    {
        if name.chars().any(|c| "<>:\"|?*".contains(c)) {
            return Err(AppError::invalid(
                "invalid: a Windows name cannot contain < > : \" | ? or *",
            ));
        }
        if name.ends_with('.') || name.ends_with(' ') {
            return Err(AppError::invalid(
                "invalid: a Windows name cannot end with a dot or a space",
            ));
        }
        let stem = name.split('.').next().unwrap_or(name).to_uppercase();
        let reserved = matches!(
            stem.as_str(),
            "CON"
                | "PRN"
                | "AUX"
                | "NUL"
                | "COM1"
                | "COM2"
                | "COM3"
                | "COM4"
                | "COM5"
                | "COM6"
                | "COM7"
                | "COM8"
                | "COM9"
                | "LPT1"
                | "LPT2"
                | "LPT3"
                | "LPT4"
                | "LPT5"
                | "LPT6"
                | "LPT7"
                | "LPT8"
                | "LPT9"
        );
        if reserved {
            return Err(AppError::invalid(
                "invalid: that name is reserved by Windows",
            ));
        }
    }

    Ok(())
}
