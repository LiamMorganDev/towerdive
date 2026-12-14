pub mod auth;
pub mod lcu;
pub mod live;
pub mod tray;

use std::sync::Arc;

use serde_json::Value;
use tauri::{Emitter, Manager, State};

use lcu::events::ChampSelect;
use lcu::http::LcuError;
use lcu::import::{RunePageInput, RunesResult};
use lcu::{Lcu, LcuStatus};

#[tauri::command]
fn lcu_status(lcu: State<'_, Lcu>) -> LcuStatus {
    lcu.status()
}

#[tauri::command]
fn lcu_reconnect(lcu: State<'_, Lcu>) {
    lcu.reconnect();
}

#[tauri::command]
fn lcu_champ_select(lcu: State<'_, Lcu>) -> Option<ChampSelect> {
    lcu.champ_select()
}

#[tauri::command]
async fn lcu_request(
    lcu: State<'_, Lcu>,
    method: String,
    path: String,
    body: Option<Value>,
) -> Result<Value, LcuError> {
    lcu.request(&method, &path, body).await
}

#[tauri::command]
async fn lcu_import_runes(
    lcu: State<'_, Lcu>,
    page: RunePageInput,
) -> Result<RunesResult, LcuError> {
    lcu::import::import_runes(&lcu.http()?, page).await
}

#[tauri::command]
async fn lcu_import_item_set(
    lcu: State<'_, Lcu>,
    champion_key: i64,
    sets: Vec<Value>,
) -> Result<(), LcuError> {
    let summoner = lcu.summoner_id().ok_or(LcuError::NotConnected)?;
    lcu::import::import_item_sets(&lcu.http()?, summoner, champion_key, sets).await
}

#[tauri::command]
async fn lcu_import_spells(
    lcu: State<'_, Lcu>,
    spell1_id: i64,
    spell2_id: i64,
) -> Result<(), LcuError> {
    lcu::import::import_spells(&lcu.http()?, spell1_id, spell2_id).await
}

#[tauri::command]
async fn lcu_ready_check(lcu: State<'_, Lcu>, accept: bool) -> Result<(), LcuError> {
    lcu::automate::ready_check(&lcu.http()?, lcu.phase().as_deref(), accept).await
}

#[tauri::command]
async fn lcu_hover(
    lcu: State<'_, Lcu>,
    action_id: i64,
    champion_id: i64,
    replace: Option<bool>,
) -> Result<(), LcuError> {
    let replace = replace.unwrap_or(false);
    lcu::automate::hover(
        &lcu.http()?,
        lcu.phase().as_deref(),
        action_id,
        champion_id,
        replace,
    )
    .await
}

#[tauri::command]
async fn lcu_requeue(lcu: State<'_, Lcu>) -> Result<(), LcuError> {
    lcu::automate::requeue(&lcu.http()?, lcu.phase().as_deref()).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // First: a second launch (e.g. from a towerdive:// link) hands its URL to this instance and exits.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            tray::show_main(app);
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        // Save PNG on the end-game summary: the Save dialog's chosen path is the only writable one.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(auth::PendingLink::default())
        .manage(live::Live::default())
        .setup(|app| {
            use tauri_plugin_deep_link::DeepLinkExt;
            // Dev builds aren't installed, so register the scheme for this exe (the NSIS installer does it in prod).
            #[cfg(debug_assertions)]
            let _ = app.deep_link().register_all();
            let links = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    auth::deliver(&links, url.as_str());
                }
            });
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                for url in urls {
                    auth::deliver(app.handle(), url.as_str());
                }
            }
            let handle = app.handle().clone();
            let lcu = Lcu::new(Arc::new(move |event, payload| {
                let _ = handle.emit(event, payload);
            }));
            lcu.spawn();
            app.manage(lcu);
            tray::setup(app.handle())?;
            live::setup(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            lcu_status,
            lcu_reconnect,
            lcu_champ_select,
            lcu_request,
            lcu_import_runes,
            lcu_import_item_set,
            lcu_import_spells,
            lcu_ready_check,
            lcu_hover,
            lcu_requeue,
            auth::auth_take_deep_link,
            auth::auth_token_get,
            auth::auth_token_set,
            auth::auth_token_delete,
            auth::auth_open_browser,
            auth::open_league,
            tray::tray_action,
            live::live_poll,
            live::skill_overlay
        ])
        .run(tauri::generate_context!())
        .expect("error while running towerdive");
}
