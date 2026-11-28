mod dns;
pub mod packet;
pub mod procfs;
pub mod sniffer;

use dns::DnsCache;
use packet::DomainSource;
use procfs::{Protocol, SocketEntry, build_inode_process_map, read_all_sockets};
use serde::Serialize;
use sniffer::CaptureStatus;
use std::collections::{HashMap, HashSet, VecDeque};
use std::net::IpAddr;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_RECENT_EVENTS: usize = 300;
const MAX_DOMAIN_ENTRIES: usize = 4096;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkConnection {
    pub inode: u64,
    pub protocol: Protocol,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub uid: u32,
    pub local_ip: String,
    pub local_port: u16,
    pub remote_ip: String,
    pub remote_port: u16,
    pub domain: Option<String>,
    pub domain_source: Option<&'static str>,
    pub state: &'static str,
    pub is_loopback: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionEvent {
    pub id: u64,
    pub timestamp_ms: u64,
    pub protocol: Protocol,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub local_port: u16,
    pub remote_ip: String,
    pub remote_port: u16,
    pub domain: Option<String>,
    pub domain_source: Option<&'static str>,
    pub state: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkSnapshot {
    pub timestamp_ms: u64,
    pub capture_status: CaptureStatus,
    pub executable_path: Option<String>,
    pub connections: Vec<NetworkConnection>,
    pub recent_events: Vec<ConnectionEvent>,
}

#[derive(Debug, Clone)]
struct DomainEntry {
    domain: String,
    source: &'static str,
}

struct DomainStore {
    by_flow: HashMap<(u16, IpAddr, u16), DomainEntry>,
    by_ip: HashMap<IpAddr, DomainEntry>,
}

impl DomainStore {
    fn new() -> Self {
        Self {
            by_flow: HashMap::new(),
            by_ip: HashMap::new(),
        }
    }

    fn insert_flow(&mut self, local_port: u16, remote_ip: IpAddr, remote_port: u16, entry: DomainEntry) {
        if self.by_flow.len() >= MAX_DOMAIN_ENTRIES {
            self.by_flow.clear();
        }
        if self.by_ip.len() >= MAX_DOMAIN_ENTRIES {
            self.by_ip.clear();
        }
        self.by_ip.insert(remote_ip, entry.clone());
        self.by_flow.insert((local_port, remote_ip, remote_port), entry);
    }

    fn insert_ip(&mut self, ip: IpAddr, entry: DomainEntry) {
        if self.by_ip.len() >= MAX_DOMAIN_ENTRIES {
            self.by_ip.clear();
        }
        self.by_ip.insert(ip, entry);
    }

    fn lookup(&self, local_port: u16, remote_ip: IpAddr, remote_port: u16) -> Option<DomainEntry> {
        self.by_flow
            .get(&(local_port, remote_ip, remote_port))
            .or_else(|| self.by_ip.get(&remote_ip))
            .cloned()
    }
}

struct Tracker {
    seen_inodes: HashSet<u64>,
    events: VecDeque<ConnectionEvent>,
    next_event_id: u64,
}

impl Tracker {
    fn new() -> Self {
        Self {
            seen_inodes: HashSet::new(),
            events: VecDeque::with_capacity(MAX_RECENT_EVENTS),
            next_event_id: 1,
        }
    }
}

pub struct MonitorState {
    dns: DnsCache,
    domains: Mutex<DomainStore>,
    tracker: Mutex<Tracker>,
    capture_status: Mutex<CaptureStatus>,
    executable_path: Option<String>,
}

impl MonitorState {
    pub fn new() -> Arc<Self> {
        let executable_path = std::env::current_exe()
            .ok()
            .and_then(|p| p.to_str().map(ToString::to_string));

        let state = Arc::new(Self {
            dns: DnsCache::new(),
            domains: Mutex::new(DomainStore::new()),
            tracker: Mutex::new(Tracker::new()),
            capture_status: Mutex::new(CaptureStatus::Unavailable),
            executable_path,
        });

        let status = sniffer::start_sniffer(Arc::clone(&state));
        if let Ok(mut guard) = state.capture_status.lock() {
            *guard = status;
        }

        state
    }

    pub fn record_dns_resolution(&self, domain: String, ips: &[IpAddr]) {
        if let Ok(mut store) = self.domains.lock() {
            for &ip in ips {
                store.insert_ip(
                    ip,
                    DomainEntry {
                        domain: domain.clone(),
                        source: DomainSource::Dns.as_str(),
                    },
                );
            }
        }
    }

    pub fn record_flow_domain(
        &self,
        local_port: u16,
        remote_ip: IpAddr,
        remote_port: u16,
        domain: String,
        source: DomainSource,
    ) {
        let source_str = source.as_str();
        if let Ok(mut store) = self.domains.lock() {
            store.insert_flow(
                local_port,
                remote_ip,
                remote_port,
                DomainEntry {
                    domain: domain.clone(),
                    source: source_str,
                },
            );
        }

        // Enrich any recent event for this flow that was created before the TLS ClientHello arrived.
        let remote_ip_str = remote_ip.to_string();
        if let Ok(mut tracker) = self.tracker.lock() {
            for ev in &mut tracker.events {
                if ev.local_port == local_port
                    && ev.remote_port == remote_port
                    && ev.remote_ip == remote_ip_str
                {
                    ev.domain = Some(domain.clone());
                    ev.domain_source = Some(source_str);
                }
            }
        }
    }

    /// Captures a live snapshot of host sockets, owning processes, and recent outbound calls.
    pub fn take_snapshot(&self) -> NetworkSnapshot {
        let now_ms = unix_timestamp_ms();
        let sockets = read_all_sockets();
        let inode_map = build_inode_process_map();

        let mut connections = Vec::with_capacity(sockets.len());
        let mut current_inodes = HashSet::with_capacity(sockets.len());

        let domain_guard = self.domains.lock().ok();

        for sock in &sockets {
            current_inodes.insert(sock.inode);
            let proc_info = inode_map.get(&sock.inode);

            let resolved = domain_guard
                .as_ref()
                .and_then(|d| d.lookup(sock.local_port, sock.remote_ip, sock.remote_port));

            let (domain, domain_source) = match resolved {
                Some(entry) => (Some(entry.domain), Some(entry.source)),
                None => match self.dns.get_or_enqueue(sock.remote_ip) {
                    Some(ptr) => (Some(ptr), Some("rDNS")),
                    None => (None, None),
                },
            };

            connections.push(NetworkConnection {
                inode: sock.inode,
                protocol: sock.protocol,
                pid: proc_info.map(|p| p.pid),
                process_name: proc_info.map(|p| p.name.clone()),
                uid: sock.uid,
                local_ip: sock.local_ip.to_string(),
                local_port: sock.local_port,
                remote_ip: sock.remote_ip.to_string(),
                remote_port: sock.remote_port,
                domain,
                domain_source,
                state: sock.state,
                is_loopback: is_loopback_socket(sock),
            });
        }
        drop(domain_guard);

        // Sort active outbound connections first, then by process name and remote port.
        connections.sort_by(|a, b| {
            let a_listen = a.state == "LISTEN" || a.remote_port == 0;
            let b_listen = b.state == "LISTEN" || b.remote_port == 0;
            a_listen
                .cmp(&b_listen)
                .then_with(|| a.process_name.cmp(&b.process_name))
                .then_with(|| a.remote_port.cmp(&b.remote_port))
        });

        let recent_events = self.update_events(now_ms, &connections, &current_inodes);
        let capture_status = self
            .capture_status
            .lock()
            .map(|g| g.clone())
            .unwrap_or(CaptureStatus::Unavailable);

        NetworkSnapshot {
            timestamp_ms: now_ms,
            capture_status,
            executable_path: self.executable_path.clone(),
            connections,
            recent_events,
        }
    }

    pub fn clear_events(&self) {
        if let Ok(mut tracker) = self.tracker.lock() {
            tracker.events.clear();
        }
    }

    fn update_events(
        &self,
        now_ms: u64,
        connections: &[NetworkConnection],
        current_inodes: &HashSet<u64>,
    ) -> Vec<ConnectionEvent> {
        let Ok(mut tracker) = self.tracker.lock() else {
            return Vec::new();
        };

        for conn in connections {
            if tracker.seen_inodes.contains(&conn.inode) {
                continue;
            }
            if conn.remote_port == 0 || conn.state == "LISTEN" || conn.is_loopback {
                continue;
            }

            let event_id = tracker.next_event_id;
            tracker.next_event_id += 1;

            if tracker.events.len() >= MAX_RECENT_EVENTS {
                tracker.events.pop_back();
            }
            tracker.events.push_front(ConnectionEvent {
                id: event_id,
                timestamp_ms: now_ms,
                protocol: conn.protocol,
                pid: conn.pid,
                process_name: conn.process_name.clone(),
                local_port: conn.local_port,
                remote_ip: conn.remote_ip.clone(),
                remote_port: conn.remote_port,
                domain: conn.domain.clone(),
                domain_source: conn.domain_source,
                state: conn.state,
            });
        }

        tracker.seen_inodes = current_inodes.clone();
        tracker.events.iter().cloned().collect()
    }
}

fn is_loopback_socket(sock: &SocketEntry) -> bool {
    is_loopback_ip(sock.local_ip) && is_loopback_ip(sock.remote_ip)
        || is_loopback_ip(sock.remote_ip)
}

fn is_loopback_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_loopback(),
        IpAddr::V6(v6) => {
            v6.is_loopback() || v6.to_ipv4_mapped().is_some_and(|v4| v4.is_loopback())
        }
    }
}

fn unix_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
