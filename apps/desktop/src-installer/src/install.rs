//! Core install, repair, update, modify-options, and uninstall engine.
//!
//! All OS side effects go through `SystemOps` so the full lifecycle (validation,
//! streaming zstd extraction, mid-install cancellation, atomic replacement, legacy
//! NSIS cleanup, symlink guard, and user-data preservation) is unit-tested in temp dirs.

use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;

use crate::windows_os::{
    self, APP_EXE, APP_ID, APP_NAME, ICON_FILE, LEGACY_UNINSTALL_EXE, RegistryInstallRecord,
    SETUP_EXE, normalize_windows_path,
};

const CHUNK_SIZE: usize = 64 * 1024;
const PROGRESS_STEP_BYTES: u64 = 256 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderValidation {
    pub valid: bool,
    pub reason: Option<String>,
    pub resolved: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallProgress {
    pub percent: u8,
    pub stage_index: usize,
    pub stage_label: String,
    pub written_mb: f64,
    pub total_mb: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InstallError {
    pub cancelled: bool,
    pub title: String,
    pub message: String,
    pub details: String,
}

impl InstallError {
    pub fn new(
        title: impl Into<String>,
        message: impl Into<String>,
        details: impl Into<String>,
    ) -> Self {
        Self {
            cancelled: false,
            title: title.into(),
            message: message.into(),
            details: details.into(),
        }
    }

    pub fn cancelled() -> Self {
        Self {
            cancelled: true,
            title: "Installation cancelled".into(),
            message: "Setup was cancelled before changes were applied.".into(),
            details: String::new(),
        }
    }
}

#[derive(Clone, Debug)]
pub struct InstallRequest {
    pub install_dir: PathBuf,
    pub desktop_shortcut: bool,
    pub start_with_windows: bool,
    pub is_repair: bool,
    pub version: String,
}

#[derive(Clone, Debug)]
pub struct UpdateRequest {
    pub install_dir: PathBuf,
    pub desktop_shortcut: bool,
    pub start_with_windows: bool,
    pub version: String,
}

/// Abstracts Windows OS operations so install/update/uninstall can be unit-tested safely.
pub trait SystemOps {
    fn stop_running_app(
        &self,
        install_dir: &Path,
        grace_before_close: Duration,
        total_timeout: Duration,
    ) -> Result<(), String>;
    fn atomic_replace_file(&self, tmp_path: &Path, dest_path: &Path) -> Result<(), String>;
    fn is_reparse_point(&self, path: &Path) -> bool;
    fn current_exe(&self) -> Result<PathBuf, String>;
    fn write_install_registry(&self, record: &RegistryInstallRecord) -> Result<(), String>;
    fn update_options_registry(
        &self,
        install_dir: &Path,
        desktop_shortcut: bool,
        start_with_windows: bool,
    ) -> Result<(), String>;
    fn remove_install_registry(&self) -> Result<(), String>;
    fn start_menu_shortcut_path(&self) -> PathBuf;
    fn desktop_shortcut_path(&self) -> PathBuf;
    fn create_shortcut(
        &self,
        lnk_path: &Path,
        target_exe: &Path,
        working_dir: &Path,
        icon_path: &Path,
        description: &str,
        app_user_model_id: &str,
    ) -> Result<(), String>;
    fn remove_shortcut_if_ours(&self, lnk_path: &Path, expected_exe: &Path) -> Result<(), String>;
    fn user_data_dirs(&self) -> Vec<PathBuf>;
    fn delete_session_credential(&self) -> Result<(), String>;
}

pub struct RealSystemOps;

impl SystemOps for RealSystemOps {
    fn stop_running_app(
        &self,
        install_dir: &Path,
        grace_before_close: Duration,
        total_timeout: Duration,
    ) -> Result<(), String> {
        windows_os::stop_running_app(install_dir, grace_before_close, total_timeout)
    }

    fn atomic_replace_file(&self, tmp_path: &Path, dest_path: &Path) -> Result<(), String> {
        windows_os::atomic_replace_file(tmp_path, dest_path)
    }

    fn is_reparse_point(&self, path: &Path) -> bool {
        windows_os::is_reparse_point(path)
    }

    fn current_exe(&self) -> Result<PathBuf, String> {
        std::env::current_exe().map_err(|e| format!("Failed to locate setup executable: {e}"))
    }

    fn write_install_registry(&self, record: &RegistryInstallRecord) -> Result<(), String> {
        windows_os::write_install_registry(record)
    }

    fn update_options_registry(
        &self,
        install_dir: &Path,
        desktop_shortcut: bool,
        start_with_windows: bool,
    ) -> Result<(), String> {
        windows_os::update_options_registry(install_dir, desktop_shortcut, start_with_windows)
    }

    fn remove_install_registry(&self) -> Result<(), String> {
        windows_os::remove_install_registry()
    }

    fn start_menu_shortcut_path(&self) -> PathBuf {
        windows_os::start_menu_shortcut_path()
    }

    fn desktop_shortcut_path(&self) -> PathBuf {
        windows_os::desktop_shortcut_path()
    }

    fn create_shortcut(
        &self,
        lnk_path: &Path,
        target_exe: &Path,
        working_dir: &Path,
        icon_path: &Path,
        description: &str,
        app_user_model_id: &str,
    ) -> Result<(), String> {
        windows_os::create_shortcut(
            lnk_path,
            target_exe,
            working_dir,
            icon_path,
            description,
            app_user_model_id,
        )
    }

    fn remove_shortcut_if_ours(&self, lnk_path: &Path, expected_exe: &Path) -> Result<(), String> {
        windows_os::remove_shortcut_if_ours(lnk_path, expected_exe)
    }

    fn user_data_dirs(&self) -> Vec<PathBuf> {
        windows_os::user_data_dirs()
    }

    fn delete_session_credential(&self) -> Result<(), String> {
        windows_os::delete_session_credential()
    }
}

/// Validates a user-chosen Windows installation folder.
///
/// Enforces per-user safety: must be an absolute Windows drive path (`X:\...`),
/// not a drive root, not a protected system folder (`Windows`, `Program Files`,
/// `ProgramData`), and writable when `check_writable` is true.
pub fn validate_folder(raw_path: &str, check_writable: bool) -> FolderValidation {
    let trimmed = raw_path.trim().trim_matches('"');
    if trimmed.is_empty() {
        return FolderValidation {
            valid: false,
            reason: Some("Choose an installation folder.".into()),
            resolved: String::new(),
        };
    }

    let normalized_slashes = trimmed.replace('/', "\\");
    let without_verbatim = normalized_slashes
        .strip_prefix(r"\\?\")
        .unwrap_or(&normalized_slashes);

    if without_verbatim.starts_with(r"\\") {
        return FolderValidation {
            valid: false,
            reason: Some(
                "Network and device paths are not supported. Choose a local drive folder.".into(),
            ),
            resolved: without_verbatim.to_owned(),
        };
    }

    let bytes = without_verbatim.as_bytes();
    let has_drive_prefix =
        bytes.len() >= 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && bytes[2] == b'\\';
    if !has_drive_prefix {
        return FolderValidation {
            valid: false,
            reason: Some(
                "Enter a full Windows path starting with a drive letter (for example C:\\Users\\You\\AppData\\Local\\towerdive)."
                    .into(),
            ),
            resolved: without_verbatim.to_owned(),
        };
    }

    let drive = (bytes[0] as char).to_ascii_uppercase();
    let rest = &without_verbatim[3..];
    let mut clean_segments: Vec<&str> = Vec::new();
    for seg in rest.split('\\') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            return FolderValidation {
                valid: false,
                reason: Some("Folder path cannot contain '..' segments.".into()),
                resolved: without_verbatim.to_owned(),
            };
        }
        if seg
            .chars()
            .any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*') || c.is_control())
        {
            return FolderValidation {
                valid: false,
                reason: Some("Folder path contains invalid Windows filename characters.".into()),
                resolved: without_verbatim.to_owned(),
            };
        }
        clean_segments.push(seg);
    }

    if clean_segments.is_empty() {
        return FolderValidation {
            valid: false,
            reason: Some("Cannot install directly into a drive root. Choose a subfolder.".into()),
            resolved: format!("{drive}:\\"),
        };
    }

    let resolved = format!("{drive}:\\{}", clean_segments.join("\\"));
    let resolved_path = PathBuf::from(&resolved);

    if is_protected_system_folder(&resolved_path) {
        return FolderValidation {
            valid: false,
            reason: Some(
                "Choose a per-user folder. Protected system folders like Windows or Program Files require administrator privileges."
                    .into(),
            ),
            resolved,
        };
    }

    if windows_os::is_reparse_point(&resolved_path) {
        return FolderValidation {
            valid: false,
            reason: Some("Cannot install into a symlink or junction folder.".into()),
            resolved,
        };
    }

    if resolved_path.exists() && !resolved_path.is_dir() {
        return FolderValidation {
            valid: false,
            reason: Some("A file already exists at that path. Choose a different folder.".into()),
            resolved,
        };
    }

    if check_writable && let Err(reason) = probe_write_permission(&resolved_path) {
        return FolderValidation {
            valid: false,
            reason: Some(reason),
            resolved,
        };
    }

    FolderValidation {
        valid: true,
        reason: None,
        resolved,
    }
}

fn is_protected_system_folder(path: &Path) -> bool {
    let mut protected: Vec<PathBuf> = vec![
        PathBuf::from(r"C:\Windows"),
        PathBuf::from(r"C:\Program Files"),
        PathBuf::from(r"C:\Program Files (x86)"),
        PathBuf::from(r"C:\ProgramData"),
    ];
    for var in [
        "WINDIR",
        "SystemRoot",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
    ] {
        if let Ok(val) = std::env::var(var)
            && !val.trim().is_empty()
        {
            protected.push(PathBuf::from(val));
        }
    }
    protected
        .iter()
        .any(|sys| windows_os::is_path_inside_dir(path, sys))
}

fn probe_write_permission(target_dir: &Path) -> Result<(), String> {
    let mut existing = target_dir.to_path_buf();
    while !existing.exists() {
        if !existing.pop() {
            return Err("Selected drive or parent folder does not exist.".into());
        }
    }
    if !existing.is_dir() {
        return Err("Parent path is not a folder.".into());
    }

    // Also guard against drive-only root check failing if drive doesn't exist.
    if matches!(existing.components().next(), Some(Component::Prefix(_)))
        && fs::metadata(&existing).is_err()
    {
        return Err("Selected drive is not accessible.".into());
    }

    let probe = existing.join(format!(".towerdive-write-probe-{}", std::process::id()));
    match File::create(&probe) {
        Ok(f) => {
            drop(f);
            let _ = fs::remove_file(&probe);
            Ok(())
        }
        Err(_) => Err(
            "You do not have write permission for this folder. Choose a folder inside your user profile."
                .into(),
        ),
    }
}

fn bytes_to_mb(bytes: u64) -> f64 {
    ((bytes as f64) / (1024.0 * 1024.0) * 10.0).round() / 10.0
}

/// Stream-decompresses a zstd payload into `tmp_path`, checking `cancel` between every chunk.
/// Always deletes `tmp_path` on error or cancellation.
pub fn extract_payload_to_tmp(
    payload_zst: &[u8],
    expected_raw_size: u64,
    tmp_path: &Path,
    cancel: &AtomicBool,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<u64, InstallError> {
    if payload_zst.is_empty() {
        return Err(InstallError::new(
            "Missing installer payload",
            "This setup executable was built without an embedded towerdive.exe payload.",
            "Rebuild with TOWERDIVE_PAYLOAD_PATH pointing to a release towerdive.exe.",
        ));
    }

    if cancel.load(Ordering::Relaxed) {
        return Err(InstallError::cancelled());
    }

    let file = File::create(tmp_path).map_err(|e| {
        InstallError::new(
            "Could not create temporary file",
            "Setup could not write to the installation folder.",
            format!("{}: {e}", tmp_path.display()),
        )
    })?;

    let result = (|| -> Result<u64, InstallError> {
        let mut decoder = zstd::stream::read::Decoder::new(payload_zst).map_err(|e| {
            InstallError::new(
                "Corrupted installer payload",
                "The embedded application archive could not be initialized.",
                e.to_string(),
            )
        })?;
        let mut writer = BufWriter::new(file);
        let mut buf = [0u8; CHUNK_SIZE];
        let mut written = 0u64;
        let mut last_reported = 0u64;
        let total = expected_raw_size.max(payload_zst.len() as u64);

        loop {
            if cancel.load(Ordering::Relaxed) {
                return Err(InstallError::cancelled());
            }

            let read_bytes = decoder.read(&mut buf).map_err(|e| {
                InstallError::new(
                    "Extraction failed",
                    "Failed while decompressing towerdive.exe.",
                    e.to_string(),
                )
            })?;
            if read_bytes == 0 {
                break;
            }

            writer.write_all(&buf[..read_bytes]).map_err(|e| {
                InstallError::new(
                    "Disk write failed",
                    "Could not write towerdive.exe to disk. Check free disk space.",
                    format!("{}: {e}", tmp_path.display()),
                )
            })?;

            written += read_bytes as u64;
            if written.saturating_sub(last_reported) >= PROGRESS_STEP_BYTES {
                last_reported = written;
                on_progress(written, total.max(written));
            }
        }

        if cancel.load(Ordering::Relaxed) {
            return Err(InstallError::cancelled());
        }

        writer.flush().map_err(|e| {
            InstallError::new(
                "Disk flush failed",
                "Failed finalizing extracted files.",
                e.to_string(),
            )
        })?;
        let inner_file = writer.into_inner().map_err(|e| {
            InstallError::new(
                "Disk flush failed",
                "Failed finalizing extracted files.",
                e.to_string(),
            )
        })?;
        let _ = inner_file.sync_all();
        on_progress(written, total.max(written));
        Ok(written)
    })();

    if result.is_err() {
        let _ = fs::remove_file(tmp_path);
    }

    result
}

fn copy_setup_self_and_icon(
    ops: &dyn SystemOps,
    install_dir: &Path,
    icon_bytes: &[u8],
) -> Result<(), InstallError> {
    let dest_setup = install_dir.join(SETUP_EXE);
    if let Ok(current_exe) = ops.current_exe()
        && current_exe.is_file()
        && normalize_windows_path(&current_exe) != normalize_windows_path(&dest_setup)
    {
        let tmp_setup = install_dir.join(format!("{SETUP_EXE}.tmp"));
        fs::copy(&current_exe, &tmp_setup).map_err(|e| {
            let _ = fs::remove_file(&tmp_setup);
            InstallError::new(
                "Could not install uninstaller",
                "Failed copying setup utility into the installation folder.",
                format!("{}: {e}", dest_setup.display()),
            )
        })?;
        if let Err(e) = ops.atomic_replace_file(&tmp_setup, &dest_setup) {
            let _ = fs::remove_file(&tmp_setup);
            return Err(InstallError::new(
                "Could not update uninstaller",
                "Failed committing setup utility into the installation folder.",
                e,
            ));
        }
    }

    let dest_icon = install_dir.join(ICON_FILE);
    fs::write(&dest_icon, icon_bytes).map_err(|e| {
        InstallError::new(
            "Could not write application icon",
            "Failed writing icon.ico into the installation folder.",
            format!("{}: {e}", dest_icon.display()),
        )
    })?;

    // Remove legacy stock-NSIS uninstaller if present.
    let legacy_uninst = install_dir.join(LEGACY_UNINSTALL_EXE);
    if legacy_uninst.is_file() {
        let _ = fs::remove_file(&legacy_uninst);
    }

    Ok(())
}

fn apply_shortcuts(
    ops: &dyn SystemOps,
    install_dir: &Path,
    desktop_shortcut: bool,
) -> Result<(), InstallError> {
    let target_exe = install_dir.join(APP_EXE);
    let icon_path = install_dir.join(ICON_FILE);
    let start_lnk = ops.start_menu_shortcut_path();
    let desktop_lnk = ops.desktop_shortcut_path();

    ops.create_shortcut(
        &start_lnk,
        &target_exe,
        install_dir,
        &icon_path,
        APP_NAME,
        APP_ID,
    )
    .map_err(|e| {
        InstallError::new(
            "Could not create Start Menu shortcut",
            "Setup could not create the Start Menu shortcut for towerdive.",
            e,
        )
    })?;

    if desktop_shortcut {
        ops.create_shortcut(
            &desktop_lnk,
            &target_exe,
            install_dir,
            &icon_path,
            APP_NAME,
            APP_ID,
        )
        .map_err(|e| {
            InstallError::new(
                "Could not create Desktop shortcut",
                "Setup could not create the Desktop shortcut for towerdive.",
                e,
            )
        })?;
    } else {
        ops.remove_shortcut_if_ours(&desktop_lnk, &target_exe)
            .map_err(|e| {
                InstallError::new(
                    "Could not remove Desktop shortcut",
                    "Setup could not remove the Desktop shortcut.",
                    e,
                )
            })?;
    }

    Ok(())
}

/// Runs a full per-user install (or repair) with real progress updates and cancellation support.
pub fn run_install(
    ops: &dyn SystemOps,
    req: &InstallRequest,
    payload_zst: &[u8],
    payload_raw_size: u64,
    icon_bytes: &[u8],
    cancel: &AtomicBool,
    mut on_progress: impl FnMut(InstallProgress),
) -> Result<(), InstallError> {
    let validation = validate_folder(&req.install_dir.to_string_lossy(), true);
    if !validation.valid {
        return Err(InstallError::new(
            "Invalid installation folder",
            validation
                .reason
                .unwrap_or_else(|| "Selected folder is not valid.".into()),
            req.install_dir.display().to_string(),
        ));
    }

    let install_dir = PathBuf::from(&validation.resolved);
    let total_mb = bytes_to_mb(payload_raw_size);

    on_progress(InstallProgress {
        percent: 5,
        stage_index: 0,
        stage_label: if req.is_repair {
            "Preparing repair".into()
        } else {
            "Preparing folder".into()
        },
        written_mb: 0.0,
        total_mb,
    });

    if cancel.load(Ordering::Relaxed) {
        return Err(InstallError::cancelled());
    }

    fs::create_dir_all(&install_dir).map_err(|e| {
        InstallError::new(
            "Could not create folder",
            "Setup could not create the installation folder.",
            format!("{}: {e}", install_dir.display()),
        )
    })?;

    if ops.is_reparse_point(&install_dir) {
        return Err(InstallError::new(
            "Invalid installation folder",
            "Cannot install into a symlink or junction folder.",
            install_dir.display().to_string(),
        ));
    }

    let dest_exe = install_dir.join(APP_EXE);
    let tmp_exe = install_dir.join(format!("{APP_EXE}.tmp"));

    on_progress(InstallProgress {
        percent: 10,
        stage_index: 1,
        stage_label: "Extracting towerdive".into(),
        written_mb: 0.0,
        total_mb,
    });

    let written_bytes =
        extract_payload_to_tmp(payload_zst, payload_raw_size, &tmp_exe, cancel, |w, t| {
            let ratio = if t > 0 {
                (w as f64 / t as f64).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let pct = 10 + (ratio * 65.0).round() as u8;
            on_progress(InstallProgress {
                percent: pct.min(75),
                stage_index: 1,
                stage_label: "Extracting towerdive".into(),
                written_mb: bytes_to_mb(w),
                total_mb: bytes_to_mb(t),
            });
        })?;

    if cancel.load(Ordering::Relaxed) {
        let _ = fs::remove_file(&tmp_exe);
        return Err(InstallError::cancelled());
    }

    on_progress(InstallProgress {
        percent: 78,
        stage_index: 2,
        stage_label: "Installing application files".into(),
        written_mb: bytes_to_mb(written_bytes),
        total_mb: bytes_to_mb(written_bytes.max(payload_raw_size)),
    });

    if let Err(e) = ops.stop_running_app(&install_dir, Duration::ZERO, Duration::from_secs(5)) {
        let _ = fs::remove_file(&tmp_exe);
        return Err(InstallError::new(
            "towerdive is currently running",
            "Close towerdive before continuing setup.",
            e,
        ));
    }

    if let Err(e) = ops.atomic_replace_file(&tmp_exe, &dest_exe) {
        let _ = fs::remove_file(&tmp_exe);
        return Err(InstallError::new(
            "Could not install towerdive.exe",
            "Failed to write towerdive.exe into the installation folder.",
            e,
        ));
    }

    copy_setup_self_and_icon(ops, &install_dir, icon_bytes)?;

    on_progress(InstallProgress {
        percent: 90,
        stage_index: 3,
        stage_label: "Creating shortcuts & Windows entries".into(),
        written_mb: bytes_to_mb(written_bytes),
        total_mb: bytes_to_mb(written_bytes.max(payload_raw_size)),
    });

    apply_shortcuts(ops, &install_dir, req.desktop_shortcut)?;

    let estimated_kb = ((written_bytes / 1024).max(1)).min(u32::MAX as u64) as u32;
    ops.write_install_registry(&RegistryInstallRecord {
        install_dir: install_dir.clone(),
        version: req.version.clone(),
        desktop_shortcut: req.desktop_shortcut,
        start_with_windows: req.start_with_windows,
        estimated_size_kb: estimated_kb,
    })
    .map_err(|e| {
        InstallError::new(
            "Could not register installation",
            "Files were installed, but Windows registration failed.",
            e,
        )
    })?;

    on_progress(InstallProgress {
        percent: 100,
        stage_index: 4,
        stage_label: "Complete".into(),
        written_mb: bytes_to_mb(written_bytes),
        total_mb: bytes_to_mb(written_bytes.max(payload_raw_size)),
    });

    Ok(())
}

/// Runs an in-place update (`/P /UPDATE` or `/S /UPDATE`), preserving existing folder,
/// shortcuts, startup preference, and all user settings.
pub fn run_update(
    ops: &dyn SystemOps,
    req: &UpdateRequest,
    payload_zst: &[u8],
    payload_raw_size: u64,
    icon_bytes: &[u8],
    cancel: &AtomicBool,
    mut on_progress: impl FnMut(InstallProgress),
) -> Result<(), InstallError> {
    let install_dir = &req.install_dir;
    let total_mb = bytes_to_mb(payload_raw_size);

    on_progress(InstallProgress {
        percent: 8,
        stage_index: 0,
        stage_label: "Waiting for towerdive to close".into(),
        written_mb: 0.0,
        total_mb,
    });

    ops.stop_running_app(install_dir, Duration::from_secs(3), Duration::from_secs(15))
        .map_err(|e| {
            InstallError::new(
                "Could not close towerdive",
                "towerdive did not exit in time for the update.",
                e,
            )
        })?;

    fs::create_dir_all(install_dir).map_err(|e| {
        InstallError::new(
            "Update folder unavailable",
            "Could not access the towerdive installation folder.",
            format!("{}: {e}", install_dir.display()),
        )
    })?;

    let dest_exe = install_dir.join(APP_EXE);
    let tmp_exe = install_dir.join(format!("{APP_EXE}.tmp"));

    on_progress(InstallProgress {
        percent: 15,
        stage_index: 1,
        stage_label: format!("Updating to v{}", req.version),
        written_mb: 0.0,
        total_mb,
    });

    let written_bytes =
        extract_payload_to_tmp(payload_zst, payload_raw_size, &tmp_exe, cancel, |w, t| {
            let ratio = if t > 0 {
                (w as f64 / t as f64).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let pct = 15 + (ratio * 65.0).round() as u8;
            on_progress(InstallProgress {
                percent: pct.min(80),
                stage_index: 1,
                stage_label: format!("Updating to v{}", req.version),
                written_mb: bytes_to_mb(w),
                total_mb: bytes_to_mb(t),
            });
        })?;

    on_progress(InstallProgress {
        percent: 84,
        stage_index: 2,
        stage_label: "Applying update".into(),
        written_mb: bytes_to_mb(written_bytes),
        total_mb: bytes_to_mb(written_bytes.max(payload_raw_size)),
    });

    if let Err(e) = ops.atomic_replace_file(&tmp_exe, &dest_exe) {
        let _ = fs::remove_file(&tmp_exe);
        return Err(InstallError::new(
            "Could not update towerdive.exe",
            "Failed replacing the existing application binary.",
            e,
        ));
    }

    copy_setup_self_and_icon(ops, install_dir, icon_bytes)?;

    on_progress(InstallProgress {
        percent: 94,
        stage_index: 3,
        stage_label: "Finalizing update".into(),
        written_mb: bytes_to_mb(written_bytes),
        total_mb: bytes_to_mb(written_bytes.max(payload_raw_size)),
    });

    apply_shortcuts(ops, install_dir, req.desktop_shortcut)?;

    let estimated_kb = ((written_bytes / 1024).max(1)).min(u32::MAX as u64) as u32;
    ops.write_install_registry(&RegistryInstallRecord {
        install_dir: install_dir.clone(),
        version: req.version.clone(),
        desktop_shortcut: req.desktop_shortcut,
        start_with_windows: req.start_with_windows,
        estimated_size_kb: estimated_kb,
    })
    .map_err(|e| {
        InstallError::new(
            "Could not update Windows registration",
            "towerdive was updated, but registry metadata could not be refreshed.",
            e,
        )
    })?;

    on_progress(InstallProgress {
        percent: 100,
        stage_index: 4,
        stage_label: "Updated".into(),
        written_mb: bytes_to_mb(written_bytes),
        total_mb: bytes_to_mb(written_bytes.max(payload_raw_size)),
    });

    Ok(())
}

/// Updates shortcuts, startup entry, and saved preferences for an existing install.
pub fn run_save_options(
    ops: &dyn SystemOps,
    install_dir: &Path,
    desktop_shortcut: bool,
    start_with_windows: bool,
) -> Result<(), InstallError> {
    if !install_dir.join(APP_EXE).is_file() {
        return Err(InstallError::new(
            "Installation not found",
            "towerdive.exe could not be found in the registered install folder.",
            install_dir.display().to_string(),
        ));
    }

    apply_shortcuts(ops, install_dir, desktop_shortcut)?;

    ops.update_options_registry(install_dir, desktop_shortcut, start_with_windows)
        .map_err(|e| {
            InstallError::new(
                "Could not save options",
                "Failed updating Windows startup and shortcut settings.",
                e,
            )
        })?;

    Ok(())
}

/// Uninstalls towerdive safely.
///
/// Refuses if `install_dir` is a symlink/reparse point or does not contain `towerdive.exe`.
/// Keeps user settings and saved sign-in by default; removes them ONLY when `remove_user_data` is true.
pub fn run_uninstall(
    ops: &dyn SystemOps,
    install_dir: &Path,
    remove_user_data: bool,
    mut on_progress: impl FnMut(InstallProgress),
) -> Result<(), InstallError> {
    if ops.is_reparse_point(install_dir) {
        return Err(InstallError::new(
            "Uninstall blocked for safety",
            "Refusing to uninstall from a symlink or junction folder.",
            install_dir.display().to_string(),
        ));
    }

    let app_exe = install_dir.join(APP_EXE);
    if !app_exe.is_file() {
        return Err(InstallError::new(
            "Installation not found",
            "Refusing to uninstall because towerdive.exe was not found in the target folder.",
            app_exe.display().to_string(),
        ));
    }

    on_progress(InstallProgress {
        percent: 15,
        stage_index: 0,
        stage_label: "Closing towerdive".into(),
        written_mb: 0.0,
        total_mb: 0.0,
    });

    ops.stop_running_app(install_dir, Duration::ZERO, Duration::from_secs(5))
        .map_err(|e| {
            InstallError::new(
                "towerdive is currently running",
                "Close towerdive before uninstalling.",
                e,
            )
        })?;

    on_progress(InstallProgress {
        percent: 40,
        stage_index: 1,
        stage_label: "Removing application files".into(),
        written_mb: 0.0,
        total_mb: 0.0,
    });

    let known_files = [
        APP_EXE,
        SETUP_EXE,
        ICON_FILE,
        LEGACY_UNINSTALL_EXE,
        "towerdive.exe.tmp",
        "towerdive-setup.exe.tmp",
    ];
    for name in known_files {
        let p = install_dir.join(name);
        if p.is_file() {
            fs::remove_file(&p).map_err(|e| {
                InstallError::new(
                    "Could not remove files",
                    format!("Failed to delete {name} from the installation folder."),
                    format!("{}: {e}", p.display()),
                )
            })?;
        }
    }

    on_progress(InstallProgress {
        percent: 68,
        stage_index: 2,
        stage_label: "Removing shortcuts & Windows entries".into(),
        written_mb: 0.0,
        total_mb: 0.0,
    });

    let start_lnk = ops.start_menu_shortcut_path();
    let desktop_lnk = ops.desktop_shortcut_path();
    ops.remove_shortcut_if_ours(&start_lnk, &app_exe)
        .map_err(|e| {
            InstallError::new(
                "Could not remove shortcuts",
                "Failed removing the Start Menu shortcut.",
                e,
            )
        })?;
    ops.remove_shortcut_if_ours(&desktop_lnk, &app_exe)
        .map_err(|e| {
            InstallError::new(
                "Could not remove shortcuts",
                "Failed removing the Desktop shortcut.",
                e,
            )
        })?;

    ops.remove_install_registry().map_err(|e| {
        InstallError::new(
            "Could not clean up registry",
            "Application files were removed, but Windows registry cleanup failed.",
            e,
        )
    })?;

    if remove_user_data {
        on_progress(InstallProgress {
            percent: 86,
            stage_index: 3,
            stage_label: "Removing local settings & sign-in".into(),
            written_mb: 0.0,
            total_mb: 0.0,
        });

        for data_dir in ops.user_data_dirs() {
            if data_dir.exists() && !ops.is_reparse_point(&data_dir) {
                fs::remove_dir_all(&data_dir).map_err(|e| {
                    InstallError::new(
                        "Could not remove local settings",
                        "Failed deleting towerdive's local settings folder.",
                        format!("{}: {e}", data_dir.display()),
                    )
                })?;
            }
        }

        ops.delete_session_credential().map_err(|e| {
            InstallError::new(
                "Could not remove saved sign-in",
                "Failed deleting saved session credentials from Windows Credential Manager.",
                e,
            )
        })?;
    }

    // Remove install folder only if now empty — never touch unrelated user files.
    let _ = fs::remove_dir(install_dir);

    on_progress(InstallProgress {
        percent: 100,
        stage_index: 4,
        stage_label: "Uninstalled".into(),
        written_mb: 0.0,
        total_mb: 0.0,
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct FakeSystemOps {
        start_lnk: PathBuf,
        desktop_lnk: PathBuf,
        user_data: Vec<PathBuf>,
        self_exe: PathBuf,
        reparse_paths: RefCell<Vec<PathBuf>>,
        registry_records: RefCell<Vec<RegistryInstallRecord>>,
        registry_removed: RefCell<bool>,
        options_updates: RefCell<Vec<(bool, bool)>>,
        credential_deleted: RefCell<bool>,
        shortcut_targets: RefCell<std::collections::HashMap<PathBuf, PathBuf>>,
    }

    impl FakeSystemOps {
        fn new(root: &Path) -> Self {
            let self_exe = root.join("downloads").join(SETUP_EXE);
            fs::create_dir_all(self_exe.parent().expect("parent")).expect("mkdir downloads");
            fs::write(&self_exe, b"fake-setup-exe").expect("write fake setup");

            let user_data_local = root.join("local_appdata").join(APP_ID);
            let user_data_roaming = root.join("roaming_appdata").join(APP_ID);
            fs::create_dir_all(&user_data_local).expect("mkdir local data");
            fs::create_dir_all(&user_data_roaming).expect("mkdir roaming data");
            fs::write(user_data_local.join("prefs.json"), b"{}").expect("write prefs");

            Self {
                start_lnk: root.join("start_menu").join("towerdive.lnk"),
                desktop_lnk: root.join("desktop").join("towerdive.lnk"),
                user_data: vec![user_data_local, user_data_roaming],
                self_exe,
                reparse_paths: RefCell::new(Vec::new()),
                registry_records: RefCell::new(Vec::new()),
                registry_removed: RefCell::new(false),
                options_updates: RefCell::new(Vec::new()),
                credential_deleted: RefCell::new(false),
                shortcut_targets: RefCell::new(std::collections::HashMap::new()),
            }
        }
    }

    impl SystemOps for FakeSystemOps {
        fn stop_running_app(
            &self,
            _install_dir: &Path,
            _grace_before_close: Duration,
            _total_timeout: Duration,
        ) -> Result<(), String> {
            Ok(())
        }

        fn atomic_replace_file(&self, tmp_path: &Path, dest_path: &Path) -> Result<(), String> {
            if dest_path.exists() {
                fs::remove_file(dest_path).map_err(|e| e.to_string())?;
            }
            fs::rename(tmp_path, dest_path).map_err(|e| e.to_string())
        }

        fn is_reparse_point(&self, path: &Path) -> bool {
            self.reparse_paths
                .borrow()
                .iter()
                .any(|p| normalize_windows_path(p) == normalize_windows_path(path))
        }

        fn current_exe(&self) -> Result<PathBuf, String> {
            Ok(self.self_exe.clone())
        }

        fn write_install_registry(&self, record: &RegistryInstallRecord) -> Result<(), String> {
            self.registry_records.borrow_mut().push(record.clone());
            Ok(())
        }

        fn update_options_registry(
            &self,
            _install_dir: &Path,
            desktop_shortcut: bool,
            start_with_windows: bool,
        ) -> Result<(), String> {
            self.options_updates
                .borrow_mut()
                .push((desktop_shortcut, start_with_windows));
            Ok(())
        }

        fn remove_install_registry(&self) -> Result<(), String> {
            *self.registry_removed.borrow_mut() = true;
            Ok(())
        }

        fn start_menu_shortcut_path(&self) -> PathBuf {
            self.start_lnk.clone()
        }

        fn desktop_shortcut_path(&self) -> PathBuf {
            self.desktop_lnk.clone()
        }

        fn create_shortcut(
            &self,
            lnk_path: &Path,
            target_exe: &Path,
            _working_dir: &Path,
            _icon_path: &Path,
            _description: &str,
            _app_user_model_id: &str,
        ) -> Result<(), String> {
            if let Some(p) = lnk_path.parent() {
                fs::create_dir_all(p).map_err(|e| e.to_string())?;
            }
            fs::write(lnk_path, target_exe.to_string_lossy().as_bytes())
                .map_err(|e| e.to_string())?;
            self.shortcut_targets
                .borrow_mut()
                .insert(lnk_path.to_path_buf(), target_exe.to_path_buf());
            Ok(())
        }

        fn remove_shortcut_if_ours(
            &self,
            lnk_path: &Path,
            expected_exe: &Path,
        ) -> Result<(), String> {
            let matches = self
                .shortcut_targets
                .borrow()
                .get(lnk_path)
                .is_some_and(|t| normalize_windows_path(t) == normalize_windows_path(expected_exe));
            if matches && lnk_path.exists() {
                fs::remove_file(lnk_path).map_err(|e| e.to_string())?;
                self.shortcut_targets.borrow_mut().remove(lnk_path);
            }
            Ok(())
        }

        fn user_data_dirs(&self) -> Vec<PathBuf> {
            self.user_data.clone()
        }

        fn delete_session_credential(&self) -> Result<(), String> {
            *self.credential_deleted.borrow_mut() = true;
            Ok(())
        }
    }

    fn compress_payload(raw: &[u8]) -> Vec<u8> {
        zstd::stream::encode_all(raw, 3).expect("compress zstd")
    }

    #[test]
    fn folder_validation_rejects_bad_paths_and_accepts_writable_user_dir() {
        assert!(!validate_folder("", false).valid);
        assert!(!validate_folder("relative\\path", false).valid);
        assert!(!validate_folder(r"C:\", false).valid);
        assert!(!validate_folder(r"\\server\share\towerdive", false).valid);
        assert!(!validate_folder(r"C:\Windows\towerdive", false).valid);
        assert!(!validate_folder(r"C:\Program Files\towerdive", false).valid);
        assert!(!validate_folder(r"C:\Program Files (x86)\towerdive", false).valid);
        assert!(!validate_folder(r"C:\ProgramData\towerdive", false).valid);
        assert!(!validate_folder(r"C:\Users\Liam\..\Windows\towerdive", false).valid);
        assert!(!validate_folder(r"C:\Users\Liam\bad*name", false).valid);

        let tmp = tempfile::tempdir().expect("tempdir");
        let candidate = tmp.path().join("towerdive");
        let res = validate_folder(&candidate.to_string_lossy(), true);
        assert!(res.valid, "expected valid folder, got {:?}", res.reason);
    }

    #[test]
    fn full_install_cleans_legacy_nsis_and_writes_shortcuts_and_registry() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let ops = FakeSystemOps::new(tmp.path());
        let install_dir = tmp.path().join("install").join("towerdive");
        fs::create_dir_all(&install_dir).expect("mkdir");
        fs::write(install_dir.join(LEGACY_UNINSTALL_EXE), b"old-nsis").expect("legacy");

        let raw = vec![0x42u8; 512 * 1024];
        let payload = compress_payload(&raw);
        let cancel = AtomicBool::new(false);
        let mut stages = Vec::new();

        run_install(
            &ops,
            &InstallRequest {
                install_dir: install_dir.clone(),
                desktop_shortcut: true,
                start_with_windows: true,
                is_repair: false,
                version: "0.2.1".into(),
            },
            &payload,
            raw.len() as u64,
            b"ICO",
            &cancel,
            |p| stages.push(p.percent),
        )
        .expect("install succeeds");

        assert_eq!(fs::read(install_dir.join(APP_EXE)).expect("read exe"), raw);
        assert!(install_dir.join(SETUP_EXE).is_file());
        assert_eq!(
            fs::read(install_dir.join(ICON_FILE)).expect("read icon"),
            b"ICO"
        );
        assert!(!install_dir.join(LEGACY_UNINSTALL_EXE).exists());
        assert!(!install_dir.join("towerdive.exe.tmp").exists());
        assert!(ops.start_lnk.is_file());
        assert!(ops.desktop_lnk.is_file());
        assert_eq!(ops.registry_records.borrow().len(), 1);
        assert_eq!(ops.registry_records.borrow()[0].version, "0.2.1");
        assert_eq!(stages.last().copied(), Some(100));
    }

    #[test]
    fn cancelling_mid_extraction_cleans_up_tmp_and_leaves_existing_exe_intact() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let ops = FakeSystemOps::new(tmp.path());
        let install_dir = tmp.path().join("install").join("towerdive");
        fs::create_dir_all(&install_dir).expect("mkdir");
        fs::write(install_dir.join(APP_EXE), b"original-binary").expect("write orig");

        let raw = vec![0xABu8; 1024 * 1024];
        let payload = compress_payload(&raw);
        let cancel = AtomicBool::new(false);

        let err = run_install(
            &ops,
            &InstallRequest {
                install_dir: install_dir.clone(),
                desktop_shortcut: false,
                start_with_windows: false,
                is_repair: true,
                version: "0.2.1".into(),
            },
            &payload,
            raw.len() as u64,
            b"ICO",
            &cancel,
            |p| {
                if p.stage_index == 1 && p.written_mb > 0.0 {
                    cancel.store(true, Ordering::Relaxed);
                }
            },
        )
        .expect_err("should cancel");

        assert!(err.cancelled);
        assert!(!install_dir.join("towerdive.exe.tmp").exists());
        assert_eq!(
            fs::read(install_dir.join(APP_EXE)).expect("orig intact"),
            b"original-binary"
        );
        assert!(ops.registry_records.borrow().is_empty());
    }

    #[test]
    fn uninstall_keeps_user_data_by_default_and_deletes_only_when_opted_in() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let ops = FakeSystemOps::new(tmp.path());
        let install_dir = tmp.path().join("install").join("towerdive");

        let raw = b"towerdive-exe-bytes".to_vec();
        let payload = compress_payload(&raw);
        let cancel = AtomicBool::new(false);

        run_install(
            &ops,
            &InstallRequest {
                install_dir: install_dir.clone(),
                desktop_shortcut: true,
                start_with_windows: false,
                is_repair: false,
                version: "0.2.1".into(),
            },
            &payload,
            raw.len() as u64,
            b"ICO",
            &cancel,
            |_| {},
        )
        .expect("install");

        // Uninstall with remove_user_data = false (default).
        run_uninstall(&ops, &install_dir, false, |_| {}).expect("uninstall keeping data");
        assert!(!install_dir.exists());
        assert!(!ops.start_lnk.exists());
        assert!(!ops.desktop_lnk.exists());
        assert!(*ops.registry_removed.borrow());
        assert!(ops.user_data[0].exists());
        assert!(!*ops.credential_deleted.borrow());

        // Reinstall, then uninstall with remove_user_data = true.
        run_install(
            &ops,
            &InstallRequest {
                install_dir: install_dir.clone(),
                desktop_shortcut: false,
                start_with_windows: false,
                is_repair: false,
                version: "0.2.1".into(),
            },
            &payload,
            raw.len() as u64,
            b"ICO",
            &cancel,
            |_| {},
        )
        .expect("reinstall");

        run_uninstall(&ops, &install_dir, true, |_| {}).expect("uninstall removing data");
        assert!(!ops.user_data[0].exists());
        assert!(!ops.user_data[1].exists());
        assert!(*ops.credential_deleted.borrow());
    }

    #[test]
    fn uninstall_refuses_symlink_or_missing_towerdive_exe() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let ops = FakeSystemOps::new(tmp.path());
        let dir = tmp.path().join("random-folder");
        fs::create_dir_all(&dir).expect("mkdir");

        // Missing towerdive.exe -> refused.
        let err = run_uninstall(&ops, &dir, false, |_| {}).expect_err("must refuse missing exe");
        assert!(err.message.contains("towerdive.exe"));

        // Marked as reparse point -> refused even if towerdive.exe exists.
        fs::write(dir.join(APP_EXE), b"mz").expect("write exe");
        ops.reparse_paths.borrow_mut().push(dir.clone());
        let err2 = run_uninstall(&ops, &dir, false, |_| {}).expect_err("must refuse symlink");
        assert!(err2.message.contains("symlink"));
        assert!(dir.join(APP_EXE).is_file());
    }

    #[test]
    fn update_replaces_binary_and_preserves_settings_and_shortcuts() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let ops = FakeSystemOps::new(tmp.path());
        let install_dir = tmp.path().join("install").join("towerdive");
        fs::create_dir_all(&install_dir).expect("mkdir");
        fs::write(install_dir.join(APP_EXE), b"v0.2.0").expect("old exe");

        let new_raw = b"v0.2.1-new-binary".to_vec();
        let payload = compress_payload(&new_raw);
        let cancel = AtomicBool::new(false);

        run_update(
            &ops,
            &UpdateRequest {
                install_dir: install_dir.clone(),
                desktop_shortcut: true,
                start_with_windows: true,
                version: "0.2.1".into(),
            },
            &payload,
            new_raw.len() as u64,
            b"ICO2",
            &cancel,
            |_| {},
        )
        .expect("update");

        assert_eq!(
            fs::read(install_dir.join(APP_EXE)).expect("read updated"),
            new_raw
        );
        assert!(ops.desktop_lnk.is_file());
        assert!(ops.user_data[0].join("prefs.json").is_file());
        assert_eq!(ops.registry_records.borrow()[0].version, "0.2.1");
        assert!(ops.registry_records.borrow()[0].start_with_windows);
    }

    #[test]
    fn save_options_toggles_desktop_shortcut_and_updates_registry() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let ops = FakeSystemOps::new(tmp.path());
        let install_dir = tmp.path().join("install").join("towerdive");
        fs::create_dir_all(&install_dir).expect("mkdir");
        fs::write(install_dir.join(APP_EXE), b"exe").expect("exe");
        fs::write(install_dir.join(ICON_FILE), b"ico").expect("ico");

        run_save_options(&ops, &install_dir, true, true).expect("enable both");
        assert!(ops.desktop_lnk.is_file());
        assert_eq!(*ops.options_updates.borrow(), vec![(true, true)]);

        run_save_options(&ops, &install_dir, false, false).expect("disable both");
        assert!(!ops.desktop_lnk.exists());
        assert_eq!(
            *ops.options_updates.borrow(),
            vec![(true, true), (false, false)]
        );
    }
}
