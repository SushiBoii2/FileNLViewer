use crate::error::{AppError, AppResult};
use std::path::Path;
use std::process::Command;

pub fn open_path(path: &Path) -> AppResult<()> {
    opener::open(path).map_err(|error| AppError::new("io", error.to_string()))
}

pub fn reveal(path: &Path) -> AppResult<()> {
    #[cfg(windows)]
    {
        let argument = format!("/select,{}", path.display());
        Command::new("explorer")
            .arg(argument)
            .spawn()
            .map_err(|error| AppError::new("io", error.to_string()))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg("-R")
            .arg(path)
            .spawn()
            .map_err(|error| AppError::new("io", error.to_string()))?;
        Ok(())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let parent = path.parent().unwrap_or(path);
        open_path(parent)
    }
}
