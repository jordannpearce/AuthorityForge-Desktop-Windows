//! AuthorityForge for Windows — native shell.
//!
//! The UI is React/TypeScript; this crate owns the window, single-instance
//! behaviour, external links, and secure session storage. The session token is
//! kept in Windows Credential Manager (never in plain files or localStorage).
//! No provider API keys exist in the app — they live on the gateway server.

use tauri::Manager;

const SERVICE: &str = "org.authorityforge.desktop";
const ACCOUNT: &str = "session";

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| e.to_string())
}

#[tauri::command]
fn session_get() -> Result<Option<String>, String> {
    match entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn session_set(token: String) -> Result<(), String> {
    if token.len() > 4096 {
        return Err("token too large".into());
    }
    entry()?.set_password(&token).map_err(|e| e.to_string())
}

/// Whether this build can update itself (direct-download builds with an updater config).
#[tauri::command]
fn updates_enabled(app: tauri::AppHandle) -> bool {
    app.config().plugins.0.contains_key("updater")
}

#[tauri::command]
fn session_clear() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be registered first: focus the existing window instead of opening a second copy.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // Auto-updates: only when the build carries an updater config (signed release builds).
            // Microsoft Store builds leave it out — the Store updates the app itself.
            if app.config().plugins.0.contains_key("updater") {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            session_get,
            session_set,
            session_clear,
            updates_enabled
        ])
        .run(tauri::generate_context!())
        .expect("error while running AuthorityForge");
}
