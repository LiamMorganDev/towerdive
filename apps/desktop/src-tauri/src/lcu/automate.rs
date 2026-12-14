//! LCU automations: ready check, requeue, champion hover. The UI decides when (toggles, countdowns, which
//! champion); these commands own the writes and refuse anything outside the player's own session (SPEC §5).
//! Never locks in: the hover body carries only `championId`.

use std::time::Duration;

use serde_json::{Value, json};

use super::events::URI_CHAMP_SELECT;
use super::http::{LcuError, LcuHttp};

const URI_LOBBY: &str = "/lol-lobby/v2/lobby";
const URI_READY_CHECK: &str = "/lol-matchmaking/v1/ready-check";
const URI_GAMEFLOW_SESSION: &str = "/lol-gameflow/v1/session";
/// After play-again the lobby comes back within a second or two; give up after this many polls.
const LOBBY_POLLS: u32 = 20;
const LOBBY_POLL_EVERY: Duration = Duration::from_millis(250);

fn rejected(message: &str) -> LcuError {
    LcuError::Rejected {
        message: message.into(),
    }
}

fn require_phase(phase: Option<&str>, want: &str) -> Result<(), LcuError> {
    if phase == Some(want) {
        Ok(())
    } else {
        Err(rejected(&format!("not in {want}")))
    }
}

/// Accept or decline the player's own ready check.
pub async fn ready_check(
    http: &LcuHttp,
    phase: Option<&str>,
    accept: bool,
) -> Result<(), LcuError> {
    require_phase(phase, "ReadyCheck")?;
    check_ready_check(&http.send("GET", URI_READY_CHECK, None).await?, accept)?;
    let path = if accept {
        "/lol-matchmaking/v1/ready-check/accept"
    } else {
        "/lol-matchmaking/v1/ready-check/decline"
    };
    http.command("POST", path, None).await?;
    Ok(())
}

/// The ready check is still open, and (to accept) the player hasn't answered it in the client meanwhile.
fn check_ready_check(rc: &Value, accept: bool) -> Result<(), LcuError> {
    if rc["state"] != "InProgress" || (accept && rc["playerResponse"] != "None") {
        return Err(rejected("already answered"));
    }
    Ok(())
}

/// The only body a hover sends: no `completed`, so it can never lock in or ban.
fn hover_body(champion_id: i64) -> Value {
    json!({ "championId": champion_id })
}

/// `action_id` must be the local player's own, not yet completed action in `session`.
/// `replace`: the player clicked Hover in towerdive, so their own current hover may change (auto-hover never sets it).
fn check_hover(
    session: &Value,
    action_id: i64,
    champion_id: i64,
    replace: bool,
) -> Result<(), LcuError> {
    if champion_id <= 0 {
        return Err(rejected("bad champion"));
    }
    let local = session["localPlayerCellId"].as_i64();
    let action = session["actions"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_array)
        .flatten()
        .find(|a| a["id"].as_i64() == Some(action_id))
        .ok_or_else(|| rejected("no such action"))?;
    if local.is_none() || action["actorCellId"].as_i64() != local {
        return Err(rejected("not your action"));
    }
    if action["type"] != "pick" && action["type"] != "ban" {
        return Err(rejected("not a pick or ban"));
    }
    if action["completed"] != false {
        return Err(rejected("action completed"));
    }
    // Auto-hover never overwrites a hover the player made since the UI saw the session.
    if !replace && action["championId"] != 0 {
        return Err(rejected("already hovered"));
    }
    Ok(())
}

/// Hover `champion_id` on the player's own pick / ban action (fresh session read, then PATCH).
pub async fn hover(
    http: &LcuHttp,
    phase: Option<&str>,
    action_id: i64,
    champion_id: i64,
    replace: bool,
) -> Result<(), LcuError> {
    require_phase(phase, "ChampSelect")?;
    let session = http.send("GET", URI_CHAMP_SELECT, None).await?;
    check_hover(&session, action_id, champion_id, replace)?;
    http.command(
        "PATCH",
        &format!("/lol-champ-select/v1/session/actions/{action_id}"),
        Some(hover_body(champion_id)),
    )
    .await?;
    Ok(())
}

/// Searching is only ours to start as party leader of a matchmade lobby (same lobby = same queue).
fn check_search(lobby: &Value) -> Result<(), LcuError> {
    if lobby.pointer("/localMember/isLeader") != Some(&Value::Bool(true)) {
        return Err(rejected("not party leader"));
    }
    if lobby.pointer("/gameConfig/isCustom") != Some(&Value::Bool(false)) {
        return Err(rejected("custom lobby"));
    }
    Ok(())
}

/// Whether requeue must send play-again first: yes from the post-game screens, no in the lobby, else refused.
fn needs_play_again(phase: Option<&str>) -> Result<bool, LcuError> {
    match phase {
        Some("PreEndOfGame" | "WaitingForStats" | "EndOfGame") => Ok(true),
        Some("Lobby") => Ok(false),
        _ => Err(rejected("not after a game")),
    }
}

/// The game just played (`/lol-gameflow/v1/session`) wasn't custom (practice tool is custom too).
fn check_matchmade(gameflow: &Value) -> Result<(), LcuError> {
    match gameflow.pointer("/gameData/isCustomGame") {
        Some(Value::Bool(false)) => Ok(()),
        Some(Value::Bool(true)) => Err(rejected("custom game")),
        _ => Err(rejected("unknown game")),
    }
}

/// Back to the lobby after a game (play-again), then start matchmaking in the same queue.
pub async fn requeue(http: &LcuHttp, phase: Option<&str>) -> Result<(), LcuError> {
    if needs_play_again(phase)? {
        check_matchmade(&http.send("GET", URI_GAMEFLOW_SESSION, None).await?)?;
        http.command("POST", "/lol-lobby/v2/play-again", None)
            .await?;
    }
    let mut lobby = None;
    for i in 0..LOBBY_POLLS {
        if i > 0 {
            tokio::time::sleep(LOBBY_POLL_EVERY).await;
        }
        match http.send("GET", URI_LOBBY, None).await {
            Ok(l) => {
                lobby = Some(l);
                break;
            }
            Err(LcuError::Http { status: 404, .. }) => {}
            Err(e) => return Err(e),
        }
    }
    check_search(&lobby.ok_or_else(|| rejected("no lobby"))?)?;
    http.command("POST", "/lol-lobby/v2/lobby/matchmaking/search", None)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn phase_guard() {
        assert!(require_phase(Some("ReadyCheck"), "ReadyCheck").is_ok());
        for p in [
            None,
            Some("Matchmaking"),
            Some("ChampSelect"),
            Some("readycheck"),
        ] {
            assert!(
                matches!(
                    require_phase(p, "ReadyCheck"),
                    Err(LcuError::Rejected { .. })
                ),
                "{p:?}"
            );
        }
    }

    #[test]
    fn ready_check_only_while_open_and_unanswered() {
        let rc = |state: &str, response: &str| json!({ "state": state, "playerResponse": response, "timer": 1.5 });
        assert!(check_ready_check(&rc("InProgress", "None"), true).is_ok());
        assert!(check_ready_check(&rc("InProgress", "None"), false).is_ok());
        assert!(check_ready_check(&rc("InProgress", "Declined"), true).is_err());
        assert!(check_ready_check(&rc("InProgress", "Accepted"), true).is_err());
        assert!(
            check_ready_check(&rc("InProgress", "Accepted"), false).is_ok(),
            "decline after accepting"
        );
        for state in [
            "Invalid",
            "EveryoneReady",
            "StrangerNotReady",
            "PartyNotReady",
            "Error",
        ] {
            assert!(
                check_ready_check(&rc(state, "None"), true).is_err(),
                "{state}"
            );
            assert!(
                check_ready_check(&rc(state, "None"), false).is_err(),
                "{state}"
            );
        }
        assert!(check_ready_check(&Value::Null, true).is_err());
    }

    #[test]
    fn hover_body_is_champion_only() {
        assert_eq!(hover_body(103), json!({ "championId": 103 }));
        assert_eq!(hover_body(103).as_object().unwrap().len(), 1);
    }

    fn session() -> Value {
        json!({
            "localPlayerCellId": 1,
            "actions": [
                [
                    { "id": 1, "actorCellId": 0, "type": "ban", "championId": 157, "completed": true, "isInProgress": false },
                    { "id": 2, "actorCellId": 1, "type": "ban", "championId": 0, "completed": false, "isInProgress": true },
                    { "id": 3, "actorCellId": 5, "type": "ban", "championId": 0, "completed": false, "isInProgress": true }
                ],
                [{ "id": 6, "actorCellId": 1, "type": "pick", "championId": 64, "completed": true, "isInProgress": false }],
                [{ "id": 7, "actorCellId": 1, "type": "pick", "championId": 0, "completed": false, "isInProgress": false }],
                [{ "id": 8, "actorCellId": 1, "type": "pick", "championId": 22, "completed": false, "isInProgress": true }]
            ]
        })
    }

    #[test]
    fn hover_only_own_open_actions() {
        let s = session();
        assert!(
            check_hover(&s, 2, 238, false).is_ok(),
            "own ban in progress"
        );
        assert!(
            check_hover(&s, 7, 103, false).is_ok(),
            "own pick, not yet its turn"
        );
        for (action, champ, why) in [
            (1, 238, "ally's action"),
            (3, 238, "enemy's action"),
            (6, 103, "own completed pick"),
            (8, 103, "own pick already hovered"),
            (99, 103, "unknown action"),
            (2, 0, "no champion"),
            (2, -5, "negative champion"),
        ] {
            assert!(
                matches!(
                    check_hover(&s, action, champ, false),
                    Err(LcuError::Rejected { .. })
                ),
                "{why}"
            );
        }
        assert!(
            check_hover(&json!({ "actions": s["actions"] }), 2, 238, false).is_err(),
            "no local cell"
        );
        let mut no_flag = s.clone();
        no_flag["actions"][0][1]
            .as_object_mut()
            .unwrap()
            .remove("completed");
        assert!(
            check_hover(&no_flag, 2, 238, false).is_err(),
            "completed unknown"
        );
        let mut reveal = s.clone();
        reveal["actions"][0][1]["type"] = json!("ten_bans_reveal");
        assert!(
            check_hover(&reveal, 2, 238, false).is_err(),
            "not a pick or ban"
        );
    }

    #[test]
    fn hover_click_replaces_own_hover_only() {
        let s = session();
        assert!(
            check_hover(&s, 8, 103, true).is_ok(),
            "own hovered pick, user click"
        );
        assert!(
            check_hover(&s, 6, 103, true).is_err(),
            "completed stays completed"
        );
        assert!(
            check_hover(&s, 3, 238, true).is_err(),
            "still never an enemy's action"
        );
    }

    #[test]
    fn requeue_phase_decision() {
        for p in ["PreEndOfGame", "WaitingForStats", "EndOfGame"] {
            assert_eq!(needs_play_again(Some(p)), Ok(true), "{p}");
        }
        assert_eq!(needs_play_again(Some("Lobby")), Ok(false));
        for p in [
            None,
            Some("None"),
            Some("Matchmaking"),
            Some("ReadyCheck"),
            Some("ChampSelect"),
            Some("InProgress"),
            Some("lobby"),
        ] {
            assert!(
                matches!(needs_play_again(p), Err(LcuError::Rejected { .. })),
                "{p:?}"
            );
        }
    }

    #[test]
    fn requeue_skips_custom_games() {
        let game = |custom: bool| json!({ "phase": "EndOfGame", "gameData": { "isCustomGame": custom, "queue": { "id": 420 } } });
        assert!(check_matchmade(&game(false)).is_ok());
        assert!(check_matchmade(&game(true)).is_err());
        assert_eq!(check_matchmade(&game(true)), Err(rejected("custom game")));
        for unknown in [
            json!({ "phase": "EndOfGame" }),
            json!({ "gameData": {} }),
            json!({ "gameData": { "isCustomGame": null } }),
            Value::Null,
        ] {
            assert_eq!(
                check_matchmade(&unknown),
                Err(rejected("unknown game")),
                "{unknown}"
            );
        }
    }

    #[test]
    fn search_only_as_leader_of_a_matchmade_lobby() {
        let lobby = |leader: Value, custom: Value| json!({ "localMember": { "isLeader": leader }, "gameConfig": { "isCustom": custom, "queueId": 420 } });
        assert!(check_search(&lobby(json!(true), json!(false))).is_ok());
        assert!(check_search(&lobby(json!(false), json!(false))).is_err());
        assert!(check_search(&lobby(json!(true), json!(true))).is_err());
        assert!(check_search(&lobby(Value::Null, json!(false))).is_err());
        assert!(check_search(&json!({ "localMember": { "isLeader": true } })).is_err());
        assert!(check_search(&Value::Null).is_err());
    }
}
