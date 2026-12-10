use serde::Serialize;
use std::fmt;

/// Errors cross the IPC boundary as `{ kind, message }`.
#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    pub kind: String,
    pub message: String,
}

impl AppError {
    pub fn new(kind: &str, message: impl Into<String>) -> Self {
        Self {
            kind: kind.to_string(),
            message: message.into(),
        }
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::new("forbidden", message)
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new("invalid", message)
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::new("conflict", format!("already exists: {}", message.into()))
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new("not found", format!("not found: {}", message.into()))
    }

    pub fn io(err: &std::io::Error) -> Self {
        let kind = match err.kind() {
            std::io::ErrorKind::NotFound => "not found",
            std::io::ErrorKind::PermissionDenied => "permission denied",
            std::io::ErrorKind::AlreadyExists => "conflict",
            std::io::ErrorKind::InvalidInput => "invalid",
            _ => "io",
        };
        Self::new(kind, err.to_string())
    }

    pub fn binary() -> Self {
        Self::new("binary", "binary file: this file is not valid UTF-8 text")
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}: {}", self.kind, self.message)
    }
}

impl std::error::Error for AppError {}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        AppError::io(&err)
    }
}

pub type AppResult<T> = Result<T, AppError>;

/// Run blocking filesystem work off the async runtime.
pub async fn run_blocking<T, F>(task: F) -> AppResult<T>
where
    T: Send + 'static,
    F: FnOnce() -> AppResult<T> + Send + 'static,
{
    match tauri::async_runtime::spawn_blocking(task).await {
        Ok(result) => result,
        Err(error) => Err(AppError::new("runtime", error.to_string())),
    }
}
