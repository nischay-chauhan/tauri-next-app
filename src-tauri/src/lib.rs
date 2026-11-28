mod commands;
mod net;

use net::MonitorState;
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::Emitter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let monitor_state = MonitorState::new();
    let emitter_state = Arc::clone(&monitor_state);

    tauri::Builder::default()
        .manage(monitor_state)
        .setup(move |app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let handle = app.handle().clone();
            thread::Builder::new()
                .name("net-emitter".to_string())
                .spawn(move || {
                    loop {
                        let snapshot = emitter_state.take_snapshot();
                        let _ = handle.emit("network:snapshot", &snapshot);
                        thread::sleep(Duration::from_millis(500));
                    }
                })
                .expect("spawn net-emitter thread");

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            commands::get_network_snapshot,
            commands::clear_network_events,
            commands::get_network_history,
            commands::clear_network_history,
            commands::run_internet_speed_test,
            commands::get_speed_test_history,
            commands::clear_speed_test_history,
            commands::get_wifi_status,
            commands::set_wifi_radio,
            commands::connect_wifi,
            commands::disconnect_wifi,
            commands::forget_wifi_profile,
            commands::set_wifi_dns,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
