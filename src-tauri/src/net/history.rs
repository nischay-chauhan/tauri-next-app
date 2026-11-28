use super::ConnectionEvent;
use super::procfs::Protocol;
use super::speedtest::SpeedTestResult;
use rusqlite::{Connection, params};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct HistoryStore {
    conn: Mutex<Connection>,
}

impl HistoryStore {
    pub fn open_default() -> Option<Self> {
        let db_path = default_db_path()?;
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent).ok()?;
        }
        let conn = Connection::open(db_path).ok()?;
        Self::from_connection(conn).ok()
    }

    fn from_connection(conn: Connection) -> rusqlite::Result<Self> {
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             CREATE TABLE IF NOT EXISTS connection_events (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 timestamp_ms INTEGER NOT NULL,
                 protocol TEXT NOT NULL,
                 pid INTEGER,
                 process_name TEXT,
                 local_port INTEGER NOT NULL,
                 remote_ip TEXT NOT NULL,
                 remote_port INTEGER NOT NULL,
                 domain TEXT,
                 domain_source TEXT,
                 state TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_events_ts ON connection_events(timestamp_ms DESC);
             CREATE TABLE IF NOT EXISTS speed_tests (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 tested_at_ms INTEGER NOT NULL,
                 min_ping_ms REAL NOT NULL,
                 avg_ping_ms REAL NOT NULL,
                 jitter_ms REAL NOT NULL,
                 packet_loss_pct REAL NOT NULL,
                 download_mbps REAL NOT NULL,
                 upload_mbps REAL NOT NULL,
                 server TEXT NOT NULL
             );",
        )?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn insert_event(&self, ev: &ConnectionEvent) -> Option<i64> {
        let Ok(guard) = self.conn.lock() else {
            return None;
        };
        guard
            .execute(
                "INSERT INTO connection_events
                 (timestamp_ms, protocol, pid, process_name, local_port, remote_ip, remote_port, domain, domain_source, state)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    ev.timestamp_ms as i64,
                    protocol_to_str(ev.protocol),
                    ev.pid.map(i64::from),
                    ev.process_name,
                    i64::from(ev.local_port),
                    ev.remote_ip,
                    i64::from(ev.remote_port),
                    ev.domain,
                    ev.domain_source,
                    ev.state,
                ],
            )
            .ok()?;
        Some(guard.last_insert_rowid())
    }

    pub fn enrich_recent_flow(
        &self,
        local_port: u16,
        remote_ip: &str,
        remote_port: u16,
        domain: &str,
        source: &str,
    ) {
        let Ok(guard) = self.conn.lock() else {
            return;
        };
        let _ = guard.execute(
            "UPDATE connection_events
             SET domain = ?1, domain_source = ?2
             WHERE id IN (
                 SELECT id FROM connection_events
                 WHERE local_port = ?3 AND remote_ip = ?4 AND remote_port = ?5
                 ORDER BY id DESC LIMIT 1
             )",
            params![
                domain,
                source,
                i64::from(local_port),
                remote_ip,
                i64::from(remote_port),
            ],
        );
    }

    pub fn query_events(&self, since_ms: u64, search: &str, limit: usize) -> Vec<ConnectionEvent> {
        let Ok(guard) = self.conn.lock() else {
            return Vec::new();
        };

        let pattern = format!("%{}%", search.trim().to_ascii_lowercase());
        let sql = if search.trim().is_empty() {
            "SELECT id, timestamp_ms, protocol, pid, process_name, local_port, remote_ip, remote_port, domain, domain_source, state
             FROM connection_events
             WHERE timestamp_ms >= ?1
             ORDER BY id DESC
             LIMIT ?2"
        } else {
            "SELECT id, timestamp_ms, protocol, pid, process_name, local_port, remote_ip, remote_port, domain, domain_source, state
             FROM connection_events
             WHERE timestamp_ms >= ?1
               AND (
                 LOWER(COALESCE(process_name, '')) LIKE ?3
                 OR LOWER(COALESCE(domain, '')) LIKE ?3
                 OR LOWER(remote_ip) LIKE ?3
                 OR CAST(remote_port AS TEXT) LIKE ?3
               )
             ORDER BY id DESC
             LIMIT ?2"
        };

        let Ok(mut stmt) = guard.prepare(sql) else {
            return Vec::new();
        };

        let row_mapper = |row: &rusqlite::Row<'_>| -> rusqlite::Result<ConnectionEvent> {
            let proto_str: String = row.get(2)?;
            let pid_opt: Option<i64> = row.get(3)?;
            let source_opt: Option<String> = row.get(9)?;
            let state_str: String = row.get(10)?;

            Ok(ConnectionEvent {
                id: row.get::<_, i64>(0)? as u64,
                timestamp_ms: row.get::<_, i64>(1)? as u64,
                protocol: str_to_protocol(&proto_str),
                pid: pid_opt.and_then(|v| u32::try_from(v).ok()),
                process_name: row.get(4)?,
                local_port: row.get::<_, i64>(5)? as u16,
                remote_ip: row.get(6)?,
                remote_port: row.get::<_, i64>(7)? as u16,
                domain: row.get(8)?,
                domain_source: source_opt.map(leak_or_static_source).unwrap_or(None),
                state: leak_or_static_state(&state_str),
            })
        };

        let rows = if search.trim().is_empty() {
            stmt.query_map(params![since_ms as i64, limit as i64], row_mapper)
        } else {
            stmt.query_map(params![since_ms as i64, limit as i64, pattern], row_mapper)
        };

        let Ok(iter) = rows else {
            return Vec::new();
        };
        iter.flatten().collect()
    }

    pub fn clear_all(&self) {
        if let Ok(guard) = self.conn.lock() {
            let _ = guard.execute("DELETE FROM connection_events", []);
        }
    }

    pub fn insert_speed_test(&self, res: &SpeedTestResult) {
        let Ok(guard) = self.conn.lock() else {
            return;
        };
        let _ = guard.execute(
            "INSERT INTO speed_tests
             (tested_at_ms, min_ping_ms, avg_ping_ms, jitter_ms, packet_loss_pct, download_mbps, upload_mbps, server)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                res.tested_at_ms as i64,
                res.min_ping_ms,
                res.avg_ping_ms,
                res.jitter_ms,
                res.packet_loss_pct,
                res.download_mbps,
                res.upload_mbps,
                res.server,
            ],
        );
    }

    pub fn query_speed_tests(&self, limit: usize) -> Vec<SpeedTestResult> {
        let Ok(guard) = self.conn.lock() else {
            return Vec::new();
        };
        let Ok(mut stmt) = guard.prepare(
            "SELECT tested_at_ms, min_ping_ms, avg_ping_ms, jitter_ms, packet_loss_pct, download_mbps, upload_mbps, server
             FROM speed_tests
             ORDER BY id DESC
             LIMIT ?1",
        ) else {
            return Vec::new();
        };

        let Ok(iter) = stmt.query_map(params![limit as i64], |row| {
            Ok(SpeedTestResult {
                tested_at_ms: row.get::<_, i64>(0)? as u64,
                min_ping_ms: row.get(1)?,
                avg_ping_ms: row.get(2)?,
                jitter_ms: row.get(3)?,
                packet_loss_pct: row.get(4)?,
                download_mbps: row.get(5)?,
                upload_mbps: row.get(6)?,
                server: row.get(7)?,
            })
        }) else {
            return Vec::new();
        };

        iter.flatten().collect()
    }

    pub fn clear_speed_tests(&self) {
        if let Ok(guard) = self.conn.lock() {
            let _ = guard.execute("DELETE FROM speed_tests", []);
        }
    }
}

fn default_db_path() -> Option<PathBuf> {
    if let Ok(xdg) = std::env::var("XDG_DATA_HOME")
        && !xdg.trim().is_empty()
    {
        return Some(PathBuf::from(xdg).join("netwatch").join("history.db"));
    }
    std::env::var("HOME")
        .ok()
        .map(|home| PathBuf::from(home).join(".local/share/netwatch/history.db"))
}

fn protocol_to_str(protocol: Protocol) -> &'static str {
    match protocol {
        Protocol::Tcp => "tcp",
        Protocol::Tcp6 => "tcp6",
        Protocol::Udp => "udp",
        Protocol::Udp6 => "udp6",
    }
}

fn str_to_protocol(s: &str) -> Protocol {
    match s {
        "tcp6" => Protocol::Tcp6,
        "udp" => Protocol::Udp,
        "udp6" => Protocol::Udp6,
        _ => Protocol::Tcp,
    }
}

fn leak_or_static_source(s: String) -> Option<&'static str> {
    match s.as_str() {
        "TLS SNI" => Some("TLS SNI"),
        "QUIC SNI" => Some("QUIC SNI"),
        "DNS" => Some("DNS"),
        "HTTP" => Some("HTTP"),
        "rDNS" => Some("rDNS"),
        _ => None,
    }
}

fn leak_or_static_state(s: &str) -> &'static str {
    match s {
        "ESTABLISHED" => "ESTABLISHED",
        "SYN_SENT" => "SYN_SENT",
        "SYN_RECV" => "SYN_RECV",
        "FIN_WAIT1" => "FIN_WAIT1",
        "FIN_WAIT2" => "FIN_WAIT2",
        "TIME_WAIT" => "TIME_WAIT",
        "CLOSE" => "CLOSE",
        "UNCONN" => "UNCONN",
        "CLOSE_WAIT" => "CLOSE_WAIT",
        "LAST_ACK" => "LAST_ACK",
        "LISTEN" => "LISTEN",
        "CLOSING" => "CLOSING",
        _ => "UNKNOWN",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inserts_enriches_and_queries_events() {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        let store = HistoryStore::from_connection(conn).expect("schema init");

        let ev = ConnectionEvent {
            id: 1,
            timestamp_ms: 1_700_000_000_000,
            protocol: Protocol::Udp,
            pid: Some(4242),
            process_name: Some("brave".to_string()),
            local_port: 51234,
            remote_ip: "142.250.193.14".to_string(),
            remote_port: 443,
            domain: None,
            domain_source: None,
            state: "ESTABLISHED",
        };

        store.insert_event(&ev).expect("insert");
        store.enrich_recent_flow(51234, "142.250.193.14", 443, "www.youtube.com", "QUIC SNI");

        let results = store.query_events(0, "youtube", 10);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].process_name.as_deref(), Some("brave"));
        assert_eq!(results[0].domain.as_deref(), Some("www.youtube.com"));
        assert_eq!(results[0].domain_source, Some("QUIC SNI"));

        store.clear_all();
        assert!(store.query_events(0, "", 10).is_empty());
    }

    #[test]
    fn stores_and_queries_speed_tests() {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        let store = HistoryStore::from_connection(conn).expect("schema init");

        let res = SpeedTestResult {
            min_ping_ms: 11.2,
            avg_ping_ms: 13.4,
            jitter_ms: 1.8,
            packet_loss_pct: 0.0,
            download_mbps: 184.5,
            upload_mbps: 42.1,
            server: "Cloudflare Edge".to_string(),
            tested_at_ms: 1_700_000_123_000,
        };
        store.insert_speed_test(&res);

        let rows = store.query_speed_tests(10);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].download_mbps, 184.5);
        assert_eq!(rows[0].upload_mbps, 42.1);

        store.clear_speed_tests();
        assert!(store.query_speed_tests(10).is_empty());
    }
}
