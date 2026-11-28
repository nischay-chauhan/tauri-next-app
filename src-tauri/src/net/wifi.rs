use serde::Serialize;
use std::collections::HashMap;
use std::net::IpAddr;
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub in_use: bool,
    pub ssid: String,
    pub bssid: String,
    pub channel: String,
    pub freq: String,
    pub rate: String,
    pub signal: u8,
    pub security: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedWifiProfile {
    pub name: String,
    pub uuid: String,
    pub autoconnect: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveWifiInterface {
    pub device: String,
    pub state: String,
    pub connection_name: Option<String>,
    pub connection_uuid: Option<String>,
    pub ipv4_address: Option<String>,
    pub gateway: Option<String>,
    pub dns_servers: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiStatus {
    pub radio_enabled: bool,
    pub active_interface: Option<ActiveWifiInterface>,
    pub networks: Vec<WifiNetwork>,
    pub saved_profiles: Vec<SavedWifiProfile>,
}

pub fn get_wifi_status(rescan: bool) -> Result<WifiStatus, String> {
    let radio_out = run_nmcli(&["-t", "radio", "wifi"])?;
    let radio_enabled = radio_out.trim().eq_ignore_ascii_case("enabled");

    let active_interface = read_active_wifi_interface()?;
    let networks = if radio_enabled {
        read_wifi_networks(rescan)?
    } else {
        Vec::new()
    };
    let saved_profiles = read_saved_wifi_profiles();

    Ok(WifiStatus {
        radio_enabled,
        active_interface,
        networks,
        saved_profiles,
    })
}

pub fn set_wifi_radio(enabled: bool) -> Result<(), String> {
    let arg = if enabled { "on" } else { "off" };
    run_nmcli(&["radio", "wifi", arg])?;
    Ok(())
}

pub fn connect_wifi(ssid: &str, password: Option<&str>) -> Result<String, String> {
    let ssid_trimmed = ssid.trim();
    if ssid_trimmed.is_empty() {
        return Err("SSID cannot be empty.".to_string());
    }

    let mut args = vec!["device", "wifi", "connect", ssid_trimmed];
    if let Some(pw) = password
        && !pw.is_empty()
    {
        args.push("password");
        args.push(pw);
    }

    run_nmcli(&args)
}

pub fn disconnect_wifi(device: &str) -> Result<(), String> {
    let dev = device.trim();
    if dev.is_empty() {
        return Err("Wi-Fi device name cannot be empty.".to_string());
    }
    run_nmcli(&["device", "disconnect", dev])?;
    Ok(())
}

pub fn forget_wifi_profile(uuid: &str) -> Result<(), String> {
    let clean = uuid.trim();
    if clean.is_empty() {
        return Err("Connection UUID is required.".to_string());
    }
    run_nmcli(&["connection", "delete", "uuid", clean])?;
    Ok(())
}

pub fn set_wifi_dns(connection_uuid: &str, dns_servers: &[String]) -> Result<(), String> {
    let uuid = connection_uuid.trim();
    if uuid.is_empty() {
        return Err("Active connection UUID is required.".to_string());
    }

    let mut validated = Vec::new();
    for raw in dns_servers {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        trimmed
            .parse::<IpAddr>()
            .map_err(|_| format!("Invalid IP address: {trimmed}"))?;
        validated.push(trimmed.to_string());
    }

    if validated.is_empty() {
        run_nmcli(&[
            "connection",
            "modify",
            uuid,
            "ipv4.dns",
            "",
            "ipv4.ignore-auto-dns",
            "no",
        ])?;
    } else {
        let joined = validated.join(" ");
        run_nmcli(&[
            "connection",
            "modify",
            uuid,
            "ipv4.dns",
            &joined,
            "ipv4.ignore-auto-dns",
            "yes",
        ])?;
    }

    run_nmcli(&["connection", "up", uuid])?;
    Ok(())
}

fn read_saved_wifi_profiles() -> Vec<SavedWifiProfile> {
    let Ok(raw) = run_nmcli(&[
        "-t",
        "-e",
        "yes",
        "-f",
        "NAME,UUID,TYPE,AUTOCONNECT",
        "connection",
        "show",
    ]) else {
        return Vec::new();
    };

    raw.lines()
        .filter_map(|line| {
            let cols = split_nmcli_escaped(line);
            if cols.len() >= 4 && cols[2] == "802-11-wireless" {
                Some(SavedWifiProfile {
                    name: cols[0].clone(),
                    uuid: cols[1].clone(),
                    autoconnect: cols[3].eq_ignore_ascii_case("yes"),
                })
            } else {
                None
            }
        })
        .collect()
}

fn read_active_wifi_interface() -> Result<Option<ActiveWifiInterface>, String> {
    let raw = run_nmcli(&[
        "-t",
        "-e",
        "yes",
        "-f",
        "GENERAL.DEVICE,GENERAL.TYPE,GENERAL.STATE,GENERAL.CONNECTION,IP4.ADDRESS,IP4.GATEWAY,IP4.DNS",
        "device",
        "show",
    ])?;

    let uuid_by_dev = read_active_uuids_by_device();

    for block in raw.split("\n\n") {
        let mut device = None;
        let mut dev_type = None;
        let mut state = String::new();
        let mut conn_name = None;
        let mut ipv4 = None;
        let mut gateway = None;
        let mut dns_servers = Vec::new();

        for line in block.lines() {
            let parts = split_nmcli_escaped(line);
            if parts.len() < 2 {
                continue;
            }
            let key = parts[0].as_str();
            let val = parts[1].trim();

            if key == "GENERAL.DEVICE" {
                device = Some(val.to_string());
            } else if key == "GENERAL.TYPE" {
                dev_type = Some(val.to_string());
            } else if key == "GENERAL.STATE" {
                state = val.to_string();
            } else if key == "GENERAL.CONNECTION" && !val.is_empty() && val != "--" {
                conn_name = Some(val.to_string());
            } else if key.starts_with("IP4.ADDRESS") && ipv4.is_none() && !val.is_empty() {
                ipv4 = Some(val.to_string());
            } else if key == "IP4.GATEWAY" && !val.is_empty() && val != "--" {
                gateway = Some(val.to_string());
            } else if key.starts_with("IP4.DNS") && !val.is_empty() {
                dns_servers.push(val.to_string());
            }
        }

        if dev_type.as_deref() == Some("wifi")
            && let Some(dev) = device
        {
            let connection_uuid = uuid_by_dev.get(&dev).cloned();
            return Ok(Some(ActiveWifiInterface {
                device: dev,
                state,
                connection_name: conn_name,
                connection_uuid,
                ipv4_address: ipv4,
                gateway,
                dns_servers,
            }));
        }
    }

    Ok(None)
}

fn read_active_uuids_by_device() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Ok(raw) =
        run_nmcli(&["-t", "-e", "yes", "-f", "UUID,DEVICE", "connection", "show", "--active"])
    else {
        return map;
    };

    for line in raw.lines() {
        let parts = split_nmcli_escaped(line);
        if parts.len() >= 2 && !parts[0].is_empty() && !parts[1].is_empty() {
            map.insert(parts[1].clone(), parts[0].clone());
        }
    }
    map
}

fn read_wifi_networks(rescan: bool) -> Result<Vec<WifiNetwork>, String> {
    let mut args = vec![
        "-t",
        "-e",
        "yes",
        "-f",
        "IN-USE,SSID,BSSID,CHAN,FREQ,RATE,SIGNAL,SECURITY",
        "device",
        "wifi",
        "list",
    ];
    if rescan {
        args.push("--rescan");
        args.push("yes");
    }

    let raw = run_nmcli(&args)?;
    let mut networks = parse_wifi_list(&raw);

    networks.sort_by(|a, b| b.in_use.cmp(&a.in_use).then_with(|| b.signal.cmp(&a.signal)));
    Ok(networks)
}

fn parse_wifi_list(raw: &str) -> Vec<WifiNetwork> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let cols = split_nmcli_escaped(line);
        if cols.len() < 8 {
            continue;
        }
        let ssid = cols[1].trim().to_string();
        if ssid.is_empty() {
            continue;
        }
        out.push(WifiNetwork {
            in_use: cols[0].trim() == "*",
            ssid,
            bssid: cols[2].trim().to_string(),
            channel: cols[3].trim().to_string(),
            freq: cols[4].trim().to_string(),
            rate: cols[5].trim().to_string(),
            signal: cols[6].trim().parse::<u8>().unwrap_or(0),
            security: cols[7].trim().to_string(),
        });
    }
    out
}

/// Splits a `-t -e yes` `nmcli` output line on unescaped `:` separators.
fn split_nmcli_escaped(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut chars = line.chars();

    while let Some(ch) = chars.next() {
        if ch == '\\' {
            if let Some(next) = chars.next() {
                current.push(next);
            }
        } else if ch == ':' {
            fields.push(std::mem::take(&mut current));
        } else {
            current.push(ch);
        }
    }
    fields.push(current);
    fields
}

fn run_nmcli(args: &[&str]) -> Result<String, String> {
    let output = Command::new("nmcli")
        .args(args)
        .output()
        .map_err(|e| format!("Failed to execute nmcli: {e}"))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        Err(if detail.is_empty() {
            format!("nmcli exited with status {}", output.status)
        } else {
            detail
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_escaped_nmcli_wifi_rows() {
        let raw = r"*:My\:Home\:WiFi:AA\:BB\:CC\:DD\:EE\:FF:36:5180 MHz:540 Mbit/s:84:WPA2
 :GuestNet:11\:22\:33\:44\:55\:66:6:2437 MHz:130 Mbit/s:52:WPA2 WPA3
";
        let list = parse_wifi_list(raw);
        assert_eq!(list.len(), 2);
        assert!(list[0].in_use);
        assert_eq!(list[0].ssid, "My:Home:WiFi");
        assert_eq!(list[0].bssid, "AA:BB:CC:DD:EE:FF");
        assert_eq!(list[0].signal, 84);
        assert!(!list[1].in_use);
        assert_eq!(list[1].ssid, "GuestNet");
    }
}
