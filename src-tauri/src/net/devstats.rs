use std::fs;

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct InterfaceBytes {
    pub rx_bytes: u64,
    pub tx_bytes: u64,
}

/// Reads total received and transmitted bytes across all non-loopback interfaces from `/proc/net/dev`.
///
/// Works unprivileged on Linux without `CAP_NET_RAW`.
pub fn read_interface_totals() -> InterfaceBytes {
    let Ok(content) = fs::read_to_string("/proc/net/dev") else {
        return InterfaceBytes::default();
    };
    parse_proc_net_dev(&content)
}

pub fn parse_proc_net_dev(content: &str) -> InterfaceBytes {
    let mut totals = InterfaceBytes::default();

    for line in content.lines().skip(2) {
        let Some((iface_raw, rest)) = line.split_once(':') else {
            continue;
        };
        let iface = iface_raw.trim();
        if iface.is_empty() || iface == "lo" {
            continue;
        }

        let mut cols = rest.split_whitespace();
        let Some(rx_str) = cols.next() else {
            continue;
        };
        // Skip packets, errs, drop, fifo, frame, compressed, multicast (7 columns).
        let Some(tx_str) = cols.nth(7) else {
            continue;
        };

        let rx = rx_str.parse::<u64>().unwrap_or(0);
        let tx = tx_str.parse::<u64>().unwrap_or(0);
        totals.rx_bytes = totals.rx_bytes.saturating_add(rx);
        totals.tx_bytes = totals.tx_bytes.saturating_add(tx);
    }

    totals
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_proc_net_dev_excluding_loopback() {
        let fixture = "\
Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:  999999     100    0    0    0     0          0         0   999999     100    0    0    0     0       0          0
 wlan0: 1234567    1200    0    0    0     0          0         0   456789     800    0    0    0     0       0          0
  eth0:   10000      10    0    0    0     0          0         0    20000      20    0    0    0     0       0          0
";
        let totals = parse_proc_net_dev(fixture);
        assert_eq!(totals.rx_bytes, 1_244_567);
        assert_eq!(totals.tx_bytes, 476_789);
    }
}
