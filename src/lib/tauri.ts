import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type Protocol = "tcp" | "tcp6" | "udp" | "udp6";
export type CaptureStatus = "active" | "permission_required" | "unavailable";

export interface AppInfo {
  name: string;
  version: string;
  os: string;
  arch: string;
}

export interface NetworkConnection {
  inode: number;
  protocol: Protocol;
  pid: number | null;
  processName: string | null;
  uid: number;
  localIp: string;
  localPort: number;
  remoteIp: string;
  remotePort: number;
  domain: string | null;
  domainSource: string | null;
  state: string;
  isLoopback: boolean;
}

export interface ConnectionEvent {
  id: number;
  timestampMs: number;
  protocol: Protocol;
  pid: number | null;
  processName: string | null;
  localPort: number;
  remoteIp: string;
  remotePort: number;
  domain: string | null;
  domainSource: string | null;
  state: string;
}

export interface NetworkSnapshot {
  timestampMs: number;
  captureStatus: CaptureStatus;
  executablePath: string | null;
  connections: NetworkConnection[];
  recentEvents: ConnectionEvent[];
}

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

export async function subscribeToNetworkSnapshots(
  onSnapshot: (snapshot: NetworkSnapshot) => void
): Promise<UnlistenFn> {
  return listen<NetworkSnapshot>("network:snapshot", (event) => {
    onSnapshot(event.payload);
  });
}
