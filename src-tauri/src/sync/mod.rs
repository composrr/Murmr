//! Accounts + cross-device sync.
//!
//! * Sign-in: Google through Supabase Auth, in the system browser, with a
//!   loopback redirect and PKCE (`auth`). The refresh token lives in the OS
//!   keychain; nothing secret is written to disk.
//! * Data: dictionary, suggestions, insights (per-device counters, dictation
//!   metadata), milestones and a safe subset of settings sync through the
//!   `murmr` schema of the draper-home Supabase project (`client`, `engine`).
//!   The iPhone app uses the same tables and rules.
//! * Audio and transcription never leave the machine. Dictation TEXT is sent
//!   only when "Sync past dictations" is on (off by default).

pub mod auth;
pub mod client;
pub mod engine;
pub mod settings_sync;
pub mod time;

/// draper-home project (personal account hub). Public values: the
/// publishable key is meant to ship in apps; row-level security protects data.
pub const SUPABASE_URL: &str = "https://cxwqhefyuymkiaflewgz.supabase.co";
pub const SUPABASE_KEY: &str = "sb_publishable_cphnKxgdfJZQjoazLL6asQ_kOfWnrLH";
pub const SCHEMA: &str = "murmr";

/// Ports tried for the sign-in hand-back, in order. 0 = the OS picks any free
/// port. Supabase accepts any port on 127.0.0.1 (loopback redirects, RFC 8252;
/// checked 2026-12-11), so no fixed port is needed. Fixed ports broke on
/// Windows, which reserves port ranges (Hyper-V/WinNAT) that change per
/// machine and per reboot. The fixed ones are only a fallback.
pub const CALLBACK_PORTS: [u16; 4] = [0, 53682, 53683, 53684];

fn http() -> &'static reqwest::blocking::Client {
    use std::sync::OnceLock;
    use std::time::Duration;
    static CLIENT: OnceLock<reqwest::blocking::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        if rustls::crypto::CryptoProvider::get_default().is_none() {
            let _ = rustls::crypto::ring::default_provider().install_default();
        }
        reqwest::blocking::Client::builder()
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(30))
            .user_agent(concat!("Murmr/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("build sync http client")
    })
}

/// Errors split by what the UI should show.
#[derive(Debug, Clone, PartialEq)]
pub enum SyncError {
    /// No network or the server could not be reached: "Offline".
    Offline(String),
    /// The session is gone (revoked, expired refresh token): "Sign in again".
    SignedOut(String),
    /// Anything else (bad response, local database error).
    Other(String),
}

impl std::fmt::Display for SyncError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SyncError::Offline(m) => write!(f, "offline: {m}"),
            SyncError::SignedOut(m) => write!(f, "signed out: {m}"),
            SyncError::Other(m) => write!(f, "{m}"),
        }
    }
}

impl From<String> for SyncError {
    fn from(s: String) -> Self {
        SyncError::Other(s)
    }
}

impl From<reqwest::Error> for SyncError {
    fn from(e: reqwest::Error) -> Self {
        if e.is_connect() || e.is_timeout() || e.is_request() {
            SyncError::Offline(e.to_string())
        } else {
            SyncError::Other(e.to_string())
        }
    }
}

/// This computer's name, shown in the device list.
pub fn device_name() -> String {
    if let Ok(n) = std::env::var("COMPUTERNAME") {
        if !n.trim().is_empty() {
            return n;
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(out) = std::process::Command::new("scutil").args(["--get", "ComputerName"]).output() {
            let n = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !n.is_empty() {
                return n;
            }
        }
        return "Mac".into();
    }
    #[allow(unreachable_code)]
    "PC".into()
}

pub fn platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    }
}
