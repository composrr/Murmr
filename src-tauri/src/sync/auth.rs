//! Google sign-in through Supabase Auth (PKCE + loopback redirect), and the
//! session that every sync request uses.
//!
//! Flow: make a random verifier, open
//! `/auth/v1/authorize?provider=google&code_challenge=…` in the system
//! browser with `redirect_to=http://127.0.0.1:<port>/callback`, wait for the
//! browser to come back with `?code=`, then trade code + verifier for tokens.
//! Only the refresh token is kept, in the OS keychain.

use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use base64::Engine as _;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::{http, SyncError, CALLBACK_PORTS, SUPABASE_KEY, SUPABASE_URL};

const KEYCHAIN_SERVICE: &str = "app.murmr.desktop";
const KEYCHAIN_ACCOUNT: &str = "murmr_sync_refresh_token";
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(300);

/// Who is signed in. Not secret; kept in the local database so the UI can
/// show the account while offline.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Profile {
    pub user_id: String,
    pub email: Option<String>,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone)]
struct Access {
    token: String,
    /// Unix seconds.
    expires_at: i64,
}

/// In-memory access token; refreshed from the keychain's refresh token.
static ACCESS: Mutex<Option<Access>> = Mutex::new(None);
/// Serializes refreshes: refresh tokens rotate, so two at once would race.
static REFRESH_LOCK: Mutex<()> = Mutex::new(());

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: String,
    #[serde(default)]
    expires_in: Option<i64>,
    #[serde(default)]
    expires_at: Option<i64>,
    user: Option<UserJson>,
}

#[derive(Deserialize)]
struct UserJson {
    id: String,
    email: Option<String>,
    #[serde(default)]
    user_metadata: serde_json::Value,
}

fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

// ---------- keychain ----------

fn entry() -> Result<keyring::Entry, SyncError> {
    keyring::Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT).map_err(|e| SyncError::Other(format!("keychain: {e}")))
}

fn load_refresh_token() -> Result<Option<String>, SyncError> {
    match entry()?.get_password() {
        Ok(t) if !t.trim().is_empty() => Ok(Some(t)),
        Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(SyncError::Other(format!("keychain read: {e}"))),
    }
}

fn save_refresh_token(token: &str) -> Result<(), SyncError> {
    entry()?
        .set_password(token)
        .map_err(|e| SyncError::Other(format!("keychain write: {e}")))
}

fn delete_refresh_token() {
    if let Ok(e) = entry() {
        let _ = e.delete_credential();
    }
}

pub fn has_saved_session() -> bool {
    matches!(load_refresh_token(), Ok(Some(_)))
}

// ---------- PKCE ----------

fn b64url(bytes: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

/// (verifier, challenge). 32 random bytes → 43-char verifier.
pub fn pkce_pair() -> Result<(String, String), SyncError> {
    let mut buf = [0u8; 32];
    getrandom::fill(&mut buf).map_err(|e| SyncError::Other(format!("random: {e}")))?;
    let verifier = b64url(&buf);
    let challenge = b64url(&Sha256::digest(verifier.as_bytes()));
    Ok((verifier, challenge))
}

pub fn authorize_url(redirect: &str, challenge: &str) -> String {
    reqwest::Url::parse_with_params(
        &format!("{SUPABASE_URL}/auth/v1/authorize"),
        &[
            ("provider", "google"),
            ("redirect_to", redirect),
            ("code_challenge", challenge),
            ("code_challenge_method", "s256"),
        ],
    )
    .map(|u| u.to_string())
    .unwrap_or_default()
}

/// Pull `code` (or an error) out of the browser's request line,
/// e.g. `GET /callback?code=abc HTTP/1.1`. `None` for other paths
/// (favicon and friends).
pub fn parse_callback(request_line: &str) -> Option<Result<String, String>> {
    let path = request_line.split_whitespace().nth(1)?;
    let url = reqwest::Url::parse(&format!("http://127.0.0.1{path}")).ok()?;
    if url.path() != "/callback" {
        return None;
    }
    let mut code = None;
    let mut error = None;
    for (k, v) in url.query_pairs() {
        match k.as_ref() {
            "code" => code = Some(v.into_owned()),
            "error_description" => error = Some(v.into_owned()),
            "error" if error.is_none() => error = Some(v.into_owned()),
            _ => {}
        }
    }
    match (code, error) {
        (Some(c), _) => Some(Ok(c)),
        (None, Some(e)) => Some(Err(e)),
        (None, None) => Some(Err("No sign-in code came back.".into())),
    }
}

fn respond(mut stream: TcpStream, ok: bool) {
    let (title, body) = if ok {
        ("Signed in to Murmr", "You're signed in. You can close this tab and go back to Murmr.")
    } else {
        ("Murmr sign-in didn't finish", "Sign-in didn't finish. Go back to Murmr and try again.")
    };
    let html = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{title}</title>\
         <style>body{{background:#0b0c10;color:#e8eaf0;font:16px -apple-system,Segoe UI,sans-serif;\
         display:flex;align-items:center;justify-content:center;height:100vh;margin:0}}\
         div{{text-align:center}}h1{{font-weight:600;font-size:20px;color:#7C9CFF}}</style></head>\
         <body><div><h1>{title}</h1><p>{body}</p></div></body></html>"
    );
    let resp = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{html}",
        html.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn bind_listener() -> Result<(TcpListener, u16), SyncError> {
    let (result, failures) = bind_first(&CALLBACK_PORTS);
    if !failures.is_empty() {
        crate::perf_log::append(&format!("[sync] sign-in port failures: {}", failures.join("; ")));
    }
    result.ok_or_else(|| {
        SyncError::Other("Murmr couldn't open a sign-in port on this computer. Details are in perf.log.".into())
    })
}

/// Bind the first port that works on 127.0.0.1. Returns the listener and the
/// real port (so 0 becomes the port the OS picked), plus "port: error" for
/// every port that failed before it.
fn bind_first(ports: &[u16]) -> (Option<(TcpListener, u16)>, Vec<String>) {
    let mut failures = Vec::new();
    for &port in ports {
        let bound = TcpListener::bind(("127.0.0.1", port))
            .and_then(|l| l.local_addr().map(|a| (l, a.port())));
        match bound {
            Ok(found) => return (Some(found), failures),
            Err(e) => failures.push(format!("{port}: {e}")),
        }
    }
    (None, failures)
}

/// Wait for the browser to hit `/callback`. Polls so `cancel` can stop it.
fn wait_for_code(listener: TcpListener, cancel: &AtomicBool) -> Result<String, SyncError> {
    listener
        .set_nonblocking(true)
        .map_err(|e| SyncError::Other(format!("listener: {e}")))?;
    let deadline = Instant::now() + SIGN_IN_TIMEOUT;
    loop {
        if cancel.load(Ordering::SeqCst) {
            return Err(SyncError::Other("Sign-in cancelled.".into()));
        }
        if Instant::now() > deadline {
            return Err(SyncError::Other("Sign-in timed out.".into()));
        }
        match listener.accept() {
            Ok((stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut line = String::new();
                if BufReader::new(&stream).read_line(&mut line).is_err() {
                    continue;
                }
                match parse_callback(&line) {
                    None => {
                        let _ = (&stream).write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    }
                    Some(Ok(code)) => {
                        respond(stream, true);
                        return Ok(code);
                    }
                    Some(Err(e)) => {
                        respond(stream, false);
                        return Err(SyncError::Other(e));
                    }
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(150));
            }
            Err(e) => return Err(SyncError::Other(format!("listener: {e}"))),
        }
    }
}

fn store_tokens(t: &TokenResponse) -> Result<(), SyncError> {
    save_refresh_token(&t.refresh_token)?;
    let expires_at = t
        .expires_at
        .unwrap_or_else(|| now_secs() + t.expires_in.unwrap_or(3600));
    *ACCESS.lock() = Some(Access { token: t.access_token.clone(), expires_at });
    Ok(())
}

fn profile_from(user: &UserJson) -> Profile {
    let meta = &user.user_metadata;
    let s = |k: &str| meta.get(k).and_then(|v| v.as_str()).map(str::to_string);
    Profile {
        user_id: user.id.clone(),
        email: user.email.clone(),
        name: s("full_name").or_else(|| s("name")),
        avatar_url: s("avatar_url").or_else(|| s("picture")),
    }
}

fn token_request(grant: &str, body: serde_json::Value) -> Result<TokenResponse, SyncError> {
    let resp = http()
        .post(format!("{SUPABASE_URL}/auth/v1/token?grant_type={grant}"))
        .header("apikey", SUPABASE_KEY)
        .json(&body)
        .send()?;
    let status = resp.status();
    if status.is_success() {
        return resp.json::<TokenResponse>().map_err(|e| SyncError::Other(format!("token response: {e}")));
    }
    let text = resp.text().unwrap_or_default();
    if status.as_u16() == 400 || status.as_u16() == 401 || status.as_u16() == 403 {
        Err(SyncError::SignedOut(format!("{status}: {text}")))
    } else {
        Err(SyncError::Other(format!("{status}: {text}")))
    }
}

/// Run the whole browser sign-in. `open` shows the URL in the system browser.
/// Blocks until done, cancelled or timed out (5 min).
pub fn sign_in(open: impl Fn(&str) -> Result<(), String>, cancel: Arc<AtomicBool>) -> Result<Profile, SyncError> {
    let (verifier, challenge) = pkce_pair()?;
    let (listener, port) = bind_listener()?;
    let redirect = format!("http://127.0.0.1:{port}/callback");
    open(&authorize_url(&redirect, &challenge)).map_err(SyncError::Other)?;
    let code = wait_for_code(listener, &cancel)?;
    let t = token_request("pkce", serde_json::json!({ "auth_code": code, "code_verifier": verifier }))?;
    store_tokens(&t)?;
    let user = t.user.as_ref().ok_or_else(|| SyncError::Other("sign-in response had no user".into()))?;
    Ok(profile_from(user))
}

/// A valid access token, refreshing it when it is missing or about to expire.
pub fn access_token() -> Result<String, SyncError> {
    if let Some(a) = ACCESS.lock().as_ref() {
        if a.expires_at - 60 > now_secs() {
            return Ok(a.token.clone());
        }
    }
    refresh()
}

/// Force a refresh (also used after a 401).
pub fn refresh() -> Result<String, SyncError> {
    let _guard = REFRESH_LOCK.lock();
    // Another thread may have refreshed while we waited.
    if let Some(a) = ACCESS.lock().as_ref() {
        if a.expires_at - 60 > now_secs() {
            return Ok(a.token.clone());
        }
    }
    let Some(rt) = load_refresh_token()? else {
        return Err(SyncError::SignedOut("no saved session".into()));
    };
    let t = token_request("refresh_token", serde_json::json!({ "refresh_token": rt }))?;
    store_tokens(&t)?;
    Ok(t.access_token)
}

/// Drop the cached access token so the next call refreshes.
pub fn invalidate_access() {
    *ACCESS.lock() = None;
}

/// Sign out on this computer: tell the server (best effort) and forget tokens.
pub fn sign_out() {
    if let Some(a) = ACCESS.lock().clone() {
        let _ = http()
            .post(format!("{SUPABASE_URL}/auth/v1/logout?scope=local"))
            .header("apikey", SUPABASE_KEY)
            .bearer_auth(a.token)
            .send();
    }
    *ACCESS.lock() = None;
    delete_refresh_token();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_challenge_is_sha256_of_verifier() {
        let (v, c) = pkce_pair().unwrap();
        assert_eq!(v.len(), 43);
        assert_eq!(c, b64url(&Sha256::digest(v.as_bytes())));
        assert_ne!(pkce_pair().unwrap().0, v);
        // RFC 7636 appendix B example.
        let known = b64url(&Sha256::digest(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"));
        assert_eq!(known, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn sign_in_port_is_picked_by_the_os_and_real() {
        // Port 0 comes first, so the OS picks a free port: never a fixed one
        // that Windows may have reserved.
        assert_eq!(CALLBACK_PORTS[0], 0);
        let (found, failures) = bind_first(&CALLBACK_PORTS);
        let (_l, port) = found.expect("a free port");
        assert_ne!(port, 0, "must report the port the OS picked");
        assert!(failures.is_empty());
    }

    #[test]
    fn sign_in_port_falls_back_and_reports_failures() {
        let taken = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let busy = taken.local_addr().unwrap().port();
        let (found, failures) = bind_first(&[busy, 0]);
        let (_l, port) = found.expect("falls back to a free port");
        assert_ne!(port, busy);
        assert_eq!(failures.len(), 1);
        assert!(failures[0].starts_with(&format!("{busy}: ")), "{failures:?}");
    }

    #[test]
    fn authorize_url_carries_redirect_and_challenge() {
        let u = authorize_url("http://127.0.0.1:53682/callback", "abc");
        assert!(u.starts_with("https://cxwqhefyuymkiaflewgz.supabase.co/auth/v1/authorize?provider=google"));
        assert!(u.contains("redirect_to=http%3A%2F%2F127.0.0.1%3A53682%2Fcallback"));
        assert!(u.contains("code_challenge=abc"));
        assert!(u.contains("code_challenge_method=s256"));
    }

    #[test]
    fn callback_parsing() {
        assert_eq!(parse_callback("GET /callback?code=xyz HTTP/1.1"), Some(Ok("xyz".into())));
        assert_eq!(
            parse_callback("GET /callback?error=access_denied&error_description=User+said+no HTTP/1.1"),
            Some(Err("User said no".into()))
        );
        assert_eq!(parse_callback("GET /favicon.ico HTTP/1.1"), None);
        assert!(matches!(parse_callback("GET /callback HTTP/1.1"), Some(Err(_))));
    }
}
