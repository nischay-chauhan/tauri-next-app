use serde::Serialize;
use std::net::SocketAddr;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Emitter;
use tokio::net::TcpStream;
use tokio::time::timeout;

const DOWNLOAD_URL: &str = "https://speed.cloudflare.com/__down?bytes=25000000";
const UPLOAD_URL: &str = "https://speed.cloudflare.com/__up";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestProgress {
    pub phase: &'static str,
    pub progress_pct: u8,
    pub current_mbps: f64,
    pub ping_ms: Option<f64>,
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

pub async fn run_speed_test(app: tauri::AppHandle) -> Result<SpeedTestResult, String> {
    let _ = app.emit(
        "speedtest:progress",
        SpeedTestProgress {
            phase: "ping",
            progress_pct: 5,
            current_mbps: 0.0,
            ping_ms: None,
        },
    );

    let (min_ping_ms, avg_ping_ms, jitter_ms, packet_loss_pct) = measure_latency().await?;

    let _ = app.emit(
        "speedtest:progress",
        SpeedTestProgress {
            phase: "download",
            progress_pct: 20,
            current_mbps: 0.0,
            ping_ms: Some(avg_ping_ms),
        },
    );

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("NetWatch/0.1")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let download_mbps = measure_download(&client, &app, avg_ping_ms).await?;

    let _ = app.emit(
        "speedtest:progress",
        SpeedTestProgress {
            phase: "upload",
            progress_pct: 65,
            current_mbps: download_mbps,
            ping_ms: Some(avg_ping_ms),
        },
    );

    let upload_mbps = measure_upload(&client, &app, avg_ping_ms).await?;

    let _ = app.emit(
        "speedtest:progress",
        SpeedTestProgress {
            phase: "done",
            progress_pct: 100,
            current_mbps: upload_mbps,
            ping_ms: Some(avg_ping_ms),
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

async fn measure_latency() -> Result<(f64, f64, f64, f64), String> {
    let targets: [SocketAddr; 2] = [
        "1.1.1.1:443".parse().unwrap(),
        "8.8.8.8:443".parse().unwrap(),
    ];

    let total_probes = 6usize;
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
        let diffs: f64 = samples
            .windows(2)
            .map(|w| (w[1] - w[0]).abs())
            .sum();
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
    let mut resp = client
        .get(DOWNLOAD_URL)
        .send()
        .await
        .map_err(|e| format!("Download test failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Download endpoint returned HTTP {}", resp.status()));
    }

    let start = Instant::now();
    let max_duration = Duration::from_secs(8);
    let mut total_bytes: u64 = 0;
    let mut last_emit = Instant::now();

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Download stream error: {e}"))?
    {
        total_bytes += chunk.len() as u64;
        let elapsed = start.elapsed();

        if last_emit.elapsed() >= Duration::from_millis(180) {
            let secs = elapsed.as_secs_f64().max(0.001);
            let mbps = (total_bytes as f64 * 8.0) / (secs * 1_000_000.0);
            let pct = 20 + ((elapsed.as_secs_f64() / max_duration.as_secs_f64()).min(1.0) * 40.0) as u8;
            let _ = app.emit(
                "speedtest:progress",
                SpeedTestProgress {
                    phase: "download",
                    progress_pct: pct.min(60),
                    current_mbps: round2(mbps),
                    ping_ms: Some(avg_ping_ms),
                },
            );
            last_emit = Instant::now();
        }

        if elapsed >= max_duration {
            break;
        }
    }

    let secs = start.elapsed().as_secs_f64().max(0.001);
    Ok(round2((total_bytes as f64 * 8.0) / (secs * 1_000_000.0)))
}

async fn measure_upload(
    client: &reqwest::Client,
    app: &tauri::AppHandle,
    avg_ping_ms: f64,
) -> Result<f64, String> {
    // Run up to 3 chunks of 3 MB (capped at 8 seconds) so progress updates smoothly.
    let chunk_size = 3_000_000usize;
    let payload = vec![0x55u8; chunk_size];
    let start = Instant::now();
    let max_duration = Duration::from_secs(8);
    let mut total_bytes: u64 = 0;

    for i in 0..3 {
        if start.elapsed() >= max_duration {
            break;
        }
        let resp = client
            .post(UPLOAD_URL)
            .body(payload.clone())
            .send()
            .await
            .map_err(|e| format!("Upload test failed: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Upload endpoint returned HTTP {}", resp.status()));
        }

        total_bytes += chunk_size as u64;
        let secs = start.elapsed().as_secs_f64().max(0.001);
        let mbps = (total_bytes as f64 * 8.0) / (secs * 1_000_000.0);
        let pct = 65 + (((i + 1) as f64 / 3.0) * 30.0) as u8;
        let _ = app.emit(
            "speedtest:progress",
            SpeedTestProgress {
                phase: "upload",
                progress_pct: pct.min(95),
                current_mbps: round2(mbps),
                ping_ms: Some(avg_ping_ms),
            },
        );
    }

    let secs = start.elapsed().as_secs_f64().max(0.001);
    Ok(round2((total_bytes as f64 * 8.0) / (secs * 1_000_000.0)))
}

fn round2(val: f64) -> f64 {
    (val * 100.0).round() / 100.0
}
