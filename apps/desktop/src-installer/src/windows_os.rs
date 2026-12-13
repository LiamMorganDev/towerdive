//! Windows OS integration: HKCU registry, COM `.lnk` shortcuts, DWM window styling,
//! WebView2 runtime check/bootstrap, running process shutdown, keyring cleanup, and
//! self-relocation for uninstall.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

pub const APP_ID: &str = "online.mayzr.towerdive";
pub const APP_NAME: &str = "towerdive";
pub const APP_EXE: &str = "towerdive.exe";
pub const SETUP_EXE: &str = "towerdive-setup.exe";
pub const ICON_FILE: &str = "icon.ico";
pub const LEGACY_UNINSTALL_EXE: &str = "uninstall.exe";
pub const URL_INFO_ABOUT: &str = "https://towerdive.mayzr.online";

pub const REG_APP_KEY: &str = r"Software\towerdive";
pub const REG_UNINSTALL_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Uninstall\online.mayzr.towerdive";
pub const REG_LEGACY_UNINSTALL_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Uninstall\towerdive";
pub const REG_PROTOCOL_KEY: &str = r"Software\Classes\towerdive";
pub const REG_RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

pub const KEYRING_SERVICE: &str = "towerdive";
pub const KEYRING_USER: &str = "session";

const WEBVIEW2_BOOTSTRAPPER_URL: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
const WEBVIEW2_KEY_WOW64: &str =
    r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
const WEBVIEW2_KEY_NATIVE: &str =
    r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InstalledState {
    pub install_dir: PathBuf,
    pub version: String,
    pub desktop_shortcut: bool,
    pub start_with_windows: bool,
}

#[derive(Clone, Debug)]
pub struct RegistryInstallRecord {
    pub install_dir: PathBuf,
    pub version: String,
    pub desktop_shortcut: bool,
    pub start_with_windows: bool,
    pub estimated_size_kb: u32,
}

/// Normalizes a Windows path for case- and separator-insensitive comparison.
pub fn normalize_windows_path(path: &Path) -> String {
    let s = path.to_string_lossy().replace('/', "\\");
    let stripped = s.strip_prefix(r"\\?\").unwrap_or(&s);
    stripped.trim_end_matches('\\').to_ascii_lowercase()
}

/// Same file? Canonicalizes first so 8.3 short names (`RUNNER~1`) match long ones; falls back to the raw path when it doesn't exist.
pub fn same_windows_path(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| {
        normalize_windows_path(&std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf()))
    };
    norm(a) == norm(b)
}

/// Returns true if `candidate` is located inside `dir` (or equals `dir`).
pub fn is_path_inside_dir(candidate: &Path, dir: &Path) -> bool {
    let cand = normalize_windows_path(candidate);
    let base = normalize_windows_path(dir);
    if base.is_empty() || cand.is_empty() {
        return false;
    }
    cand == base
        || (cand.len() > base.len()
            && cand.starts_with(&base)
            && cand.as_bytes().get(base.len()) == Some(&b'\\'))
}

/// Default per-user install folder: `%LOCALAPPDATA%\towerdive`.
pub fn default_install_dir() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA")
        && !local.trim().is_empty()
    {
        return PathBuf::from(local).join(APP_NAME);
    }
    if let Ok(profile) = std::env::var("USERPROFILE")
        && !profile.trim().is_empty()
    {
        return PathBuf::from(profile)
            .join("AppData")
            .join("Local")
            .join(APP_NAME);
    }
    PathBuf::from(r"C:\Users\Public").join(APP_NAME)
}

/// Per-user Tauri data directories removed ONLY when user opts into "Also remove local settings & sign-in".
pub fn user_data_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA")
        && !local.trim().is_empty()
    {
        dirs.push(PathBuf::from(local).join(APP_ID));
    }
    if let Ok(roaming) = std::env::var("APPDATA")
        && !roaming.trim().is_empty()
    {
        let p = PathBuf::from(roaming).join(APP_ID);
        if !dirs
            .iter()
            .any(|d| normalize_windows_path(d) == normalize_windows_path(&p))
        {
            dirs.push(p);
        }
    }
    dirs
}

/// Copies the current installer executable into `%TEMP%\towerdive-uninstall-<pid>\towerdive-setup.exe`
/// and launches it with `--uninstall-dialog` (+ `/S` if silent) when running from inside `install_dir`.
/// Returns `Ok(true)` if relocated (caller should exit immediately), `Ok(false)` if not inside `install_dir`.
pub fn maybe_relocate_for_uninstall(install_dir: &Path, silent: bool) -> Result<bool, String> {
    let current_exe = std::env::current_exe()
        .map_err(|e| format!("Failed to determine current executable path: {e}"))?;
    if !is_path_inside_dir(&current_exe, install_dir) {
        return Ok(false);
    }

    let pid = std::process::id();
    let temp_dir = std::env::temp_dir().join(format!("towerdive-uninstall-{pid}"));
    fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("Failed to create temporary uninstall directory: {e}"))?;

    let temp_exe = temp_dir.join(SETUP_EXE);
    fs::copy(&current_exe, &temp_exe)
        .map_err(|e| format!("Failed to copy uninstaller to temp folder: {e}"))?;

    let mut cmd = Command::new(&temp_exe);
    cmd.arg("--uninstall-dialog");
    cmd.arg("--install-dir");
    cmd.arg(install_dir);
    if silent {
        cmd.arg("/S");
    }
    cmd.spawn()
        .map_err(|e| format!("Failed to launch relocated uninstaller: {e}"))?;

    Ok(true)
}

/// Launches the installed `towerdive.exe` with optional forwarded CLI arguments.
pub fn launch_installed_app(install_dir: &Path, forward_args: &[String]) -> Result<(), String> {
    let exe = install_dir.join(APP_EXE);
    if !exe.is_file() {
        return Err(format!("{} was not found.", exe.display()));
    }
    Command::new(&exe)
        .args(forward_args)
        .current_dir(install_dir)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to start {}: {e}", exe.display()))
}

// ---------------------------------------------------------------------------
// Windows-specific implementation
// ---------------------------------------------------------------------------

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, MAX_PATH, PROPERTYKEY, WPARAM};
    use windows::Win32::Graphics::Dwm::{
        DWMWA_BORDER_COLOR, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute,
    };
    use windows::Win32::Storage::FileSystem::{
        FILE_ATTRIBUTE_REPARSE_POINT, GetFileAttributesW, INVALID_FILE_ATTRIBUTES,
        MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH, MoveFileExW,
    };
    use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
        CoTaskMemFree, CoUninitialize, IPersistFile, STGM_READ,
    };
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
        PROCESS_TERMINATE, QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject,
    };
    use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
    use windows::Win32::UI::Shell::{
        FOLDERID_Desktop, FOLDERID_Programs, IShellLinkW, KF_FLAG_DEFAULT, SHGetKnownFolderPath,
        SLGP_RAWPATH, ShellLink,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowThreadProcessId, IDOK, MB_ICONINFORMATION, MB_OKCANCEL, MessageBoxW,
        PostMessageW, WM_CLOSE,
    };
    use windows::core::{BOOL, GUID, HSTRING, Interface, PCWSTR, PWSTR};
    use winreg::RegKey;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const PKEY_APP_USER_MODEL_ID: PROPERTYKEY = PROPERTYKEY {
        fmtid: GUID::from_u128(0x9F4C2855_9F79_4B39_A8D0_E1D42DE1D5F3),
        pid: 5,
    };

    struct ComGuard {
        should_uninit: bool,
    }

    impl ComGuard {
        fn init() -> Self {
            // SAFETY: Single-threaded STA init for COM shell interfaces on current thread.
            let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
            // S_OK (0) or S_FALSE (1) means we must pair with CoUninitialize.
            // RPC_E_CHANGED_MODE means COM is already initialized in MTA on this thread.
            Self {
                should_uninit: hr.is_ok(),
            }
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.should_uninit {
                // SAFETY: Paired with successful CoInitializeEx on this thread.
                unsafe { CoUninitialize() };
            }
        }
    }

    fn to_wide_null(s: &OsStr) -> Vec<u16> {
        s.encode_wide().chain(std::iter::once(0)).collect()
    }

    pub fn apply_dwm_styling(hwnd_raw: isize) {
        let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
        let corner = DWMWCP_ROUND;
        // #45475a in Windows COLORREF (0x00BBGGRR): R=0x45, G=0x47, B=0x5a.
        let border_color: u32 = 0x005a_4745;

        // SAFETY: Valid HWND and matching attribute sizes; ignored on pre-Win11 builds.
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                (&raw const corner).cast(),
                size_of_val(&corner) as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_BORDER_COLOR,
                (&raw const border_color).cast(),
                size_of_val(&border_color) as u32,
            );
        }
    }

    pub fn is_webview2_installed() -> bool {
        let checks = [
            (HKEY_LOCAL_MACHINE, WEBVIEW2_KEY_WOW64),
            (HKEY_LOCAL_MACHINE, WEBVIEW2_KEY_NATIVE),
            (HKEY_CURRENT_USER, WEBVIEW2_KEY_NATIVE),
            (HKEY_CURRENT_USER, WEBVIEW2_KEY_WOW64),
        ];
        for (hive, subkey) in checks {
            if let Ok(key) = RegKey::predef(hive).open_subkey_with_flags(subkey, KEY_READ)
                && let Ok(pv) = key.get_value::<String, _>("pv")
            {
                let trimmed = pv.trim();
                if !trimmed.is_empty() && trimmed != "0.0.0.0" {
                    return true;
                }
            }
        }
        false
    }

    pub fn ensure_webview2(silent: bool) -> Result<(), String> {
        if is_webview2_installed() {
            return Ok(());
        }

        if !silent {
            let title = HSTRING::from("towerdive Setup");
            let text = HSTRING::from(
                "towerdive Setup requires the Microsoft Edge WebView2 Runtime.\n\nClick OK to download and install it automatically.",
            );
            // SAFETY: Valid UTF-16 null-terminated strings passed to MessageBoxW.
            let choice =
                unsafe { MessageBoxW(None, &text, &title, MB_OKCANCEL | MB_ICONINFORMATION) };
            if choice != IDOK {
                return Err("Microsoft Edge WebView2 Runtime installation was cancelled.".into());
            }
        }

        let bootstrapper = std::env::temp_dir().join(format!(
            "towerdive-webview2-bootstrapper-{}.exe",
            std::process::id()
        ));

        let dl_status = Command::new("curl.exe")
            .args(["-fsSL", "--retry", "2", "-o"])
            .arg(&bootstrapper)
            .arg(WEBVIEW2_BOOTSTRAPPER_URL)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Failed to invoke curl.exe to download WebView2 Runtime: {e}"))?;

        if !dl_status.success() || !bootstrapper.is_file() {
            let _ = fs::remove_file(&bootstrapper);
            return Err(
                "Could not download the Microsoft Edge WebView2 Runtime. Check your internet connection and try again."
                    .into(),
            );
        }

        let install_status = Command::new(&bootstrapper)
            .args(["/silent", "/install"])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Failed to launch WebView2 Runtime bootstrapper: {e}"))?;

        let _ = fs::remove_file(&bootstrapper);

        if !install_status.success() && !is_webview2_installed() {
            return Err(format!(
                "Microsoft Edge WebView2 Runtime installer exited with status {}.",
                install_status
                    .code()
                    .map_or_else(|| "unknown".into(), |c| c.to_string())
            ));
        }

        if is_webview2_installed() {
            Ok(())
        } else {
            Err("WebView2 Runtime still appears unavailable after installation.".into())
        }
    }

    pub fn read_installed_state() -> Option<InstalledState> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);

        if let Ok(key) = hkcu.open_subkey_with_flags(REG_APP_KEY, KEY_READ)
            && let Ok(loc) = key.get_value::<String, _>("InstallLocation")
        {
            let dir = PathBuf::from(loc.trim());
            if dir.join(APP_EXE).is_file() {
                let version = key.get_value::<String, _>("Version").unwrap_or_default();
                let desktop_shortcut = key
                    .get_value::<u32, _>("DesktopShortcut")
                    .map(|v| v != 0)
                    .unwrap_or(true);
                let start_with_windows = key
                    .get_value::<u32, _>("StartWithWindows")
                    .map(|v| v != 0)
                    .unwrap_or(false);
                return Some(InstalledState {
                    install_dir: dir,
                    version,
                    desktop_shortcut,
                    start_with_windows,
                });
            }
        }

        // Fallback: detect legacy stock-NSIS install for smooth first-time upgrade.
        for uninstall_subkey in [REG_UNINSTALL_KEY, REG_LEGACY_UNINSTALL_KEY] {
            if let Ok(key) = hkcu.open_subkey_with_flags(uninstall_subkey, KEY_READ)
                && let Ok(loc) = key.get_value::<String, _>("InstallLocation")
            {
                let dir = PathBuf::from(loc.trim());
                if dir.join(APP_EXE).is_file() {
                    let version = key
                        .get_value::<String, _>("DisplayVersion")
                        .unwrap_or_default();
                    let start_with_windows = hkcu
                        .open_subkey_with_flags(REG_RUN_KEY, KEY_READ)
                        .ok()
                        .and_then(|run| run.get_value::<String, _>(APP_NAME).ok())
                        .is_some();
                    let desktop_shortcut = desktop_shortcut_path().is_file();
                    return Some(InstalledState {
                        install_dir: dir,
                        version,
                        desktop_shortcut,
                        start_with_windows,
                    });
                }
            }
        }

        None
    }

    pub fn write_install_registry(record: &RegistryInstallRecord) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let dir_str = record.install_dir.to_string_lossy().replace('/', "\\");
        let dir_clean = dir_str.trim_end_matches('\\');
        let app_exe = format!(r"{dir_clean}\{APP_EXE}");
        let setup_exe = format!(r"{dir_clean}\{SETUP_EXE}");
        let icon_path = format!(r"{dir_clean}\{ICON_FILE}");

        // 1. HKCU\Software\towerdive
        let (app_key, _) = hkcu
            .create_subkey(REG_APP_KEY)
            .map_err(|e| format!("Failed to write HKCU\\{REG_APP_KEY}: {e}"))?;
        app_key
            .set_value("InstallLocation", &dir_clean)
            .map_err(|e| format!("Failed to set InstallLocation: {e}"))?;
        app_key
            .set_value("Version", &record.version)
            .map_err(|e| format!("Failed to set Version: {e}"))?;
        app_key
            .set_value("DesktopShortcut", &u32::from(record.desktop_shortcut))
            .map_err(|e| format!("Failed to set DesktopShortcut: {e}"))?;
        app_key
            .set_value("StartWithWindows", &u32::from(record.start_with_windows))
            .map_err(|e| format!("Failed to set StartWithWindows: {e}"))?;

        // 2. HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\online.mayzr.towerdive
        let (uninstall_key, _) = hkcu
            .create_subkey(REG_UNINSTALL_KEY)
            .map_err(|e| format!("Failed to write HKCU\\{REG_UNINSTALL_KEY}: {e}"))?;
        uninstall_key
            .set_value("DisplayName", &APP_NAME)
            .map_err(|e| format!("Failed to set DisplayName: {e}"))?;
        uninstall_key
            .set_value("DisplayVersion", &record.version)
            .map_err(|e| format!("Failed to set DisplayVersion: {e}"))?;
        uninstall_key
            .set_value("Publisher", &APP_NAME)
            .map_err(|e| format!("Failed to set Publisher: {e}"))?;
        uninstall_key
            .set_value("InstallLocation", &dir_clean)
            .map_err(|e| format!("Failed to set Uninstall InstallLocation: {e}"))?;
        uninstall_key
            .set_value("DisplayIcon", &format!("{icon_path},0"))
            .map_err(|e| format!("Failed to set DisplayIcon: {e}"))?;
        uninstall_key
            .set_value("UninstallString", &format!("\"{setup_exe}\" --uninstall"))
            .map_err(|e| format!("Failed to set UninstallString: {e}"))?;
        uninstall_key
            .set_value("ModifyPath", &format!("\"{setup_exe}\" --manage"))
            .map_err(|e| format!("Failed to set ModifyPath: {e}"))?;
        uninstall_key
            .set_value(
                "QuietUninstallString",
                &format!("\"{setup_exe}\" --uninstall /S"),
            )
            .map_err(|e| format!("Failed to set QuietUninstallString: {e}"))?;
        uninstall_key
            .set_value("EstimatedSize", &record.estimated_size_kb)
            .map_err(|e| format!("Failed to set EstimatedSize: {e}"))?;
        uninstall_key
            .set_value("URLInfoAbout", &URL_INFO_ABOUT)
            .map_err(|e| format!("Failed to set URLInfoAbout: {e}"))?;

        // Clean up legacy stock-NSIS Uninstall key if present.
        let _ = hkcu.delete_subkey_all(REG_LEGACY_UNINSTALL_KEY);

        // 3. HKCU\Software\Classes\towerdive (deep-link protocol)
        let (proto_key, _) = hkcu
            .create_subkey(REG_PROTOCOL_KEY)
            .map_err(|e| format!("Failed to write HKCU\\{REG_PROTOCOL_KEY}: {e}"))?;
        proto_key
            .set_value("", &"URL:towerdive Protocol")
            .map_err(|e| format!("Failed to set protocol description: {e}"))?;
        proto_key
            .set_value("URL Protocol", &"")
            .map_err(|e| format!("Failed to set URL Protocol marker: {e}"))?;

        let (proto_icon, _) = proto_key
            .create_subkey("DefaultIcon")
            .map_err(|e| format!("Failed to create protocol DefaultIcon key: {e}"))?;
        proto_icon
            .set_value("", &format!("{app_exe},0"))
            .map_err(|e| format!("Failed to set protocol DefaultIcon: {e}"))?;

        let (proto_cmd, _) = proto_key
            .create_subkey(r"shell\open\command")
            .map_err(|e| format!("Failed to create protocol command key: {e}"))?;
        proto_cmd
            .set_value("", &format!("\"{app_exe}\" \"%1\""))
            .map_err(|e| format!("Failed to set protocol command: {e}"))?;

        // 4. HKCU\Software\Microsoft\Windows\CurrentVersion\Run
        set_startup_registry(&record.install_dir, record.start_with_windows)?;

        Ok(())
    }

    pub fn update_options_registry(
        install_dir: &Path,
        desktop_shortcut: bool,
        start_with_windows: bool,
    ) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (app_key, _) = hkcu
            .create_subkey(REG_APP_KEY)
            .map_err(|e| format!("Failed to open HKCU\\{REG_APP_KEY}: {e}"))?;
        app_key
            .set_value("DesktopShortcut", &u32::from(desktop_shortcut))
            .map_err(|e| format!("Failed to update DesktopShortcut: {e}"))?;
        app_key
            .set_value("StartWithWindows", &u32::from(start_with_windows))
            .map_err(|e| format!("Failed to update StartWithWindows: {e}"))?;
        set_startup_registry(install_dir, start_with_windows)?;
        Ok(())
    }

    fn set_startup_registry(install_dir: &Path, enabled: bool) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (run_key, _) = hkcu
            .create_subkey(REG_RUN_KEY)
            .map_err(|e| format!("Failed to open HKCU\\{REG_RUN_KEY}: {e}"))?;
        if enabled {
            let dir_clean = install_dir
                .to_string_lossy()
                .replace('/', "\\")
                .trim_end_matches('\\')
                .to_owned();
            let val = format!("\"{dir_clean}\\{APP_EXE}\"");
            run_key
                .set_value(APP_NAME, &val)
                .map_err(|e| format!("Failed to set Run startup value: {e}"))?;
        } else {
            match run_key.delete_value(APP_NAME) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(format!("Failed to remove Run startup value: {e}")),
            }
        }
        Ok(())
    }

    pub fn remove_install_registry() -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        for key_path in [
            REG_APP_KEY,
            REG_UNINSTALL_KEY,
            REG_LEGACY_UNINSTALL_KEY,
            REG_PROTOCOL_KEY,
        ] {
            match hkcu.delete_subkey_all(key_path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(format!("Failed to remove HKCU\\{key_path}: {e}")),
            }
        }

        if let Ok((run_key, _)) = hkcu.create_subkey(REG_RUN_KEY) {
            match run_key.delete_value(APP_NAME) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(format!("Failed to remove startup entry: {e}")),
            }
        }

        Ok(())
    }

    fn known_folder_path(folder_id: &GUID) -> Option<PathBuf> {
        // SAFETY: SHGetKnownFolderPath allocates a CoTaskMem buffer which we always free.
        unsafe {
            let pwstr: PWSTR = SHGetKnownFolderPath(folder_id, KF_FLAG_DEFAULT, None).ok()?;
            let result = pwstr.to_string().ok().map(PathBuf::from);
            CoTaskMemFree(Some(pwstr.as_ptr().cast()));
            result
        }
    }

    pub fn start_menu_shortcut_path() -> PathBuf {
        if let Some(programs) = known_folder_path(&FOLDERID_Programs) {
            return programs.join(format!("{APP_NAME}.lnk"));
        }
        let appdata = std::env::var("APPDATA").unwrap_or_default();
        PathBuf::from(appdata)
            .join(r"Microsoft\Windows\Start Menu\Programs")
            .join(format!("{APP_NAME}.lnk"))
    }

    pub fn desktop_shortcut_path() -> PathBuf {
        if let Some(desktop) = known_folder_path(&FOLDERID_Desktop) {
            return desktop.join(format!("{APP_NAME}.lnk"));
        }
        let profile = std::env::var("USERPROFILE").unwrap_or_default();
        PathBuf::from(profile)
            .join("Desktop")
            .join(format!("{APP_NAME}.lnk"))
    }

    pub fn create_shortcut(
        lnk_path: &Path,
        target_exe: &Path,
        working_dir: &Path,
        icon_path: &Path,
        description: &str,
        app_user_model_id: &str,
    ) -> Result<(), String> {
        if let Some(parent) = lnk_path.parent() {
            fs::create_dir_all(parent).map_err(|e| {
                format!("Failed to create shortcut folder {}: {e}", parent.display())
            })?;
        }

        let _com = ComGuard::init();

        // SAFETY: Standard Windows ShellLink COM creation & property setting.
        unsafe {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
                .map_err(|e| format!("Failed to create IShellLinkW: {e}"))?;

            let target_h = HSTRING::from(target_exe);
            let work_h = HSTRING::from(working_dir);
            let icon_h = HSTRING::from(icon_path);
            let desc_h = HSTRING::from(description);

            link.SetPath(&target_h)
                .map_err(|e| format!("IShellLinkW::SetPath failed: {e}"))?;
            link.SetWorkingDirectory(&work_h)
                .map_err(|e| format!("IShellLinkW::SetWorkingDirectory failed: {e}"))?;
            link.SetIconLocation(&icon_h, 0)
                .map_err(|e| format!("IShellLinkW::SetIconLocation failed: {e}"))?;
            link.SetDescription(&desc_h)
                .map_err(|e| format!("IShellLinkW::SetDescription failed: {e}"))?;

            if let Ok(prop_store) = link.cast::<IPropertyStore>() {
                let propvar = PROPVARIANT::from(app_user_model_id);
                let _ = prop_store.SetValue(&PKEY_APP_USER_MODEL_ID, &propvar);
                let _ = prop_store.Commit();
            }

            let persist: IPersistFile = link
                .cast()
                .map_err(|e| format!("Failed to query IPersistFile: {e}"))?;
            let lnk_h = HSTRING::from(lnk_path);
            persist
                .Save(&lnk_h, true)
                .map_err(|e| format!("Failed to save shortcut {}: {e}", lnk_path.display()))?;
        }

        Ok(())
    }

    pub fn read_shortcut_target(lnk_path: &Path) -> Option<PathBuf> {
        if !lnk_path.is_file() {
            return None;
        }
        let _com = ComGuard::init();

        // SAFETY: Standard IPersistFile::Load + IShellLinkW::GetPath on an existing .lnk file.
        unsafe {
            let link: IShellLinkW =
                CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
            let persist: IPersistFile = link.cast().ok()?;
            let lnk_h = HSTRING::from(lnk_path);
            persist.Load(&lnk_h, STGM_READ).ok()?;

            let mut buf = [0u16; MAX_PATH as usize * 4];
            link.GetPath(&mut buf, std::ptr::null_mut(), SLGP_RAWPATH.0 as u32)
                .ok()?;
            let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            if len == 0 {
                return None;
            }
            Some(PathBuf::from(String::from_utf16_lossy(&buf[..len])))
        }
    }

    pub fn remove_shortcut_if_ours(lnk_path: &Path, expected_exe: &Path) -> Result<(), String> {
        if !lnk_path.exists() {
            return Ok(());
        }
        let Some(target) = read_shortcut_target(lnk_path) else {
            return Ok(());
        };
        if same_windows_path(&target, expected_exe) {
            match fs::remove_file(lnk_path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => {
                    return Err(format!(
                        "Failed to remove shortcut {}: {e}",
                        lnk_path.display()
                    ));
                }
            }
        }
        Ok(())
    }

    pub fn is_reparse_point(path: &Path) -> bool {
        let wide = to_wide_null(path.as_os_str());
        // SAFETY: Null-terminated UTF-16 path passed to GetFileAttributesW.
        let attrs = unsafe { GetFileAttributesW(PCWSTR(wide.as_ptr())) };
        attrs != INVALID_FILE_ATTRIBUTES && (attrs & FILE_ATTRIBUTE_REPARSE_POINT.0) != 0
    }

    pub fn atomic_replace_file(tmp_path: &Path, dest_path: &Path) -> Result<(), String> {
        let src_w = to_wide_null(tmp_path.as_os_str());
        let dst_w = to_wide_null(dest_path.as_os_str());

        let mut last_err = String::new();
        for attempt in 0..10 {
            // SAFETY: Valid null-terminated UTF-16 paths passed to MoveFileExW.
            let res = unsafe {
                MoveFileExW(
                    PCWSTR(src_w.as_ptr()),
                    PCWSTR(dst_w.as_ptr()),
                    MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
                )
            };
            if res.is_ok() {
                return Ok(());
            }
            last_err = res
                .err()
                .map_or_else(|| "unknown error".into(), |e| e.to_string());
            if attempt < 9 {
                std::thread::sleep(Duration::from_millis(200));
            }
        }
        Err(format!(
            "Could not replace {} (the file may be locked by another program or antivirus): {last_err}",
            dest_path.display()
        ))
    }

    fn find_pids_for_exe(target_exe: &Path) -> Vec<u32> {
        let wanted = normalize_windows_path(target_exe);
        let self_pid = std::process::id();
        let mut pids = Vec::new();

        // SAFETY: ToolHelp snapshot enumeration with guaranteed CloseHandle.
        unsafe {
            let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
                return pids;
            };
            let mut entry = PROCESSENTRY32W {
                dwSize: size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            if Process32FirstW(snapshot, &mut entry).is_ok() {
                loop {
                    let pid = entry.th32ProcessID;
                    if pid != 0
                        && pid != self_pid
                        && let Some(exe_path) = query_process_image_path(pid)
                        && normalize_windows_path(&exe_path) == wanted
                    {
                        pids.push(pid);
                    }
                    if Process32NextW(snapshot, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snapshot);
        }

        pids
    }

    fn query_process_image_path(pid: u32) -> Option<PathBuf> {
        // SAFETY: Opens limited query handle, queries full image path, always closes handle.
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            )
            .is_ok();
            let _ = CloseHandle(handle);
            if !ok || len == 0 {
                return None;
            }
            Some(PathBuf::from(String::from_utf16_lossy(
                &buf[..len as usize],
            )))
        }
    }

    unsafe extern "system" fn enum_windows_close_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // SAFETY: lparam points to a valid `&[u32]` slice for the duration of EnumWindows.
        let pids = unsafe { &*(lparam.0 as *const Vec<u32>) };
        let mut win_pid = 0u32;
        unsafe {
            let _ = GetWindowThreadProcessId(hwnd, Some(&mut win_pid));
        }
        if pids.contains(&win_pid) {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
            }
        }
        BOOL(1)
    }

    fn post_wm_close_to_pids(pids: &[u32]) {
        if pids.is_empty() {
            return;
        }
        let pids_vec = pids.to_vec();
        let ptr = (&raw const pids_vec) as isize;
        // SAFETY: pids_vec lives for the entire synchronous EnumWindows call.
        unsafe {
            let _ = EnumWindows(Some(enum_windows_close_proc), LPARAM(ptr));
        }
    }

    fn terminate_pids(pids: &[u32]) {
        for &pid in pids {
            // SAFETY: Best-effort terminate + wait for stuck app instances after WM_CLOSE grace period.
            unsafe {
                if let Ok(handle) = OpenProcess(PROCESS_TERMINATE | PROCESS_SYNCHRONIZE, false, pid)
                {
                    let _ = TerminateProcess(handle, 1);
                    let _ = WaitForSingleObject(handle, 2000);
                    let _ = CloseHandle(handle);
                }
            }
        }
    }

    pub fn stop_running_app(
        install_dir: &Path,
        grace_before_close: Duration,
        total_timeout: Duration,
    ) -> Result<(), String> {
        let target_exe = install_dir.join(APP_EXE);
        let start = Instant::now();

        let mut pids = find_pids_for_exe(&target_exe);
        if pids.is_empty() {
            return Ok(());
        }

        // Optional passive grace period (for /P /UPDATE while Tauri updater exits itself).
        while !pids.is_empty() && start.elapsed() < grace_before_close {
            std::thread::sleep(Duration::from_millis(150));
            pids = find_pids_for_exe(&target_exe);
        }
        if pids.is_empty() {
            return Ok(());
        }

        post_wm_close_to_pids(&pids);

        while !pids.is_empty() && start.elapsed() < total_timeout {
            std::thread::sleep(Duration::from_millis(150));
            pids = find_pids_for_exe(&target_exe);
        }
        if pids.is_empty() {
            return Ok(());
        }

        // Final fallback after graceful WM_CLOSE timed out.
        terminate_pids(&pids);
        std::thread::sleep(Duration::from_millis(200));
        let remaining = find_pids_for_exe(&target_exe);
        if remaining.is_empty() {
            Ok(())
        } else {
            Err(
                "towerdive is still running and could not be closed. Close it and try again."
                    .into(),
            )
        }
    }

    pub fn delete_session_credential() -> Result<(), String> {
        let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
            .map_err(|e| format!("Failed to open Windows Credential Manager: {e}"))?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("Failed to delete saved sign-in credential: {e}")),
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;

    pub fn apply_dwm_styling(_hwnd_raw: isize) {}

    pub fn is_webview2_installed() -> bool {
        true
    }

    pub fn ensure_webview2(_silent: bool) -> Result<(), String> {
        Ok(())
    }

    pub fn read_installed_state() -> Option<InstalledState> {
        None
    }

    pub fn write_install_registry(_record: &RegistryInstallRecord) -> Result<(), String> {
        Ok(())
    }

    pub fn update_options_registry(
        _install_dir: &Path,
        _desktop_shortcut: bool,
        _start_with_windows: bool,
    ) -> Result<(), String> {
        Ok(())
    }

    pub fn remove_install_registry() -> Result<(), String> {
        Ok(())
    }

    pub fn start_menu_shortcut_path() -> PathBuf {
        std::env::temp_dir().join("towerdive-start.lnk")
    }

    pub fn desktop_shortcut_path() -> PathBuf {
        std::env::temp_dir().join("towerdive-desktop.lnk")
    }

    pub fn create_shortcut(
        _lnk_path: &Path,
        _target_exe: &Path,
        _working_dir: &Path,
        _icon_path: &Path,
        _description: &str,
        _app_user_model_id: &str,
    ) -> Result<(), String> {
        Ok(())
    }

    pub fn read_shortcut_target(_lnk_path: &Path) -> Option<PathBuf> {
        None
    }

    pub fn remove_shortcut_if_ours(_lnk_path: &Path, _expected_exe: &Path) -> Result<(), String> {
        Ok(())
    }

    pub fn is_reparse_point(path: &Path) -> bool {
        fs::symlink_metadata(path)
            .map(|m| m.file_type().is_symlink())
            .unwrap_or(false)
    }

    pub fn atomic_replace_file(tmp_path: &Path, dest_path: &Path) -> Result<(), String> {
        fs::rename(tmp_path, dest_path).map_err(|e| e.to_string())
    }

    pub fn stop_running_app(
        _install_dir: &Path,
        _grace_before_close: Duration,
        _total_timeout: Duration,
    ) -> Result<(), String> {
        Ok(())
    }

    pub fn delete_session_credential() -> Result<(), String> {
        Ok(())
    }
}

pub use imp::{
    apply_dwm_styling, atomic_replace_file, create_shortcut, delete_session_credential,
    desktop_shortcut_path, ensure_webview2, is_reparse_point, read_installed_state,
    remove_install_registry, remove_shortcut_if_ours, start_menu_shortcut_path, stop_running_app,
    update_options_registry, write_install_registry,
};

#[cfg(test)]
pub use imp::read_shortcut_target;

#[cfg(test)]
mod tests {
    use super::{is_path_inside_dir, normalize_windows_path};
    use std::path::Path;

    #[test]
    fn normalizes_slashes_case_and_verbatim_prefix() {
        assert_eq!(
            normalize_windows_path(Path::new(r"\\?\C:\Users\Liam\AppData\Local\towerdive\")),
            r"c:\users\liam\appdata\local\towerdive"
        );
        assert_eq!(
            normalize_windows_path(Path::new("C:/Users/Liam/AppData/Local/towerdive")),
            r"c:\users\liam\appdata\local\towerdive"
        );
    }

    #[test]
    fn detects_path_inside_install_dir_without_prefix_false_positives() {
        let dir = Path::new(r"C:\Users\Liam\AppData\Local\towerdive");
        assert!(is_path_inside_dir(
            Path::new(r"C:\Users\Liam\AppData\Local\towerdive\towerdive-setup.exe"),
            dir
        ));
        assert!(is_path_inside_dir(
            Path::new(r"c:/users/liam/appdata/local/towerdive/sub/file.exe"),
            dir
        ));
        assert!(!is_path_inside_dir(
            Path::new(r"C:\Users\Liam\AppData\Local\towerdive-backup\towerdive-setup.exe"),
            dir
        ));
        assert!(!is_path_inside_dir(
            Path::new(r"C:\Users\Liam\Downloads\towerdive-setup.exe"),
            dir
        ));
    }

    #[cfg(windows)]
    #[test]
    fn creates_reads_and_selectively_removes_com_shortcut() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let exe_a = tmp.path().join("towerdive.exe");
        let exe_b = tmp.path().join("other.exe");
        let icon = tmp.path().join("icon.ico");
        let lnk = tmp.path().join("towerdive.lnk");
        std::fs::write(&exe_a, b"mz").expect("write exe_a");
        std::fs::write(&icon, b"ico").expect("write icon");

        super::create_shortcut(&lnk, &exe_a, tmp.path(), &icon, "towerdive", super::APP_ID)
            .expect("create shortcut");
        assert!(lnk.is_file());

        let target = super::read_shortcut_target(&lnk).expect("read target");
        assert!(
            super::same_windows_path(&target, &exe_a),
            "{target:?} vs {exe_a:?}"
        );

        // Must NOT delete if expected_exe does not match.
        super::remove_shortcut_if_ours(&lnk, &exe_b).expect("skip non-matching");
        assert!(lnk.is_file());

        // Must delete when expected_exe matches.
        super::remove_shortcut_if_ours(&lnk, &exe_a).expect("remove matching");
        assert!(!lnk.exists());
    }
}
