// Prevents an extra console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let _guard = option_env!("VITE_SENTRY_DSN")
        .filter(|dsn| !dsn.is_empty())
        .and_then(|dsn| dsn.parse().ok())
        .map(|dsn| {
            let mut options = sentry::ClientOptions::default();
            options.dsn = Some(dsn);
            options.release = option_env!("GITHUB_SHA").map(Into::into);
            options.before_send = Some(std::sync::Arc::new(|mut event| {
                event.tags.insert("service".into(), "desktop".into());
                event.message = None;
                event.server_name = None;
                event.breadcrumbs.values.clear();
                for exception in &mut event.exception.values {
                    exception.value = Some("desktop panic".into());
                    if let Some(stack) = &mut exception.stacktrace {
                        for frame in &mut stack.frames {
                            frame.abs_path = None;
                        }
                    }
                }
                Some(event)
            }));
            sentry::init(options)
        });
    towerdive_lib::run()
}
