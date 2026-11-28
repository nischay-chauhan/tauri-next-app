use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Protocol {
    Tcp,
    Tcp6,
    Udp,
    Udp6,
}

impl Protocol {
    fn is_udp(self) -> bool {
        matches!(self, Protocol::Udp | Protocol::Udp6)
    }

    fn is_v6(self) -> bool {
        matches!(self, Protocol::Tcp6 | Protocol::Udp6)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SocketEntry {
    pub protocol: Protocol,
    pub local_ip: IpAddr,
    pub local_port: u16,
    pub remote_ip: IpAddr,
    pub remote_port: u16,
    pub state: &'static str,
    pub uid: u32,
    pub inode: u64,
}

#[derive(Debug, Clone)]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
}

/// Reads active TCP/UDP IPv4 and IPv6 sockets from `/proc/net/*`.
pub fn read_all_sockets() -> Vec<SocketEntry> {
    let tables = [
        (Protocol::Tcp, "/proc/net/tcp"),
        (Protocol::Tcp6, "/proc/net/tcp6"),
        (Protocol::Udp, "/proc/net/udp"),
        (Protocol::Udp6, "/proc/net/udp6"),
    ];

    let mut entries = Vec::new();
    for (protocol, path) in tables {
        if let Ok(content) = fs::read_to_string(path) {
            parse_proc_net_table(protocol, &content, &mut entries);
        }
    }
    entries
}

/// Parses a single `/proc/net/{tcp,tcp6,udp,udp6}` table into `SocketEntry` items.
pub fn parse_proc_net_table(protocol: Protocol, content: &str, out: &mut Vec<SocketEntry>) {
    for line in content.lines().skip(1) {
        if let Some(entry) = parse_proc_net_line(protocol, line) {
            out.push(entry);
        }
    }
}

fn parse_proc_net_line(protocol: Protocol, line: &str) -> Option<SocketEntry> {
    let mut cols = line.split_whitespace();
    let _sl = cols.next()?;
    let local_raw = cols.next()?;
    let remote_raw = cols.next()?;
    let state_raw = cols.next()?;
    let _queues = cols.next()?;
    let _timer = cols.next()?;
    let _retrans = cols.next()?;
    let uid: u32 = cols.next()?.parse().ok()?;
    let _timeout = cols.next()?;
    let inode: u64 = cols.next()?.parse().ok()?;

    // Inode 0 represents a closed/unowned kernel time-wait or placeholder socket.
    if inode == 0 {
        return None;
    }

    let (local_ip, local_port) = parse_hex_addr_port(local_raw, protocol.is_v6())?;
    let (remote_ip, remote_port) = parse_hex_addr_port(remote_raw, protocol.is_v6())?;
    let state_code = u8::from_str_radix(state_raw, 16).ok()?;
    let state = socket_state_name(state_code, protocol.is_udp());

    Some(SocketEntry {
        protocol,
        local_ip,
        local_port,
        remote_ip,
        remote_port,
        state,
        uid,
        inode,
    })
}

fn parse_hex_addr_port(token: &str, is_v6: bool) -> Option<(IpAddr, u16)> {
    let (ip_hex, port_hex) = token.split_once(':')?;
    let port = u16::from_str_radix(port_hex, 16).ok()?;

    let ip = if is_v6 {
        IpAddr::V6(parse_proc_ipv6(ip_hex)?)
    } else {
        IpAddr::V4(parse_proc_ipv4(ip_hex)?)
    };

    Some((ip, port))
}

fn parse_proc_ipv4(hex: &str) -> Option<Ipv4Addr> {
    if hex.len() != 8 {
        return None;
    }
    let word = u32::from_str_radix(hex, 16).ok()?;
    Some(Ipv4Addr::from(word.to_ne_bytes()))
}

fn parse_proc_ipv6(hex: &str) -> Option<Ipv6Addr> {
    if hex.len() != 32 {
        return None;
    }
    // Linux /proc/net/tcp6 formats struct in6_addr as four 32-bit host-endian words.
    let mut octets = [0u8; 16];
    let (chunks, remainder) = hex.as_bytes().as_chunks::<8>();
    if !remainder.is_empty() {
        return None;
    }
    for (i, chunk) in chunks.iter().enumerate() {
        let s = std::str::from_utf8(chunk).ok()?;
        let word = u32::from_str_radix(s, 16).ok()?;
        let bytes = word.to_ne_bytes();
        octets[i * 4..i * 4 + 4].copy_from_slice(&bytes);
    }
    Some(Ipv6Addr::from(octets))
}

fn socket_state_name(code: u8, is_udp: bool) -> &'static str {
    match code {
        0x01 => "ESTABLISHED",
        0x02 => "SYN_SENT",
        0x03 => "SYN_RECV",
        0x04 => "FIN_WAIT1",
        0x05 => "FIN_WAIT2",
        0x06 => "TIME_WAIT",
        0x07 => {
            if is_udp {
                "UNCONN"
            } else {
                "CLOSE"
            }
        }
        0x08 => "CLOSE_WAIT",
        0x09 => "LAST_ACK",
        0x0A => "LISTEN",
        0x0B => "CLOSING",
        _ => "UNKNOWN",
    }
}

/// Scans `/proc/<pid>/fd` for `socket:[<inode>]` links to map inodes to processes.
///
/// Only processes readable by the current user can be attributed; root-owned
/// system processes are silently skipped.
pub fn build_inode_process_map() -> HashMap<u64, ProcessInfo> {
    let mut map = HashMap::new();
    let Ok(proc_entries) = fs::read_dir("/proc") else {
        return map;
    };

    for entry in proc_entries.flatten() {
        let file_name = entry.file_name();
        let Some(pid_str) = file_name.to_str() else {
            continue;
        };
        let Ok(pid) = pid_str.parse::<u32>() else {
            continue;
        };

        let proc_dir = entry.path();
        let fd_dir = proc_dir.join("fd");
        let Ok(fd_entries) = fs::read_dir(&fd_dir) else {
            continue;
        };

        let mut process_name: Option<String> = None;

        for fd in fd_entries.flatten() {
            let Ok(target) = fs::read_link(fd.path()) else {
                continue;
            };
            let Some(inode) = parse_socket_inode(&target) else {
                continue;
            };

            let name = process_name
                .get_or_insert_with(|| resolve_process_name(&proc_dir))
                .clone();

            map.entry(inode).or_insert(ProcessInfo { pid, name });
        }
    }

    map
}

fn parse_socket_inode(target: &Path) -> Option<u64> {
    let s = target.to_str()?;
    let inner = s.strip_prefix("socket:[")?.strip_suffix(']')?;
    inner.parse::<u64>().ok()
}

fn resolve_process_name(proc_dir: &Path) -> String {
    // Prefer executable basename over /proc/<pid>/comm (which is truncated to 15 bytes
    // and often overridden by worker threads/subprocesses in Chromium/Brave).
    if let Ok(exe) = fs::read_link(proc_dir.join("exe"))
        && let Some(name) = exe.file_name().and_then(|n| n.to_str())
    {
        return name.strip_suffix(" (deleted)").unwrap_or(name).to_string();
    }

    if let Ok(comm) = fs::read_to_string(proc_dir.join("comm")) {
        let trimmed = comm.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }

    "unknown".to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::{TcpListener, TcpStream};

    #[test]
    fn parses_proc_net_tcp_ipv4_and_ipv6_fixtures() {
        let tcp_fixture = "\
  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 12345 1 00000000 100 0 0 10 0
   1: 0A00020F:A1B2 0E1EFA8E:01BB 01 00000000:00000000 00:00000000 00000000  1000        0 67890 1 00000000 20 4 30 10 -1
";
        let mut out = Vec::new();
        parse_proc_net_table(Protocol::Tcp, tcp_fixture, &mut out);
        assert_eq!(out.len(), 2);

        assert_eq!(out[0].local_ip, IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1)));
        assert_eq!(out[0].local_port, 8080);
        assert_eq!(out[0].remote_ip, IpAddr::V4(Ipv4Addr::UNSPECIFIED));
        assert_eq!(out[0].remote_port, 0);
        assert_eq!(out[0].state, "LISTEN");
        assert_eq!(out[0].inode, 12345);

        assert_eq!(out[1].local_port, 0xA1B2);
        assert_eq!(out[1].remote_port, 443);
        assert_eq!(out[1].state, "ESTABLISHED");
        assert_eq!(out[1].uid, 1000);
        assert_eq!(out[1].inode, 67890);

        let tcp6_fixture = "\
  sl  local_address                         remote_address                        st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000000000000000000001000000:0BB8 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 99999 1 00000000 100 0 0 10 0
";
        let mut out6 = Vec::new();
        parse_proc_net_table(Protocol::Tcp6, tcp6_fixture, &mut out6);
        assert_eq!(out6.len(), 1);
        assert_eq!(out6[0].local_ip, IpAddr::V6(Ipv6Addr::LOCALHOST));
        assert_eq!(out6[0].local_port, 3000);
        assert_eq!(out6[0].remote_ip, IpAddr::V6(Ipv6Addr::UNSPECIFIED));
        assert_eq!(out6[0].state, "LISTEN");
    }

    #[test]
    fn maps_live_loopback_socket_to_current_process() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let addr = listener.local_addr().expect("local addr");
        let _client = TcpStream::connect(addr).expect("connect loopback");
        let (_accepted, _) = listener.accept().expect("accept loopback");

        let sockets = read_all_sockets();
        let inodes = build_inode_process_map();
        let my_pid = std::process::id();

        let found = sockets.iter().find(|s| {
            s.protocol == Protocol::Tcp
                && s.state == "ESTABLISHED"
                && s.remote_ip == IpAddr::V4(Ipv4Addr::LOCALHOST)
                && s.remote_port == addr.port()
        });

        let sock = found.expect("expected live loopback ESTABLISHED socket in /proc/net/tcp");
        let proc_info = inodes
            .get(&sock.inode)
            .expect("expected socket inode to map to current process");
        assert_eq!(proc_info.pid, my_pid);
    }
}
