//! Build import: rune page (D5/D6), item sets (D6), summoner spells (D7). One call per part so the UI can show
//! each part landing and retry only the one that failed. Payloads are mapped in the UI
//! (`packages/ui/src/client/import-map.ts`); this module owns the client-side rules (which page to reuse or
//! replace, keeping the player's other item sets).

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::http::{LcuError, LcuHttp};

/// Every towerdive rune page name starts with this (`towerdive · Ahri Mid`); item sets carried it before 2026-12-14.
pub const PREFIX: &str = "towerdive · ";
const ROLES: [&str; 5] = ["Top", "Jungle", "Mid", "Bottom", "Support"];

/// A towerdive item set title: `<Champion> <Role> #<1-3>`, then optionally ` <item or variant>`
/// (`Ahri Mid #1 Luden's Companion`), or an older `towerdive · …` one.
fn is_our_set_title(title: &str) -> bool {
    if title.starts_with(PREFIX) {
        return true;
    }
    let Some((head, tail)) = title.split_once(" #") else {
        return false;
    };
    let mut n = tail.chars();
    matches!(n.next(), Some('1'..='3'))
        && matches!(n.next(), None | Some(' '))
        && ROLES.iter().any(|r| {
            head.strip_suffix(r)
                .and_then(|c| c.strip_suffix(' '))
                .is_some_and(|c| !c.is_empty())
        })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunePageInput {
    pub name: String,
    pub primary_style_id: i64,
    pub sub_style_id: i64,
    /// 4 primary + 2 secondary in slot order, then 3 shards (offense, flex, defense).
    pub selected_perk_ids: Vec<i64>,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RunesResult {
    /// Name of the player's page that was overwritten because their pages were full (D5), else null.
    pub replaced: Option<String>,
}

/// What to delete before creating the towerdive page.
#[derive(Debug, PartialEq)]
enum PagePlan {
    /// Our own page exists: replace it.
    Reuse(i64),
    /// Pages are full and none is ours: overwrite this one (the selected page when it's editable).
    Replace(i64, String),
    /// A free slot: just create.
    Create,
    /// Pages are full and none can be edited.
    Full,
}

fn plan_page(pages: &[Value], owned: i64) -> PagePlan {
    let deletable = |p: &&Value| p["isDeletable"].as_bool() == Some(true);
    let id = |p: &Value| p["id"].as_i64().unwrap_or(0);
    let name = |p: &Value| p["name"].as_str().unwrap_or("").to_owned();
    if let Some(p) = pages
        .iter()
        .filter(deletable)
        .find(|p| p["name"].as_str().is_some_and(|n| n.starts_with(PREFIX)))
    {
        return PagePlan::Reuse(id(p));
    }
    let custom = pages.iter().filter(deletable).count() as i64;
    if custom < owned {
        return PagePlan::Create;
    }
    // Pages full: the selected page, else (a preset is selected) the first editable one.
    let current = pages
        .iter()
        .filter(deletable)
        .find(|p| p["current"].as_bool() == Some(true));
    match current.or_else(|| pages.iter().find(deletable)) {
        Some(p) => PagePlan::Replace(id(p), name(p)),
        None => PagePlan::Full,
    }
}

pub async fn import_runes(http: &LcuHttp, page: RunePageInput) -> Result<RunesResult, LcuError> {
    if !page.name.starts_with(PREFIX) || page.selected_perk_ids.len() != 9 {
        return Err(LcuError::Rejected {
            message: "bad rune page".into(),
        });
    }
    let pages = http.request("GET", "/lol-perks/v1/pages", None).await?;
    let pages = pages.as_array().cloned().unwrap_or_default();
    let owned = http
        .request("GET", "/lol-perks/v1/inventory", None)
        .await?
        .get("ownedPageCount")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let (delete, replaced) = match plan_page(&pages, owned) {
        PagePlan::Reuse(id) => (Some(id), None),
        PagePlan::Replace(id, name) => (Some(id), Some(name)),
        PagePlan::Create => (None, None),
        PagePlan::Full => {
            return Err(LcuError::Rejected {
                message: "no editable rune page".into(),
            });
        }
    };
    if let Some(id) = delete {
        http.request("DELETE", &format!("/lol-perks/v1/pages/{id}"), None)
            .await?;
    }
    let created = http
        .request(
            "POST",
            "/lol-perks/v1/pages",
            Some(json!({
                "name": page.name,
                "primaryStyleId": page.primary_style_id,
                "subStyleId": page.sub_style_id,
                "selectedPerkIds": page.selected_perk_ids,
                "current": true,
            })),
        )
        .await?;
    if let Some(id) = created["id"].as_i64() {
        http.request("PUT", "/lol-perks/v1/currentpage", Some(json!(id)))
            .await?;
    }
    Ok(RunesResult { replaced })
}

/// Our sets for this champion replace any earlier towerdive sets for it and go first (they also carry
/// `priority`, so the shop lists them on top); the player's own sets stay after them (D6).
fn merge_item_sets(doc: &mut Value, new: Vec<Value>, champion_key: i64) {
    let ours = |s: &Value| {
        s["title"].as_str().is_some_and(is_our_set_title)
            && s["associatedChampions"]
                .as_array()
                .is_some_and(|a| a.iter().any(|c| c.as_i64() == Some(champion_key)))
    };
    let mut sets = new;
    sets.extend(
        doc["itemSets"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|s| !ours(s))
            .cloned(),
    );
    doc["itemSets"] = Value::Array(sets);
}

pub async fn import_item_sets(
    http: &LcuHttp,
    summoner_id: i64,
    champion_key: i64,
    sets: Vec<Value>,
) -> Result<(), LcuError> {
    let titled = |s: &Value| s["title"].as_str().is_some_and(is_our_set_title);
    if sets.is_empty() || !sets.iter().all(titled) {
        return Err(LcuError::Rejected {
            message: "bad item set".into(),
        });
    }
    let path = format!("/lol-item-sets/v1/item-sets/{summoner_id}/sets");
    let mut doc = http.request("GET", &path, None).await?;
    if !doc.is_object() {
        doc = json!({ "itemSets": [] });
    }
    merge_item_sets(&mut doc, sets, champion_key);
    http.request("PUT", &path, Some(doc)).await?;
    Ok(())
}

pub async fn import_spells(http: &LcuHttp, spell1_id: i64, spell2_id: i64) -> Result<(), LcuError> {
    http.request(
        "PATCH",
        "/lol-champ-select/v1/session/my-selection",
        Some(json!({ "spell1Id": spell1_id, "spell2Id": spell2_id })),
    )
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(id: i64, name: &str, deletable: bool, current: bool) -> Value {
        json!({ "id": id, "name": name, "isDeletable": deletable, "current": current })
    }

    #[test]
    fn reuses_our_page() {
        let pages = [
            page(1, "Burst mid", true, true),
            page(2, "towerdive · Zed Mid", true, false),
        ];
        assert_eq!(plan_page(&pages, 2), PagePlan::Reuse(2));
    }

    #[test]
    fn creates_when_a_slot_is_free() {
        let pages = [
            page(9, "Preset", false, false),
            page(1, "Burst mid", true, true),
        ];
        assert_eq!(plan_page(&pages, 2), PagePlan::Create);
    }

    #[test]
    fn pages_full_replaces_the_selected_page() {
        let pages = [
            page(9, "Preset", false, false),
            page(1, "Tank", true, false),
            page(2, "Burst mid", true, true),
        ];
        assert_eq!(
            plan_page(&pages, 2),
            PagePlan::Replace(2, "Burst mid".into())
        );
    }

    #[test]
    fn pages_full_with_a_preset_selected_replaces_the_first_editable() {
        let pages = [page(9, "Preset", false, true), page(1, "Tank", true, false)];
        assert_eq!(plan_page(&pages, 1), PagePlan::Replace(1, "Tank".into()));
        assert_eq!(
            plan_page(&[page(9, "Preset", false, true)], 0),
            PagePlan::Full
        );
    }

    #[test]
    fn item_sets_replace_only_our_sets_for_that_champion() {
        let mut doc = json!({ "accountId": 7, "itemSets": [
            { "title": "My Ahri", "associatedChampions": [103] },
            { "title": "towerdive · Ahri Top", "associatedChampions": [103] },
            { "title": "Ahri Support #2 Zaz'Zak's Realmspike", "associatedChampions": [103] },
            { "title": "Zed Mid #1", "associatedChampions": [238] },
        ]});
        merge_item_sets(
            &mut doc,
            vec![
                json!({ "title": "Ahri Mid #1", "associatedChampions": [103] }),
                json!({ "title": "Ahri Mid #2", "associatedChampions": [103] }),
            ],
            103,
        );
        let titles: Vec<&str> = doc["itemSets"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["title"].as_str().unwrap())
            .collect();
        assert_eq!(
            titles,
            ["Ahri Mid #1", "Ahri Mid #2", "My Ahri", "Zed Mid #1"]
        );
        assert_eq!(doc["accountId"], 7);
    }

    #[test]
    fn our_set_titles() {
        for t in [
            "Ahri Mid #1 Luden's Companion",
            "Miss Fortune Bottom #3 Burst",
            "Kai'Sa Bottom #2",
            "towerdive · Ahri Mid",
        ] {
            assert!(is_our_set_title(t), "{t}");
        }
        for t in [
            "My Ahri",
            "Ahri Mid #4 Shadowflame",
            "Ahri Mid #12",
            "Ahri Lane #1",
            "Mid #1",
            "Ahri Mid build",
        ] {
            assert!(!is_our_set_title(t), "{t}");
        }
    }
}
