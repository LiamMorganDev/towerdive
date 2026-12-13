//! CLI flag parsing and startup mode resolution for `towerdive-setup.exe`.
//!
//! Supports both interactive wizard flags (`--manage`, `--uninstall`, `--uninstall-dialog`,
//! `--preview[=<screen>]`) and NSIS-compatible updater switches (`/P`, `/S`, `/UPDATE`, `/R`,
//! `/ARGS ...`) passed by `tauri-plugin-updater`.

use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Install,
    Manage,
    Uninstall,
    Updater,
    Error,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PreviewScreen {
    Welcome,
    Options,
    Installing,
    Done,
    Manage,
    Modify,
    Uninstall,
    Updater,
    Error,
}

impl PreviewScreen {
    pub fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "welcome" => Some(Self::Welcome),
            "options" => Some(Self::Options),
            "installing" => Some(Self::Installing),
            "done" => Some(Self::Done),
            "manage" => Some(Self::Manage),
            "modify" => Some(Self::Modify),
            "uninstall" => Some(Self::Uninstall),
            "updater" => Some(Self::Updater),
            "error" => Some(Self::Error),
            _ => None,
        }
    }

    pub fn window_mode(self) -> Mode {
        match self {
            Self::Welcome | Self::Options | Self::Installing | Self::Done => Mode::Install,
            Self::Manage | Self::Modify => Mode::Manage,
            Self::Uninstall => Mode::Uninstall,
            Self::Updater => Mode::Updater,
            Self::Error => Mode::Error,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct CliArgs {
    pub manage: bool,
    pub uninstall: bool,
    pub uninstall_dialog: bool,
    pub passive: bool,
    pub silent: bool,
    pub update: bool,
    pub restart: bool,
    pub forward_args: Vec<String>,
    pub preview: Option<PreviewScreen>,
    pub install_dir_override: Option<String>,
}

impl CliArgs {
    /// Parses raw process arguments (excluding `argv[0]`).
    pub fn parse<I, S>(iter: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        let raw: Vec<String> = iter.into_iter().map(|s| s.as_ref().to_owned()).collect();
        let mut args = Self::default();
        let mut i = 0;

        while i < raw.len() {
            let arg = raw[i].as_str();
            let lower = arg.to_ascii_lowercase();

            if lower == "/args" {
                args.forward_args = raw[i + 1..].to_vec();
                break;
            }

            if lower == "--manage" {
                args.manage = true;
            } else if lower == "--uninstall" {
                args.uninstall = true;
            } else if lower == "--uninstall-dialog" {
                args.uninstall_dialog = true;
            } else if lower == "/p" {
                args.passive = true;
            } else if lower == "/s" {
                args.silent = true;
            } else if lower == "/update" {
                args.update = true;
            } else if lower == "/r" {
                args.restart = true;
            } else if lower == "--preview" {
                if let Some(next) = raw.get(i + 1)
                    && let Some(screen) = PreviewScreen::parse(next)
                {
                    args.preview = Some(screen);
                    i += 1;
                } else {
                    args.preview = Some(PreviewScreen::Welcome);
                }
            } else if let Some(screen_str) = lower.strip_prefix("--preview=") {
                args.preview =
                    Some(PreviewScreen::parse(screen_str).unwrap_or(PreviewScreen::Welcome));
            } else if let Some(dir) = arg.strip_prefix("/D=").or_else(|| arg.strip_prefix("/d=")) {
                let trimmed = dir.trim().trim_matches('"');
                if !trimmed.is_empty() {
                    args.install_dir_override = Some(trimmed.to_owned());
                }
            } else if lower == "--install-dir"
                && let Some(next) = raw.get(i + 1)
            {
                let trimmed = next.trim().trim_matches('"');
                if !trimmed.is_empty() {
                    args.install_dir_override = Some(trimmed.to_owned());
                }
                i += 1;
            } else if let Some(dir) = arg
                .strip_prefix("--install-dir=")
                .or_else(|| arg.strip_prefix("--INSTALL-DIR="))
            {
                let trimmed = dir.trim().trim_matches('"');
                if !trimmed.is_empty() {
                    args.install_dir_override = Some(trimmed.to_owned());
                }
            }

            i += 1;
        }

        args
    }

    /// Resolves the UI/operation mode given whether towerdive is currently installed.
    pub fn resolve_mode(&self, is_installed: bool) -> Mode {
        if let Some(screen) = self.preview {
            return screen.window_mode();
        }
        if self.uninstall || self.uninstall_dialog {
            return Mode::Uninstall;
        }
        if self.update || self.passive {
            return Mode::Updater;
        }
        if self.manage {
            return if is_installed {
                Mode::Manage
            } else {
                Mode::Install
            };
        }
        if is_installed {
            Mode::Manage
        } else {
            Mode::Install
        }
    }

    /// True when `--uninstall` was passed directly (and not already relocated to `--uninstall-dialog`).
    pub fn should_relocate_for_uninstall(&self) -> bool {
        self.uninstall && !self.uninstall_dialog && self.preview.is_none()
    }

    /// True when running completely headless with no UI window.
    pub fn is_headless(&self) -> bool {
        self.silent && self.preview.is_none()
    }
}

#[cfg(test)]
mod tests {
    use super::{CliArgs, Mode, PreviewScreen};

    #[test]
    fn no_args_switches_on_installed_state() {
        let args = CliArgs::parse::<[&str; 0], _>([]);
        assert_eq!(args.resolve_mode(false), Mode::Install);
        assert_eq!(args.resolve_mode(true), Mode::Manage);
        assert!(!args.is_headless());
    }

    #[test]
    fn manage_falls_back_to_install_when_not_installed() {
        let args = CliArgs::parse(["--manage"]);
        assert_eq!(args.resolve_mode(true), Mode::Manage);
        assert_eq!(args.resolve_mode(false), Mode::Install);
    }

    #[test]
    fn uninstall_and_uninstall_dialog_modes() {
        let u = CliArgs::parse(["--uninstall"]);
        assert_eq!(u.resolve_mode(true), Mode::Uninstall);
        assert!(u.should_relocate_for_uninstall());

        let d = CliArgs::parse(["--uninstall-dialog"]);
        assert_eq!(d.resolve_mode(true), Mode::Uninstall);
        assert!(!d.should_relocate_for_uninstall());

        let silent_u = CliArgs::parse(["--uninstall", "/S"]);
        assert!(silent_u.is_headless());
        assert!(silent_u.should_relocate_for_uninstall());
        assert_eq!(silent_u.resolve_mode(true), Mode::Uninstall);
    }

    #[test]
    fn tauri_updater_passive_flags_and_forwarded_args() {
        let args = CliArgs::parse([
            "/P",
            "/UPDATE",
            "/R",
            "/ARGS",
            "--deep-link",
            "towerdive://auth?code=123",
        ]);
        assert!(args.passive);
        assert!(args.update);
        assert!(args.restart);
        assert!(!args.silent);
        assert_eq!(args.resolve_mode(true), Mode::Updater);
        assert_eq!(args.resolve_mode(false), Mode::Updater);
        assert_eq!(
            args.forward_args,
            vec!["--deep-link", "towerdive://auth?code=123"]
        );
    }

    #[test]
    fn silent_flags_are_case_insensitive() {
        let args = CliArgs::parse(["/s", "/update", "/r", "/d=C:\\Games\\towerdive"]);
        assert!(args.silent);
        assert!(args.update);
        assert!(args.restart);
        assert!(args.is_headless());
        assert_eq!(
            args.install_dir_override.as_deref(),
            Some("C:\\Games\\towerdive")
        );
        assert_eq!(args.resolve_mode(true), Mode::Updater);
    }

    #[test]
    fn preview_flags_parse_all_screens() {
        assert_eq!(
            CliArgs::parse(["--preview"]).preview,
            Some(PreviewScreen::Welcome)
        );
        assert_eq!(
            CliArgs::parse(["--preview=options"]).preview,
            Some(PreviewScreen::Options)
        );
        assert_eq!(
            CliArgs::parse(["--preview=installing"]).preview,
            Some(PreviewScreen::Installing)
        );
        assert_eq!(
            CliArgs::parse(["--preview=done"]).preview,
            Some(PreviewScreen::Done)
        );
        assert_eq!(
            CliArgs::parse(["--preview=manage"]).resolve_mode(false),
            Mode::Manage
        );
        assert_eq!(
            CliArgs::parse(["--preview=uninstall"]).resolve_mode(false),
            Mode::Uninstall
        );
        assert_eq!(
            CliArgs::parse(["--preview=updater"]).resolve_mode(false),
            Mode::Updater
        );
        assert_eq!(
            CliArgs::parse(["--preview=error"]).resolve_mode(false),
            Mode::Error
        );
        assert_eq!(
            CliArgs::parse(["--preview", "updater"]).preview,
            Some(PreviewScreen::Updater)
        );
    }
}
