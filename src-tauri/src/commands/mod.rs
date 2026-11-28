use crate::net::speedtest::{SpeedTestResult, run_speed_test};
use crate::net::wifi::{self, WifiStatus};
use crate::net::{ConnectionEvent, MonitorState, NetworkSnapshot};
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

/// Returns a live snapshot of host network sockets, bandwidth, and recent outbound calls.
#[tauri::command]
pub fn get_network_snapshot(state: tauri::State<'_, Arc<MonitorState>>) -> NetworkSnapshot {
    state.take_snapshot()
}

/// Clears the in-memory recent outbound connection events.
#[tauri::command]
pub fn clear_network_events(state: tauri::State<'_, Arc<MonitorState>>) {
    state.clear_events();
}

/// Queries persisted SQLite connection history for the given lookback window in hours.
#[tauri::command]
pub fn get_network_history(
    state: tauri::State<'_, Arc<MonitorState>>,
    hours: u64,
    search: String,
) -> Vec<ConnectionEvent> {
    state.query_history(hours, &search, 500)
}

/// Clears all persisted SQLite network history.
#[tauri::command]
pub fn clear_network_history(state: tauri::State<'_, Arc<MonitorState>>) {
    state.clear_history();
}

/// Runs a live ping, jitter, download, and upload speed test and saves it to SQLite.
#[tauri::command]
pub async fn run_internet_speed_test(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<MonitorState>>,
) -> Result<SpeedTestResult, String> {
    let result = run_speed_test(app).await?;
    state.record_speed_test(&result);
    Ok(result)
}

/// Returns recent speed test runs from SQLite.
#[tauri::command]
pub fn get_speed_test_history(state: tauri::State<'_, Arc<MonitorState>>) -> Vec<SpeedTestResult> {
    state.query_speed_tests(15)
}

/// Clears saved speed test history from SQLite.
#[tauri::command]
pub fn clear_speed_test_history(state: tauri::State<'_, Arc<MonitorState>>) {
    state.clear_speed_tests();
}

/// Deletes a saved Wi-Fi connection profile by UUID.
#[tauri::command]
pub async fn forget_wifi_profile(uuid: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || wifi::forget_wifi_profile(&uuid))
        .await
        .map_err(|e| format!("Forget Wi-Fi task failed: {e}"))?
}

/// Reads current Wi-Fi radio state, interface IP/DNS, and visible networks via NetworkManager.
#[tauri::command]
pub async fn get_wifi_status(rescan: bool) -> Result<WifiStatus, String> {
    tokio::task::spawn_blocking(move || wifi::get_wifi_status(rescan))
        .await
        .map_err(|e| format!("Wi-Fi task failed: {e}"))?
}

/// Enables or disables the system Wi-Fi radio via NetworkManager.
#[tauri::command]
pub async fn set_wifi_radio(enabled: bool) -> Result<(), String> {
    tokio::task::spawn_blocking(move || wifi::set_wifi_radio(enabled))
        .await
        .map_err(|e| format!("Wi-Fi radio task failed: {e}"))?
}

/// Connects to a Wi-Fi SSID (with optional passphrase) via NetworkManager.
#[tauri::command]
pub async fn connect_wifi(ssid: String, password: Option<String>) -> Result<String, String> {
    tokio::task::spawn_blocking(move || wifi::connect_wifi(&ssid, password.as_deref()))
        .await
        .map_err(|e| format!("Wi-Fi connect task failed: {e}"))?
}

/// Disconnects the given Wi-Fi device via NetworkManager.
#[tauri::command]
pub async fn disconnect_wifi(device: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || wifi::disconnect_wifi(&device))
        .await
        .map_err(|e| format!("Wi-Fi disconnect task failed: {e}"))?
}

/// Configures static IPv4 DNS servers (or restores DHCP when empty) on a Wi-Fi connection.
#[tauri::command]
pub async fn set_wifi_dns(
    connection_uuid: String,
    dns_servers: Vec<String>,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || wifi::set_wifi_dns(&connection_uuid, &dns_servers))
        .await
        .map_err(|e| format!("DNS config task failed: {e}"))?
}
