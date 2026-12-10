mod error;
mod fs_ops;
mod platform;
mod search;
mod security;
mod thumbs;
mod watch;

use security::ScopeState;
use std::path::PathBuf;
use tauri::Manager;
use watch::WatchState;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ScopeState::default())
        .manage(WatchState::default())
        .setup(|app| {
            let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
            {
                let scope = app.state::<ScopeState>();
                let _ = scope.authorize(&home);
                let _ = app.asset_protocol_scope().allow_directory(&home, true);
            }
            let handle = app.handle().clone();
            {
                let state = app.state::<WatchState>();
                watch::init_emitter(handle, &state)?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            fs_ops::app_info,
            fs_ops::list_drives,
            fs_ops::quick_locations,
            fs_ops::authorize_path,
            fs_ops::list_dir,
            fs_ops::read_text,
            fs_ops::write_text,
            fs_ops::create_folder,
            fs_ops::create_file,
            fs_ops::rename_path,
            fs_ops::duplicate_path,
            fs_ops::copy_path,
            fs_ops::move_path,
            fs_ops::remove_paths,
            fs_ops::open_external,
            fs_ops::reveal_path,
            search::search_files,
            thumbs::thumbnail,
            watch::set_watched,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Graph Explorer");
}
