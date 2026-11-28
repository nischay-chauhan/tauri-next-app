use std::collections::{HashMap, HashSet};
use std::ffi::CStr;
use std::net::{IpAddr, SocketAddr, SocketAddrV4, SocketAddrV6};
use std::sync::mpsc::{self, SyncSender};
use std::sync::{Arc, Mutex};
use std::thread;

const MAX_CACHE_ENTRIES: usize = 2048;
const QUEUE_CAPACITY: usize = 128;

/// Non-blocking reverse-DNS cache backed by a single background worker thread.
pub struct DnsCache {
    cache: Arc<Mutex<HashMap<IpAddr, Option<String>>>>,
    pending: Arc<Mutex<HashSet<IpAddr>>>,
    tx: SyncSender<IpAddr>,
}

impl DnsCache {
    pub fn new() -> Self {
        let cache = Arc::new(Mutex::new(HashMap::new()));
        let pending = Arc::new(Mutex::new(HashSet::new()));
        let (tx, rx) = mpsc::sync_channel::<IpAddr>(QUEUE_CAPACITY);

        let worker_cache = Arc::clone(&cache);
        let worker_pending = Arc::clone(&pending);

        thread::Builder::new()
            .name("rdns-worker".to_string())
            .spawn(move || {
                while let Ok(ip) = rx.recv() {
                    let host = reverse_lookup(ip);

                    if let Ok(mut guard) = worker_cache.lock() {
                        if guard.len() >= MAX_CACHE_ENTRIES {
                            guard.clear();
                        }
                        guard.insert(ip, host);
                    }
                    if let Ok(mut guard) = worker_pending.lock() {
                        guard.remove(&ip);
                    }
                }
            })
            .expect("spawn rdns-worker thread");

        Self { cache, pending, tx }
    }

    /// Returns cached hostname if known, otherwise schedules a background lookup.
    pub fn get_or_enqueue(&self, ip: IpAddr) -> Option<String> {
        if ip.is_unspecified() || ip.is_loopback() || ip.is_multicast() {
            return None;
        }

        if let Ok(guard) = self.cache.lock()
            && let Some(cached) = guard.get(&ip)
        {
            return cached.clone();
        }

        if let Ok(mut guard) = self.pending.lock()
            && guard.insert(ip)
            && self.tx.try_send(ip).is_err()
        {
            guard.remove(&ip);
        }

        None
    }
}

fn reverse_lookup(ip: IpAddr) -> Option<String> {
    let mut host_buf = [0 as libc::c_char; libc::NI_MAXHOST as usize];

    let rc = match SocketAddr::new(ip, 0) {
        SocketAddr::V4(v4) => lookup_v4(v4, &mut host_buf),
        SocketAddr::V6(v6) => lookup_v6(v6, &mut host_buf),
    };

    if rc != 0 {
        return None;
    }

    let cstr = unsafe { CStr::from_ptr(host_buf.as_ptr()) };
    let host = cstr.to_str().ok()?.trim().to_string();

    // NI_NAMEREQD ensures numeric-only failures return non-zero, but guard anyway.
    if host.is_empty() || host == ip.to_string() {
        None
    } else {
        Some(host)
    }
}

fn lookup_v4(addr: SocketAddrV4, buf: &mut [libc::c_char]) -> libc::c_int {
    let octets = addr.ip().octets();
    let sa = libc::sockaddr_in {
        sin_family: libc::AF_INET as libc::sa_family_t,
        sin_port: 0,
        sin_addr: libc::in_addr {
            s_addr: u32::from_ne_bytes(octets),
        },
        sin_zero: [0; 8],
    };

    unsafe {
        libc::getnameinfo(
            (&raw const sa).cast::<libc::sockaddr>(),
            std::mem::size_of::<libc::sockaddr_in>() as libc::socklen_t,
            buf.as_mut_ptr(),
            buf.len() as libc::socklen_t,
            std::ptr::null_mut(),
            0,
            libc::NI_NAMEREQD,
        )
    }
}

fn lookup_v6(addr: SocketAddrV6, buf: &mut [libc::c_char]) -> libc::c_int {
    let sa = libc::sockaddr_in6 {
        sin6_family: libc::AF_INET6 as libc::sa_family_t,
        sin6_port: 0,
        sin6_flowinfo: 0,
        sin6_addr: libc::in6_addr {
            s6_addr: addr.ip().octets(),
        },
        sin6_scope_id: addr.scope_id(),
    };

    unsafe {
        libc::getnameinfo(
            (&raw const sa).cast::<libc::sockaddr>(),
            std::mem::size_of::<libc::sockaddr_in6>() as libc::socklen_t,
            buf.as_mut_ptr(),
            buf.len() as libc::socklen_t,
            std::ptr::null_mut(),
            0,
            libc::NI_NAMEREQD,
        )
    }
}
