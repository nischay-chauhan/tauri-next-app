use super::MonitorState;
use super::packet::{PacketFinding, analyze_frame};
use serde::Serialize;
use std::io;
use std::mem;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::sync::Arc;
use std::thread;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CaptureStatus {
    Active,
    PermissionRequired,
    Unavailable,
}

/// Starts a background `AF_PACKET` raw socket sniffer if `CAP_NET_RAW` is available.
pub fn start_sniffer(state: Arc<MonitorState>) -> CaptureStatus {
    match open_packet_socket() {
        Ok(fd) => {
            thread::Builder::new()
                .name("packet-sniffer".to_string())
                .spawn(move || run_capture_loop(fd, &state))
                .expect("spawn packet-sniffer thread");
            CaptureStatus::Active
        }
        Err(err) => {
            let code = err.raw_os_error();
            if code == Some(libc::EPERM) || code == Some(libc::EACCES) {
                CaptureStatus::PermissionRequired
            } else {
                log::warn!("packet sniffer unavailable: {err}");
                CaptureStatus::Unavailable
            }
        }
    }
}

fn open_packet_socket() -> io::Result<OwnedFd> {
    let protocol = (libc::ETH_P_ALL as u16).to_be() as libc::c_int;
    let raw_fd = unsafe { libc::socket(libc::AF_PACKET, libc::SOCK_RAW, protocol) };
    if raw_fd < 0 {
        return Err(io::Error::last_os_error());
    }

    let fd = unsafe { OwnedFd::from_raw_fd(raw_fd) };

    let buf_size: libc::c_int = 2 * 1024 * 1024;
    unsafe {
        libc::setsockopt(
            fd.as_raw_fd(),
            libc::SOL_SOCKET,
            libc::SO_RCVBUF,
            (&raw const buf_size).cast::<libc::c_void>(),
            mem::size_of::<libc::c_int>() as libc::socklen_t,
        );
    }

    Ok(fd)
}

fn run_capture_loop(fd: OwnedFd, state: &MonitorState) {
    let mut buf = [0u8; 4096];

    loop {
        let mut sll: libc::sockaddr_ll = unsafe { mem::zeroed() };
        let mut addr_len = mem::size_of::<libc::sockaddr_ll>() as libc::socklen_t;

        let n = unsafe {
            libc::recvfrom(
                fd.as_raw_fd(),
                buf.as_mut_ptr().cast::<libc::c_void>(),
                buf.len(),
                0,
                (&raw mut sll).cast::<libc::sockaddr>(),
                &raw mut addr_len,
            )
        };

        if n < 0 {
            let err = io::Error::last_os_error();
            if err.kind() == io::ErrorKind::Interrupted {
                continue;
            }
            log::warn!("packet sniffer stopped: {err}");
            break;
        }

        let n = n as usize;
        if n == 0 {
            continue;
        }

        let is_outgoing = sll.sll_pkttype == libc::PACKET_OUTGOING;
        let is_incoming = sll.sll_pkttype == libc::PACKET_HOST;
        if !is_outgoing && !is_incoming {
            continue;
        }

        if let Some(analysis) = analyze_frame(sll.sll_hatype, &buf[..n]) {
            let flow = analysis.flow;
            if is_outgoing {
                state.record_flow_bytes(flow.src_port, flow.dst_ip, flow.dst_port, 0, n as u64);
            } else {
                state.record_flow_bytes(flow.dst_port, flow.src_ip, flow.src_port, n as u64, 0);
            }

            if let Some(finding) = analysis.finding {
                match finding {
                    PacketFinding::DnsResolution { domain, ips } => {
                        state.record_dns_resolution(domain, &ips);
                    }
                    PacketFinding::FlowDomain {
                        src_ip: _,
                        src_port,
                        dst_ip,
                        dst_port,
                        domain,
                        source,
                    } => {
                        state.record_flow_domain(src_port, dst_ip, dst_port, domain, source);
                    }
                }
            }
        }
    }
}
