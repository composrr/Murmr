//! Send feedback: the parts with no Tauri in them, so they can be tested on a
//! machine that can't build the app (see `tools/feedback-core-test`).
//!
//! Flow: the form calls `send_feedback` → `build_payload` → `post` to the
//! murmr-feedback Edge Function (Supabase, draper-home). On a network error or
//! a server error the payload goes into `feedback-queue.json` and `flush`
//! sends it later. The app holds no secret: the endpoint is public and does
//! its own abuse checks (size cap, honeypot, rate limit per install).
//!
//! Privacy: the payload carries only what the user typed plus, if they tick
//! "Include system info", app/OS/engine info and the tail of perf.log with the
//! user's home folder and login name scrubbed. Never dictated text, history or
//! the AI key.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

pub const ENDPOINT: &str = "https://cxwqhefyuymkiaflewgz.supabase.co/functions/v1/murmr-feedback";
pub const MAX_MESSAGE: usize = 5000;
pub const MAX_EMAIL: usize = 254;
pub const QUEUE_CAP: usize = 20;
pub const LOG_TAIL_LINES: usize = 80;
pub const LOG_TAIL_BYTES: usize = 12 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Bug,
    Idea,
    Other,
}

impl Kind {
    pub fn parse(s: &str) -> Option<Kind> {
        match s {
            "bug" => Some(Kind::Bug),
            "idea" => Some(Kind::Idea),
            "other" => Some(Kind::Other),
            _ => None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Input {
    pub kind: Kind,
    pub message: String,
    pub email: Option<String>,
}

/// Check the form before sending. Errors are shown to the user as-is.
pub fn validate(input: &Input) -> Result<(), String> {
    let msg = input.message.trim();
    if msg.is_empty() {
        return Err("Write a few words first.".into());
    }
    if msg.chars().count() > MAX_MESSAGE {
        return Err(format!("That's a bit long. Keep it under {MAX_MESSAGE} characters."));
    }
    if let Some(e) = input.email.as_deref().map(str::trim).filter(|e| !e.is_empty()) {
        let ok = e.len() <= MAX_EMAIL
            && !e.contains(char::is_whitespace)
            && e.split_once('@').is_some_and(|(a, b)| !a.is_empty() && b.contains('.') && !b.starts_with('.') && !b.ends_with('.'));
        if !ok {
            return Err("That email doesn't look right. Leave it empty if you don't want a reply.".into());
        }
    }
    Ok(())
}

/// The JSON body the Edge Function expects. `website` is the honeypot field
/// (always empty from the real app).
pub fn build_payload(
    input: &Input,
    install_id: &str,
    app_version: &str,
    os: &str,
    diagnostics: Option<Value>,
) -> Value {
    let email = input
        .email
        .as_deref()
        .map(str::trim)
        .filter(|e| !e.is_empty());
    json!({
        "kind": input.kind,
        "message": input.message.trim(),
        "email": email,
        "install_id": install_id,
        "app_version": app_version,
        "os": os,
        "diagnostics": diagnostics,
        "website": "",
    })
}

/// Last `max_lines` lines of `text`, capped to `max_bytes` (cut at a line start).
pub fn tail_log(text: &str, max_lines: usize, max_bytes: usize) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let start = lines.len().saturating_sub(max_lines);
    let mut out = lines[start..].join("\n");
    while out.len() > max_bytes {
        match out.find('\n') {
            Some(i) => out = out[i + 1..].to_string(),
            None => {
                let mut cut = out.len() - max_bytes;
                while !out.is_char_boundary(cut) {
                    cut += 1;
                }
                out = out[cut..].to_string();
            }
        }
    }
    out
}

/// Remove things that identify the person from log text: their home folder
/// path (which holds their login name), the login name itself, and anything
/// that looks like an Anthropic API key.
pub fn scrub(text: &str, home: Option<&str>, user: Option<&str>) -> String {
    let mut s = text.to_string();
    if let Some(h) = home.filter(|h| h.len() > 3) {
        s = s.replace(h, "~");
        // Logs sometimes print paths with the other slash or doubled backslashes.
        s = s.replace(&h.replace('\\', "/"), "~");
        s = s.replace(&h.replace('\\', "\\\\"), "~");
    }
    if let Some(u) = user.filter(|u| u.len() >= 3) {
        s = s.replace(u, "<user>");
    }
    let re = regex::Regex::new(r"sk-ant-[A-Za-z0-9_\-]{8,}").expect("static regex");
    re.replace_all(&s, "<key>").into_owned()
}

/// A random-looking id for this install, from bytes that differ per machine
/// and per moment. Not secret; only used for rate limiting and grouping.
pub fn new_install_id(seed: &[u8]) -> String {
    let h = Sha256::digest(seed);
    let hex: String = h.iter().map(|b| format!("{b:02x}")).collect();
    format!("{}-{}-{}-{}-{}", &hex[0..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..32])
}

pub fn load_or_create_install_id(dir: &Path) -> String {
    let path = dir.join("install_id");
    if let Ok(s) = fs::read_to_string(&path) {
        let s = s.trim();
        if s.len() >= 8 && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return s.to_string();
        }
    }
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let stack_addr = &nanos as *const u128 as usize;
    let seed = format!("{nanos}:{}:{stack_addr}:{:?}", std::process::id(), dir);
    let id = new_install_id(seed.as_bytes());
    let _ = fs::create_dir_all(dir);
    let _ = fs::write(&path, &id);
    id
}

// ---------------------------------------------------------------- sending

#[derive(Debug, Clone, PartialEq)]
pub enum Outcome {
    /// Stored on the server. `issue` is the GitHub issue number if one was opened.
    Sent { issue: Option<i64> },
    /// Offline, timed out, or the server had a problem: keep it and try later.
    Retry(String),
    /// Too many reports from this install right now: keep it, try much later.
    RateLimited,
    /// The server refused it for good (bad input). Retrying won't help.
    Rejected(String),
}

/// Map an HTTP answer to an outcome. Pure, so it can be tested.
pub fn classify(status: u16, body: &str) -> Outcome {
    let v: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    match status {
        200..=299 => Outcome::Sent {
            issue: v.get("issue").and_then(Value::as_i64),
        },
        429 => Outcome::RateLimited,
        408 | 500..=599 => Outcome::Retry(format!("server {status}")),
        _ => Outcome::Rejected(
            v.get("error")
                .and_then(Value::as_str)
                .unwrap_or("refused")
                .to_string(),
        ),
    }
}

pub fn client() -> Option<reqwest::blocking::Client> {
    // reqwest is built with `rustls-no-provider`; install ring like the rest of the app.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(20))
        .user_agent(concat!("Murmr/", env!("CARGO_PKG_VERSION"), " feedback"))
        .build()
        .ok()
}

pub fn post(client: &reqwest::blocking::Client, endpoint: &str, payload: &Value) -> Outcome {
    match client.post(endpoint).json(payload).send() {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let body = resp.text().unwrap_or_default();
            classify(status, &body)
        }
        Err(e) => Outcome::Retry(e.to_string()),
    }
}

// ---------------------------------------------------------------- offline queue

pub fn queue_path(dir: &Path) -> PathBuf {
    dir.join("feedback-queue.json")
}

pub fn load_queue(path: &Path) -> Vec<Value> {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<Value>>(&s).ok())
        .unwrap_or_default()
}

fn save_queue(path: &Path, items: &[Value]) {
    if items.is_empty() {
        let _ = fs::remove_file(path);
        return;
    }
    if let Some(p) = path.parent() {
        let _ = fs::create_dir_all(p);
    }
    let tmp = path.with_extension("json.tmp");
    if fs::write(&tmp, serde_json::to_vec(items).unwrap_or_default()).is_ok() {
        let _ = fs::rename(&tmp, path);
    }
}

/// Keep a payload to send later. Oldest are dropped past `QUEUE_CAP`.
pub fn enqueue(path: &Path, payload: Value) {
    let mut items = load_queue(path);
    items.push(payload);
    let extra = items.len().saturating_sub(QUEUE_CAP);
    items.drain(..extra);
    save_queue(path, &items);
}

/// Try to send everything queued, oldest first. Stops at the first network
/// failure (still offline). Drops items the server refused for good.
/// Returns (sent, still_queued).
pub fn flush(path: &Path, mut send: impl FnMut(&Value) -> Outcome) -> (usize, usize) {
    let items = load_queue(path);
    if items.is_empty() {
        return (0, 0);
    }
    let mut keep = Vec::new();
    let mut sent = 0;
    let mut stop = false;
    for item in items {
        if stop {
            keep.push(item);
            continue;
        }
        match send(&item) {
            Outcome::Sent { .. } => sent += 1,
            Outcome::Rejected(_) => {}
            Outcome::RateLimited | Outcome::Retry(_) => {
                keep.push(item);
                stop = true;
            }
        }
    }
    save_queue(path, &keep);
    (sent, keep.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(msg: &str, email: Option<&str>) -> Input {
        Input { kind: Kind::Bug, message: msg.into(), email: email.map(Into::into) }
    }

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("murmr-fb-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn validate_rules() {
        assert!(validate(&input("works", None)).is_ok());
        assert!(validate(&input("   ", None)).is_err());
        assert!(validate(&input(&"x".repeat(MAX_MESSAGE + 1), None)).is_err());
        assert!(validate(&input(&"é".repeat(MAX_MESSAGE), None)).is_ok());
        assert!(validate(&input("hi", Some(""))).is_ok());
        assert!(validate(&input("hi", Some("a@b.co"))).is_ok());
        assert!(validate(&input("hi", Some("nope"))).is_err());
        assert!(validate(&input("hi", Some("a@b."))).is_err());
        assert!(validate(&input("hi", Some("a b@c.de"))).is_err());
    }

    #[test]
    fn payload_shape() {
        let p = build_payload(&input("  hello  ", Some("  ")), "id-12345678", "0.1.80", "Windows 11", None);
        assert_eq!(p["kind"], "bug");
        assert_eq!(p["message"], "hello");
        assert!(p["email"].is_null());
        assert!(p["diagnostics"].is_null());
        assert_eq!(p["website"], "");
        assert_eq!(p["install_id"], "id-12345678");
        let p = build_payload(&Input { kind: Kind::Idea, message: "x".into(), email: Some("a@b.co".into()) }, "i", "v", "o", Some(json!({"gpu":"x"})));
        assert_eq!(p["kind"], "idea");
        assert_eq!(p["email"], "a@b.co");
        assert_eq!(p["diagnostics"]["gpu"], "x");
    }

    #[test]
    fn kind_parse() {
        assert_eq!(Kind::parse("bug"), Some(Kind::Bug));
        assert_eq!(Kind::parse("other"), Some(Kind::Other));
        assert_eq!(Kind::parse("Bug"), None);
    }

    #[test]
    fn tail_and_scrub() {
        let log: String = (1..=200).map(|i| format!("line {i}\n")).collect();
        let t = tail_log(&log, 80, 100_000);
        assert!(t.starts_with("line 121") && t.ends_with("line 200"));
        let t = tail_log(&log, 80, 30);
        assert!(t.len() <= 30 && t.ends_with("line 200") && t.starts_with("line "));
        assert_eq!(tail_log("", 10, 10), "");
        let one_long = "é".repeat(50);
        assert!(tail_log(&one_long, 5, 11).len() <= 11);

        let s = scrub(
            r#"[startup] app_data_dir = "C:\Users\jondr\AppData\Roaming\com.murmr" C:/Users/jondr/x C:\\Users\\jondr\\y jondr key sk-ant-api03-abcdefghijk"#,
            Some(r"C:\Users\jondr"),
            Some("jondr"),
        );
        assert!(!s.contains("jondr"), "{s}");
        assert!(!s.contains("sk-ant-api03"), "{s}");
        assert!(s.contains(r"~\AppData") && s.contains("<key>"));
        let mac = scrub("/Users/ana/Library/x", Some("/Users/ana"), Some("ana"));
        assert_eq!(mac, "~/Library/x");
        // Too-short names are left alone (would mangle ordinary words).
        assert_eq!(scrub("all good", None, Some("al")), "all good");
    }

    #[test]
    fn install_id_is_stable_and_valid() {
        let d = tmpdir("id");
        let a = load_or_create_install_id(&d);
        let b = load_or_create_install_id(&d);
        assert_eq!(a, b);
        assert_eq!(a.len(), 36);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit() || c == '-'));
        fs::write(d.join("install_id"), "bad id!!").unwrap();
        assert_ne!(load_or_create_install_id(&d), "bad id!!");
        assert_ne!(new_install_id(b"a"), new_install_id(b"b"));
    }

    #[test]
    fn classify_answers() {
        assert_eq!(classify(200, r#"{"ok":true,"id":"x","issue":12}"#), Outcome::Sent { issue: Some(12) });
        assert_eq!(classify(200, r#"{"ok":true,"id":"x","issue":null}"#), Outcome::Sent { issue: None });
        assert_eq!(classify(429, r#"{"error":"rate_limited"}"#), Outcome::RateLimited);
        assert!(matches!(classify(503, "upstream"), Outcome::Retry(_)));
        assert_eq!(classify(400, r#"{"error":"bad_kind"}"#), Outcome::Rejected("bad_kind".into()));
        assert_eq!(classify(413, "<html>"), Outcome::Rejected("refused".into()));
    }

    #[test]
    fn queue_caps_and_flushes() {
        let d = tmpdir("queue");
        let q = queue_path(&d);
        for i in 0..(QUEUE_CAP + 5) {
            enqueue(&q, json!({ "n": i }));
        }
        let items = load_queue(&q);
        assert_eq!(items.len(), QUEUE_CAP);
        assert_eq!(items[0]["n"], 5);

        // Offline on the 3rd item: two sent, the rest kept in order.
        let mut calls = 0;
        let (sent, left) = flush(&q, |_| {
            calls += 1;
            if calls <= 2 { Outcome::Sent { issue: None } } else { Outcome::Retry("offline".into()) }
        });
        assert_eq!((sent, left), (2, QUEUE_CAP - 2));
        assert_eq!(calls, 3);
        assert_eq!(load_queue(&q)[0]["n"], 7);

        // Refused items are dropped; everything else sends; file goes away.
        let mut n = 0;
        let (sent, left) = flush(&q, |_| {
            n += 1;
            if n == 1 { Outcome::Rejected("bad".into()) } else { Outcome::Sent { issue: Some(1) } }
        });
        assert_eq!((sent, left), (QUEUE_CAP - 3, 0));
        assert!(!q.exists());
        assert_eq!(flush(&q, |_| panic!("nothing to send")), (0, 0));
    }
}
