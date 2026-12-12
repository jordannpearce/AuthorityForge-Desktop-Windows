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

/// The Windows Downloads folder (or the home folder), for the default save location.
#[tauri::command]
fn default_download_dir(app: tauri::AppHandle) -> Option<String> {
    app.path()
        .download_dir()
        .or_else(|_| app.path().home_dir())
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() && b[i + 1].is_ascii_hexdigit() && b[i + 2].is_ascii_hexdigit() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// A safe Windows file name: no folders, no reserved characters.
fn clean_name(name: &str) -> String {
    let mut n: String = name
        .chars()
        .map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '-' } else { c })
        .collect();
    n = n.trim().trim_matches('.').trim().to_string();
    if n.chars().count() > 150 {
        n = n.chars().take(150).collect();
    }
    if n.is_empty() {
        n = "download".into();
    }
    n
}

/// "report.pdf" → "report (2).pdf" when the name is taken.
fn unique_path(dir: &std::path::Path, name: &str) -> std::path::PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let p = std::path::Path::new(name);
    let stem = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| name.to_string());
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    for i in 2..1000 {
        let c = dir.join(format!("{stem} ({i}){ext}"));
        if !c.exists() {
            return c;
        }
    }
    first
}

/// Saves a downloaded file. The bytes come as the raw request body; headers say where:
/// x-path (a full path the user picked in the save dialog) or x-dir + x-name (the download folder).
#[tauri::command]
fn save_download(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("No file to save.".into());
    };
    let header = |k: &str| {
        request
            .headers()
            .get(k)
            .and_then(|v| v.to_str().ok())
            .map(pct_decode)
            .filter(|v| !v.is_empty())
    };
    let target = if let Some(p) = header("x-path") {
        std::path::PathBuf::from(p)
    } else {
        let dir = match header("x-dir") {
            Some(d) => std::path::PathBuf::from(d),
            None => app
                .path()
                .download_dir()
                .or_else(|_| app.path().home_dir())
                .map_err(|e| e.to_string())?,
        };
        std::fs::create_dir_all(&dir).map_err(|e| format!("Couldn't open the folder {}: {e}", dir.display()))?;
        unique_path(&dir, &clean_name(&header("x-name").unwrap_or_default()))
    };
    std::fs::write(&target, data).map_err(|e| format!("Couldn't save {}: {e}", target.display()))?;
    Ok(target.to_string_lossy().into_owned())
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
        .plugin(tauri_plugin_dialog::init())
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
            updates_enabled,
            default_download_dir,
            save_download
        ])
        .run(tauri::generate_context!())
        .expect("error while running AuthorityForge");
}
