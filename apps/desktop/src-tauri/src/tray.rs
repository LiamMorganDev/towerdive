//! System tray: ✕ hides the main window, left-click brings it back, right-click opens the custom menu
//! (the hidden, transparent `tray` webview window, `src/tray.tsx`) above the icon.

use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, Runtime, WindowEvent};

pub fn show_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Where the menu window goes: sat on the work area's edge next to the taskbar (bottom edge on its top for a bottom
/// taskbar, top edge on its bottom for a top one), 85% of it left of the cursor (the menu grows from there), kept inside
/// the work area. A cursor inside the work area (side taskbar, overflow flyout) puts the bottom edge on the cursor.
pub fn menu_origin(
    cursor: (f64, f64),
    size: (f64, f64),
    work_area: Option<((f64, f64), (f64, f64))>,
) -> (f64, f64) {
    let (cx, cy) = cursor;
    let (w, h) = size;
    let (mut x, mut y) = (cx - w * 0.85, cy - h);
    if let Some(((ax, ay), (aw, ah))) = work_area {
        y = if cy >= ay + ah {
            ay + ah - h
        } else if cy < ay {
            ay
        } else {
            y.clamp(ay, (ay + ah - h).max(ay))
        };
        x = x.clamp(ax, (ax + aw - w).max(ax));
    }
    (x, y)
}

fn open_menu<R: Runtime>(app: &AppHandle<R>, cursor: PhysicalPosition<f64>) {
    let Some(w) = app.get_webview_window("tray") else {
        return;
    };
    let size = w.outer_size().unwrap_or_default();
    let work_area = app
        .monitor_from_point(cursor.x, cursor.y)
        .ok()
        .flatten()
        .map(|m| {
            let a = m.work_area();
            (
                (a.position.x as f64, a.position.y as f64),
                (a.size.width as f64, a.size.height as f64),
            )
        });
    let (x, y) = menu_origin(
        (cursor.x, cursor.y),
        (size.width as f64, size.height as f64),
        work_area,
    );
    let _ = w.set_position(PhysicalPosition::new(x, y));
    let _ = w.show();
    let _ = w.set_focus();
    // Replays the open animation and re-reads the account.
    let _ = w.emit_to("tray", "tray://shown", ());
}

pub fn setup<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("towerdive")
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|icon, event| {
            if let TrayIconEvent::Click {
                button,
                button_state: MouseButtonState::Up,
                position,
                ..
            } = event
            {
                match button {
                    MouseButton::Left => show_main(icon.app_handle()),
                    MouseButton::Right => open_menu(icon.app_handle(), position),
                    _ => {}
                }
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    if let Some(main) = app.get_webview_window("main") {
        let w = main.clone();
        main.on_window_event(move |e| {
            if let WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        });
    }
    if let Some(menu) = app.get_webview_window("tray") {
        let w = menu.clone();
        menu.on_window_event(move |e| {
            if let WindowEvent::Focused(false) = e {
                let _ = w.hide();
            }
        });
    }
    Ok(())
}

/// A tray menu item: `home` / `profile` show the main window and tell it where to go, `quit` exits, `close` only hides the menu.
#[tauri::command]
pub fn tray_action<R: Runtime>(app: AppHandle<R>, action: String) {
    if let Some(w) = app.get_webview_window("tray") {
        let _ = w.hide();
    }
    match action.as_str() {
        "quit" => app.exit(0),
        "home" | "profile" => {
            show_main(&app);
            let _ = app.emit_to("main", "tray://open", action);
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::menu_origin;

    // 1920x1080 monitor, 48px bottom taskbar.
    const AREA: Option<((f64, f64), (f64, f64))> = Some(((0.0, 0.0), (1920.0, 1032.0)));

    #[test]
    fn sits_on_top_of_a_bottom_taskbar() {
        assert_eq!(
            menu_origin((1700.0, 1060.0), (200.0, 300.0), AREA),
            (1530.0, 732.0)
        );
    }

    #[test]
    fn stays_on_screen_at_the_right_edge() {
        assert_eq!(
            menu_origin((1915.0, 1060.0), (400.0, 300.0), AREA).0,
            1520.0
        );
    }

    #[test]
    fn hangs_below_a_top_taskbar() {
        let top = Some(((0.0, 48.0), (1920.0, 1032.0)));
        assert_eq!(menu_origin((1700.0, 20.0), (200.0, 300.0), top).1, 48.0);
    }

    #[test]
    fn follows_the_cursor_inside_the_work_area() {
        assert_eq!(menu_origin((1700.0, 900.0), (200.0, 300.0), AREA).1, 600.0);
    }
}
