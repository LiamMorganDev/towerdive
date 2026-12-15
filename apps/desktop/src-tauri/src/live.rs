//! In-game skill overlay (SPEC §5): the game's own Live Client Data API on `https://127.0.0.1:2999` (cert chains
//! to the same Riot root as the LCU, so `lcu::tls` verifies it; nothing is bypassed), plus the click-through
//! `overlay` window. Rust polls (a hidden main webview's timers get throttled to about once a minute); the main
//! window decides what to show (`src/overlay.tsx`) and calls `skill_overlay`.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, State};

use crate::lcu::tls;

const BASE: &str = "https://127.0.0.1:2999/liveclientdata";

/// What the main window gets (`live://active-player`, on change); `null` = no game answering / spectating.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LivePlayer {
    pub level: u32,
    pub abilities: Levels,
    /// Data Dragon id (`Ahri`, `MonkeyKing`), from `playerlist`; `None` until found.
    pub champion: Option<String>,
}

/// Current ability levels, keyed `Q` `W` `E` `R`.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "UPPERCASE")]
pub struct Levels {
    pub q: u32,
    pub w: u32,
    pub e: u32,
    pub r: u32,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
struct Abilities {
    #[serde(default)]
    q: Ability,
    #[serde(default)]
    w: Ability,
    #[serde(default)]
    e: Ability,
    #[serde(default)]
    r: Ability,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Ability {
    #[serde(default)]
    ability_level: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActivePlayer {
    level: u32,
    abilities: Abilities,
    #[serde(default)]
    riot_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListedPlayer {
    #[serde(default)]
    riot_id: String,
    #[serde(default)]
    raw_champion_name: String,
}

/// `activeplayer` body → (level, abilities, riotId). `None` while spectating (no active player) or on odd shapes.
fn parse_active(body: &Value) -> Option<(u32, Levels, String)> {
    let p = ActivePlayer::deserialize(body).ok()?;
    let a = p.abilities;
    let levels = Levels {
        q: a.q.ability_level,
        w: a.w.ability_level,
        e: a.e.ability_level,
        r: a.r.ability_level,
    };
    Some((p.level, levels, p.riot_id))
}

impl Levels {
    fn total(&self) -> u32 {
        self.q + self.w + self.e + self.r
    }
}

/// Points spent never go down in a game, but some kits briefly report lower levels (Hwei's spell-set menu swaps
/// Q/W/E for sub-spells): a reading with a smaller total keeps the last good one, so no phantom unspent point.
fn steady(held: &mut Option<Levels>, now: Levels) -> Levels {
    match held {
        Some(h) if now.total() < h.total() => h.clone(),
        _ => {
            *held = Some(now.clone());
            now
        }
    }
}

/// `playerlist` body → the active player's champion id (`game_character_displayname_MonkeyKing` → `MonkeyKing`).
fn champion_of(list: &Value, riot_id: &str) -> Option<String> {
    let players = Vec::<ListedPlayer>::deserialize(list).ok()?;
    let p = players.into_iter().find(|p| p.riot_id == riot_id)?;
    let id = p.raw_champion_name.rsplit('_').next()?;
    (!id.is_empty()).then(|| id.to_owned())
}

fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .tls_backend_preconfigured((*tls::client_config()).clone())
        .https_only(true)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(2))
        .build()
        .expect("live client http client builds")
}

async fn get(client: &reqwest::Client, path: &str) -> Option<Value> {
    let res = client.get(format!("{BASE}/{path}")).send().await.ok()?;
    if !res.status().is_success() {
        return None;
    }
    res.json().await.ok()
}

/// The poller (one at a time) and the overlay's show/hide generation.
#[derive(Default)]
pub struct Live {
    poll: Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
    shown: AtomicU64,
}

/// Start (`on`) or stop polling `activeplayer` every second. The main window turns it on only while the phase
/// is `InProgress` and the setting is on. Refused connections (loading screen) just emit `null` and retry.
#[tauri::command]
pub fn live_poll<R: Runtime>(app: AppHandle<R>, live: State<'_, Live>, on: bool) {
    let mut poll = live.poll.lock().expect("live poll lock");
    if let Some(h) = poll.take() {
        h.abort();
    }
    if !on {
        return;
    }
    *poll = Some(tauri::async_runtime::spawn(async move {
        let client = client();
        let mut champion: Option<String> = None;
        let mut held: Option<Levels> = None;
        // A Riot ID the list never matches would otherwise fetch it every tick: retry every 10 s.
        let mut misses = 0u32;
        // Emitted only when it changes (the main window re-renders on each event).
        let mut last: Option<Option<LivePlayer>> = None;
        let mut tick = tokio::time::interval(Duration::from_secs(1));
        loop {
            tick.tick().await;
            let active = get(&client, "activeplayer")
                .await
                .and_then(|b| parse_active(&b));
            let payload = match active {
                Some((level, abilities, riot_id)) => {
                    if champion.is_none() && misses.is_multiple_of(10) {
                        champion = get(&client, "playerlist")
                            .await
                            .and_then(|l| champion_of(&l, &riot_id));
                    }
                    if champion.is_none() {
                        misses += 1;
                    }
                    Some(LivePlayer {
                        level,
                        abilities: steady(&mut held, abilities),
                        champion: champion.clone(),
                    })
                }
                None => None,
            };
            if last.as_ref() != Some(&payload) {
                let _ = app.emit_to("main", "live://active-player", &payload);
                last = Some(payload);
            }
        }
    }));
}

/// Show the badge (`Some`) or slide it away and hide the window (`None`). The window covers the primary monitor
/// but is shown only while a badge is up, so no invisible full-screen window sits over the game.
/// shortcut: primary monitor only; League on a second monitor needs `monitor_from_point` on the game window.
#[tauri::command]
pub fn skill_overlay<R: Runtime>(app: AppHandle<R>, live: State<'_, Live>, badge: Option<Value>) {
    let Some(w) = app.get_webview_window("overlay") else {
        return;
    };
    let shown = live.shown.fetch_add(1, Ordering::SeqCst) + 1;
    let up = badge.is_some();
    let _ = w.emit_to("overlay", "skill_overlay", badge);
    if up {
        if let Ok(Some(m)) = w.primary_monitor() {
            let (p, s) = (m.position(), m.size());
            let _ = w.set_position(PhysicalPosition::new(p.x, p.y));
            let _ = w.set_size(PhysicalSize::new(s.width, s.height));
        }
        let _ = w.show();
        return;
    }
    // Hide after the 160ms exit, unless a newer badge came in meanwhile.
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(200)).await;
        let live = handle.state::<Live>();
        if live.shown.load(Ordering::SeqCst) == shown
            && let Some(w) = handle.get_webview_window("overlay")
        {
            let _ = w.hide();
        }
    });
}

/// Click-through for good: the overlay never takes the mouse.
pub fn setup<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window("overlay") {
        w.set_ignore_cursor_events(true)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Trimmed from Riot's Live Client Data sample (`/liveclientdata/activeplayer`).
    fn active_fixture() -> Value {
        json!({
            "abilities": {
                "E": { "abilityLevel": 1, "displayName": "Charm", "id": "AhriE" },
                "Passive": { "displayName": "Essence Theft", "id": "AhriPassive" },
                "Q": { "abilityLevel": 3, "displayName": "Orb of Deception", "id": "AhriQ" },
                "R": { "abilityLevel": 0, "displayName": "Spirit Rush", "id": "AhriR" },
                "W": { "abilityLevel": 1, "displayName": "Fox-Fire", "id": "AhriW" }
            },
            "championStats": { "abilityPower": 0.0 },
            "currentGold": 500.0,
            "level": 6,
            "riotId": "Velvetfang#EUW",
            "summonerName": "Velvetfang#EUW",
            "teamRelativeColors": true
        })
    }

    fn lv(q: u32, w: u32, e: u32, r: u32) -> Levels {
        Levels { q, w, e, r }
    }

    #[test]
    fn steady_ignores_a_dropping_total() {
        let mut held = None;
        assert_eq!(steady(&mut held, lv(2, 1, 1, 0)), lv(2, 1, 1, 0));
        // Hwei opens a spell set: the sub-spells report 0.
        assert_eq!(steady(&mut held, lv(0, 0, 0, 0)), lv(2, 1, 1, 0));
        assert_eq!(steady(&mut held, lv(2, 1, 2, 0)), lv(2, 1, 2, 0));
    }

    #[test]
    fn parses_active_player() {
        let (level, a, riot) = parse_active(&active_fixture()).expect("parses");
        assert_eq!(level, 6);
        assert_eq!((a.q, a.w, a.e, a.r), (3, 1, 1, 0));
        assert_eq!(riot, "Velvetfang#EUW");
    }

    #[test]
    fn spectating_has_no_active_player() {
        // Spectator mode answers with an error object instead of a player.
        let body =
            json!({ "errorCode": "RESOURCE_NOT_FOUND", "httpStatus": 404, "message": "..." });
        assert!(parse_active(&body).is_none());
    }

    #[test]
    fn finds_own_champion_in_player_list() {
        let list = json!([
            { "championName": "Ahri", "rawChampionName": "game_character_displayname_Ahri", "riotId": "Someone#1" },
            { "championName": "Wukong", "rawChampionName": "game_character_displayname_MonkeyKing", "riotId": "Velvetfang#EUW" }
        ]);
        assert_eq!(
            champion_of(&list, "Velvetfang#EUW").as_deref(),
            Some("MonkeyKing")
        );
        assert_eq!(champion_of(&list, "Nobody#0"), None);
    }

    #[test]
    fn serialises_for_the_main_window() {
        let (level, abilities, _) = parse_active(&active_fixture()).unwrap();
        let v = serde_json::to_value(LivePlayer {
            level,
            abilities,
            champion: Some("Ahri".into()),
        })
        .unwrap();
        assert_eq!(
            v,
            json!({ "level": 6, "abilities": { "Q": 3, "W": 1, "E": 1, "R": 0 }, "champion": "Ahri" })
        );
    }
}
