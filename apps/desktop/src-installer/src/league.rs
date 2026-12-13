//! Informational League of Legends installation detection.
//!
//! Reads `C:/ProgramData/Riot Games/RiotClientInstalls.json` (`associated_client` keys)
//! plus the default fallback `C:/Riot Games/League of Legends` and checks for `LeagueClient.exe`.
//! Never blocks installation.

use std::fs;
use std::path::{Path, PathBuf};

pub const INSTALLS_JSON: &str = "C:/ProgramData/Riot Games/RiotClientInstalls.json";
pub const DEFAULT_LEAGUE_DIR: &str = "C:/Riot Games/League of Legends";
pub const LEAGUE_CLIENT_EXE: &str = "LeagueClient.exe";

/// Extracts candidate League directories from `RiotClientInstalls.json` (`associated_client` keys).
pub fn parse_installs_json(text: &str) -> Vec<PathBuf> {
    let Ok(json) = serde_json::from_str::<serde_json::Value>(text) else {
        return Vec::new();
    };
    json.get("associated_client")
        .and_then(|v| v.as_object())
        .map(|map| map.keys().map(PathBuf::from).collect())
        .unwrap_or_default()
}

/// Candidate League directories: `associated_client` keys from `RiotClientInstalls.json`,
/// followed by the default install path, deduplicated case- and slash-insensitively.
pub fn candidate_dirs(installs_json: Option<&str>) -> Vec<PathBuf> {
    let mut dirs = installs_json.map(parse_installs_json).unwrap_or_default();
    dirs.push(PathBuf::from(DEFAULT_LEAGUE_DIR));

    let mut seen = Vec::new();
    dirs.retain(|dir| {
        let key = dir
            .to_string_lossy()
            .replace('\\', "/")
            .trim_end_matches('/')
            .to_ascii_lowercase();
        if key.is_empty() || seen.contains(&key) {
            false
        } else {
            seen.push(key);
            true
        }
    });
    dirs
}

/// Returns the first directory in `dirs` containing `LeagueClient.exe`, formatted with backslashes.
pub fn detect_in_dirs<P: AsRef<Path>>(dirs: &[P]) -> Option<String> {
    for dir in dirs {
        let candidate = dir.as_ref();
        if candidate.join(LEAGUE_CLIENT_EXE).is_file() {
            let display = candidate
                .to_string_lossy()
                .replace('/', "\\")
                .trim_end_matches('\\')
                .to_owned();
            return Some(display);
        }
    }
    None
}

/// Detects an existing League of Legends installation on this machine.
pub fn detect_league() -> Option<String> {
    let installs_text = fs::read_to_string(INSTALLS_JSON).ok();
    let dirs = candidate_dirs(installs_text.as_deref());
    detect_in_dirs(&dirs)
}

#[cfg(test)]
mod tests {
    use super::{DEFAULT_LEAGUE_DIR, LEAGUE_CLIENT_EXE, candidate_dirs, detect_in_dirs};
    use std::fs;
    use std::path::PathBuf;

    #[test]
    fn parses_and_deduplicates_candidate_dirs() {
        let json = r#"{
            "associated_client": {
                "D:/Games/Riot Games/League of Legends/": "C:/Riot Games/Riot Client/RiotClientServices.exe",
                "c:\\riot games\\league of legends\\": "C:/Riot Games/Riot Client/RiotClientServices.exe"
            }
        }"#;
        let dirs = candidate_dirs(Some(json));
        assert_eq!(dirs.len(), 2);
        assert!(
            dirs.iter()
                .any(|d| d.to_string_lossy().contains("D:/Games/Riot Games"))
        );
    }

    #[test]
    fn malformed_json_still_falls_back_to_default() {
        let dirs = candidate_dirs(Some("{not json"));
        assert_eq!(dirs, vec![PathBuf::from(DEFAULT_LEAGUE_DIR)]);
    }

    #[test]
    fn detects_directory_containing_league_client_exe() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let empty_dir = tmp.path().join("empty");
        let league_dir = tmp.path().join("League of Legends");
        fs::create_dir_all(&empty_dir).expect("mkdir empty");
        fs::create_dir_all(&league_dir).expect("mkdir league");
        fs::write(league_dir.join(LEAGUE_CLIENT_EXE), b"mz").expect("write exe");

        let found = detect_in_dirs(&[empty_dir.as_path(), league_dir.as_path()]);
        assert_eq!(found, Some(league_dir.to_string_lossy().replace('/', "\\")));
    }

    #[test]
    fn returns_none_when_no_dir_has_league_client_exe() {
        let tmp = tempfile::tempdir().expect("tempdir");
        assert_eq!(detect_in_dirs(&[tmp.path()]), None);
    }
}
