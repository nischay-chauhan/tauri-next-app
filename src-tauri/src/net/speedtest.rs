use serde::Serialize;
use std::collections::VecDeque;
use std::net::SocketAddr;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Emitter;
use tokio::net::TcpStream;
use tokio::time::timeout;

const DOWNLOAD_URL: &str = "https://speed.cloudflare.com/__down?bytes=50000000";
const UPLOAD_URL: &str = "https://speed.cloudflare.com/__up";

const PHASE_DURATION: Duration = Duration::from_secs(12);
const WARMUP_DURATION: Duration = Duration::from_millis(1500);
const ROLLING_WINDOW: Duration = Duration::from_millis(1200);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestProgress {
    pub phase: &'static str,
    pub progress_pct: u8,
    pub current_mbps: f64,
    pub ping_ms: Option<f64>,
    pub download_mbps: Option<f64>,
    pub elapsed_secs: f64,
    pub bytes_transferred: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestResult {
    pub min_ping_ms: f64,
    pub avg_ping_ms: f64,
    pub jitter_ms: f64,
    pub packet_loss_pct: f64,
    pub download_mbps: f64,
    pub upload_mbps: f64,
    pub server: String,
    pub tested_at_ms: u64,
}

struct RollingWindow {
    samples: VecDeque<(Instant, u64)>,
}

impl RollingWindow {
    fn new() -> Self {
        Self {
            samples: VecDeque::new(),
        }
    }

    fn push(&mut self, now: Instant, bytes: u64) -> f64 {
        self.samples.push_back((now, bytes));
        while let Some(&(ts, _)) = self.samples.front() {
            if now.duration_since(ts) > ROLLING_WINDOW && self.samples.len() > 2 {
                self.samples.pop_front();
            } else {
                break;
            }
        }
        if let (Some(&(first_ts, first_bytes)), Some(&(last_ts, last_bytes))) =
            (self.samples.front(), self.samples.back())
        {
            let dt = last_ts.duration_since(first_ts).as_secs_f64();
            if dt > 0.05 {
                let delta = last_bytes.saturating_sub(first_bytes);
                return round2((delta as f64 * 8.0) / (dt * 1_000_000.0));
            }
        }
        0.0
    }
}

pub async fn run_speed_test(app: tauri::AppHandle) -> Result<SpeedTestResult, String> {
    emit_progress(
        &app,
        SpeedTestProgress {
            phase: "ping",
            progress_pct: 4,
            current_mbps: 0.0,
            ping_ms: None,
            download_mbps: None,
            elapsed_secs: 0.0,
            bytes_transferred: 0,
        },
    );

    let (min_ping_ms, avg_ping_ms, jitter_ms, packet_loss_pct) = measure_latency().await?;

    emit_progress(
        &app,
        SpeedTestProgress {
            phase: "download",
            progress_pct: 12,
            current_mbps: 0.0,
            ping_ms: Some(avg_ping_ms),
            download_mbps: None,
            elapsed_secs: 0.0,
            bytes_transferred: 0,
        },
    );

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("NetWatch/0.1")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let download_mbps = measure_download(&client, &app, avg_ping_ms).await?;

    emit_progress(
        &app,
        SpeedTestProgress {
            phase: "upload",
            progress_pct: 56,
            current_mbps: 0.0,
            ping_ms: Some(avg_ping_ms),
            download_mbps: Some(download_mbps),
            elapsed_secs: 0.0,
            bytes_transferred: 0,
        },
    );

    let upload_mbps = measure_upload(&client, &app, avg_ping_ms, download_mbps).await?;

    emit_progress(
        &app,
        SpeedTestProgress {
            phase: "done",
            progress_pct: 100,
            current_mbps: upload_mbps,
            ping_ms: Some(avg_ping_ms),
            download_mbps: Some(download_mbps),
            elapsed_secs: 0.0,
            bytes_transferred: 0,
        },
    );

    let tested_at_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Ok(SpeedTestResult {
        min_ping_ms,
        avg_ping_ms,
        jitter_ms,
        packet_loss_pct,
        download_mbps,
        upload_mbps,
        server: "Cloudflare Edge (speed.cloudflare.com)".to_string(),
        tested_at_ms,
    })
}

fn emit_progress(app: &tauri::AppHandle, mut progress: SpeedTestProgress) {
    progress.elapsed_secs = round2(progress.elapsed_secs);
    let _ = app.emit("speedtest:progress", progress);
}

async fn measure_latency() -> Result<(f64, f64, f64, f64), String> {
    let targets: [SocketAddr; 2] = [
        "1.1.1.1:443".parse().unwrap(),
        "8.8.8.8:443".parse().unwrap(),
    ];

    let total_probes = 8usize;
    let mut samples = Vec::with_capacity(total_probes);

    for i in 0..total_probes {
        let addr = targets[i % targets.len()];
        let start = Instant::now();
        if let Ok(Ok(_stream)) = timeout(Duration::from_secs(2), TcpStream::connect(addr)).await {
            samples.push(start.elapsed().as_secs_f64() * 1000.0);
        }
    }

    if samples.is_empty() {
        return Err("No internet connectivity detected (TCP ping failed).".to_string());
    }

    let min_ping = samples.iter().copied().fold(f64::INFINITY, f64::min);
    let avg_ping = samples.iter().sum::<f64>() / samples.len() as f64;

    let jitter = if samples.len() > 1 {
        let diffs: f64 = samples.windows(2).map(|w| (w[1] - w[0]).abs()).sum();
        diffs / (samples.len() - 1) as f64
    } else {
        0.0
    };

    let loss = ((total_probes - samples.len()) as f64 / total_probes as f64) * 100.0;
    Ok((round2(min_ping), round2(avg_ping), round2(jitter), round2(loss)))
}

async fn measure_download(
    client: &reqwest::Client,
    app: &tauri::AppHandle,
    avg_ping_ms: f64,
) -> Result<f64, String> {
    let start = Instant::now();
    let mut last_emit = Instant::now();
    let mut total_bytes: u64 = 0;
    let mut warmup_bytes: Option<(Instant, u64)> = None;
    let mut rolling = RollingWindow::new();

    while start.elapsed() < PHASE_DURATION {
        let mut resp = client
            .get(DOWNLOAD_URL)
            .send()
            .await
            .map_err(|e| format!("Download test failed: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Download endpoint returned HTTP {}", resp.status()));
        }

        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| format!("Download stream error: {e}"))?
        {
            let now = Instant::now();
            total_bytes += chunk.len() as u64;
            let elapsed = now.duration_since(start);

            if warmup_bytes.is_none() && elapsed >= WARMUP_DURATION {
                warmup_bytes = Some((now, total_bytes));
            }

            let rolling_mbps = rolling.push(now, total_bytes);
            if last_emit.elapsed() >= Duration::from_millis(140) {
                let frac = (elapsed.as_secs_f64() / PHASE_DURATION.as_secs_f64()).min(1.0);
                let pct = 12 + (frac * 44.0) as u8;
                emit_progress(
                    app,
                    SpeedTestProgress {
                        phase: "download",
                        progress_pct: pct.min(56),
                        current_mbps: rolling_mbps,
                        ping_ms: Some(avg_ping_ms),
                        download_mbps: None,
                        elapsed_secs: elapsed.as_secs_f64(),
                        bytes_transferred: total_bytes,
                    },
                );
                last_emit = now;
            }

            if elapsed >= PHASE_DURATION {
                break;
            }
        }
    }

    Ok(sustained_mbps(start, total_bytes, warmup_bytes))
}

async fn measure_upload(
    client: &reqwest::Client,
    app: &tauri::AppHandle,
    avg_ping_ms: f64,
    download_mbps: f64,
) -> Result<f64, String> {
    // Use 2 MB chunks over the full 12-second window so both slow and fast links update smoothly.
    let chunk_size = 2_000_000usize;
    let payload = vec![0x55u8; chunk_size];
    let start = Instant::now();
    let mut total_bytes: u64 = 0;
    let mut warmup_bytes: Option<(Instant, u64)> = None;
    let mut rolling = RollingWindow::new();

    while start.elapsed() < PHASE_DURATION {
        let resp = client
            .post(UPLOAD_URL)
            .body(payload.clone())
            .send()
            .await
            .map_err(|e| format!("Upload test failed: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Upload endpoint returned HTTP {}", resp.status()));
        }

        let now = Instant::now();
        total_bytes += chunk_size as u64;
        let elapsed = now.duration_since(start);

        if warmup_bytes.is_none() && elapsed >= WARMUP_DURATION {
            warmup_bytes = Some((now, total_bytes));
        }

        let rolling_mbps = rolling.push(now, total_bytes);
        let frac = (elapsed.as_secs_f64() / PHASE_DURATION.as_secs_f64()).min(1.0);
        let pct = 56 + (frac * 42.0) as u8;
        emit_progress(
            app,
            SpeedTestProgress {
                phase: "upload",
                progress_pct: pct.min(98),
                current_mbps: rolling_mbps,
                ping_ms: Some(avg_ping_ms),
                download_mbps: Some(download_mbps),
                elapsed_secs: elapsed.as_secs_f64(),
                bytes_transferred: total_bytes,
            },
        );
    }

    Ok(sustained_mbps(start, total_bytes, warmup_bytes))
}

fn sustained_mbps(
    start: Instant,
    total_bytes: u64,
    warmup: Option<(Instant, u64)>,
) -> f64 {
    if let Some((w_ts, w_bytes)) = warmup {
        let dt = w_ts.elapsed().as_secs_f64();
        let bytes = total_bytes.saturating_sub(w_bytes);
        if dt >= 1.0 && bytes > 0 {
            return round2((bytes as f64 * 8.0) / (dt * 1_000_000.0));
        }
    }
    let secs = start.elapsed().as_secs_f64().max(0.001);
    round2((total_bytes as f64 * 8.0) / (secs * 1_000_000.0))
}

fn round2(val: f64) -> f64 {
    (val * 100.0).round() / 100.0
}
