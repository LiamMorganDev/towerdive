//! Desktop sign-in (SPEC §3.2 "Sign-in", docs/ARCHITECTURE.md "Desktop ↔ server"): the system browser runs the api's
//! OAuth, which ends on `towerdive://auth?code=…`. The deep link reaches this (single) instance, the webview swaps the
//! one-time code for a session token, and the token lives in Windows Credential Manager.

use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, Runtime, State};

/// Event the webview listens on: the raw `towerdive://auth?…` URL.
pub const DEEP_LINK_EVENT: &str = "auth://deep-link";
const KEYRING_SERVICE: &str = "towerdive";
const KEYRING_USER: &str = "session";

/// A deep link that arrived before the webview was listening (cold start from the link).
#[derive(Default)]
pub struct PendingLink(pub Mutex<Option<String>>);

/// Only our own sign-in links travel on: `towerdive://auth?...`.
pub fn is_auth_link(url: &str) -> bool {
    url.starts_with("towerdive://auth?") || url.starts_with("towerdive://auth/?")
}

/// Hands an auth deep link to the webview (and keeps it until the webview takes it), then brings the window forward.
pub fn deliver<R: Runtime>(app: &AppHandle<R>, url: &str) {
    if !is_auth_link(url) {
        return;
    }
    if let Some(p) = app.try_state::<PendingLink>()
        && let Ok(mut slot) = p.0.lock()
    {
        *slot = Some(url.to_owned());
    }
    let _ = app.emit(DEEP_LINK_EVENT, url);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// The deep link the webview hasn't handled yet, taken once.
#[tauri::command]
pub fn auth_take_deep_link(pending: State<'_, PendingLink>) -> Option<String> {
    pending.0.lock().ok().and_then(|mut s| s.take())
}

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn auth_token_get() -> Result<Option<String>, String> {
    match entry()?.get_password() {
        Ok(t) => Ok(Some(t)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn auth_token_set(token: String) -> Result<(), String> {
    entry()?.set_password(&token).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn auth_token_delete() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Opens the api's sign-in start page in the system browser. Only http(s) URLs.
#[tauri::command]
pub fn auth_open_browser<R: Runtime>(app: AppHandle<R>, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("not a web url".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

/// "Open League" (account menu card / You prompt): starts League through the Riot Client.
#[tauri::command]
pub fn open_league() -> Result<(), String> {
    let text =
        std::fs::read_to_string(crate::lcu::discovery::INSTALLS_JSON).map_err(|e| e.to_string())?;
    let exe = crate::lcu::discovery::riot_client_exe(&text).ok_or("Riot Client not found")?;
    std::process::Command::new(exe)
        .args([
            "--launch-product=league_of_legends",
            "--launch-patchline=live",
        ])
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::is_auth_link;

    #[test]
    fn only_auth_links_pass() {
        assert!(is_auth_link("towerdive://auth?code=abc"));
        assert!(is_auth_link("towerdive://auth/?error=1"));
        assert!(!is_auth_link("towerdive://other?code=abc"));
        assert!(!is_auth_link("https://evil.test/towerdive://auth?code=1"));
    }
}
