#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod assets;
mod cli;
mod install;
mod ipc;
mod league;
mod windows_os;

use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use tao::dpi::{LogicalSize, PhysicalPosition};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::{Window, WindowBuilder};
use wry::{WebContext, WebViewBuilder};

use crate::cli::{CliArgs, Mode, PreviewScreen};
use crate::install::{InstallProgress, InstallRequest, RealSystemOps, UpdateRequest};
use crate::ipc::{
    IpcMessage, LeagueInfo, StatePayload, err_reply, event_script, ok_reply, reply_script,
};
use crate::windows_os::InstalledState;

const WIZARD_WIDTH: f64 = 640.0;
const WIZARD_HEIGHT: f64 = 460.0;
const UPDATER_WIDTH: f64 = 368.0;
const UPDATER_HEIGHT: f64 = 116.0;
const BG_RGBA: (u8, u8, u8, u8) = (0x11, 0x11, 0x1b, 0xff);

#[derive(Debug)]
enum UserEvent {
    Ipc(String),
    EvalJs(String),
    ShowWindow,
    ResizeAndCenter(f64, f64),
    Exit(i32),
}

struct AppState {
    args: CliArgs,
    mode: Mode,
    is_preview: bool,
    preview_screen: Option<PreviewScreen>,
    installed_version: Option<String>,
    installed_path: Option<PathBuf>,
    default_path: PathBuf,
    desktop_shortcut: bool,
    start_with_windows: bool,
    league_path: Option<String>,
}

impl AppState {
    fn from_env(args: CliArgs, installed: Option<InstalledState>) -> Self {
        let is_preview = args.preview.is_some();
        let preview_screen = args.preview;
        let default_path = windows_os::default_install_dir();

        if let Some(screen) = preview_screen {
            let mode = screen.window_mode();
            let mock_installed = matches!(
                screen,
                PreviewScreen::Manage
                    | PreviewScreen::Modify
                    | PreviewScreen::Uninstall
                    | PreviewScreen::Updater
            );
            return Self {
                args,
                mode,
                is_preview: true,
                preview_screen: Some(screen),
                installed_version: mock_installed.then(|| {
                    if screen == PreviewScreen::Updater {
                        "0.2.0".to_owned()
                    } else {
                        assets::VERSION.to_owned()
                    }
                }),
                installed_path: mock_installed.then(|| default_path.clone()),
                default_path,
                desktop_shortcut: true,
                start_with_windows: false,
                league_path: Some(r"C:\Riot Games\League of Legends".to_owned()),
            };
        }

        let effective_installed = installed.or_else(|| {
            args.install_dir_override.as_ref().and_then(|dir| {
                let p = PathBuf::from(dir);
                if p.join(windows_os::APP_EXE).is_file() {
                    Some(InstalledState {
                        install_dir: p,
                        version: String::new(),
                        desktop_shortcut: true,
                        start_with_windows: false,
                    })
                } else {
                    None
                }
            })
        });

        let is_installed = effective_installed.is_some();
        let mode = args.resolve_mode(is_installed);
        let league_path = league::detect_league();

        let (installed_version, installed_path, desktop_shortcut, start_with_windows) =
            match effective_installed {
                Some(inst) => (
                    (!inst.version.is_empty()).then_some(inst.version),
                    Some(inst.install_dir),
                    inst.desktop_shortcut,
                    inst.start_with_windows,
                ),
                None => (None, None, true, false),
            };

        Self {
            args,
            mode,
            is_preview,
            preview_screen: None,
            installed_version,
            installed_path,
            default_path,
            desktop_shortcut,
            start_with_windows,
            league_path,
        }
    }

    fn effective_install_dir(&self) -> PathBuf {
        if let Some(override_dir) = &self.args.install_dir_override {
            return PathBuf::from(override_dir);
        }
        self.installed_path
            .clone()
            .unwrap_or_else(|| self.default_path.clone())
    }

    fn to_payload(&self) -> StatePayload {
        let default_str = format_path(&self.default_path);
        let installed_str = self.installed_path.as_deref().map(format_path);
        let install_dir = installed_str.clone().unwrap_or_else(|| default_str.clone());
        let estimated = if self.is_preview && assets::estimated_mb() == 0.0 {
            18.4
        } else {
            assets::estimated_mb()
        };

        StatePayload {
            mode: self.mode,
            preview: self.preview_screen,
            preview_screen: self.preview_screen,
            version: assets::VERSION.to_owned(),
            installed_version: self.installed_version.clone(),
            installed_path: installed_str,
            install_dir,
            default_path: default_str.clone(),
            default_install_dir: default_str,
            desktop_shortcut: self.desktop_shortcut,
            start_with_windows: self.start_with_windows,
            league: LeagueInfo {
                found: self.league_path.is_some(),
                path: self.league_path.clone(),
            },
            league_path: self.league_path.clone(),
            is_preview: self.is_preview,
            payload_available: self.is_preview || assets::payload_available(),
            estimated_mb: estimated,
            footprint_mb: estimated,
        }
    }
}

fn format_path(path: &std::path::Path) -> String {
    path.to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_owned()
}

fn main() -> ExitCode {
    let args = CliArgs::parse(std::env::args().skip(1));
    let installed = if args.preview.is_some() {
        None
    } else {
        windows_os::read_installed_state()
    };

    // Relocate to %TEMP% when invoked with `--uninstall` from inside the install folder.
    if args.should_relocate_for_uninstall() {
        let target_dir = args
            .install_dir_override
            .as_ref()
            .map(PathBuf::from)
            .or_else(|| installed.as_ref().map(|i| i.install_dir.clone()))
            .unwrap_or_else(windows_os::default_install_dir);

        match windows_os::maybe_relocate_for_uninstall(&target_dir, args.silent) {
            Ok(true) => return ExitCode::SUCCESS,
            Ok(false) => {}
            Err(err) => {
                eprintln!("Relocation failed: {err}");
                return ExitCode::FAILURE;
            }
        }
    }

    // Silent headless mode (`/S`): zero WebView2 / window creation.
    if args.is_headless() {
        return run_silent(&args, installed);
    }

    // Ensure WebView2 Runtime is available before creating the WebView window.
    if let Err(err) = windows_os::ensure_webview2(false) {
        eprintln!("WebView2 setup failed: {err}");
        return ExitCode::FAILURE;
    }

    let state = Arc::new(Mutex::new(AppState::from_env(args, installed)));
    run_gui(state)
}

fn run_silent(args: &CliArgs, installed: Option<InstalledState>) -> ExitCode {
    let install_dir = args
        .install_dir_override
        .as_ref()
        .map(PathBuf::from)
        .or_else(|| installed.as_ref().map(|i| i.install_dir.clone()))
        .unwrap_or_else(windows_os::default_install_dir);

    let desktop_shortcut = installed.as_ref().is_none_or(|i| i.desktop_shortcut);
    let start_with_windows = installed.as_ref().is_some_and(|i| i.start_with_windows);
    let cancel = AtomicBool::new(false);

    let result = if args.uninstall || args.uninstall_dialog {
        install::run_uninstall(&RealSystemOps, &install_dir, false, |_| {})
    } else if args.update || args.passive {
        install::run_update(
            &RealSystemOps,
            &UpdateRequest {
                install_dir: install_dir.clone(),
                desktop_shortcut,
                start_with_windows,
                version: assets::VERSION.to_owned(),
            },
            assets::PAYLOAD_ZST,
            assets::payload_raw_size(),
            assets::ICON_ICO,
            &cancel,
            |_| {},
        )
    } else {
        install::run_install(
            &RealSystemOps,
            &InstallRequest {
                install_dir: install_dir.clone(),
                desktop_shortcut,
                start_with_windows,
                is_repair: false,
                version: assets::VERSION.to_owned(),
            },
            assets::PAYLOAD_ZST,
            assets::payload_raw_size(),
            assets::ICON_ICO,
            &cancel,
            |_| {},
        )
    };

    match result {
        Ok(()) => {
            if args.restart && !(args.uninstall || args.uninstall_dialog) {
                let _ = windows_os::launch_installed_app(&install_dir, &args.forward_args);
            }
            ExitCode::SUCCESS
        }
        Err(err) => {
            eprintln!("{}: {} ({})", err.title, err.message, err.details);
            ExitCode::FAILURE
        }
    }
}

fn center_window(window: &Window, logical_w: f64, logical_h: f64) {
    let monitor = window
        .current_monitor()
        .or_else(|| window.primary_monitor());
    let Some(monitor) = monitor else {
        return;
    };
    let scale = monitor.scale_factor();
    let win_w = (logical_w * scale).round() as i32;
    let win_h = (logical_h * scale).round() as i32;
    let mon_pos = monitor.position();
    let mon_size = monitor.size();
    let x = mon_pos.x + (mon_size.width as i32 - win_w) / 2;
    let y = mon_pos.y + (mon_size.height as i32 - win_h) / 2;
    window.set_outer_position(PhysicalPosition::new(x, y));
}

fn apply_native_window_chrome(window: &Window) {
    #[cfg(target_os = "windows")]
    {
        use tao::platform::windows::WindowExtWindows;
        windows_os::apply_dwm_styling(window.hwnd());
    }
    #[cfg(not(target_os = "windows"))]
    let _ = window;
}

fn run_gui(state: Arc<Mutex<AppState>>) -> ExitCode {
    let initial_mode = state.lock().map(|s| s.mode).unwrap_or(Mode::Install);
    let (init_w, init_h) = if initial_mode == Mode::Updater {
        (UPDATER_WIDTH, UPDATER_HEIGHT)
    } else {
        (WIZARD_WIDTH, WIZARD_HEIGHT)
    };

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let window = match WindowBuilder::new()
        .with_title("towerdive Setup")
        .with_inner_size(LogicalSize::new(init_w, init_h))
        .with_resizable(false)
        .with_decorations(false)
        .with_visible(false)
        .build(&event_loop)
    {
        Ok(w) => w,
        Err(e) => {
            eprintln!("Failed to create setup window: {e}");
            return ExitCode::FAILURE;
        }
    };

    center_window(&window, init_w, init_h);
    apply_native_window_chrome(&window);

    let wv2_data_dir = std::env::temp_dir().join("towerdive-setup-wv2");
    let mut web_context = WebContext::new(Some(wv2_data_dir));

    let ipc_proxy = proxy.clone();
    #[allow(unused_mut)]
    let mut wb = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_background_color(BG_RGBA)
        .with_custom_protocol("tdsetup".into(), |_webview_id, request| {
            ipc::handle_protocol_request(request)
        })
        .with_ipc_handler(move |request| {
            let _ = ipc_proxy.send_event(UserEvent::Ipc(request.body().clone()));
        })
        .with_devtools(cfg!(debug_assertions))
        .with_url("tdsetup://localhost/index.html");

    #[cfg(target_os = "windows")]
    {
        use wry::WebViewBuilderExtWindows;
        wb = wb
            .with_default_context_menus(cfg!(debug_assertions))
            .with_browser_accelerator_keys(cfg!(debug_assertions));
    }

    let webview = match wb.build(&window) {
        Ok(wv) => wv,
        Err(e) => {
            eprintln!("Failed to initialize WebView2: {e}");
            return ExitCode::FAILURE;
        }
    };

    let cancel_flag = Arc::new(AtomicBool::new(false));
    let mut window_shown = false;
    let mut updater_started = false;

    // Fallback reveal timer so the window still appears even if JS fails unexpectedly.
    {
        let fallback_proxy = proxy.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(1200));
            let _ = fallback_proxy.send_event(UserEvent::ShowWindow);
        });
    }

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(user_event) => match user_event {
                UserEvent::ShowWindow => {
                    if !window_shown {
                        window_shown = true;
                        window.set_visible(true);
                        window.set_focus();
                    }
                }
                UserEvent::ResizeAndCenter(w, h) => {
                    window.set_inner_size(LogicalSize::new(w, h));
                    center_window(&window, w, h);
                    apply_native_window_chrome(&window);
                    if !window_shown {
                        window_shown = true;
                        window.set_visible(true);
                    }
                    window.set_focus();
                }
                UserEvent::EvalJs(script) => {
                    let _ = webview.evaluate_script(&script);
                }
                UserEvent::Exit(code) => {
                    *control_flow = ControlFlow::ExitWithCode(code);
                }
                UserEvent::Ipc(raw) => {
                    let Ok(msg) = serde_json::from_str::<IpcMessage>(&raw) else {
                        return;
                    };
                    handle_ipc_message(
                        msg,
                        &window,
                        &webview,
                        &proxy,
                        &state,
                        &cancel_flag,
                        &mut window_shown,
                        &mut updater_started,
                        control_flow,
                    );
                }
            },
            _ => {}
        }
    });
}

#[allow(clippy::too_many_arguments)]
fn handle_ipc_message(
    msg: IpcMessage,
    window: &Window,
    webview: &wry::WebView,
    proxy: &EventLoopProxy<UserEvent>,
    state: &Arc<Mutex<AppState>>,
    cancel_flag: &Arc<AtomicBool>,
    window_shown: &mut bool,
    updater_started: &mut bool,
    control_flow: &mut ControlFlow,
) {
    match msg.cmd.as_str() {
        "ui_ready" | "get_state" => {
            let payload = state
                .lock()
                .ok()
                .and_then(|s| serde_json::to_value(s.to_payload()).ok())
                .unwrap_or_else(|| json!({}));
            let _ = webview.evaluate_script(&reply_script(msg.id, &ok_reply(payload)));

            if !*window_shown {
                let show_proxy = proxy.clone();
                std::thread::spawn(move || {
                    // Brief yield so WebView2 commits the initial dark frame before revealing.
                    std::thread::sleep(Duration::from_millis(45));
                    let _ = show_proxy.send_event(UserEvent::ShowWindow);
                });
            }

            if !*updater_started {
                let should_start_updater = state
                    .lock()
                    .map(|s| s.mode == Mode::Updater && !s.is_preview)
                    .unwrap_or(false);
                if should_start_updater {
                    *updater_started = true;
                    spawn_passive_updater(
                        Arc::clone(state),
                        Arc::clone(cancel_flag),
                        proxy.clone(),
                    );
                }
            }
        }
        "detect_league" => {
            let id = msg.id;
            let state_cl = Arc::clone(state);
            let proxy_cl = proxy.clone();
            std::thread::spawn(move || {
                let is_preview = state_cl.lock().map(|s| s.is_preview).unwrap_or(false);
                let found_path = if is_preview {
                    state_cl.lock().ok().and_then(|s| s.league_path.clone())
                } else {
                    let detected = league::detect_league();
                    if let Ok(mut s) = state_cl.lock() {
                        s.league_path = detected.clone();
                    }
                    detected
                };
                let res = ok_reply(json!({
                    "found": found_path.is_some(),
                    "path": found_path,
                    "leaguePath": found_path,
                }));
                let _ = proxy_cl.send_event(UserEvent::EvalJs(reply_script(id, &res)));
            });
        }
        "pick_folder" => {
            let id = msg.id;
            let current = msg
                .payload
                .get("currentPath")
                .or_else(|| msg.payload.get("currentDir"))
                .and_then(Value::as_str)
                .map(str::to_owned);
            let proxy_cl = proxy.clone();
            std::thread::spawn(move || {
                let mut dialog =
                    rfd::FileDialog::new().set_title("Choose towerdive install folder");
                if let Some(dir_str) = current {
                    let mut p = PathBuf::from(dir_str);
                    while !p.is_dir() {
                        if !p.pop() {
                            break;
                        }
                    }
                    if p.is_dir() {
                        dialog = dialog.set_directory(p);
                    }
                }
                let picked = dialog.pick_folder().map(|p| format_path(&p));
                let res = ok_reply(json!({ "path": picked }));
                let _ = proxy_cl.send_event(UserEvent::EvalJs(reply_script(id, &res)));
            });
        }
        "validate_folder" | "validate_path" => {
            let id = msg.id;
            let raw_path = msg
                .payload
                .get("path")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned();
            let is_preview = state.lock().map(|s| s.is_preview).unwrap_or(false);
            let proxy_cl = proxy.clone();
            std::thread::spawn(move || {
                let validation = install::validate_folder(&raw_path, !is_preview);
                let val = serde_json::to_value(validation).unwrap_or_else(|_| json!({}));
                let _ = proxy_cl.send_event(UserEvent::EvalJs(reply_script(id, &ok_reply(val))));
            });
        }
        "start_install" => {
            let id = msg.id;
            let path_str = msg
                .payload
                .get("installDir")
                .or_else(|| msg.payload.get("path"))
                .and_then(Value::as_str)
                .map(str::to_owned)
                .unwrap_or_else(|| {
                    state
                        .lock()
                        .map(|s| format_path(&s.effective_install_dir()))
                        .unwrap_or_default()
                });
            let desktop_shortcut = msg
                .payload
                .get("desktopShortcut")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let start_with_windows = msg
                .payload
                .get("startWithWindows")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let is_repair = msg
                .payload
                .get("repair")
                .or_else(|| msg.payload.get("isRepair"))
                .and_then(Value::as_bool)
                .unwrap_or(false);

            cancel_flag.store(false, Ordering::Relaxed);
            let _ =
                webview.evaluate_script(&reply_script(id, &ok_reply(json!({ "started": true }))));

            let state_cl = Arc::clone(state);
            let cancel_cl = Arc::clone(cancel_flag);
            let proxy_cl = proxy.clone();

            std::thread::spawn(move || {
                let operation = if is_repair { "repair" } else { "install" };
                let is_preview = state_cl.lock().map(|s| s.is_preview).unwrap_or(false);

                if is_preview {
                    run_preview_progress(operation, &cancel_cl, &proxy_cl, move || {
                        json!({
                            "operation": operation,
                            "version": assets::VERSION,
                            "installDir": path_str,
                            "path": path_str,
                            "desktopShortcut": desktop_shortcut,
                            "startWithWindows": start_with_windows,
                        })
                    });
                    return;
                }

                let req = InstallRequest {
                    install_dir: PathBuf::from(&path_str),
                    desktop_shortcut,
                    start_with_windows,
                    is_repair,
                    version: assets::VERSION.to_owned(),
                };

                let res = install::run_install(
                    &RealSystemOps,
                    &req,
                    assets::PAYLOAD_ZST,
                    assets::payload_raw_size(),
                    assets::ICON_ICO,
                    &cancel_cl,
                    |p| emit_progress(&proxy_cl, operation, &p, None),
                );

                match res {
                    Ok(()) => {
                        let resolved = install::validate_folder(&path_str, false).resolved;
                        let final_dir = if resolved.is_empty() {
                            path_str.clone()
                        } else {
                            resolved
                        };
                        if let Ok(mut s) = state_cl.lock() {
                            s.installed_path = Some(PathBuf::from(&final_dir));
                            s.installed_version = Some(assets::VERSION.to_owned());
                            s.desktop_shortcut = desktop_shortcut;
                            s.start_with_windows = start_with_windows;
                        }
                        emit_event(
                            &proxy_cl,
                            "complete",
                            &json!({
                                "operation": operation,
                                "version": assets::VERSION,
                                "installDir": final_dir,
                                "path": final_dir,
                                "desktopShortcut": desktop_shortcut,
                                "startWithWindows": start_with_windows,
                            }),
                        );
                    }
                    Err(err) if err.cancelled => {
                        emit_event(&proxy_cl, "cancelled", &json!({ "rolledBack": true }));
                    }
                    Err(err) => {
                        emit_event(
                            &proxy_cl,
                            "error",
                            &json!({
                                "operation": operation,
                                "title": err.title,
                                "message": err.message,
                                "detail": err.details,
                                "details": err.details,
                                "canChangeFolder": !is_repair,
                            }),
                        );
                    }
                }
            });
        }
        "cancel_install" => {
            cancel_flag.store(true, Ordering::Relaxed);
            let _ = webview.evaluate_script(&reply_script(
                msg.id,
                &ok_reply(json!({ "cancelling": true })),
            ));
        }
        "save_options" => {
            let id = msg.id;
            let desktop_shortcut = msg
                .payload
                .get("desktopShortcut")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let start_with_windows = msg
                .payload
                .get("startWithWindows")
                .and_then(Value::as_bool)
                .unwrap_or(false);

            let state_cl = Arc::clone(state);
            let proxy_cl = proxy.clone();
            std::thread::spawn(move || {
                let (is_preview, install_dir) = state_cl
                    .lock()
                    .map(|s| (s.is_preview, s.effective_install_dir()))
                    .unwrap_or_else(|_| (false, windows_os::default_install_dir()));

                let result = if is_preview {
                    Ok(())
                } else {
                    install::run_save_options(
                        &RealSystemOps,
                        &install_dir,
                        desktop_shortcut,
                        start_with_windows,
                    )
                };

                match result {
                    Ok(()) => {
                        if let Ok(mut s) = state_cl.lock() {
                            s.desktop_shortcut = desktop_shortcut;
                            s.start_with_windows = start_with_windows;
                        }
                        let _ = proxy_cl.send_event(UserEvent::EvalJs(reply_script(
                            id,
                            &ok_reply(json!({ "saved": true })),
                        )));
                        emit_event(
                            &proxy_cl,
                            "complete",
                            &json!({
                                "operation": "modify",
                                "version": assets::VERSION,
                                "installDir": format_path(&install_dir),
                                "desktopShortcut": desktop_shortcut,
                                "startWithWindows": start_with_windows,
                            }),
                        );
                    }
                    Err(err) => {
                        let _ = proxy_cl.send_event(UserEvent::EvalJs(reply_script(
                            id,
                            &err_reply(err.message.clone()),
                        )));
                        emit_event(
                            &proxy_cl,
                            "error",
                            &json!({
                                "operation": "modify",
                                "title": err.title,
                                "message": err.message,
                                "detail": err.details,
                                "details": err.details,
                                "canChangeFolder": false,
                            }),
                        );
                    }
                }
            });
        }
        "start_uninstall" => {
            let id = msg.id;
            let remove_user_data = msg
                .payload
                .get("removeUserData")
                .and_then(Value::as_bool)
                .unwrap_or(false);

            cancel_flag.store(false, Ordering::Relaxed);
            let _ =
                webview.evaluate_script(&reply_script(id, &ok_reply(json!({ "started": true }))));

            let state_cl = Arc::clone(state);
            let cancel_cl = Arc::clone(cancel_flag);
            let proxy_cl = proxy.clone();

            std::thread::spawn(move || {
                let (is_preview, install_dir) = state_cl
                    .lock()
                    .map(|s| (s.is_preview, s.effective_install_dir()))
                    .unwrap_or_else(|_| (false, windows_os::default_install_dir()));

                if is_preview {
                    run_preview_progress("uninstall", &cancel_cl, &proxy_cl, move || {
                        json!({
                            "operation": "uninstall",
                            "removedUserData": remove_user_data,
                        })
                    });
                    return;
                }

                let res =
                    install::run_uninstall(&RealSystemOps, &install_dir, remove_user_data, |p| {
                        emit_progress(&proxy_cl, "uninstall", &p, None)
                    });

                match res {
                    Ok(()) => {
                        if let Ok(mut s) = state_cl.lock() {
                            s.installed_path = None;
                            s.installed_version = None;
                        }
                        emit_event(
                            &proxy_cl,
                            "complete",
                            &json!({
                                "operation": "uninstall",
                                "removedUserData": remove_user_data,
                            }),
                        );
                    }
                    Err(err) => {
                        emit_event(
                            &proxy_cl,
                            "error",
                            &json!({
                                "operation": "uninstall",
                                "title": err.title,
                                "message": err.message,
                                "detail": err.details,
                                "details": err.details,
                                "canChangeFolder": false,
                            }),
                        );
                    }
                }
            });
        }
        "launch_app" => {
            let close_after = msg
                .payload
                .get("closeAfter")
                .or_else(|| msg.payload.get("close"))
                .and_then(Value::as_bool)
                .unwrap_or(true);

            let (is_preview, install_dir, forward_args) = state
                .lock()
                .map(|s| {
                    (
                        s.is_preview,
                        s.effective_install_dir(),
                        s.args.forward_args.clone(),
                    )
                })
                .unwrap_or_else(|_| (false, windows_os::default_install_dir(), Vec::new()));

            let launch_result = if is_preview {
                Ok(())
            } else {
                windows_os::launch_installed_app(&install_dir, &forward_args)
            };

            match launch_result {
                Ok(()) => {
                    let _ = webview.evaluate_script(&reply_script(
                        msg.id,
                        &ok_reply(json!({ "launched": true })),
                    ));
                    if close_after {
                        *control_flow = ControlFlow::Exit;
                    }
                }
                Err(err) => {
                    let _ = webview.evaluate_script(&reply_script(msg.id, &err_reply(err)));
                }
            }
        }
        "window_drag" => {
            let _ = window.drag_window();
            let _ =
                webview.evaluate_script(&reply_script(msg.id, &ok_reply(json!({ "ok": true }))));
        }
        "window_minimize" => {
            window.set_minimized(true);
            let _ =
                webview.evaluate_script(&reply_script(msg.id, &ok_reply(json!({ "ok": true }))));
        }
        "window_close" => {
            let _ =
                webview.evaluate_script(&reply_script(msg.id, &ok_reply(json!({ "ok": true }))));
            *control_flow = ControlFlow::Exit;
        }
        unknown => {
            let _ = webview.evaluate_script(&reply_script(
                msg.id,
                &err_reply(format!("Unknown installer command: {unknown}")),
            ));
        }
    }
}

fn spawn_passive_updater(
    state: Arc<Mutex<AppState>>,
    cancel: Arc<AtomicBool>,
    proxy: EventLoopProxy<UserEvent>,
) {
    std::thread::spawn(move || {
        let (install_dir, desktop_shortcut, start_with_windows, from_ver, restart, forward_args) =
            state
                .lock()
                .map(|s| {
                    (
                        s.effective_install_dir(),
                        s.desktop_shortcut,
                        s.start_with_windows,
                        s.installed_version.clone(),
                        s.args.restart,
                        s.args.forward_args.clone(),
                    )
                })
                .unwrap_or_else(|_| {
                    (
                        windows_os::default_install_dir(),
                        true,
                        false,
                        None,
                        true,
                        Vec::new(),
                    )
                });

        let req = UpdateRequest {
            install_dir: install_dir.clone(),
            desktop_shortcut,
            start_with_windows,
            version: assets::VERSION.to_owned(),
        };

        let res = install::run_update(
            &RealSystemOps,
            &req,
            assets::PAYLOAD_ZST,
            assets::payload_raw_size(),
            assets::ICON_ICO,
            &cancel,
            |p| emit_progress(&proxy, "update", &p, from_ver.as_deref()),
        );

        match res {
            Ok(()) => {
                emit_event(
                    &proxy,
                    "complete",
                    &json!({
                        "operation": "update",
                        "version": assets::VERSION,
                    }),
                );
                if restart {
                    let _ = windows_os::launch_installed_app(&install_dir, &forward_args);
                }
                std::thread::sleep(Duration::from_millis(250));
                let _ = proxy.send_event(UserEvent::Exit(0));
            }
            Err(err) => {
                // Switch compact 368x116 updater card to full branded error window so failure is never silent.
                let _ = proxy.send_event(UserEvent::ResizeAndCenter(WIZARD_WIDTH, WIZARD_HEIGHT));
                emit_event(
                    &proxy,
                    "error",
                    &json!({
                        "operation": "update",
                        "title": err.title,
                        "message": err.message,
                        "detail": err.details,
                        "details": err.details,
                        "canChangeFolder": false,
                    }),
                );
            }
        }
    });
}

fn emit_progress(
    proxy: &EventLoopProxy<UserEvent>,
    operation: &str,
    p: &InstallProgress,
    from_version: Option<&str>,
) {
    let mut payload = json!({
        "operation": operation,
        "pct": p.percent,
        "percent": p.percent,
        "stageIndex": p.stage_index,
        "stageLabel": p.stage_label,
        "message": p.stage_label,
        "writtenMb": p.written_mb,
        "totalMb": p.total_mb,
        "toVersion": assets::VERSION,
    });
    if let (Some(fv), Some(obj)) = (from_version, payload.as_object_mut()) {
        obj.insert("fromVersion".into(), json!(fv));
    }
    emit_event(proxy, "progress", &payload);
}

fn emit_event(proxy: &EventLoopProxy<UserEvent>, event: &str, data: &Value) {
    let _ = proxy.send_event(UserEvent::EvalJs(event_script(event, data)));
}

fn run_preview_progress(
    operation: &str,
    cancel: &AtomicBool,
    proxy: &EventLoopProxy<UserEvent>,
    complete_payload: impl FnOnce() -> Value,
) {
    let steps = [
        (10u8, 0usize, "Preparing", 0.0f64),
        (35, 1, "Extracting towerdive", 6.4),
        (68, 1, "Extracting towerdive", 12.5),
        (88, 2, "Installing files", 18.4),
        (100, 4, "Complete", 18.4),
    ];
    for (pct, stage_idx, label, written_mb) in steps {
        if cancel.load(Ordering::Relaxed) {
            emit_event(proxy, "cancelled", &json!({ "rolledBack": true }));
            return;
        }
        emit_progress(
            proxy,
            operation,
            &InstallProgress {
                percent: pct,
                stage_index: stage_idx,
                stage_label: label.to_owned(),
                written_mb,
                total_mb: 18.4,
            },
            None,
        );
        std::thread::sleep(Duration::from_millis(240));
    }
    emit_event(proxy, "complete", &complete_payload());
}
