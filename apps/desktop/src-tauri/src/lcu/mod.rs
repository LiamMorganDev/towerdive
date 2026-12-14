//! League Client (LCU) connection: discovery → TLS (pinned Riot root) → WAMP websocket + HTTPS.
//! States: `notRunning` → `connecting` → `connected`, or `error` when a found client won't talk to us; re-entered
//! whenever the client closes or restarts. UI contract (commands + events): docs/ARCHITECTURE.md "Desktop LCU".

pub mod automate;
pub mod discovery;
pub mod events;
pub mod http;
pub mod import;
pub mod tls;

use std::net::Ipv4Addr;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use futures_util::{SinkExt, StreamExt};
use rustls::pki_types::ServerName;
use serde::Serialize;
use serde_json::Value;
use tokio::net::TcpStream;
use tokio::sync::Notify;
use tokio_rustls::TlsConnector;
use tokio_tungstenite::tungstenite::{Message, client::IntoClientRequest, http::HeaderValue};

use discovery::{Credentials, Source};
use events::{Account, ChampSelect, EndOfGame, LcuEvent, RankedEntry};
use http::{LcuError, LcuHttp};

/// Full [`LcuStatus`] on every change. The only event the UI needs.
pub const EVENT_STATUS: &str = "lcu://status";
/// Detailed champ select ([`ChampSelect`]: own cell + every slot's champion/position, no identities) or null.
pub const EVENT_CHAMP_SELECT: &str = "lcu://champ-select";
/// The local player's [`EndOfGame`] stats, once per game; sent again with `lpDelta` once the new LP lands.
pub const EVENT_END_OF_GAME: &str = "lcu://end-of-game";

const POLL: Duration = Duration::from_secs(2);
/// The WMI process query runs every Nth poll (it costs more than a file read).
const PROCESS_EVERY: u32 = 5;
/// A found client that keeps failing this long flips `connecting` to `error` (or `notRunning` when nothing
/// listens on its port: a lockfile left by a crash). Retries go on every [`POLL`].
const GRACE: Duration = Duration::from_secs(15);
const LOCKFILE_CHECK: Duration = Duration::from_secs(5);
/// The new LP can land a few seconds after the stats block: re-read the standing this often, this many times.
const LP_RETRY_EVERY: Duration = Duration::from_secs(3);
const LP_RETRIES: u32 = 6;

fn lp(before: Option<&RankedEntry>, after: Option<&RankedEntry>) -> Option<i64> {
    events::lp_delta(before?, after?)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConnState {
    /// No client found (no lockfile, no `LeagueClientUx.exe`).
    NotRunning,
    /// Client found; websocket handshake / initial fetch in progress.
    Connecting,
    Connected,
    /// Client found but TLS / auth / HTTP keeps failing.
    Error,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuStatus {
    pub state: ConnState,
    pub account: Option<Account>,
    /// Raw gameflow phase (`None`, `Lobby`, `Matchmaking`, `ReadyCheck`, `ChampSelect`, `InProgress`, …).
    pub phase: Option<String>,
    /// Only while `phase` is `ChampSelect`.
    pub champ_select: Option<StatusChampSelect>,
}

/// The local player's own cell only.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusChampSelect {
    /// Locked champion, else the hovered one; 0 = none.
    pub champion_id: i64,
    /// Raw LCU position (`top` `jungle` `middle` `bottom` `utility`) or null.
    pub assigned_position: Option<String>,
    pub locked: bool,
    /// 0 = none.
    pub spell1_id: i64,
    pub spell2_id: i64,
    /// 0 = none.
    pub selected_skin_id: i64,
}

type Ws = tokio_tungstenite::WebSocketStream<tokio_rustls::client::TlsStream<TcpStream>>;

/// Event sink: `(event name, JSON payload)`. The app emits Tauri events; the probe example prints.
pub type Emit = Arc<dyn Fn(&'static str, Value) + Send + Sync>;

#[derive(Clone)]
pub struct Lcu {
    inner: Arc<Mutex<Inner>>,
    emit: Emit,
    reconnect: Arc<Notify>,
}

struct Inner {
    state: ConnState,
    phase: Option<String>,
    champ_select: Option<ChampSelect>,
    account: Option<Account>,
    http: Option<LcuHttp>,
    /// Last skin picked in champ select (kept after champ select ends, for the end-game card).
    skin_id: Option<i64>,
    /// `/lol-ranked/v1/current-ranked-stats` when the game loaded in (LP change = after − this).
    ranked_before: Option<Value>,
    /// Game id of the last end-of-game emit (the block arrives by event and by GET).
    eog_game_id: Option<i64>,
    /// Last emitted status (emit only on change).
    status: LcuStatus,
}

impl Inner {
    fn view(&self) -> LcuStatus {
        LcuStatus {
            state: self.state,
            account: self.account.clone(),
            phase: self.phase.clone(),
            champ_select: self
                .champ_select
                .as_ref()
                .filter(|_| self.phase.as_deref() == Some("ChampSelect"))
                .map(|cs| StatusChampSelect {
                    champion_id: cs.champion_id.or(cs.pick_intent_champion_id).unwrap_or(0),
                    assigned_position: cs.assigned_position.clone(),
                    locked: cs.locked,
                    spell1_id: cs.spell1_id.unwrap_or(0),
                    spell2_id: cs.spell2_id.unwrap_or(0),
                    selected_skin_id: cs.selected_skin_id.unwrap_or(0),
                }),
        }
    }
}

enum Ended {
    Closed,
    Reconnect,
}

enum Failure {
    /// Nothing listening on the port.
    Refused,
    /// TLS, auth, websocket handshake.
    Other,
}

impl Lcu {
    pub fn new(emit: Emit) -> Self {
        let status = LcuStatus {
            state: ConnState::NotRunning,
            account: None,
            phase: None,
            champ_select: None,
        };
        let inner = Inner {
            state: ConnState::NotRunning,
            phase: None,
            champ_select: None,
            account: None,
            http: None,
            skin_id: None,
            ranked_before: None,
            eog_game_id: None,
            status,
        };
        Self {
            inner: Arc::new(Mutex::new(inner)),
            emit,
            reconnect: Arc::new(Notify::new()),
        }
    }

    pub fn status(&self) -> LcuStatus {
        self.lock().status.clone()
    }

    pub fn champ_select(&self) -> Option<ChampSelect> {
        self.lock().champ_select.clone()
    }

    /// Current gameflow phase (the automation commands' guard).
    pub fn phase(&self) -> Option<String> {
        self.lock().phase.clone()
    }

    /// Drops the current connection (if any) and rediscovers now.
    pub fn reconnect(&self) {
        self.reconnect.notify_one();
    }

    /// Allowlisted request against the connected client (`lcu_request`).
    pub async fn request(
        &self,
        method: &str,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, LcuError> {
        let http = self.lock().http.clone().ok_or(LcuError::NotConnected)?;
        http.request(method, path, body).await
    }

    /// The connected client's HTTPS link, for the import commands.
    pub fn http(&self) -> Result<LcuHttp, LcuError> {
        self.lock().http.clone().ok_or(LcuError::NotConnected)
    }

    /// The logged-in summoner's id (item sets are stored per summoner).
    pub fn summoner_id(&self) -> Option<i64> {
        self.lock().account.as_ref().map(|a| a.summoner_id)
    }

    /// Starts the background connection loop (runs for the app's lifetime).
    pub fn spawn(&self) {
        tauri::async_runtime::spawn(self.clone().run());
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    async fn run(self) {
        let mut tick = 0u32;
        let mut failing: Option<(Credentials, Instant, Failure)> = None;
        loop {
            let with_process = tick.is_multiple_of(PROCESS_EVERY);
            tick = tick.wrapping_add(1);
            let creds = tokio::task::spawn_blocking(move || {
                discovery::find_lockfile().or_else(|| {
                    if with_process {
                        discovery::find_process()
                    } else {
                        None
                    }
                })
            })
            .await
            .ok()
            .flatten();

            let Some(creds) = creds else {
                failing = None;
                self.set_state(ConnState::NotRunning);
                if self.wait(POLL).await {
                    tick = 0;
                }
                continue;
            };

            self.set_state(match &failing {
                Some((c, since, why)) if *c == creds && since.elapsed() > GRACE => match why {
                    Failure::Refused => ConnState::NotRunning,
                    Failure::Other => ConnState::Error,
                },
                _ => ConnState::Connecting,
            });

            let ended = self.session(&creds).await;
            self.clear_connection();
            match ended {
                Ok(Ended::Reconnect) => {
                    failing = None;
                    tick = 0;
                    continue;
                }
                Ok(Ended::Closed) => failing = None,
                Err(why) => {
                    if !failing.as_ref().is_some_and(|(c, _, _)| *c == creds) {
                        failing = Some((creds, Instant::now(), why));
                    } else if let Some(f) = failing.as_mut() {
                        f.2 = why;
                    }
                }
            }
            if self.wait(POLL).await {
                failing = None;
                tick = 0;
            }
        }
    }

    /// Sleeps `d`; true if a reconnect was asked for meanwhile.
    async fn wait(&self, d: Duration) -> bool {
        tokio::select! {
            _ = tokio::time::sleep(d) => false,
            _ = self.reconnect.notified() => true,
        }
    }

    /// One client session. `Err` only if we never got connected.
    async fn session(&self, creds: &Credentials) -> Result<Ended, Failure> {
        let tcp = TcpStream::connect((Ipv4Addr::LOCALHOST, creds.port))
            .await
            .map_err(|_| Failure::Refused)?;
        let mut ws = self
            .handshake(creds, tcp)
            .await
            .map_err(|_| Failure::Other)?;

        let http = LcuHttp::new(creds);
        self.lock().http = Some(http.clone());

        // Initial state (events only fire on change). 404 = not in that state (e.g. no champ select).
        for uri in [
            events::URI_PHASE,
            events::URI_CHAMP_SELECT,
            events::URI_SUMMONER,
        ] {
            let (kind, data) = match http.send("GET", uri, None).await {
                Ok(data) => ("Update", data),
                Err(LcuError::Http { status: 404, .. }) => ("Delete", Value::Null),
                Err(LcuError::Http {
                    status: 401 | 403, ..
                }) => return Err(Failure::Other),
                Err(_) => continue,
            };
            if let Some(ev) = events::map_event(uri, kind, &data) {
                self.apply(ev, &http).await;
            }
        }
        self.set_state(ConnState::Connected);

        let mut check = tokio::time::interval(LOCKFILE_CHECK);
        check.tick().await;
        loop {
            tokio::select! {
                msg = ws.next() => match msg {
                    Some(Ok(Message::Text(text))) => {
                        if let Some((uri, kind, data)) = events::parse_wamp(text.as_str())
                            && let Some(ev) = events::map_event(&uri, &kind, &data)
                        {
                            self.apply(ev, &http).await;
                        }
                    }
                    Some(Ok(Message::Close(_)) | Err(_)) | None => return Ok(Ended::Closed),
                    Some(Ok(_)) => {}
                },
                _ = self.reconnect.notified() => return Ok(Ended::Reconnect),
                _ = check.tick() => {
                    // Client restarted (new port/token) or closed without closing the socket.
                    if creds.source == Source::Lockfile {
                        let now = tokio::task::spawn_blocking(discovery::find_lockfile).await.ok().flatten();
                        if now.as_ref() != Some(creds) {
                            return Ok(Ended::Closed);
                        }
                    }
                }
            }
        }
    }

    async fn handshake(
        &self,
        creds: &Credentials,
        tcp: TcpStream,
    ) -> Result<Ws, Box<dyn std::error::Error + Send + Sync>> {
        let tls = TlsConnector::from(tls::client_config())
            .connect(ServerName::IpAddress(Ipv4Addr::LOCALHOST.into()), tcp)
            .await?;
        let mut req = format!("wss://127.0.0.1:{}/", creds.port).into_client_request()?;
        req.headers_mut().insert(
            "Authorization",
            HeaderValue::from_str(&http::basic_auth(&creds.token))?,
        );
        let (mut ws, _) = tokio_tungstenite::client_async(req, tls).await?;
        for msg in events::subscribe_messages() {
            ws.send(Message::text(msg)).await?;
        }
        Ok(ws)
    }

    async fn apply(&self, ev: LcuEvent, http: &LcuHttp) {
        match ev {
            LcuEvent::Phase(phase) => {
                let was = self.lock().phase.clone();
                if was.as_deref() != Some(phase.as_str()) {
                    match phase.as_str() {
                        // Before-game standing for the LP change.
                        "InProgress" => {
                            let before = http.send("GET", events::URI_RANKED, None).await.ok();
                            self.lock().ranked_before = before;
                        }
                        // The stats block event can land before we subscribed (app opened on the post-game screen).
                        "PreEndOfGame" | "EndOfGame" => {
                            if let Ok(block) = http.send("GET", events::URI_EOG, None).await {
                                self.end_of_game(&block, http).await;
                            }
                        }
                        _ => {}
                    }
                }
                self.change(|i| i.phase = Some(phase))
            }
            LcuEvent::ChampSelect(cs) => self.change(|i| {
                if let Some(skin) = cs.as_ref().and_then(|c| c.selected_skin_id) {
                    i.skin_id = Some(skin);
                }
                i.champ_select = cs
            }),
            LcuEvent::EndOfGame(block) => self.end_of_game(&block, http).await,
            LcuEvent::Account(mut account) => {
                if let Some(a) = account.as_mut()
                    && let Ok(locale) = http.send("GET", events::URI_REGION, None).await
                {
                    a.platform = locale["region"]
                        .as_str()
                        .and_then(events::platform_from_region)
                        .map(str::to_owned);
                }
                self.change(|i| i.account = account);
            }
        }
    }

    /// Emits the local player's end-of-game stats once per game, then again with the LP change when the client
    /// has counted the game (it can lag the stats block by a few seconds).
    async fn end_of_game(&self, block: &Value, http: &LcuHttp) {
        let Some(mut eog) = events::end_of_game(block) else {
            return;
        };
        let before = {
            let mut i = self.lock();
            if i.eog_game_id == Some(eog.game_id) {
                return;
            }
            i.eog_game_id = Some(eog.game_id);
            // Skin id = champion key * 1000 + skin num; a skin of another champion is a stale pick.
            eog.skin_num = i
                .skin_id
                .filter(|s| s / 1000 == eog.champion_id)
                .map_or(0, |s| s % 1000);
            i.ranked_before.take()
        };
        eog.ended_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as i64);
        let ranked = events::ranked_queue(eog.queue_id);
        let queue = ranked.unwrap_or("RANKED_SOLO_5x5");
        let after = http.send("GET", events::URI_RANKED, None).await.ok();
        eog.rank = after.as_ref().and_then(|a| events::ranked_entry(a, queue));
        let before = before
            .as_ref()
            .and_then(|b| events::ranked_entry(b, queue))
            .filter(|_| ranked.is_some());
        eog.lp_delta = lp(before.as_ref(), eog.rank.as_ref());
        self.emit_eog(&eog);
        let (Some(before), None) = (before, eog.lp_delta) else {
            return;
        };
        let (me, http) = (self.clone(), http.clone());
        tauri::async_runtime::spawn(async move {
            for _ in 0..LP_RETRIES {
                tokio::time::sleep(LP_RETRY_EVERY).await;
                let Ok(now) = http.send("GET", events::URI_RANKED, None).await else {
                    continue;
                };
                let rank = events::ranked_entry(&now, queue);
                if let Some(delta) = lp(Some(&before), rank.as_ref()) {
                    eog.rank = rank;
                    eog.lp_delta = Some(delta);
                    me.emit_eog(&eog);
                    return;
                }
            }
        });
    }

    fn emit_eog(&self, eog: &EndOfGame) {
        (self.emit)(
            EVENT_END_OF_GAME,
            serde_json::to_value(eog).unwrap_or(Value::Null),
        );
    }

    /// After a session ends. A lost connection reads `connecting` (not `connected` with no data) until the next
    /// discovery settles it; failing states (`error`, `notRunning`) are kept so they don't flap.
    fn clear_connection(&self) {
        self.change(|i| {
            if i.state == ConnState::Connected {
                i.state = ConnState::Connecting;
            }
            i.http = None;
            i.phase = None;
            i.champ_select = None;
            i.account = None;
        });
    }

    fn set_state(&self, state: ConnState) {
        self.change(|i| i.state = state);
    }

    /// Applies `f`, then emits what changed: the full status, and the detailed champ select.
    fn change(&self, f: impl FnOnce(&mut Inner)) {
        let (status, champ_select) = {
            let mut inner = self.lock();
            let before = inner.champ_select.clone();
            f(&mut inner);
            let view = inner.view();
            let status = (view != inner.status).then(|| {
                inner.status = view.clone();
                view
            });
            let cs = (inner.champ_select != before).then(|| inner.champ_select.clone());
            (status, cs)
        };
        if let Some(cs) = champ_select {
            (self.emit)(
                EVENT_CHAMP_SELECT,
                serde_json::to_value(cs).unwrap_or(Value::Null),
            );
        }
        if let Some(status) = status {
            (self.emit)(
                EVENT_STATUS,
                serde_json::to_value(status).unwrap_or(Value::Null),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    type Log = Arc<Mutex<Vec<(&'static str, Value)>>>;

    fn recorder() -> (Lcu, Log) {
        let log = Arc::new(Mutex::new(Vec::new()));
        let sink = log.clone();
        (
            Lcu::new(Arc::new(move |e, p| sink.lock().unwrap().push((e, p)))),
            log,
        )
    }

    fn cs(locked: bool) -> ChampSelect {
        events::champ_select(&json!({
            "localPlayerCellId": 0,
            "actions": [[{ "actorCellId": 0, "type": "pick", "championId": 103, "completed": locked }]],
            "myTeam": [{ "cellId": 0, "championId": 0, "assignedPosition": "middle", "spell1Id": 4, "spell2Id": 14 }],
            "theirTeam": []
        }))
        .unwrap()
    }

    #[test]
    fn status_serialises_to_the_ui_contract() {
        let (lcu, _) = recorder();
        assert_eq!(
            serde_json::to_value(lcu.status()).unwrap(),
            json!({ "state": "notRunning", "account": null, "phase": null, "champSelect": null })
        );
        lcu.change(|i| {
            i.state = ConnState::Connected;
            i.phase = Some("ChampSelect".into());
            i.champ_select = Some(cs(true));
        });
        assert_eq!(
            serde_json::to_value(lcu.status()).unwrap()["champSelect"],
            json!({ "championId": 103, "assignedPosition": "middle", "locked": true, "spell1Id": 4, "spell2Id": 14, "selectedSkinId": 0 })
        );
    }

    #[test]
    fn emits_status_only_on_change() {
        let (lcu, log) = recorder();
        lcu.set_state(ConnState::NotRunning);
        assert!(log.lock().unwrap().is_empty());
        lcu.set_state(ConnState::Connecting);
        lcu.set_state(ConnState::Connecting);
        let log = log.lock().unwrap();
        assert_eq!(log.len(), 1);
        assert_eq!(log[0].0, EVENT_STATUS);
        assert_eq!(log[0].1["state"], "connecting");
    }

    #[test]
    fn champ_select_shown_only_in_champ_select_phase() {
        let (lcu, log) = recorder();
        lcu.change(|i| i.champ_select = Some(cs(false)));
        // Detailed event fires; status unchanged (phase isn't ChampSelect).
        assert_eq!(
            log.lock()
                .unwrap()
                .iter()
                .map(|(e, _)| *e)
                .collect::<Vec<_>>(),
            vec![EVENT_CHAMP_SELECT]
        );
        assert_eq!(lcu.status().champ_select, None);
        lcu.change(|i| i.phase = Some("ChampSelect".into()));
        let shown = lcu.status().champ_select.unwrap();
        assert_eq!((shown.champion_id, shown.locked), (103, false));
    }

    #[test]
    fn clear_connection_keeps_failing_state() {
        let (lcu, _) = recorder();
        lcu.set_state(ConnState::Error);
        lcu.clear_connection();
        assert_eq!(lcu.status().state, ConnState::Error);
    }

    #[test]
    fn clear_connection_drops_session_state() {
        let (lcu, _) = recorder();
        lcu.change(|i| {
            i.state = ConnState::Connected;
            i.phase = Some("ChampSelect".into());
            i.champ_select = Some(cs(true));
        });
        lcu.clear_connection();
        let s = lcu.status();
        assert_eq!(s.state, ConnState::Connecting);
        assert_eq!((s.phase, s.champ_select, s.account), (None, None, None));
        assert!(lcu.champ_select().is_none());
    }
}
