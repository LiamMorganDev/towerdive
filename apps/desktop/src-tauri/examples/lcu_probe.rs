//! Dev probe: runs the LCU connection loop without the app window and prints every event.
//! `cargo run --example lcu_probe` (from apps/desktop/src-tauri), Ctrl+C to stop.

use std::sync::Arc;

use towerdive_lib::lcu::Lcu;

fn main() {
    let lcu = Lcu::new(Arc::new(|event, payload| {
        let time = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs()
            % 86_400;
        println!(
            "{:02}:{:02}:{:02} {event} {payload}",
            time / 3600,
            time / 60 % 60,
            time % 60
        );
    }));
    lcu.spawn();
    tauri::async_runtime::block_on(async {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(3600)).await;
        }
    });
}
