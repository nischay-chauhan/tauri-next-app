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
  rxBytes: number;
  txBytes: number;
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

export interface AppBandwidth {
  processName: string;
  rxBytes: number;
  txBytes: number;
  socketCount: number;
}

export interface NetworkSnapshot {
  timestampMs: number;
  captureStatus: CaptureStatus;
  executablePath: string | null;
  totalRxBytes: number;
  totalTxBytes: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  appBandwidth: AppBandwidth[];
  connections: NetworkConnection[];
  recentEvents: ConnectionEvent[];
}

export interface RankedMetric {
  label: string;
  count: number;
  subtitle?: string;
}

export interface SpeedTestProgress {
  phase: "ping" | "download" | "upload" | "done";
  progressPct: number;
  currentMbps: number;
  pingMs: number | null;
  downloadMbps: number | null;
  elapsedSecs: number;
  bytesTransferred: number;
}

export interface SpeedTestResult {
  minPingMs: number;
  avgPingMs: number;
  jitterMs: number;
  packetLossPct: number;
  downloadMbps: number;
  uploadMbps: number;
  server: string;
  testedAtMs: number;
}

export interface WifiNetwork {
  inUse: boolean;
  ssid: string;
  bssid: string;
  channel: string;
  freq: string;
  rate: string;
  signal: number;
  security: string;
}

export interface ActiveWifiInterface {
  device: string;
  state: string;
  connectionName: string | null;
  connectionUuid: string | null;
  ipv4Address: string | null;
  gateway: string | null;
  dnsServers: string[];
}

export interface SavedWifiProfile {
  name: string;
  uuid: string;
  autoconnect: boolean;
}

export interface WifiStatus {
  radioEnabled: boolean;
  activeInterface: ActiveWifiInterface | null;
  networks: WifiNetwork[];
  savedProfiles: SavedWifiProfile[];
}
