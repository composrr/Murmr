//! Minimal PostgREST client for the `murmr` schema. Every call carries the
//! user's access token; row-level security limits it to their own rows.

use serde::de::DeserializeOwned;
use serde::Serialize;

use super::{auth, http, SyncError, SCHEMA, SUPABASE_KEY, SUPABASE_URL};

const PAGE: usize = 1000;
const CHUNK: usize = 500;

fn url(table: &str, query: &str) -> String {
    if query.is_empty() {
        format!("{SUPABASE_URL}/rest/v1/{table}")
    } else {
        format!("{SUPABASE_URL}/rest/v1/{table}?{query}")
    }
}

/// Send a request, refreshing the token once on 401.
fn send(build: impl Fn(&str) -> reqwest::blocking::RequestBuilder) -> Result<reqwest::blocking::Response, SyncError> {
    let mut token = auth::access_token()?;
    for attempt in 0..2 {
        let resp = build(&token)
            .header("apikey", SUPABASE_KEY)
            .bearer_auth(&token)
            .send()?;
        let status = resp.status();
        if status.as_u16() == 401 && attempt == 0 {
            auth::invalidate_access();
            token = auth::refresh()?;
            continue;
        }
        if status.is_success() {
            return Ok(resp);
        }
        let text = resp.text().unwrap_or_default();
        return Err(if status.as_u16() == 401 {
            SyncError::SignedOut(text)
        } else if status.is_server_error() {
            SyncError::Offline(format!("{status}: {text}"))
        } else {
            SyncError::Other(format!("{status}: {text}"))
        });
    }
    unreachable!()
}

/// Rows changed after `since` (server time), oldest first, all pages.
pub fn changed_since<T: DeserializeOwned>(table: &str, since: &str) -> Result<Vec<T>, SyncError> {
    let mut out = Vec::new();
    let mut offset = 0usize;
    loop {
        let q = format!(
            "select=*&server_updated_at=gt.{}&order=server_updated_at.asc&limit={PAGE}&offset={offset}",
            urlencode(since)
        );
        let resp = send(|_| http().get(url(table, &q)).header("Accept-Profile", SCHEMA))?;
        let page: Vec<serde_json::Value> = resp.json().map_err(|e| SyncError::Other(format!("{table} json: {e}")))?;
        let n = page.len();
        for v in page {
            out.push(v);
        }
        if n < PAGE {
            break;
        }
        offset += n;
    }
    // Deserialize after paging so `server_updated_at` stays available to the caller via `max_server_time`.
    out.into_iter()
        .map(|v| serde_json::from_value(v).map_err(|e| SyncError::Other(format!("{table} row: {e}"))))
        .collect()
}

/// Every row of a small table that has no change time of its own.
pub fn all<T: DeserializeOwned>(table: &str, columns: &str) -> Result<Vec<T>, SyncError> {
    let q = format!("select={columns}");
    let resp = send(|_| http().get(url(table, &q)).header("Accept-Profile", SCHEMA))?;
    resp.json().map_err(|e| SyncError::Other(format!("{table} json: {e}")))
}

/// Same as `changed_since` but raw JSON, for reading `server_updated_at`.
pub fn changed_since_raw(table: &str, since: &str) -> Result<Vec<serde_json::Value>, SyncError> {
    changed_since::<serde_json::Value>(table, since)
}

/// Insert or merge rows (by `on_conflict`). Rows go in chunks.
pub fn upsert<T: Serialize>(table: &str, rows: &[T], on_conflict: &str) -> Result<(), SyncError> {
    for chunk in rows.chunks(CHUNK) {
        let body = serde_json::to_vec(chunk).map_err(|e| SyncError::Other(e.to_string()))?;
        let q = format!("on_conflict={on_conflict}");
        send(|_| {
            http()
                .post(url(table, &q))
                .header("Content-Profile", SCHEMA)
                .header("Content-Type", "application/json")
                .header("Prefer", "resolution=merge-duplicates,return=minimal")
                .body(body.clone())
        })?;
    }
    Ok(())
}

/// Update matching rows (`filter` is a PostgREST query, e.g. `id=eq.abc`).
pub fn patch(table: &str, filter: &str, values: &serde_json::Value) -> Result<(), SyncError> {
    let body = serde_json::to_vec(values).map_err(|e| SyncError::Other(e.to_string()))?;
    send(|_| {
        http()
            .patch(url(table, filter))
            .header("Content-Profile", SCHEMA)
            .header("Content-Type", "application/json")
            .header("Prefer", "return=minimal")
            .body(body.clone())
    })?;
    Ok(())
}

pub fn urlencode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn urlencode_escapes_timestamps() {
        assert_eq!(super::urlencode("2026-12-11T10:00:00.000Z"), "2026-12-11T10%3A00%3A00.000Z");
        assert_eq!(super::urlencode("+00:00"), "%2B00%3A00");
    }
}
