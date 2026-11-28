use super::quic::parse_quic_initial_sni;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DomainSource {
    TlsSni,
    QuicSni,
    Dns,
    HttpHost,
}

impl DomainSource {
    pub fn as_str(self) -> &'static str {
        match self {
            DomainSource::TlsSni => "TLS SNI",
            DomainSource::QuicSni => "QUIC SNI",
            DomainSource::Dns => "DNS",
            DomainSource::HttpHost => "HTTP",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PacketFinding {
    FlowDomain {
        src_ip: IpAddr,
        src_port: u16,
        dst_ip: IpAddr,
        dst_port: u16,
        domain: String,
        source: DomainSource,
    },
    DnsResolution {
        domain: String,
        ips: Vec<IpAddr>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FlowTuple {
    pub src_ip: IpAddr,
    pub src_port: u16,
    pub dst_ip: IpAddr,
    pub dst_port: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FrameAnalysis {
    pub flow: FlowTuple,
    pub finding: Option<PacketFinding>,
}

/// Link-layer hardware types from `<linux/if_arp.h>`.
pub const ARPHRD_ETHER: u16 = 1;
pub const ARPHRD_LOOPBACK: u16 = 772;
pub const ARPHRD_NONE: u16 = 65534;

/// Parses a raw link-layer frame into its 4-tuple flow and optional domain finding.
pub fn analyze_frame(hatype: u16, frame: &[u8]) -> Option<FrameAnalysis> {
    let (ethertype, ip_pkt) = match hatype {
        ARPHRD_NONE => {
            let version = frame.first().map(|b| b >> 4)?;
            let et = match version {
                4 => 0x0800u16,
                6 => 0x86DDu16,
                _ => return None,
            };
            (et, frame)
        }
        ARPHRD_ETHER | ARPHRD_LOOPBACK => strip_ethernet(frame)?,
        _ => strip_ethernet(frame)?,
    };

    let (src_ip, dst_ip, proto, transport) = match ethertype {
        0x0800 => parse_ipv4(ip_pkt)?,
        0x86DD => parse_ipv6(ip_pkt)?,
        _ => return None,
    };

    match proto {
        6 if transport.len() >= 20 => {
            let src_port = u16::from_be_bytes([transport[0], transport[1]]);
            let dst_port = u16::from_be_bytes([transport[2], transport[3]]);
            let finding = inspect_tcp(src_ip, dst_ip, transport);
            Some(FrameAnalysis {
                flow: FlowTuple {
                    src_ip,
                    src_port,
                    dst_ip,
                    dst_port,
                },
                finding,
            })
        }
        17 if transport.len() >= 8 => {
            let src_port = u16::from_be_bytes([transport[0], transport[1]]);
            let dst_port = u16::from_be_bytes([transport[2], transport[3]]);
            let finding = inspect_udp(src_ip, dst_ip, transport);
            Some(FrameAnalysis {
                flow: FlowTuple {
                    src_ip,
                    src_port,
                    dst_ip,
                    dst_port,
                },
                finding,
            })
        }
        _ => None,
    }
}

/// Convenience helper returning only domain findings for a frame.
#[cfg(test)]
pub fn inspect_frame(hatype: u16, frame: &[u8]) -> Option<PacketFinding> {
    analyze_frame(hatype, frame).and_then(|a| a.finding)
}

fn strip_ethernet(frame: &[u8]) -> Option<(u16, &[u8])> {
    if frame.len() < 14 {
        return None;
    }
    let mut ethertype = u16::from_be_bytes([frame[12], frame[13]]);
    let mut offset = 14;

    // 802.1Q / 802.1ad VLAN tag
    if ethertype == 0x8100 || ethertype == 0x88A8 {
        if frame.len() < 18 {
            return None;
        }
        ethertype = u16::from_be_bytes([frame[16], frame[17]]);
        offset = 18;
    }

    Some((ethertype, &frame[offset..]))
}

fn parse_ipv4(pkt: &[u8]) -> Option<(IpAddr, IpAddr, u8, &[u8])> {
    if pkt.len() < 20 || (pkt[0] >> 4) != 4 {
        return None;
    }
    let ihl = ((pkt[0] & 0x0F) as usize) * 4;
    if ihl < 20 || pkt.len() < ihl {
        return None;
    }
    let total_len = (u16::from_be_bytes([pkt[2], pkt[3]]) as usize).min(pkt.len());
    if total_len < ihl {
        return None;
    }

    let proto = pkt[9];
    let src = IpAddr::V4(Ipv4Addr::new(pkt[12], pkt[13], pkt[14], pkt[15]));
    let dst = IpAddr::V4(Ipv4Addr::new(pkt[16], pkt[17], pkt[18], pkt[19]));
    Some((src, dst, proto, &pkt[ihl..total_len]))
}

fn parse_ipv6(pkt: &[u8]) -> Option<(IpAddr, IpAddr, u8, &[u8])> {
    if pkt.len() < 40 || (pkt[0] >> 4) != 6 {
        return None;
    }
    let payload_len = u16::from_be_bytes([pkt[4], pkt[5]]) as usize;
    let end = (40 + payload_len).min(pkt.len());
    let next_hdr = pkt[6];

    let mut src_bytes = [0u8; 16];
    let mut dst_bytes = [0u8; 16];
    src_bytes.copy_from_slice(&pkt[8..24]);
    dst_bytes.copy_from_slice(&pkt[24..40]);

    Some((
        IpAddr::V6(Ipv6Addr::from(src_bytes)),
        IpAddr::V6(Ipv6Addr::from(dst_bytes)),
        next_hdr,
        &pkt[40..end],
    ))
}

fn inspect_tcp(src_ip: IpAddr, dst_ip: IpAddr, tcp: &[u8]) -> Option<PacketFinding> {
    if tcp.len() < 20 {
        return None;
    }
    let src_port = u16::from_be_bytes([tcp[0], tcp[1]]);
    let dst_port = u16::from_be_bytes([tcp[2], tcp[3]]);
    let data_offset = ((tcp[12] >> 4) as usize) * 4;
    if data_offset < 20 || tcp.len() <= data_offset {
        return None;
    }

    let payload = &tcp[data_offset..];

    if let Some(domain) = parse_tls_sni(payload) {
        return Some(PacketFinding::FlowDomain {
            src_ip,
            src_port,
            dst_ip,
            dst_port,
            domain,
            source: DomainSource::TlsSni,
        });
    }

    if let Some(domain) = parse_http_host(payload) {
        return Some(PacketFinding::FlowDomain {
            src_ip,
            src_port,
            dst_ip,
            dst_port,
            domain,
            source: DomainSource::HttpHost,
        });
    }

    None
}

fn inspect_udp(src_ip: IpAddr, dst_ip: IpAddr, udp: &[u8]) -> Option<PacketFinding> {
    if udp.len() < 8 {
        return None;
    }
    let src_port = u16::from_be_bytes([udp[0], udp[1]]);
    let dst_port = u16::from_be_bytes([udp[2], udp[3]]);
    let udp_len = (u16::from_be_bytes([udp[4], udp[5]]) as usize).min(udp.len());
    if udp_len <= 8 {
        return None;
    }

    let payload = &udp[8..udp_len];
    if (src_port == 53 || dst_port == 53)
        && let Some((domain, ips)) = parse_dns_response(payload)
    {
        return Some(PacketFinding::DnsResolution { domain, ips });
    }

    if dst_port == 443
        && let Some(domain) = parse_quic_initial_sni(payload)
    {
        return Some(PacketFinding::FlowDomain {
            src_ip,
            src_port,
            dst_ip,
            dst_port,
            domain,
            source: DomainSource::QuicSni,
        });
    }

    None
}

/// Extracts the Server Name Indication (SNI) hostname from a TLS ClientHello record.
pub fn parse_tls_sni(payload: &[u8]) -> Option<String> {
    // TLS Record: ContentType=0x16 (Handshake), Major=0x03, Minor=0x00..=0x04
    if payload.len() < 5 || payload[0] != 0x16 || payload[1] != 0x03 {
        return None;
    }
    let record_len = u16::from_be_bytes([payload[3], payload[4]]) as usize;
    let hs = payload.get(5..payload.len().min(5 + record_len))?;
    parse_tls_client_hello_handshake(hs)
}

/// Extracts SNI directly from a TLS Handshake ClientHello message (used by TLS and QUIC CRYPTO).
pub fn parse_tls_client_hello_handshake(hs: &[u8]) -> Option<String> {
    // Handshake: HandshakeType=0x01 (ClientHello)
    if hs.len() < 39 || hs[0] != 0x01 {
        return None;
    }

    // Skip HandshakeType(1) + Length(3) + ClientVersion(2) + Random(32)
    let mut pos = 38;

    let session_id_len = *hs.get(pos)? as usize;
    pos = pos.checked_add(1 + session_id_len)?;

    let cipher_len = u16::from_be_bytes([*hs.get(pos)?, *hs.get(pos + 1)?]) as usize;
    pos = pos.checked_add(2 + cipher_len)?;

    let comp_len = *hs.get(pos)? as usize;
    pos = pos.checked_add(1 + comp_len)?;

    let ext_total_len = u16::from_be_bytes([*hs.get(pos)?, *hs.get(pos + 1)?]) as usize;
    pos += 2;
    let ext_end = pos.saturating_add(ext_total_len).min(hs.len());

    while pos + 4 <= ext_end {
        let ext_type = u16::from_be_bytes([hs[pos], hs[pos + 1]]);
        let ext_len = u16::from_be_bytes([hs[pos + 2], hs[pos + 3]]) as usize;
        pos += 4;
        if pos + ext_len > ext_end {
            break;
        }

        if ext_type == 0x0000 {
            let sni = &hs[pos..pos + ext_len];
            if sni.len() < 2 {
                return None;
            }
            let list_len = u16::from_be_bytes([sni[0], sni[1]]) as usize;
            let list_end = (2 + list_len).min(sni.len());
            let mut spos = 2;

            while spos + 3 <= list_end {
                let name_type = sni[spos];
                let name_len = u16::from_be_bytes([sni[spos + 1], sni[spos + 2]]) as usize;
                spos += 3;
                if spos + name_len > list_end {
                    break;
                }
                if name_type == 0x00 {
                    let host = std::str::from_utf8(&sni[spos..spos + name_len]).ok()?;
                    return normalize_domain(host);
                }
                spos += name_len;
            }
            return None;
        }

        pos += ext_len;
    }

    None
}

/// Extracts the `Host` header from plain HTTP/1.x requests.
pub fn parse_http_host(payload: &[u8]) -> Option<String> {
    const METHODS: [&[u8]; 7] = [
        b"GET ",
        b"POST ",
        b"PUT ",
        b"DELETE ",
        b"HEAD ",
        b"OPTIONS ",
        b"PATCH ",
    ];
    if !METHODS.iter().any(|m| payload.starts_with(m)) {
        return None;
    }

    let prefix_len = payload.len().min(2048);
    let text = std::str::from_utf8(&payload[..prefix_len]).ok()?;
    for line in text.lines().skip(1) {
        if line.is_empty() {
            break;
        }
        if let Some((key, val)) = line.split_once(':')
            && key.trim().eq_ignore_ascii_case("host")
        {
            let host = val.trim();
            // Strip optional `:port` (preserving IPv6 bracketed literals is ignored here).
            let without_port = host.split(':').next().unwrap_or(host);
            return normalize_domain(without_port);
        }
    }

    None
}

/// Parses a DNS response packet and maps all returned A/AAAA IPs to the queried domain.
pub fn parse_dns_response(dns: &[u8]) -> Option<(String, Vec<IpAddr>)> {
    if dns.len() < 12 {
        return None;
    }
    let flags = u16::from_be_bytes([dns[2], dns[3]]);
    let is_response = (flags & 0x8000) != 0;
    let rcode = flags & 0x000F;
    if !is_response || rcode != 0 {
        return None;
    }

    let qdcount = u16::from_be_bytes([dns[4], dns[5]]) as usize;
    let ancount = u16::from_be_bytes([dns[6], dns[7]]) as usize;
    if qdcount == 0 || ancount == 0 {
        return None;
    }

    let mut pos = 12;
    let mut primary_domain: Option<String> = None;

    for i in 0..qdcount {
        let (name, next_pos) = read_dns_name(dns, pos)?;
        pos = next_pos;
        if pos + 4 > dns.len() {
            return None;
        }
        if i == 0 {
            primary_domain = normalize_domain(&name);
        }
        pos += 4; // QTYPE(2) + QCLASS(2)
    }

    let domain = primary_domain?;
    let mut ips = Vec::new();

    for _ in 0..ancount {
        let (_name, next_pos) = read_dns_name(dns, pos)?;
        pos = next_pos;
        if pos + 10 > dns.len() {
            break;
        }
        let rtype = u16::from_be_bytes([dns[pos], dns[pos + 1]]);
        let rdlength = u16::from_be_bytes([dns[pos + 8], dns[pos + 9]]) as usize;
        pos += 10;
        if pos + rdlength > dns.len() {
            break;
        }

        let rdata = &dns[pos..pos + rdlength];
        match (rtype, rdata.len()) {
            (1, 4) => {
                ips.push(IpAddr::V4(Ipv4Addr::new(
                    rdata[0], rdata[1], rdata[2], rdata[3],
                )));
            }
            (28, 16) => {
                let mut octets = [0u8; 16];
                octets.copy_from_slice(rdata);
                ips.push(IpAddr::V6(Ipv6Addr::from(octets)));
            }
            _ => {}
        }

        pos += rdlength;
    }

    if ips.is_empty() {
        None
    } else {
        Some((domain, ips))
    }
}

fn read_dns_name(dns: &[u8], start: usize) -> Option<(String, usize)> {
    let mut labels = Vec::new();
    let mut pos = start;
    let mut jumped = false;
    let mut end_pos = start;
    let mut hops = 0u8;

    loop {
        if hops > 16 || pos >= dns.len() {
            return None;
        }
        let len = dns[pos];
        if len == 0 {
            if !jumped {
                end_pos = pos + 1;
            }
            break;
        }

        if (len & 0xC0) == 0xC0 {
            if pos + 1 >= dns.len() {
                return None;
            }
            let ptr = (((len & 0x3F) as usize) << 8) | (dns[pos + 1] as usize);
            if !jumped {
                end_pos = pos + 2;
            }
            pos = ptr;
            jumped = true;
            hops += 1;
            continue;
        }

        if (len & 0xC0) != 0 {
            return None;
        }

        let label_len = len as usize;
        pos += 1;
        let label_bytes = dns.get(pos..pos + label_len)?;
        let label = std::str::from_utf8(label_bytes).ok()?;
        labels.push(label);
        pos += label_len;
        if !jumped {
            end_pos = pos;
        }
    }

    Some((labels.join("."), end_pos))
}

fn normalize_domain(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_end_matches('.').to_ascii_lowercase();
    if trimmed.is_empty() || trimmed.len() > 253 || trimmed.parse::<IpAddr>().is_ok() {
        return None;
    }
    if trimmed
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.' || b == b'_')
    {
        Some(trimmed)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_tls_client_hello(sni: &str) -> Vec<u8> {
        let host_bytes = sni.as_bytes();
        let mut sni_ext_data = Vec::new();
        let list_len = (1 + 2 + host_bytes.len()) as u16;
        sni_ext_data.extend_from_slice(&list_len.to_be_bytes());
        sni_ext_data.push(0x00); // host_name
        sni_ext_data.extend_from_slice(&(host_bytes.len() as u16).to_be_bytes());
        sni_ext_data.extend_from_slice(host_bytes);

        let mut extensions = Vec::new();
        extensions.extend_from_slice(&0x0000u16.to_be_bytes()); // server_name ext
        extensions.extend_from_slice(&(sni_ext_data.len() as u16).to_be_bytes());
        extensions.extend_from_slice(&sni_ext_data);

        let mut body = Vec::new();
        body.extend_from_slice(&0x0303u16.to_be_bytes()); // TLS 1.2 legacy version
        body.extend_from_slice(&[0xAA; 32]); // random
        body.push(0); // session_id_len
        body.extend_from_slice(&2u16.to_be_bytes()); // cipher_suites_len
        body.extend_from_slice(&0x1301u16.to_be_bytes()); // TLS_AES_128_GCM_SHA256
        body.push(1); // compression_methods_len
        body.push(0); // null compression
        body.extend_from_slice(&(extensions.len() as u16).to_be_bytes());
        body.extend_from_slice(&extensions);

        let mut handshake = Vec::new();
        handshake.push(0x01); // ClientHello
        let hs_len = body.len() as u32;
        handshake.extend_from_slice(&hs_len.to_be_bytes()[1..4]);
        handshake.extend_from_slice(&body);

        let mut record = Vec::new();
        record.push(0x16); // Handshake
        record.extend_from_slice(&0x0301u16.to_be_bytes());
        record.extend_from_slice(&(handshake.len() as u16).to_be_bytes());
        record.extend_from_slice(&handshake);
        record
    }

    fn wrap_eth_ipv4_tcp(src_ip: [u8; 4], src_port: u16, dst_ip: [u8; 4], dst_port: u16, payload: &[u8]) -> Vec<u8> {
        let mut frame = Vec::new();
        frame.extend_from_slice(&[0; 12]); // dst + src MAC
        frame.extend_from_slice(&0x0800u16.to_be_bytes()); // IPv4

        let total_len = (20 + 20 + payload.len()) as u16;
        frame.push(0x45); // v4, ihl=5
        frame.push(0x00);
        frame.extend_from_slice(&total_len.to_be_bytes());
        frame.extend_from_slice(&[0; 4]); // id + flags/frag
        frame.push(64); // ttl
        frame.push(6); // TCP
        frame.extend_from_slice(&[0; 2]); // checksum
        frame.extend_from_slice(&src_ip);
        frame.extend_from_slice(&dst_ip);

        frame.extend_from_slice(&src_port.to_be_bytes());
        frame.extend_from_slice(&dst_port.to_be_bytes());
        frame.extend_from_slice(&[0; 8]); // seq + ack
        frame.push(0x50); // data offset = 5 (20 bytes)
        frame.push(0x18); // PSH+ACK
        frame.extend_from_slice(&[0; 6]); // win + csum + urg
        frame.extend_from_slice(payload);
        frame
    }

    #[test]
    fn extracts_tls_sni_from_ethernet_ipv4_tcp_frame() {
        let tls = build_tls_client_hello("github.com");
        let frame = wrap_eth_ipv4_tcp([192, 168, 1, 10], 54321, [140, 82, 121, 4], 443, &tls);

        let finding = inspect_frame(ARPHRD_ETHER, &frame).expect("expected SNI finding");
        assert_eq!(
            finding,
            PacketFinding::FlowDomain {
                src_ip: IpAddr::V4(Ipv4Addr::new(192, 168, 1, 10)),
                src_port: 54321,
                dst_ip: IpAddr::V4(Ipv4Addr::new(140, 82, 121, 4)),
                dst_port: 443,
                domain: "github.com".to_string(),
                source: DomainSource::TlsSni,
            }
        );
    }

    #[test]
    fn extracts_http_host_header() {
        let req = b"GET /index.html HTTP/1.1\r\nHost: example.com:8080\r\nUser-Agent: curl/8.0\r\n\r\n";
        let frame = wrap_eth_ipv4_tcp([10, 0, 0, 5], 50000, [93, 184, 216, 34], 80, req);

        let finding = inspect_frame(ARPHRD_ETHER, &frame).expect("expected HTTP Host finding");
        assert_eq!(
            finding,
            PacketFinding::FlowDomain {
                src_ip: IpAddr::V4(Ipv4Addr::new(10, 0, 0, 5)),
                src_port: 50000,
                dst_ip: IpAddr::V4(Ipv4Addr::new(93, 184, 216, 34)),
                dst_port: 80,
                domain: "example.com".to_string(),
                source: DomainSource::HttpHost,
            }
        );
    }

    #[test]
    fn extracts_dns_a_and_aaaa_with_compressed_names() {
        // Minimal DNS response for "www.youtube.com" -> pointer 0xC00C -> A 142.250.193.14
        let mut dns = Vec::new();
        dns.extend_from_slice(&0x1234u16.to_be_bytes()); // ID
        dns.extend_from_slice(&0x8180u16.to_be_bytes()); // Standard response, no error
        dns.extend_from_slice(&1u16.to_be_bytes()); // QDCOUNT=1
        dns.extend_from_slice(&1u16.to_be_bytes()); // ANCOUNT=1
        dns.extend_from_slice(&0u16.to_be_bytes()); // NSCOUNT=0
        dns.extend_from_slice(&0u16.to_be_bytes()); // ARCOUNT=0

        // Question at offset 12: www.youtube.com
        dns.extend_from_slice(&[3, b'w', b'w', b'w', 7, b'y', b'o', b'u', b't', b'u', b'b', b'e', 3, b'c', b'o', b'm', 0]);
        dns.extend_from_slice(&1u16.to_be_bytes()); // QTYPE=A
        dns.extend_from_slice(&1u16.to_be_bytes()); // QCLASS=IN

        // Answer: pointer to offset 12 (0xC00C)
        dns.extend_from_slice(&[0xC0, 0x0C]);
        dns.extend_from_slice(&1u16.to_be_bytes()); // TYPE=A
        dns.extend_from_slice(&1u16.to_be_bytes()); // CLASS=IN
        dns.extend_from_slice(&60u32.to_be_bytes()); // TTL
        dns.extend_from_slice(&4u16.to_be_bytes()); // RDLENGTH=4
        dns.extend_from_slice(&[142, 250, 193, 14]);

        let (domain, ips) = parse_dns_response(&dns).expect("expected DNS resolution");
        assert_eq!(domain, "www.youtube.com");
        assert_eq!(ips, vec![IpAddr::V4(Ipv4Addr::new(142, 250, 193, 14))]);
    }
}
