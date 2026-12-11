//! "Send feedback" button: Tauri commands + background retry.
//! The logic lives in `core.rs` (tested on its own in tools/feedback-core-test).

pub mod core;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::State;

use crate::transcribe::engine::Engine;
use crate::AppState;

use self::core::{Input, Kind, Outcome};

fn data_dir() -> PathBuf {
    crate::resolve_app_data_dir()
}

/// "Windows 10.0.26100.1 (x86_64)" / "macOS 15.1 (aarch64)". Best effort.
#[cfg(target_os = "windows")]
fn os_string() -> String {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let ver = std::process::Command::new("cmd")
        .args(["/C", "ver"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .and_then(|s| s.split("Version ").nth(1).map(|v| v.trim().trim_end_matches(']').to_string()));
    match ver {
        Some(v) => format!("Windows {v} ({})", std::env::consts::ARCH),
        None => format!("Windows ({})", std::env::consts::ARCH),
    }
}

#[cfg(target_os = "macos")]
fn os_string() -> String {
    let ver = std::process::Command::new("sw_vers")
        .arg("-productVersion")
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty());
    match ver {
        Some(v) => format!("macOS {v} ({})", std::env::consts::ARCH),
        None => format!("macOS ({})", std::env::consts::ARCH),
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn os_string() -> String {
    format!("{} ({})", std::env::consts::OS, std::env::consts::ARCH)
}

/// What "Include system info" adds. Shown to the user before sending.
fn diagnostics(engine: &Engine) -> Value {
    let st = engine.status();
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .ok();
    let user = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .ok();
    let log = crate::perf_log::log_path()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .unwrap_or_default();
    let tail = core::tail_log(&log, core::LOG_TAIL_LINES, core::LOG_TAIL_BYTES);
    json!({
        "model": st.model_name,
        "backend": st.backend.kind,
        "gpu": st.backend.device.or(st.gpu_device),
        "gpu_available": st.gpu_available,
        "gpu_note": st.gpu_note,
        "vad": st.vad_active,
        "engine_error": st.last_error,
        "perf_log_tail": core::scrub(&tail, home.as_deref(), user.as_deref()),
    })
}

#[derive(Serialize)]
pub struct SendResult {
    /// "sent" or "queued" (saved, will send when back online).
    status: &'static str,
    issue: Option<i64>,
}

#[tauri::command]
pub fn feedback_diagnostics_preview(state: State<'_, AppState>) -> Value {
    json!({
        "app_version": env!("CARGO_PKG_VERSION"),
        "os": os_string(),
        "diagnostics": diagnostics(&state.engine),
    })
}

#[tauri::command]
pub async fn send_feedback(
    state: State<'_, AppState>,
    kind: String,
    message: String,
    email: Option<String>,
    include_diagnostics: bool,
) -> Result<SendResult, String> {
    let kind = Kind::parse(&kind).ok_or("Pick Bug, Idea or Other.")?;
    let input = Input { kind, message, email };
    core::validate(&input)?;
    let engine: Arc<Engine> = Arc::clone(&state.engine);

    tauri::async_runtime::spawn_blocking(move || {
        let dir = data_dir();
        let install_id = core::load_or_create_install_id(&dir);
        let diag = include_diagnostics.then(|| diagnostics(&engine));
        let payload = core::build_payload(&input, &install_id, env!("CARGO_PKG_VERSION"), &os_string(), diag);
        let outcome = match core::client() {
            Some(c) => core::post(&c, core::ENDPOINT, &with_account(&payload)),
            None => Outcome::Retry("no http client".into()),
        };
        crate::perf_log::append(&format!("[feedback] send: {:?}", short(&outcome)));
        match outcome {
            Outcome::Sent { issue } => Ok(SendResult { status: "sent", issue }),
            Outcome::Retry(_) => {
                core::enqueue(&core::queue_path(&dir), payload);
                Ok(SendResult { status: "queued", issue: None })
            }
            Outcome::RateLimited => Err("You've sent a lot of feedback today. Please try again tomorrow.".into()),
            Outcome::Rejected(why) => Err(format!("The server didn't accept that ({why}). Try shortening it.")),
        }
    })
    .await
    .map_err(|e| format!("Couldn't send: {e}"))?
}

/// Signed in: add the account's access token so the server can link the
/// report to the account (it checks the token itself; the app never claims a
/// user id). Added at send time only, so the offline queue file never holds
/// a token.
fn with_account(payload: &Value) -> Value {
    let mut p = payload.clone();
    if crate::sync::auth::has_saved_session() {
        if let Ok(token) = crate::sync::auth::access_token() {
            p["user_token"] = Value::String(token);
        }
    }
    p
}

fn short(o: &Outcome) -> String {
    match o {
        Outcome::Sent { issue } => format!("sent issue={issue:?}"),
        Outcome::Retry(e) => format!("retry ({})", e.chars().take(80).collect::<String>()),
        Outcome::RateLimited => "rate limited".into(),
        Outcome::Rejected(e) => format!("rejected {e}"),
    }
}

/// Send anything saved while offline: 30 s after launch, then every 15 min.
pub fn start_background_flush() {
    std::thread::Builder::new()
        .name("feedback-flush".into())
        .spawn(|| {
            std::thread::sleep(Duration::from_secs(30));
            loop {
                let q = core::queue_path(&data_dir());
                if q.exists() {
                    if let Some(c) = core::client() {
                        let (sent, left) = core::flush(&q, |p| core::post(&c, core::ENDPOINT, &with_account(p)));
                        crate::perf_log::append(&format!("[feedback] queue: sent {sent}, waiting {left}"));
                    }
                }
                std::thread::sleep(Duration::from_secs(15 * 60));
            }
        })
        .ok();
}
