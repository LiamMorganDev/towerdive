//! Compile-time embedded assets: UI bundle, Barlow fonts, app icon, and zstd payload.

pub const VERSION: &str = env!("TOWERDIVE_VERSION");
pub const PAYLOAD_ZST: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/payload.zst"));
pub const ICON_ICO: &[u8] = include_bytes!("../../src-tauri/icons/icon.ico");

pub const INDEX_HTML: &str = include_str!("../ui/index.html");
pub const STYLES_CSS: &str = include_str!("../ui/styles.css");
pub const APP_JS: &str = include_str!("../ui/app.js");

pub fn payload_raw_size() -> u64 {
    env!("TOWERDIVE_PAYLOAD_RAW_SIZE")
        .parse::<u64>()
        .unwrap_or(0)
}

pub fn payload_available() -> bool {
    !PAYLOAD_ZST.is_empty() && payload_raw_size() > 0
}

/// Estimated installed size in MB (rounded up to 1 decimal place, or fallback when empty payload).
pub fn estimated_mb() -> f64 {
    let raw = payload_raw_size();
    if raw == 0 {
        return 0.0;
    }
    let mb = (raw as f64) / (1024.0 * 1024.0);
    (mb * 10.0).ceil() / 10.0
}

/// Resolves a `tdsetup://localhost/<path>` request path to `(bytes, content_type)`.
pub fn resolve_asset(path: &str) -> Option<(&'static [u8], &'static str)> {
    let normalized = path.trim_start_matches('/');
    match normalized {
        "" | "index.html" => Some((INDEX_HTML.as_bytes(), "text/html; charset=utf-8")),
        "styles.css" => Some((STYLES_CSS.as_bytes(), "text/css; charset=utf-8")),
        "app.js" => Some((APP_JS.as_bytes(), "application/javascript; charset=utf-8")),
        "icon.ico" => Some((ICON_ICO, "image/x-icon")),
        "fonts/barlow-400-latin.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-400-latin.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-400-latin-ext.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-400-latin-ext.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-500-latin.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-500-latin.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-500-latin-ext.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-500-latin-ext.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-600-latin.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-600-latin.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-600-latin-ext.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-600-latin-ext.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-700-latin.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-700-latin.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-700-latin-ext.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-700-latin-ext.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-condensed-600-latin.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-condensed-600-latin.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-condensed-600-latin-ext.woff2" => Some((
            include_bytes!(
                "../../../../packages/ui/src/fonts/barlow-condensed-600-latin-ext.woff2"
            ),
            "font/woff2",
        )),
        "fonts/barlow-condensed-700-latin.woff2" => Some((
            include_bytes!("../../../../packages/ui/src/fonts/barlow-condensed-700-latin.woff2"),
            "font/woff2",
        )),
        "fonts/barlow-condensed-700-latin-ext.woff2" => Some((
            include_bytes!(
                "../../../../packages/ui/src/fonts/barlow-condensed-700-latin-ext.woff2"
            ),
            "font/woff2",
        )),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::{VERSION, resolve_asset};

    #[test]
    fn embeds_version_and_all_twelve_fonts() {
        assert!(!VERSION.is_empty());
        assert!(resolve_asset("/").is_some());
        assert!(resolve_asset("/index.html").is_some());
        assert!(resolve_asset("/styles.css").is_some());
        assert!(resolve_asset("/app.js").is_some());

        let fonts = [
            "/fonts/barlow-400-latin.woff2",
            "/fonts/barlow-400-latin-ext.woff2",
            "/fonts/barlow-500-latin.woff2",
            "/fonts/barlow-500-latin-ext.woff2",
            "/fonts/barlow-600-latin.woff2",
            "/fonts/barlow-600-latin-ext.woff2",
            "/fonts/barlow-700-latin.woff2",
            "/fonts/barlow-700-latin-ext.woff2",
            "/fonts/barlow-condensed-600-latin.woff2",
            "/fonts/barlow-condensed-600-latin-ext.woff2",
            "/fonts/barlow-condensed-700-latin.woff2",
            "/fonts/barlow-condensed-700-latin-ext.woff2",
        ];
        for font in fonts {
            let (bytes, mime) = resolve_asset(font).expect("font should be embedded");
            assert!(!bytes.is_empty(), "{font} should not be empty");
            assert_eq!(mime, "font/woff2");
        }
        assert!(resolve_asset("/missing.txt").is_none());
    }
}
