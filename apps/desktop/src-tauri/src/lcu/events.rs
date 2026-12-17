//! WAMP subscription topics and the mapping from LCU payloads to towerdive's typed events.
//!
//! Champ select keeps only what the local player could see and §5 allows: cell ids, champion ids and assigned
//! positions. No ally/enemy names, puuids or summoner ids are passed on (ranked masks non-party allies).

use serde::Serialize;
use serde_json::Value;

pub const URI_PHASE: &str = "/lol-gameflow/v1/gameflow-phase";
pub const URI_CHAMP_SELECT: &str = "/lol-champ-select/v1/session";
pub const URI_SUMMONER: &str = "/lol-summoner/v1/current-summoner";
pub const URI_REGION: &str = "/riotclient/region-locale";
pub const URI_EOG: &str = "/lol-end-of-game/v1/eog-stats-block";
pub const URI_RANKED: &str = "/lol-ranked/v1/current-ranked-stats";

/// WAMP SUBSCRIBE messages (opcode 5) for the four topics.
pub fn subscribe_messages() -> Vec<String> {
    [URI_PHASE, URI_CHAMP_SELECT, URI_SUMMONER, URI_EOG]
        .iter()
        .map(|uri| format!(r#"[5,"OnJsonApiEvent{}"]"#, uri.replace('/', "_")))
        .collect()
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampSelect {
    pub local_player_cell_id: i64,
    /// Raw LCU `top` `jungle` `middle` `bottom` `utility`, or null (blind / ARAM / custom).
    pub assigned_position: Option<String>,
    /// Hovered (pick intent, not locked) champion.
    pub pick_intent_champion_id: Option<i64>,
    /// Locked-in champion (or the assigned one in modes without pick actions, e.g. ARAM).
    pub champion_id: Option<i64>,
    pub locked: bool,
    /// Timer phase: `PLANNING` `BAN_PICK` `FINALIZATION` `GAME_STARTING`.
    pub timer_phase: Option<String>,
    pub spell1_id: Option<i64>,
    pub spell2_id: Option<i64>,
    /// Skin picked in champ select (`championKey * 1000 + skin num`); the end-game card paints its splash.
    pub selected_skin_id: Option<i64>,
    pub queue_id: Option<i64>,
    pub is_custom_game: bool,
    pub allies: Vec<SlotAlly>,
    pub enemies: Vec<SlotEnemy>,
    /// Champions banned so far, both teams (completed ban actions + `bans.myTeamBans/theirTeamBans`); no 0.
    pub bans: Vec<i64>,
    /// The subset of `bans` your team made (ally ban actions + `bans.myTeamBans`); the rest are theirs.
    pub ally_bans: Vec<i64>,
    /// The local player's last pick / ban action (what `lcu_hover` targets).
    pub pick_action: Option<MyAction>,
    pub ban_action: Option<MyAction>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MyAction {
    pub id: i64,
    /// Hovered or locked champion; 0 = none.
    pub champion_id: i64,
    pub is_in_progress: bool,
    pub completed: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotAlly {
    pub cell_id: i64,
    pub champion_id: Option<i64>,
    pub pick_intent_champion_id: Option<i64>,
    pub assigned_position: Option<String>,
    /// Their pick action is completed (else `champion_id` is only a hover on their turn).
    pub locked: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotEnemy {
    pub cell_id: i64,
    pub champion_id: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub game_name: String,
    pub tag_line: String,
    pub puuid: String,
    /// Riot platform id (`EUW1`, `NA1`, … = `platformSchema` in packages/shared), from `/riotclient/region-locale`.
    /// Null until known or for a region towerdive doesn't support (e.g. PBE).
    pub platform: Option<String>,
    pub summoner_id: i64,
    pub summoner_level: i64,
    pub profile_icon_id: i64,
}

/// `/riotclient/region-locale` `region` → Riot platform id (`platformSchema`).
pub fn platform_from_region(region: &str) -> Option<&'static str> {
    Some(match region.to_ascii_uppercase().as_str() {
        "EUW" | "EUW1" => "EUW1",
        "EUNE" | "EUN1" => "EUN1",
        "NA" | "NA1" => "NA1",
        "KR" => "KR",
        "BR" | "BR1" => "BR1",
        "LAN" | "LA1" => "LA1",
        "LAS" | "LA2" => "LA2",
        "OCE" | "OC1" => "OC1",
        "TR" | "TR1" => "TR1",
        "RU" => "RU",
        "JP" | "JP1" => "JP1",
        "ME" | "ME1" => "ME1",
        "SG" | "SG2" => "SG2",
        "TW" | "TW2" => "TW2",
        "VN" | "VN2" => "VN2",
        _ => return None,
    })
}

#[derive(Clone, Debug, PartialEq)]
pub enum LcuEvent {
    Phase(String),
    /// None = not in champ select (session deleted / 404).
    ChampSelect(Option<ChampSelect>),
    /// None = logged out (summoner deleted / 404). `platform` is filled in by the caller.
    Account(Option<Account>),
    /// The raw end-of-game stats block; [`end_of_game`] keeps the local player's own numbers.
    EndOfGame(Value),
}

/// The local player's own end-of-game numbers (`lcu://end-of-game`). Nobody else's identity is kept (SPEC §5):
/// the debrief's scoreboard comes from the server's Riot match data.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EndOfGame {
    pub game_id: i64,
    /// Null when the block doesn't say.
    pub queue_id: Option<i64>,
    /// `CLASSIC` (Summoner's Rift), `ARAM`, `CHERRY` (Arena), …
    pub game_mode: String,
    /// `MATCHED_GAME`, `CUSTOM_GAME`, `PRACTICE_GAME`, `TUTORIAL_GAME`.
    pub game_type: String,
    pub duration_sec: i64,
    /// Remake (the early-surrender vote).
    pub early_surrender: bool,
    pub win: bool,
    pub champion_id: i64,
    /// Skin num from champ select (0 = base); filled in by the caller.
    pub skin_num: i64,
    /// Raw LCU position (`JUNGLE`, …) or null.
    pub position: Option<String>,
    pub kills: i64,
    pub deaths: i64,
    pub assists: i64,
    pub cs: i64,
    pub damage: i64,
    pub gold: i64,
    pub vision_score: i64,
    /// Kills of the player's team (kill participation).
    pub team_kills: i64,
    /// Biggest multikill (1 = single … 5 = penta; 0 = no kills).
    pub largest_multi_kill: i64,
    /// Six slots then the trinket; 0 = empty.
    pub items: Vec<i64>,
    /// Arena placement (1–8); null elsewhere.
    pub placement: Option<i64>,
    /// Unix ms; filled in by the caller.
    pub ended_at: i64,
    /// Ranked standing after the game (the game's queue, else Solo/Duo); filled in by the caller.
    pub rank: Option<RankedEntry>,
    /// LP won or lost; null until the client reports the new standing, or outside ranked.
    pub lp_delta: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedEntry {
    /// `IRON` … `CHALLENGER`.
    pub tier: String,
    /// `I`–`IV`; null for Master and above.
    pub division: Option<String>,
    pub lp: i64,
    pub wins: i64,
    pub losses: i64,
}

fn num(v: &Value) -> Option<i64> {
    v.as_i64().or_else(|| v.as_f64().map(|f| f.round() as i64))
}

/// `RANKED_SOLO_5x5` / `RANKED_FLEX_SR` for the ranked queues; LP only moves there.
pub fn ranked_queue(queue_id: Option<i64>) -> Option<&'static str> {
    match queue_id {
        Some(420) => Some("RANKED_SOLO_5x5"),
        Some(440) => Some("RANKED_FLEX_SR"),
        _ => None,
    }
}

/// One queue of `/lol-ranked/v1/current-ranked-stats` (`queueMap.<queue>`); None when unranked there.
pub fn ranked_entry(stats: &Value, queue: &str) -> Option<RankedEntry> {
    let q = stats.get("queueMap")?.get(queue)?;
    let tier = q["tier"]
        .as_str()
        .filter(|t| !t.is_empty() && *t != "NONE")?;
    Some(RankedEntry {
        tier: tier.to_owned(),
        division: q["division"]
            .as_str()
            .filter(|d| matches!(*d, "I" | "II" | "III" | "IV"))
            .map(str::to_owned),
        lp: num(&q["leaguePoints"]).unwrap_or(0),
        wins: num(&q["wins"]).unwrap_or(0),
        losses: num(&q["losses"]).unwrap_or(0),
    })
}

/// Place on the ladder: 400 per tier, 100 per division (Iron–Diamond); Master and above share one LP pool.
fn ladder(r: &RankedEntry) -> Option<i64> {
    const TIERS: [&str; 7] = [
        "IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND",
    ];
    if matches!(r.tier.as_str(), "MASTER" | "GRANDMASTER" | "CHALLENGER") {
        return Some(TIERS.len() as i64 * 400 + r.lp);
    }
    let t = TIERS.iter().position(|x| *x == r.tier)? as i64;
    let d = ["IV", "III", "II", "I"]
        .iter()
        .position(|x| Some(*x) == r.division.as_deref())? as i64;
    Some(t * 400 + d * 100 + r.lp)
}

/// LP change between two standings of the same queue; None until the game is counted (same games played).
pub fn lp_delta(before: &RankedEntry, after: &RankedEntry) -> Option<i64> {
    if before.wins + before.losses == after.wins + after.losses {
        return None;
    }
    Some(ladder(after)? - ladder(before)?)
}

/// The local player's numbers from `/lol-end-of-game/v1/eog-stats-block`. None without a game id or player.
pub fn end_of_game(b: &Value) -> Option<EndOfGame> {
    let game_id = id(&b["gameId"])?;
    let me = b.get("localPlayer")?;
    let stat = |k: &str| num(&me["stats"][k]).unwrap_or(0);
    let my_team = b
        .get("teams")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|t| t["isPlayerTeam"] == true);
    let team_kills = my_team
        .and_then(|t| num(&t["stats"]["CHAMPIONS_KILLED"]))
        .or_else(|| {
            my_team.and_then(|t| t["players"].as_array()).map(|ps| {
                ps.iter()
                    .map(|p| num(&p["stats"]["CHAMPIONS_KILLED"]).unwrap_or(0))
                    .sum()
            })
        })
        .unwrap_or(0);
    let mut items: Vec<i64> = me["items"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|i| num(i).unwrap_or(0).max(0))
        .take(7)
        .collect();
    items.resize(7, 0);
    let queue_id = num(&b["queueId"])
        .or_else(|| num(&b["queue"]["id"]))
        .filter(|q| *q > 0)
        .or_else(|| match b["queueType"].as_str() {
            Some("RANKED_SOLO_5x5") => Some(420),
            Some("RANKED_FLEX_SR") => Some(440),
            _ => None,
        });
    Some(EndOfGame {
        game_id,
        queue_id,
        game_mode: b["gameMode"].as_str().unwrap_or_default().to_owned(),
        game_type: b["gameType"].as_str().unwrap_or_default().to_owned(),
        duration_sec: num(&b["gameLength"]).unwrap_or(0),
        early_surrender: b["gameEndedInEarlySurrender"] == true,
        win: my_team
            .and_then(|t| t["isWinningTeam"].as_bool())
            .unwrap_or(stat("WIN") == 1),
        champion_id: id(&me["championId"]).or_else(|| id(&b["championId"]))?,
        skin_num: 0,
        position: [&me["detectedTeamPosition"], &me["selectedPosition"]]
            .into_iter()
            .find_map(|v| v.as_str().filter(|s| !s.is_empty() && *s != "NONE"))
            .map(str::to_owned),
        kills: stat("CHAMPIONS_KILLED"),
        deaths: stat("NUM_DEATHS"),
        assists: stat("ASSISTS"),
        cs: stat("MINIONS_KILLED") + stat("NEUTRAL_MINIONS_KILLED"),
        damage: stat("TOTAL_DAMAGE_DEALT_TO_CHAMPIONS"),
        gold: stat("GOLD_EARNED"),
        vision_score: stat("VISION_SCORE"),
        team_kills,
        // The counters back up LARGEST_MULTI_KILL in case a client build leaves it out.
        largest_multi_kill: [("PENTA_KILLS", 5), ("QUADRA_KILLS", 4), ("TRIPLE_KILLS", 3)]
            .into_iter()
            .find(|(k, _)| stat(k) > 0)
            .map_or(0, |(_, n)| n)
            .max(stat("LARGEST_MULTI_KILL")),
        items,
        placement: num(&me["stats"]["PLAYER_SUBTEAM_PLACEMENT"])
            .or_else(|| num(&me["subteamPlacement"]))
            .filter(|p| *p > 0),
        ended_at: 0,
        rank: None,
        lp_delta: None,
    })
}

/// `[8, "OnJsonApiEvent_…", { "uri", "eventType", "data" }]` → `(uri, eventType, data)`.
pub fn parse_wamp(text: &str) -> Option<(String, String, Value)> {
    let mut msg: Value = serde_json::from_str(text).ok()?;
    let arr = msg.as_array_mut()?;
    if arr.first()?.as_i64()? != 8 {
        return None;
    }
    let mut payload = arr.get_mut(2)?.take();
    let uri = payload.get("uri")?.as_str()?.to_owned();
    let event_type = payload.get("eventType")?.as_str()?.to_owned();
    Some((
        uri,
        event_type,
        payload
            .get_mut("data")
            .map(Value::take)
            .unwrap_or(Value::Null),
    ))
}

/// Typed event for one LCU payload (from WAMP or an initial GET; `Delete` = gone).
pub fn map_event(uri: &str, event_type: &str, data: &Value) -> Option<LcuEvent> {
    let gone = event_type == "Delete";
    match uri {
        URI_PHASE => Some(LcuEvent::Phase(if gone {
            "None".into()
        } else {
            data.as_str()?.to_owned()
        })),
        URI_CHAMP_SELECT => Some(LcuEvent::ChampSelect(if gone {
            None
        } else {
            champ_select(data)
        })),
        URI_SUMMONER => Some(LcuEvent::Account(if gone { None } else { account(data) })),
        URI_EOG if !gone && data.is_object() => Some(LcuEvent::EndOfGame(data.clone())),
        _ => None,
    }
}

fn id(v: &Value) -> Option<i64> {
    v.as_i64().filter(|n| *n > 0)
}

fn position(v: &Value) -> Option<String> {
    v.as_str().filter(|s| !s.is_empty()).map(str::to_lowercase)
}

pub fn champ_select(s: &Value) -> Option<ChampSelect> {
    let local = s.get("localPlayerCellId")?.as_i64()?;
    let my_team = s
        .get("myTeam")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let me = my_team.iter().find(|p| p["cellId"].as_i64() == Some(local));

    let actions: Vec<&Value> = s
        .get("actions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_array)
        .flatten()
        .collect();
    // The local player's active action of a type, else the next incomplete one, else the last (completed) one.
    // Custom / tournament draft gives one player multiple sequential ban actions; rfind would skip straight to the last.
    let mine = |ty: &str| {
        let own = |a: &&&Value| a["actorCellId"].as_i64() == Some(local) && a["type"] == ty;
        actions
            .iter()
            .find(|a| own(a) && a["isInProgress"] == true)
            .or_else(|| actions.iter().find(|a| own(a) && a["completed"] != true))
            .or_else(|| actions.iter().rfind(|a| own(a)))
            .copied()
    };
    let my_pick = mine("pick");
    let my_action = |a: &Value| {
        Some(MyAction {
            id: a["id"].as_i64()?,
            champion_id: id(&a["championId"]).unwrap_or(0),
            is_in_progress: a["isInProgress"] == true,
            completed: a["completed"] == true,
        })
    };

    // Completed ban actions of one side, then that side's `bans.*TeamBans` list.
    let side_bans = |ally: bool, list: &str| {
        actions
            .iter()
            .filter(move |a| {
                a["type"] == "ban" && a["completed"] == true && (a["isAllyAction"] == true) == ally
            })
            .map(|a| &a["championId"])
            .chain(
                s.pointer(list)
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten(),
            )
            .filter_map(id)
    };
    let mut ally_bans: Vec<i64> = Vec::new();
    for c in side_bans(true, "/bans/myTeamBans") {
        if !ally_bans.contains(&c) {
            ally_bans.push(c);
        }
    }
    let mut bans = ally_bans.clone();
    for c in side_bans(false, "/bans/theirTeamBans") {
        if !bans.contains(&c) {
            bans.push(c);
        }
    }

    let team_champ = me.and_then(|p| id(&p["championId"]));
    let (champion_id, pick_intent, locked) = match my_pick {
        Some(a) if a["completed"] == true => (id(&a["championId"]), None, true),
        Some(a) => (
            None,
            id(&a["championId"]).or_else(|| me.and_then(|p| id(&p["championPickIntent"]))),
            false,
        ),
        // No pick action (ARAM, some RGMs): the team slot's champion is final.
        None => (team_champ, None, team_champ.is_some()),
    };

    Some(ChampSelect {
        local_player_cell_id: local,
        assigned_position: me.and_then(|p| position(&p["assignedPosition"])),
        pick_intent_champion_id: pick_intent,
        champion_id,
        locked,
        timer_phase: s
            .pointer("/timer/phase")
            .and_then(Value::as_str)
            .map(str::to_owned),
        spell1_id: me.and_then(|p| id(&p["spell1Id"])),
        spell2_id: me.and_then(|p| id(&p["spell2Id"])),
        selected_skin_id: me.and_then(|p| id(&p["selectedSkinId"])),
        queue_id: s.get("queueId").and_then(Value::as_i64),
        is_custom_game: s
            .get("isCustomGame")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        allies: my_team
            .iter()
            .filter_map(|p| {
                Some(SlotAlly {
                    cell_id: p["cellId"].as_i64()?,
                    champion_id: id(&p["championId"]),
                    pick_intent_champion_id: id(&p["championPickIntent"]),
                    assigned_position: position(&p["assignedPosition"]),
                    locked: p["cellId"].as_i64().is_some_and(|cell| {
                        actions.iter().any(|a| {
                            a["actorCellId"].as_i64() == Some(cell)
                                && a["type"] == "pick"
                                && a["completed"] == true
                        })
                    }),
                })
            })
            .collect(),
        enemies: s
            .get("theirTeam")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|p| {
                Some(SlotEnemy {
                    cell_id: p["cellId"].as_i64()?,
                    champion_id: id(&p["championId"]),
                })
            })
            .collect(),
        bans,
        ally_bans,
        pick_action: my_pick.and_then(my_action),
        ban_action: mine("ban").and_then(my_action),
    })
}

pub fn account(s: &Value) -> Option<Account> {
    let puuid = s
        .get("puuid")?
        .as_str()
        .filter(|p| !p.is_empty())?
        .to_owned();
    Some(Account {
        game_name: s["gameName"].as_str().unwrap_or_default().to_owned(),
        tag_line: s["tagLine"].as_str().unwrap_or_default().to_owned(),
        puuid,
        platform: None,
        summoner_id: s["summonerId"].as_i64().unwrap_or_default(),
        summoner_level: s["summonerLevel"].as_i64().unwrap_or_default(),
        profile_icon_id: s["profileIconId"].as_i64().unwrap_or_default(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn subscribe_topics() {
        assert_eq!(
            subscribe_messages(),
            vec![
                r#"[5,"OnJsonApiEvent_lol-gameflow_v1_gameflow-phase"]"#,
                r#"[5,"OnJsonApiEvent_lol-champ-select_v1_session"]"#,
                r#"[5,"OnJsonApiEvent_lol-summoner_v1_current-summoner"]"#,
                r#"[5,"OnJsonApiEvent_lol-end-of-game_v1_eog-stats-block"]"#,
            ]
        );
    }

    #[test]
    fn wamp_event_parses() {
        let text = r#"[8,"OnJsonApiEvent_lol-gameflow_v1_gameflow-phase",{"data":"ChampSelect","eventType":"Update","uri":"/lol-gameflow/v1/gameflow-phase"}]"#;
        let (uri, ty, data) = parse_wamp(text).unwrap();
        assert_eq!((uri.as_str(), ty.as_str()), (URI_PHASE, "Update"));
        assert_eq!(
            map_event(&uri, &ty, &data),
            Some(LcuEvent::Phase("ChampSelect".into()))
        );
    }

    #[test]
    fn wamp_ignores_other_messages() {
        assert!(parse_wamp(r#"[0,"session-id",1,"server"]"#).is_none());
        assert!(parse_wamp("").is_none());
        assert!(parse_wamp(r#"[8,"x"]"#).is_none());
        assert_eq!(map_event("/lol-chat/v1/me", "Update", &json!({})), None);
    }

    #[test]
    fn deletes_clear_state() {
        assert_eq!(
            map_event(URI_CHAMP_SELECT, "Delete", &Value::Null),
            Some(LcuEvent::ChampSelect(None))
        );
        assert_eq!(
            map_event(URI_SUMMONER, "Delete", &Value::Null),
            Some(LcuEvent::Account(None))
        );
        assert_eq!(
            map_event(URI_PHASE, "Delete", &Value::Null),
            Some(LcuEvent::Phase("None".into()))
        );
    }

    fn session(my_pick: Value) -> Value {
        json!({
            "localPlayerCellId": 2,
            "isCustomGame": false,
            "queueId": 420,
            "timer": { "phase": "BAN_PICK" },
            "actions": [
                [{ "actorCellId": 2, "type": "ban", "championId": 157, "completed": true }],
                [my_pick, { "actorCellId": 7, "type": "pick", "championId": 64, "completed": true }]
            ],
            "myTeam": [
                { "cellId": 1, "championId": 0, "championPickIntent": 51, "assignedPosition": "bottom",
                  "gameName": "Masked", "puuid": "ally-puuid", "summonerId": 9 },
                { "cellId": 2, "championId": 0, "championPickIntent": 103, "assignedPosition": "middle",
                  "spell1Id": 4, "spell2Id": 14, "selectedSkinId": 103015, "puuid": "my-puuid" }
            ],
            "theirTeam": [
                { "cellId": 7, "championId": 64, "assignedPosition": "", "puuid": "enemy-puuid" },
                { "cellId": 8, "championId": 0 }
            ]
        })
    }

    #[test]
    fn champ_select_hover() {
        let cs = champ_select(&session(
            json!({ "actorCellId": 2, "type": "pick", "championId": 103, "completed": false }),
        ))
        .unwrap();
        assert_eq!(cs.local_player_cell_id, 2);
        assert_eq!(cs.assigned_position.as_deref(), Some("middle"));
        assert_eq!(
            (cs.champion_id, cs.pick_intent_champion_id, cs.locked),
            (None, Some(103), false)
        );
        assert_eq!((cs.spell1_id, cs.spell2_id), (Some(4), Some(14)));
        assert_eq!(cs.timer_phase.as_deref(), Some("BAN_PICK"));
        assert_eq!(cs.selected_skin_id, Some(103015));
        assert_eq!(cs.queue_id, Some(420));
    }

    #[test]
    fn champ_select_lock_in() {
        let cs = champ_select(&session(
            json!({ "actorCellId": 2, "type": "pick", "championId": 103, "completed": true }),
        ))
        .unwrap();
        assert_eq!(
            (cs.champion_id, cs.pick_intent_champion_id, cs.locked),
            (Some(103), None, true)
        );
    }

    #[test]
    fn champ_select_without_pick_action_uses_team_slot() {
        let mut s = session(json!({}));
        s["actions"] = json!([]);
        s["myTeam"][1]["championId"] = json!(22);
        s["myTeam"][1]["assignedPosition"] = json!("");
        let cs = champ_select(&s).unwrap();
        assert_eq!(
            (cs.champion_id, cs.locked, cs.assigned_position),
            (Some(22), true, None)
        );
    }

    #[test]
    fn champ_select_drops_identities() {
        let cs = champ_select(&session(json!({}))).unwrap();
        let out = serde_json::to_string(&cs).unwrap();
        for leaked in ["puuid", "Masked", "summonerId", "gameName"] {
            assert!(!out.contains(leaked), "{leaked} leaked: {out}");
        }
        assert_eq!(cs.allies.len(), 2);
        assert_eq!(cs.allies[0].pick_intent_champion_id, Some(51));
        assert!(!cs.allies[0].locked, "no completed pick for cell 1");
    }

    #[test]
    fn ally_locked_from_completed_pick() {
        let done =
            json!({ "actorCellId": 2, "type": "pick", "championId": 103, "completed": true });
        let cs = champ_select(&session(done)).unwrap();
        assert_eq!(
            cs.allies.iter().map(|a| a.locked).collect::<Vec<_>>(),
            vec![false, true]
        );
        assert_eq!(
            cs.enemies,
            vec![
                SlotEnemy {
                    cell_id: 7,
                    champion_id: Some(64)
                },
                SlotEnemy {
                    cell_id: 8,
                    champion_id: None
                }
            ]
        );
    }

    #[test]
    fn account_maps_current_summoner() {
        let data = json!({ "accountId": 1, "gameName": "Mayzr", "tagLine": "EUW", "puuid": "p-1",
            "summonerId": 25, "profileIconId": 610, "summonerLevel": 593, "displayName": "" });
        let Some(LcuEvent::Account(Some(a))) = map_event(URI_SUMMONER, "Update", &data) else {
            panic!()
        };
        assert_eq!(
            (a.puuid.as_str(), a.game_name.as_str(), a.tag_line.as_str()),
            ("p-1", "Mayzr", "EUW")
        );
        assert_eq!(
            (a.summoner_id, a.profile_icon_id, a.summoner_level),
            (25, 610, 593)
        );
        assert_eq!(a.platform, None);
        assert_eq!(account(&json!({ "puuid": "" })), None);
    }

    #[test]
    fn platforms_from_region_locale() {
        for (region, platform) in [
            ("EUW", "EUW1"),
            ("EUNE", "EUN1"),
            ("NA", "NA1"),
            ("KR", "KR"),
            ("BR", "BR1"),
            ("LA1", "LA1"),
            ("LA2", "LA2"),
            ("OC1", "OC1"),
            ("OCE", "OC1"),
            ("TR", "TR1"),
            ("RU", "RU"),
            ("JP", "JP1"),
            ("ME1", "ME1"),
            ("SG2", "SG2"),
            ("TW", "TW2"),
            ("VN", "VN2"),
            ("euw", "EUW1"),
        ] {
            assert_eq!(platform_from_region(region), Some(platform), "{region}");
        }
        assert_eq!(platform_from_region("PBE"), None);
        assert_eq!(platform_from_region("PH2"), None);
    }

    fn eog_block() -> Value {
        json!({
            "gameId": 8071948858_i64, "gameLength": 1853, "gameMode": "CLASSIC", "gameType": "MATCHED_GAME",
            "queueType": "RANKED_SOLO_5x5", "gameEndedInEarlySurrender": false,
            "localPlayer": {
                "championId": 14, "detectedTeamPosition": "JUNGLE", "puuid": "my-puuid", "summonerName": "Mayzr",
                "items": [3068, 8020, 3111, 2502, 3065, 4633, 3364],
                "stats": { "CHAMPIONS_KILLED": 12, "NUM_DEATHS": 4, "ASSISTS": 14, "MINIONS_KILLED": 200,
                    "NEUTRAL_MINIONS_KILLED": 32, "TOTAL_DAMAGE_DEALT_TO_CHAMPIONS": 44397, "GOLD_EARNED": 17256,
                    "VISION_SCORE": 38, "WIN": 1, "LARGEST_MULTI_KILL": 3, "QUADRA_KILLS": 1 }
            },
            "teams": [
                { "isPlayerTeam": true, "isWinningTeam": true, "stats": { "CHAMPIONS_KILLED": 40 },
                  "players": [{ "summonerName": "Ally", "puuid": "ally-puuid" }] },
                { "isPlayerTeam": false, "isWinningTeam": false, "stats": { "CHAMPIONS_KILLED": 34 },
                  "players": [{ "summonerName": "Enemy", "puuid": "enemy-puuid" }] }
            ]
        })
    }

    #[test]
    fn end_of_game_keeps_own_numbers_only() {
        let data = eog_block();
        let Some(LcuEvent::EndOfGame(raw)) = map_event(URI_EOG, "Update", &data) else {
            panic!()
        };
        let e = end_of_game(&raw).unwrap();
        assert_eq!(
            (e.game_id, e.queue_id, e.duration_sec),
            (8071948858, Some(420), 1853)
        );
        assert!(e.win && !e.early_surrender);
        assert_eq!((e.kills, e.deaths, e.assists, e.cs), (12, 4, 14, 232));
        assert_eq!(
            (e.damage, e.gold, e.vision_score, e.team_kills),
            (44397, 17256, 38, 40)
        );
        assert_eq!(e.items, vec![3068, 8020, 3111, 2502, 3065, 4633, 3364]);
        assert_eq!((e.position.as_deref(), e.placement), (Some("JUNGLE"), None));
        assert_eq!(
            e.largest_multi_kill, 4,
            "counters beat a stale LARGEST_MULTI_KILL"
        );
        let out = serde_json::to_string(&e).unwrap();
        for leaked in ["puuid", "Mayzr", "Ally", "Enemy", "summonerName"] {
            assert!(!out.contains(leaked), "{leaked} leaked: {out}");
        }
        assert_eq!(map_event(URI_EOG, "Delete", &Value::Null), None);
    }

    #[test]
    fn end_of_game_arena_and_short_payloads() {
        let mut b = eog_block();
        b["gameMode"] = json!("CHERRY");
        b["queueId"] = json!(1700);
        b["localPlayer"]["stats"]["PLAYER_SUBTEAM_PLACEMENT"] = json!(3);
        b["localPlayer"]["items"] = json!([3068]);
        b["teams"][0]["stats"] = json!({});
        b["teams"][0]["players"] = json!([{ "stats": { "CHAMPIONS_KILLED": 9 } }]);
        let e = end_of_game(&b).unwrap();
        assert_eq!(
            (e.queue_id, e.placement, e.team_kills),
            (Some(1700), Some(3), 9)
        );
        assert_eq!(e.items, vec![3068, 0, 0, 0, 0, 0, 0]);
        b["localPlayer"]["stats"] = json!({ "LARGEST_MULTI_KILL": 2 });
        assert_eq!(end_of_game(&b).unwrap().largest_multi_kill, 2);
        assert!(end_of_game(&json!({ "gameId": 0, "localPlayer": {} })).is_none());
        assert!(end_of_game(&json!({ "gameId": 5 })).is_none());
    }

    fn rank(tier: &str, division: Option<&str>, lp: i64, games: i64) -> RankedEntry {
        RankedEntry {
            tier: tier.into(),
            division: division.map(Into::into),
            lp,
            wins: games,
            losses: 0,
        }
    }

    #[test]
    fn ranked_entry_and_lp_delta() {
        let stats = json!({ "queueMap": {
            "RANKED_SOLO_5x5": { "tier": "PLATINUM", "division": "II", "leaguePoints": 88, "wins": 30, "losses": 25 },
            "RANKED_FLEX_SR": { "tier": "", "division": "NA", "leaguePoints": 0 },
            "CHERRY": { "tier": "MASTER", "division": "NA", "leaguePoints": 40 }
        }});
        assert_eq!(
            ranked_entry(&stats, "RANKED_SOLO_5x5"),
            Some(RankedEntry {
                tier: "PLATINUM".into(),
                division: Some("II".into()),
                lp: 88,
                wins: 30,
                losses: 25
            })
        );
        assert_eq!(ranked_entry(&stats, "RANKED_FLEX_SR"), None);
        assert_eq!(ranked_entry(&stats, "CHERRY").unwrap().division, None);
        let p2 = |lp, g| rank("PLATINUM", Some("II"), lp, g);
        assert_eq!(lp_delta(&p2(67, 10), &p2(88, 11)), Some(21));
        assert_eq!(lp_delta(&p2(67, 10), &p2(67, 10)), None, "not counted yet");
        assert_eq!(
            lp_delta(&p2(90, 10), &rank("PLATINUM", Some("I"), 9, 11)),
            Some(19),
            "promotion"
        );
        assert_eq!(
            lp_delta(
                &rank("GOLD", Some("I"), 5, 10),
                &rank("GOLD", Some("II"), 80, 11)
            ),
            Some(-25)
        );
        assert_eq!(
            lp_delta(
                &rank("DIAMOND", Some("I"), 95, 10),
                &rank("MASTER", None, 12, 11)
            ),
            Some(17)
        );
        assert_eq!(ranked_queue(Some(420)), Some("RANKED_SOLO_5x5"));
        assert_eq!(ranked_queue(Some(450)), None);
    }
    /// Ranked draft as the client sends it: one simultaneous ban turn (ids 1–4), the reveal, then picks.
    fn draft(timer: &str, my_ban: Value, their_ban: Value, my_team_bans: Value) -> Value {
        json!({
            "localPlayerCellId": 1,
            "isCustomGame": false,
            "queueId": 420,
            "timer": { "phase": timer, "adjustedTimeLeftInPhase": 25000 },
            "bans": { "myTeamBans": my_team_bans, "theirTeamBans": [], "numBans": 4 },
            "actions": [
                [
                    { "id": 1, "actorCellId": 0, "type": "ban", "championId": 157, "completed": true, "isAllyAction": true, "isInProgress": false, "pickTurn": 1 },
                    my_ban,
                    their_ban,
                    { "id": 4, "actorCellId": 6, "type": "ban", "championId": 0, "completed": false, "isAllyAction": false, "isInProgress": timer == "BAN_PICK", "pickTurn": 1 }
                ],
                [{ "id": 5, "actorCellId": -1, "type": "ten_bans_reveal", "championId": 0, "completed": false, "isAllyAction": false, "isInProgress": false, "pickTurn": 2 }],
                [{ "id": 6, "actorCellId": 1, "type": "pick", "championId": 0, "completed": false, "isAllyAction": true, "isInProgress": false, "pickTurn": 3 }]
            ],
            "myTeam": [
                { "cellId": 0, "championId": 0, "championPickIntent": 0, "assignedPosition": "top" },
                { "cellId": 1, "championId": 0, "championPickIntent": 0, "assignedPosition": "jungle" }
            ],
            "theirTeam": [{ "cellId": 5, "championId": 0 }, { "cellId": 6, "championId": 0 }]
        })
    }

    fn ban(id: i64, cell: i64, champ: i64, completed: bool, in_progress: bool) -> Value {
        json!({ "id": id, "actorCellId": cell, "type": "ban", "championId": champ, "completed": completed,
            "isAllyAction": cell < 5, "isInProgress": in_progress, "pickTurn": 1 })
    }

    #[test]
    fn champ_select_planning_has_my_actions_and_no_bans() {
        let mut s = draft(
            "PLANNING",
            ban(2, 1, 0, false, false),
            ban(3, 5, 0, false, false),
            json!([]),
        );
        s["actions"][0][0] = ban(1, 0, 0, false, false);
        let cs = champ_select(&s).unwrap();
        assert_eq!(cs.bans, Vec::<i64>::new());
        assert_eq!(
            cs.pick_action,
            Some(MyAction {
                id: 6,
                champion_id: 0,
                is_in_progress: false,
                completed: false
            })
        );
        assert_eq!(
            cs.ban_action,
            Some(MyAction {
                id: 2,
                champion_id: 0,
                is_in_progress: false,
                completed: false
            })
        );
    }

    #[test]
    fn champ_select_ban_phase_in_progress() {
        let cs = champ_select(&draft(
            "BAN_PICK",
            ban(2, 1, 238, false, true),
            ban(3, 5, 0, false, true),
            json!([]),
        ))
        .unwrap();
        // Only the ally's completed ban counts; my hover (238) isn't a ban yet.
        assert_eq!(cs.bans, vec![157]);
        assert_eq!(
            cs.ban_action,
            Some(MyAction {
                id: 2,
                champion_id: 238,
                is_in_progress: true,
                completed: false
            })
        );
        assert!(!cs.pick_action.unwrap().is_in_progress);
    }

    #[test]
    fn champ_select_completed_bans_both_teams_deduped() {
        let cs = champ_select(&draft(
            "BAN_PICK",
            ban(2, 1, 238, true, false),
            ban(3, 5, 103, true, false),
            json!([157, 238, 0, 55]),
        ))
        .unwrap();
        assert_eq!(cs.bans, vec![157, 238, 55, 103]);
        assert_eq!(cs.ally_bans, vec![157, 238, 55]);
        let out = serde_json::to_value(&cs).unwrap();
        assert_eq!(out["bans"], json!([157, 238, 55, 103]));
        assert_eq!(out["allyBans"], json!([157, 238, 55]));
        assert_eq!(
            out["banAction"],
            json!({ "id": 2, "championId": 238, "isInProgress": false, "completed": true })
        );
        assert_eq!(out["pickAction"]["id"], 6);
    }

    #[test]
    fn champ_select_without_actions_has_no_my_actions() {
        let mut s = session(json!({}));
        s["actions"] = json!([]);
        let cs = champ_select(&s).unwrap();
        assert_eq!((cs.pick_action, cs.ban_action), (None, None));
        assert!(cs.bans.is_empty());
    }

    #[test]
    fn champ_select_custom_multi_ban_picks_active_then_next_incomplete() {
        let mut s = json!({
            "localPlayerCellId": 0,
            "isCustomGame": true,
            "queueId": 0,
            "timer": { "phase": "BAN_PICK" },
            "actions": [
                [ban(0, 0, 0, false, true)],
                [ban(1, 5, 0, false, false)],
                [ban(2, 0, 0, false, false)],
                [ban(3, 5, 0, false, false)],
                [{ "id": 6, "actorCellId": 0, "type": "pick", "championId": 0, "completed": false, "isInProgress": false }]
            ],
            "myTeam": [{ "cellId": 0, "championId": 0, "championPickIntent": 0, "assignedPosition": "" }],
            "theirTeam": [{ "cellId": 5, "championId": 0 }]
        });
        // First ban is active even though a later ban (id 2) exists.
        let cs = champ_select(&s).unwrap();
        assert_eq!(
            cs.ban_action.as_ref().map(|a| (a.id, a.is_in_progress)),
            Some((0, true))
        );
        assert_eq!(cs.assigned_position, None);

        // Once ban 0 completes and enemy ban 1 is active, ban_action points to our next incomplete ban (2, not in progress).
        s["actions"][0][0] = ban(0, 0, 238, true, false);
        s["actions"][1][0] = ban(1, 5, 0, false, true);
        let cs = champ_select(&s).unwrap();
        assert_eq!(
            cs.ban_action.as_ref().map(|a| (a.id, a.is_in_progress)),
            Some((2, false))
        );

        // When ban 2 becomes active, it is selected.
        s["actions"][1][0] = ban(1, 5, 157, true, false);
        s["actions"][2][0] = ban(2, 0, 0, false, true);
        let cs = champ_select(&s).unwrap();
        assert_eq!(
            cs.ban_action.as_ref().map(|a| (a.id, a.is_in_progress)),
            Some((2, true))
        );
    }
}
