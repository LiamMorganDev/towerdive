pub mod lcu;

use std::sync::Arc;

use serde_json::Value;
use tauri::{Emitter, Manager, State};

use lcu::events::ChampSelect;
use lcu::http::LcuError;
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
            lcu_request
        ])
        .run(tauri::generate_context!())
        .expect("error while running towerdive");
}
