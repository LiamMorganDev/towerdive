//! Finding the running League client: its port and auth token.
//!
//! 1. `lockfile` in each install dir (`RiotClientInstalls.json` `associated_client` keys + the default dir).
//! 2. Fallback: the `LeagueClientUx.exe` command line (`--app-port`, `--remoting-auth-token`), asked from
//!    Windows via a WMI `Win32_Process` query. We never open the process or read its memory (SPEC §5).

use std::path::{Path, PathBuf};

pub const INSTALLS_JSON: &str = "C:/ProgramData/Riot Games/RiotClientInstalls.json";
pub const DEFAULT_INSTALL_DIR: &str = "C:/Riot Games/League of Legends";

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    Lockfile,
    Process,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Credentials {
    pub port: u16,
    pub token: String,
    pub source: Source,
}

/// `LeagueClient:<pid>:<port>:<token>:<protocol>`.
pub fn parse_lockfile(text: &str) -> Option<Credentials> {
    let parts: Vec<&str> = text.trim().split(':').collect();
    let [_name, _pid, port, token, protocol] = parts.as_slice() else {
        return None;
    };
    if *protocol != "https" || token.is_empty() {
        return None;
    }
    Some(Credentials {
        port: port.parse().ok().filter(|p| *p != 0)?,
        token: (*token).to_owned(),
        source: Source::Lockfile,
    })
}

/// Install dirs from `RiotClientInstalls.json` (`associated_client` keys), sorted (serde_json map order).
pub fn parse_installs_json(text: &str) -> Vec<PathBuf> {
    let Ok(json) = serde_json::from_str::<serde_json::Value>(text) else {
        return Vec::new();
    };
    json.get("associated_client")
        .and_then(|v| v.as_object())
        .map(|m| m.keys().map(PathBuf::from).collect())
        .unwrap_or_default()
}

/// The Riot Client launcher (`rc_live`, else `rc_default`) from `RiotClientInstalls.json`, for "Open League".
pub fn riot_client_exe(text: &str) -> Option<PathBuf> {
    let json = serde_json::from_str::<serde_json::Value>(text).ok()?;
    ["rc_live", "rc_default"]
        .iter()
        .find_map(|k| json.get(*k)?.as_str().filter(|p| !p.is_empty()))
        .map(PathBuf::from)
}

/// Install dirs to look for a lockfile in: the installs file's dirs, then the default, deduplicated
/// (case- and slash-insensitive, Windows paths).
pub fn candidate_dirs(installs_json: Option<&str>) -> Vec<PathBuf> {
    let mut dirs = installs_json.map(parse_installs_json).unwrap_or_default();
    dirs.push(PathBuf::from(DEFAULT_INSTALL_DIR));
    let mut seen = Vec::new();
    dirs.retain(|d| {
        let key = d
            .to_string_lossy()
            .replace('\\', "/")
            .trim_end_matches('/')
            .to_lowercase();
        if seen.contains(&key) {
            false
        } else {
            seen.push(key);
            true
        }
    });
    dirs
}

/// `--app-port=<n>` and `--remoting-auth-token=<t>` from a `LeagueClientUx.exe` command line.
pub fn parse_cmdline(cmdline: &str) -> Option<Credentials> {
    let port = arg_value(cmdline, "--app-port=")?
        .parse()
        .ok()
        .filter(|p| *p != 0)?;
    let token = arg_value(cmdline, "--remoting-auth-token=")?;
    if token.is_empty() {
        return None;
    }
    Some(Credentials {
        port,
        token: token.to_owned(),
        source: Source::Process,
    })
}

fn arg_value<'a>(cmdline: &'a str, flag: &str) -> Option<&'a str> {
    let start = cmdline.find(flag)? + flag.len();
    let rest = &cmdline[start..];
    let end = rest
        .find(|c: char| c == '"' || c.is_whitespace())
        .unwrap_or(rest.len());
    Some(&rest[..end])
}

/// Reads the lockfile in each candidate dir; first valid one wins. Blocking (file IO).
pub fn find_lockfile() -> Option<Credentials> {
    let installs = std::fs::read_to_string(INSTALLS_JSON).ok();
    candidate_dirs(installs.as_deref())
        .iter()
        .find_map(|dir| read_lockfile(dir))
}

fn read_lockfile(dir: &Path) -> Option<Credentials> {
    parse_lockfile(&std::fs::read_to_string(dir.join("lockfile")).ok()?)
}

/// Asks Windows (WMI) for `LeagueClientUx.exe`'s command line. Blocking (COM call).
#[cfg(windows)]
pub fn find_process() -> Option<Credentials> {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Proc {
        command_line: Option<String>,
    }
    let wmi = wmi::WMIConnection::new().ok()?;
    let rows: Vec<Proc> = wmi
        .raw_query("SELECT CommandLine FROM Win32_Process WHERE Name = 'LeagueClientUx.exe'")
        .ok()?;
    rows.iter()
        .find_map(|r| parse_cmdline(r.command_line.as_deref()?))
}

#[cfg(not(windows))]
pub fn find_process() -> Option<Credentials> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lockfile_parses() {
        let c = parse_lockfile("LeagueClient:30592:49309:AbC-dEf_123:https\n").unwrap();
        assert_eq!(
            c,
            Credentials {
                port: 49309,
                token: "AbC-dEf_123".into(),
                source: Source::Lockfile
            }
        );
    }

    #[test]
    fn lockfile_rejects_bad_input() {
        assert!(parse_lockfile("").is_none());
        assert!(parse_lockfile("LeagueClient:1:notaport:tok:https").is_none());
        assert!(parse_lockfile("LeagueClient:1:0:tok:https").is_none());
        assert!(parse_lockfile("LeagueClient:1:123::https").is_none());
        assert!(parse_lockfile("LeagueClient:1:123:tok:http").is_none());
        assert!(parse_lockfile("LeagueClient:1:123:tok").is_none());
    }

    const INSTALLS: &str = r#"{
        "associated_client": {
            "C:/Riot Games/League of Legends/": "C:/Riot Games/Riot Client/RiotClientServices.exe",
            "D:/Riot Games/League of Legends/": "D:/Riot Games/Riot Client/RiotClientServices.exe"
        },
        "rc_default": "C:/Riot Games/Riot Client/RiotClientServices.exe"
    }"#;

    #[test]
    fn riot_client_exe_prefers_live() {
        assert_eq!(
            riot_client_exe(r#"{"rc_default":"C:/a.exe","rc_live":"C:/b.exe"}"#),
            Some(PathBuf::from("C:/b.exe"))
        );
        assert_eq!(
            riot_client_exe(r#"{"rc_default":"C:/a.exe"}"#),
            Some(PathBuf::from("C:/a.exe"))
        );
        assert_eq!(riot_client_exe("{}"), None);
    }

    #[test]
    fn installs_json_lists_associated_dirs() {
        assert_eq!(
            parse_installs_json(INSTALLS),
            vec![
                PathBuf::from("C:/Riot Games/League of Legends/"),
                PathBuf::from("D:/Riot Games/League of Legends/")
            ]
        );
        assert!(parse_installs_json("not json").is_empty());
        assert!(parse_installs_json(r#"{"rc_default":"x"}"#).is_empty());
    }

    #[test]
    fn candidate_dirs_add_default_once() {
        // The default dir is already listed (trailing slash, different case): not repeated.
        let dirs = candidate_dirs(Some(&INSTALLS.replace(
            "C:/Riot Games/League of Legends/",
            r"c:\\riot games\\league of legends\\", // JSON-escaped backslashes
        )));
        assert_eq!(dirs.len(), 2);
        assert!(dirs.contains(&PathBuf::from("D:/Riot Games/League of Legends/")));
        // No installs file: just the default.
        assert_eq!(
            candidate_dirs(None),
            vec![PathBuf::from(DEFAULT_INSTALL_DIR)]
        );
        // Other dirs only: default appended last.
        let dirs = candidate_dirs(Some(r#"{"associated_client":{"E:/Games/LoL/":"x"}}"#));
        assert_eq!(
            dirs,
            vec![
                PathBuf::from("E:/Games/LoL/"),
                PathBuf::from(DEFAULT_INSTALL_DIR)
            ]
        );
    }

    #[test]
    fn cmdline_parses_quoted_and_bare() {
        let quoted = r#""C:/Riot Games/League of Legends/LeagueClientUx.exe" "--riotclient-auth-token=x" "--riotclient-app-port=1" "--app-port=49309" "--remoting-auth-token=AbC_12-3" "--install-directory=C:/Riot Games/League of Legends""#;
        assert_eq!(
            parse_cmdline(quoted),
            Some(Credentials {
                port: 49309,
                token: "AbC_12-3".into(),
                source: Source::Process
            })
        );
        let bare = "LeagueClientUx.exe --remoting-auth-token=tok --app-port=5000";
        assert_eq!(
            parse_cmdline(bare).map(|c| (c.port, c.token)),
            Some((5000, "tok".into()))
        );
    }

    #[test]
    fn cmdline_needs_both_args() {
        assert!(parse_cmdline("LeagueClientUx.exe --app-port=5000").is_none());
        assert!(parse_cmdline("LeagueClientUx.exe --remoting-auth-token=tok").is_none());
        assert!(
            parse_cmdline("LeagueClientUx.exe --app-port=x --remoting-auth-token=tok").is_none()
        );
        assert!(parse_cmdline(r#""--app-port=5000" "--remoting-auth-token=""#).is_none());
    }

    #[test]
    fn riotclient_port_is_not_mistaken_for_app_port() {
        let c = parse_cmdline(
            r#""--riotclient-app-port=1111" "--remoting-auth-token=t" "--app-port=2222""#,
        )
        .unwrap();
        assert_eq!(c.port, 2222);
    }

    /// Needs a running client: `cargo test -- --ignored live_`.
    #[test]
    #[ignore]
    fn live_process_and_lockfile_agree() {
        let process = find_process().expect("LeagueClientUx.exe found via WMI");
        let lockfile = find_lockfile().expect("lockfile found");
        assert_eq!(process.port, lockfile.port);
        // The tokens can differ (seen 2026-12-11); the client accepts both, so the process one must authenticate.
        let phase = tauri::async_runtime::block_on(crate::lcu::http::LcuHttp::new(&process).send(
            "GET",
            "/lol-gameflow/v1/gameflow-phase",
            None,
        ));
        assert!(phase.is_ok(), "{phase:?}");
    }
}
