use crate::net::{MonitorState, NetworkSnapshot};
use serde::Serialize;
use std::sync::Arc;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub os: String,
    pub arch: String,
}

/// Returns basic runtime metadata about the application and host platform.
#[tauri::command]
pub fn get_app_info(app: tauri::AppHandle) -> AppInfo {
    let pkg = app.package_info();
    AppInfo {
        name: pkg.name.clone(),
        version: pkg.version.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

/// Returns a live snapshot of host network sockets, owning processes, and recent outbound calls.
#[tauri::command]
pub fn get_network_snapshot(state: tauri::State<'_, Arc<MonitorState>>) -> NetworkSnapshot {
    state.take_snapshot()
}

/// Clears the recorded recent outbound connection events.
#[tauri::command]
pub fn clear_network_events(state: tauri::State<'_, Arc<MonitorState>>) {
    state.clear_events();
}
