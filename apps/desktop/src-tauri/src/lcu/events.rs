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

/// WAMP SUBSCRIBE messages (opcode 5) for the three topics.
pub fn subscribe_messages() -> Vec<String> {
    [URI_PHASE, URI_CHAMP_SELECT, URI_SUMMONER]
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
    pub queue_id: Option<i64>,
    pub is_custom_game: bool,
    pub allies: Vec<SlotAlly>,
    pub enemies: Vec<SlotEnemy>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotAlly {
    pub cell_id: i64,
    pub champion_id: Option<i64>,
    pub pick_intent_champion_id: Option<i64>,
    pub assigned_position: Option<String>,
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

    // The local player's pick action (last one wins: some modes re-open picks).
    let my_pick = s
        .get("actions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_array)
        .flatten()
        .rfind(|a| a["actorCellId"].as_i64() == Some(local) && a["type"] == "pick");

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
                  "spell1Id": 4, "spell2Id": 14, "puuid": "my-puuid" }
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
            ("euw", "EUW1"),
        ] {
            assert_eq!(platform_from_region(region), Some(platform), "{region}");
        }
        assert_eq!(platform_from_region("PBE"), None);
        assert_eq!(platform_from_region("SG2"), None);
    }
}
