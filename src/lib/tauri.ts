import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppInfo,
  ConnectionEvent,
  NetworkSnapshot,
  SpeedTestProgress,
  SpeedTestResult,
  WifiStatus,
} from "@/types/network";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>("get_app_info");
}

export async function getNetworkSnapshot(): Promise<NetworkSnapshot> {
  return invoke<NetworkSnapshot>("get_network_snapshot");
}

export async function clearNetworkEvents(): Promise<void> {
  return invoke<void>("clear_network_events");
}

export async function getNetworkHistory(
  hours: number,
  search: string
): Promise<ConnectionEvent[]> {
  return invoke<ConnectionEvent[]>("get_network_history", { hours, search });
}

export async function clearNetworkHistory(): Promise<void> {
  return invoke<void>("clear_network_history");
}

export async function subscribeToNetworkSnapshots(
  onSnapshot: (snapshot: NetworkSnapshot) => void
): Promise<UnlistenFn> {
  return listen<NetworkSnapshot>("network:snapshot", (event) => {
    onSnapshot(event.payload);
  });
}

export async function runInternetSpeedTest(): Promise<SpeedTestResult> {
  return invoke<SpeedTestResult>("run_internet_speed_test");
}

export async function getSpeedTestHistory(): Promise<SpeedTestResult[]> {
  return invoke<SpeedTestResult[]>("get_speed_test_history");
}

export async function clearSpeedTestHistory(): Promise<void> {
  return invoke<void>("clear_speed_test_history");
}

export async function forgetWifiProfile(uuid: string): Promise<void> {
  return invoke<void>("forget_wifi_profile", { uuid });
}

export async function subscribeToSpeedTestProgress(
  onProgress: (progress: SpeedTestProgress) => void
): Promise<UnlistenFn> {
  return listen<SpeedTestProgress>("speedtest:progress", (event) => {
    onProgress(event.payload);
  });
}

export async function getWifiStatus(rescan = false): Promise<WifiStatus> {
  return invoke<WifiStatus>("get_wifi_status", { rescan });
}

export async function setWifiRadio(enabled: boolean): Promise<void> {
  return invoke<void>("set_wifi_radio", { enabled });
}

export async function connectWifi(
  ssid: string,
  password?: string
): Promise<string> {
  return invoke<string>("connect_wifi", {
    ssid,
    password: password ?? null,
  });
}

export async function disconnectWifi(device: string): Promise<void> {
  return invoke<void>("disconnect_wifi", { device });
}

export async function setWifiDns(
  connectionUuid: string,
  dnsServers: string[]
): Promise<void> {
  return invoke<void>("set_wifi_dns", { connectionUuid, dnsServers });
}
