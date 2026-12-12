//! HTTPS client for `https://127.0.0.1:<port>` (basic auth `riot:<token>`) and the endpoint allowlist that
//! `lcu_request` enforces. Every endpoint here must also be listed in the Riot key application (SPEC §5).

use base64::Engine;
use serde::Serialize;
use serde_json::Value;

use super::discovery::Credentials;
use super::tls;

/// `(method, path pattern)`. `{id}` matches one all-digit segment. No query strings.
pub const ALLOWLIST: &[(&str, &str)] = &[
    ("GET", "/lol-gameflow/v1/gameflow-phase"),
    ("GET", "/lol-champ-select/v1/session"),
    ("GET", "/lol-summoner/v1/current-summoner"),
    ("GET", "/riotclient/region-locale"),
    ("GET", "/lol-perks/v1/pages"),
    ("GET", "/lol-perks/v1/currentpage"),
    ("GET", "/lol-perks/v1/inventory"),
    ("GET", "/lol-item-sets/v1/item-sets/{id}/sets"),
    // End-game summary (events.rs): your own post-game stats + ranked standing for the LP change.
    ("GET", "/lol-end-of-game/v1/eog-stats-block"),
    ("GET", "/lol-ranked/v1/current-ranked-stats"),
    // Build import (lcu/import.rs)
    ("POST", "/lol-perks/v1/pages"),
    ("DELETE", "/lol-perks/v1/pages/{id}"),
    ("PUT", "/lol-perks/v1/currentpage"),
    ("PUT", "/lol-item-sets/v1/item-sets/{id}/sets"),
    ("PATCH", "/lol-champ-select/v1/session/my-selection"),
];

pub fn is_allowed(method: &str, path: &str) -> bool {
    ALLOWLIST
        .iter()
        .any(|(m, pattern)| m.eq_ignore_ascii_case(method) && path_matches(pattern, path))
}

fn path_matches(pattern: &str, path: &str) -> bool {
    let mut p = pattern.split('/');
    let mut a = path.split('/');
    loop {
        match (p.next(), a.next()) {
            (None, None) => return true,
            (Some("{id}"), Some(seg))
                if !seg.is_empty() && seg.bytes().all(|b| b.is_ascii_digit()) => {}
            (Some(x), Some(y)) if x == y => {}
            _ => return false,
        }
    }
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LcuError {
    /// No client connected.
    NotConnected,
    /// Method + path isn't in the allowlist.
    NotAllowed { method: String, path: String },
    /// The client answered with a non-2xx status; `body` is its JSON error (or null).
    Http { status: u16, body: Value },
    /// Transport failure (client closed mid-request, bad JSON, …).
    Network { message: String },
    /// An import we won't send (bad payload, no editable rune page).
    Rejected { message: String },
}

impl std::fmt::Display for LcuError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", serde_json::to_string(self).unwrap_or_default())
    }
}

#[derive(Clone)]
pub struct LcuHttp {
    client: reqwest::Client,
    base: String,
    auth: String,
}

impl LcuHttp {
    pub fn new(creds: &Credentials) -> Self {
        let client = reqwest::Client::builder()
            .tls_backend_preconfigured((*tls::client_config()).clone())
            .https_only(true)
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .expect("LCU http client builds");
        Self {
            client,
            base: format!("https://127.0.0.1:{}", creds.port),
            auth: basic_auth(&creds.token),
        }
    }

    /// Allowlist-checked request, for the `lcu_request` command.
    pub async fn request(
        &self,
        method: &str,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, LcuError> {
        if !is_allowed(method, path) {
            return Err(LcuError::NotAllowed {
                method: method.to_owned(),
                path: path.to_owned(),
            });
        }
        self.send(method, path, body).await
    }

    /// Internal request (no allowlist): only called with fixed paths from this module's owner.
    pub(super) async fn send(
        &self,
        method: &str,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, LcuError> {
        let method =
            reqwest::Method::from_bytes(method.to_ascii_uppercase().as_bytes()).map_err(|e| {
                LcuError::Network {
                    message: e.to_string(),
                }
            })?;
        let mut req = self
            .client
            .request(method, format!("{}{}", self.base, path))
            .header("Authorization", &self.auth);
        if let Some(body) = body {
            req = req.json(&body);
        }
        let res = req.send().await.map_err(|e| LcuError::Network {
            message: e.to_string(),
        })?;
        let status = res.status();
        let bytes = res.bytes().await.map_err(|e| LcuError::Network {
            message: e.to_string(),
        })?;
        let json = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).unwrap_or(Value::Null)
        };
        if status.is_success() {
            Ok(json)
        } else {
            Err(LcuError::Http {
                status: status.as_u16(),
                body: json,
            })
        }
    }
}

pub fn basic_auth(token: &str) -> String {
    format!(
        "Basic {}",
        base64::engine::general_purpose::STANDARD.encode(format!("riot:{token}"))
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allowlist_matches_exact_paths() {
        assert!(is_allowed("GET", "/lol-gameflow/v1/gameflow-phase"));
        assert!(is_allowed("get", "/lol-champ-select/v1/session"));
        assert!(!is_allowed("POST", "/lol-gameflow/v1/gameflow-phase"));
        assert!(!is_allowed("GET", "/lol-gameflow/v1/gameflow-phase/"));
        assert!(!is_allowed("GET", "/lol-gameflow/v1/gameflow-phase?x=1"));
        assert!(!is_allowed("GET", "/lol-gameflow/v1"));
        assert!(!is_allowed("DELETE", "/lol-perks/v1/pages"));
        assert!(is_allowed("DELETE", "/lol-perks/v1/pages/42"));
        assert!(is_allowed(
            "PATCH",
            "/lol-champ-select/v1/session/my-selection"
        ));
        assert!(!is_allowed("PUT", "/lol-perks/v1/pages/42"));
        assert!(!is_allowed("GET", "/lol-login/v1/session"));
        assert!(is_allowed("GET", "/lol-end-of-game/v1/eog-stats-block"));
        assert!(is_allowed("GET", "/lol-ranked/v1/current-ranked-stats"));
        assert!(!is_allowed("POST", "/lol-end-of-game/v1/eog-stats-block"));
    }

    #[test]
    fn allowlist_id_segments_are_digits_only() {
        assert!(is_allowed(
            "GET",
            "/lol-item-sets/v1/item-sets/25549493/sets"
        ));
        assert!(!is_allowed("GET", "/lol-item-sets/v1/item-sets//sets"));
        assert!(!is_allowed("GET", "/lol-item-sets/v1/item-sets/../sets"));
        assert!(!is_allowed("GET", "/lol-item-sets/v1/item-sets/12a/sets"));
        assert!(!is_allowed("GET", "/lol-item-sets/v1/item-sets/1/2/sets"));
    }

    #[test]
    fn basic_auth_header() {
        assert_eq!(basic_auth("tok"), "Basic cmlvdDp0b2s=");
    }
}
