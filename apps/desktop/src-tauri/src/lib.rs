pub mod lcu;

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
    set: Value,
) -> Result<(), LcuError> {
    let summoner = lcu.summoner_id().ok_or(LcuError::NotConnected)?;
    lcu::import::import_item_set(&lcu.http()?, summoner, champion_key, set).await
}

#[tauri::command]
async fn lcu_import_spells(
    lcu: State<'_, Lcu>,
    spell1_id: i64,
    spell2_id: i64,
) -> Result<(), LcuError> {
    lcu::import::import_spells(&lcu.http()?, spell1_id, spell2_id).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let handle = app.handle().clone();
            let lcu = Lcu::new(Arc::new(move |event, payload| {
                let _ = handle.emit(event, payload);
            }));
            lcu.spawn();
            app.manage(lcu);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            lcu_status,
            lcu_reconnect,
            lcu_champ_select,
            lcu_request,
            lcu_import_runes,
            lcu_import_item_set,
            lcu_import_spells
        ])
        .run(tauri::generate_context!())
        .expect("error while running towerdive");
}
