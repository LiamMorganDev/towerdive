//! IPC message schema, custom protocol responder (`tdsetup://localhost/...`), and JS bridge helpers.

use std::borrow::Cow;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use wry::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use wry::http::{Request, Response, StatusCode};

use crate::assets;
use crate::cli::{Mode, PreviewScreen};

#[derive(Debug, Deserialize)]
pub struct IpcMessage {
    pub id: u64,
    pub cmd: String,
    #[serde(default)]
    pub payload: Value,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeagueInfo {
    pub found: bool,
    pub path: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatePayload {
    pub mode: Mode,
    pub preview: Option<PreviewScreen>,
    pub preview_screen: Option<PreviewScreen>,
    pub version: String,
    pub installed_version: Option<String>,
    pub installed_path: Option<String>,
    pub install_dir: String,
    pub default_path: String,
    pub default_install_dir: String,
    pub desktop_shortcut: bool,
    pub start_with_windows: bool,
    pub league: LeagueInfo,
    pub league_path: Option<String>,
    pub is_preview: bool,
    pub payload_available: bool,
    pub estimated_mb: f64,
    pub footprint_mb: f64,
}

pub fn ok_reply(data: Value) -> Value {
    json!({
        "ok": true,
        "data": data,
    })
}

pub fn err_reply(error: impl Into<String>) -> Value {
    json!({
        "ok": false,
        "error": error.into(),
    })
}

pub fn reply_script(id: u64, result: &Value) -> String {
    let encoded = serde_json::to_string(result).unwrap_or_else(|_| "null".into());
    format!("window.__tdReply && window.__tdReply({id}, {encoded});")
}

pub fn event_script(event: &str, data: &Value) -> String {
    let event_json = serde_json::to_string(event).unwrap_or_else(|_| "\"\"".into());
    let data_json = serde_json::to_string(data).unwrap_or_else(|_| "{}".into());
    format!("window.__tdEvent && window.__tdEvent({event_json}, {data_json});")
}

/// Serves embedded assets for `tdsetup://localhost/<path>`.
pub fn handle_protocol_request(request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let path = request.uri().path();
    if let Some((bytes, mime)) = assets::resolve_asset(path) {
        Response::builder()
            .status(StatusCode::OK)
            .header(CONTENT_TYPE, mime)
            .header(CACHE_CONTROL, "no-store")
            .body(Cow::Borrowed(bytes))
            .unwrap_or_else(|_| Response::new(Cow::Borrowed(b"")))
    } else {
        Response::builder()
            .status(StatusCode::NOT_FOUND)
            .header(CONTENT_TYPE, "text/plain; charset=utf-8")
            .body(Cow::Borrowed(b"Not Found" as &[u8]))
            .unwrap_or_else(|_| Response::new(Cow::Borrowed(b"")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ipc_message_and_formats_js_bridge_calls() {
        let msg: IpcMessage = serde_json::from_str(r#"{"id":7,"cmd":"get_state"}"#).expect("parse");
        assert_eq!(msg.id, 7);
        assert_eq!(msg.cmd, "get_state");
        assert_eq!(msg.payload, Value::Null);

        let reply = reply_script(7, &ok_reply(json!({ "ok": true })));
        assert!(reply.starts_with("window.__tdReply && window.__tdReply(7, "));
        assert!(reply.contains("\"ok\":true"));

        let evt = event_script("progress", &json!({ "pct": 42, "percent": 42 }));
        assert!(evt.starts_with("window.__tdEvent && window.__tdEvent(\"progress\", "));
        assert!(evt.contains("\"pct\":42"));
    }

    #[test]
    fn serves_embedded_ui_and_fonts_and_404s_unknown_paths() {
        let req = Request::builder()
            .uri("tdsetup://localhost/index.html")
            .body(Vec::new())
            .expect("req");
        let resp = handle_protocol_request(req);
        assert_eq!(resp.status(), StatusCode::OK);
        assert_eq!(
            resp.headers()
                .get(CONTENT_TYPE)
                .and_then(|v| v.to_str().ok()),
            Some("text/html; charset=utf-8")
        );

        let req_font = Request::builder()
            .uri("tdsetup://localhost/fonts/barlow-400-latin.woff2")
            .body(Vec::new())
            .expect("req");
        let resp_font = handle_protocol_request(req_font);
        assert_eq!(resp_font.status(), StatusCode::OK);
        assert_eq!(
            resp_font
                .headers()
                .get(CONTENT_TYPE)
                .and_then(|v| v.to_str().ok()),
            Some("font/woff2")
        );

        let req_missing = Request::builder()
            .uri("tdsetup://localhost/does-not-exist")
            .body(Vec::new())
            .expect("req");
        let resp_missing = handle_protocol_request(req_missing);
        assert_eq!(resp_missing.status(), StatusCode::NOT_FOUND);
    }
}
