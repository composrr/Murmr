//! Background sync: pull other devices' changes, then push ours. Runs every
//! minute while signed in, and a few seconds after anything changes here.
//!
//! Events for the UI:
//! * `murmr:sync-status`  → [`Status`]
//! * `murmr:sync-changed` → [`Changed`] (refresh dictionary / history / insights / settings)

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use crossbeam_channel::{Receiver, Sender};
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use super::auth::{self, Profile};
use super::{client, settings_sync, time, SyncError};
use crate::db::sync_store::{RCounter, RDevice, RDictEntry, RFillerEvent, RMilestone, RSuggestion, RTranscription};
use crate::db::{unix_ms_now, Db};
use crate::settings::SettingsStore;

const INTERVAL: Duration = Duration::from_secs(60);
const DEBOUNCE: Duration = Duration::from_secs(3);
/// Re-read this much before the last cursor, so rows committed late are not missed.
const CURSOR_OVERLAP_MS: i64 = 120_000;
const EPOCH: &str = "1970-01-01T00:00:00.000Z";

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum State {
    SignedOut,
    SigningIn,
    Syncing,
    Synced,
    Offline,
    /// Was signed in, but the session ended: show "Sign in again".
    NeedsSignIn,
    Error,
}

#[derive(Debug, Clone, Serialize)]
pub struct Status {
    pub state: State,
    pub profile: Option<Profile>,
    /// Unix ms of the last good sync.
    pub last_synced_at: Option<i64>,
    pub history_sync: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Changed {
    pub dictionary: bool,
    pub suggestions: bool,
    pub history: bool,
    pub insights: bool,
    pub settings: bool,
}

impl Changed {
    fn any(&self) -> bool {
        self.dictionary || self.suggestions || self.history || self.insights || self.settings
    }
}

enum Msg {
    Nudge,
}

pub struct SyncEngine {
    db: Arc<Db>,
    settings: Arc<SettingsStore>,
    app: Mutex<Option<AppHandle>>,
    status: Mutex<Status>,
    tx: Sender<Msg>,
    sign_in_cancel: Mutex<Option<Arc<AtomicBool>>>,
    /// Only one cycle at a time (timer, nudge or "Sync now").
    cycle_lock: Mutex<()>,
}

static ENGINE: OnceLock<Arc<SyncEngine>> = OnceLock::new();

/// Something changed locally: sync soon. Safe to call before start.
pub fn nudge() {
    if let Some(e) = ENGINE.get() {
        let _ = e.tx.send(Msg::Nudge);
    }
}

/// The synced settings subset changed on this computer.
pub fn note_settings_changed(db: &Db) {
    let _ = db.sync_set("settings.updated_at", &unix_ms_now().to_string());
    nudge();
}

impl SyncEngine {
    pub fn start(db: Arc<Db>, settings: Arc<SettingsStore>) -> Arc<Self> {
        let (tx, rx) = crossbeam_channel::unbounded();
        let profile = load_profile(&db);
        let state = if profile.is_some() { State::Synced } else { State::SignedOut };
        let last = db.sync_get("last_synced_at").and_then(|v| v.parse().ok());
        let history_sync = settings.get().sync_history;
        let engine = Arc::new(Self {
            db,
            settings,
            app: Mutex::new(None),
            status: Mutex::new(Status { state, profile, last_synced_at: last, history_sync, message: None }),
            tx,
            sign_in_cancel: Mutex::new(None),
            cycle_lock: Mutex::new(()),
        });
        let _ = ENGINE.set(Arc::clone(&engine));
        let worker = Arc::clone(&engine);
        std::thread::Builder::new()
            .name("murmr-sync".into())
            .spawn(move || worker.run(rx))
            .expect("spawn sync thread");
        engine
    }

    pub fn attach_app(&self, app: AppHandle) {
        *self.app.lock() = Some(app);
        nudge();
    }

    pub fn status(&self) -> Status {
        let mut s = self.status.lock().clone();
        s.history_sync = self.settings.get().sync_history;
        s
    }

    fn set_status(&self, f: impl FnOnce(&mut Status)) {
        let snapshot = {
            let mut s = self.status.lock();
            f(&mut s);
            s.history_sync = self.settings.get().sync_history;
            s.clone()
        };
        if let Some(app) = self.app.lock().as_ref() {
            let _ = app.emit("murmr:sync-status", snapshot);
        }
    }

    fn emit_changed(&self, c: &Changed) {
        if c.any() {
            if let Some(app) = self.app.lock().as_ref() {
                let _ = app.emit("murmr:sync-changed", c.clone());
                // Existing page listeners: Dictionary reloads entries and
                // suggestions on this one; Home and Insights on the next.
                if c.suggestions || c.dictionary {
                    let _ = app.emit("murmr:suggestions-changed", ());
                }
                if c.history || c.insights {
                    let _ = app.emit("murmr:transcription-saved", ());
                }
            }
        }
    }

    fn run(self: Arc<Self>, rx: Receiver<Msg>) {
        loop {
            match rx.recv_timeout(INTERVAL) {
                Ok(Msg::Nudge) => {
                    // Let a burst of edits settle into one sync.
                    std::thread::sleep(DEBOUNCE);
                    while rx.try_recv().is_ok() {}
                }
                Err(crossbeam_channel::RecvTimeoutError::Timeout) => {}
                Err(crossbeam_channel::RecvTimeoutError::Disconnected) => return,
            }
            let signed_in = self.status.lock().profile.is_some();
            let state = self.status.lock().state.clone();
            if signed_in && state != State::NeedsSignIn && state != State::SigningIn {
                self.sync_once();
            }
        }
    }

    /// One full pull + push. Also used by "Sync now".
    pub fn sync_once(&self) {
        let Some(_guard) = self.cycle_lock.try_lock() else { return };
        if self.status.lock().profile.is_none() {
            return;
        }
        self.set_status(|s| {
            s.state = State::Syncing;
            s.message = None;
        });
        let mut changed = Changed::default();
        let result = self.pull(&mut changed).and_then(|_| self.push());
        self.emit_changed(&changed);
        match result {
            Ok(()) => {
                let now = unix_ms_now();
                let _ = self.db.sync_set("last_synced_at", &now.to_string());
                self.set_status(|s| {
                    s.state = State::Synced;
                    s.last_synced_at = Some(now);
                });
            }
            Err(SyncError::Offline(m)) => {
                log::info!("[sync] offline: {m}");
                self.set_status(|s| s.state = State::Offline);
            }
            Err(SyncError::SignedOut(m)) => {
                log::warn!("[sync] session ended: {m}");
                self.set_status(|s| s.state = State::NeedsSignIn);
            }
            Err(SyncError::Other(m)) => {
                log::warn!("[sync] failed: {m}");
                eprintln!("[sync] failed: {m}");
                self.set_status(|s| {
                    s.state = State::Error;
                    s.message = Some(m);
                });
            }
        }
    }

    // ---------- sign in / out ----------

    /// Opens the browser and returns at once; progress comes as status events.
    pub fn begin_sign_in(self: &Arc<Self>) -> Result<(), String> {
        let app = self.app.lock().clone().ok_or("app not ready")?;
        if let Some(c) = self.sign_in_cancel.lock().take() {
            c.store(true, Ordering::SeqCst);
        }
        let cancel = Arc::new(AtomicBool::new(false));
        *self.sign_in_cancel.lock() = Some(Arc::clone(&cancel));
        let previous = self.status.lock().clone();
        self.set_status(|s| {
            s.state = State::SigningIn;
            s.message = None;
        });
        let me = Arc::clone(self);
        std::thread::spawn(move || {
            use tauri_plugin_opener::OpenerExt;
            let open = |url: &str| app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string());
            match auth::sign_in(open, cancel) {
                Ok(profile) => me.finish_sign_in(profile),
                Err(e) => {
                    log::warn!("[sync] sign-in failed: {e}");
                    let msg = match e {
                        SyncError::Offline(_) => "You're offline. Connect and try again.".to_string(),
                        SyncError::SignedOut(m) | SyncError::Other(m) => m,
                    };
                    me.set_status(|s| {
                        s.state = if previous.profile.is_some() { State::NeedsSignIn } else { State::SignedOut };
                        s.message = Some(msg);
                    });
                }
            }
        });
        Ok(())
    }

    pub fn cancel_sign_in(&self) {
        if let Some(c) = self.sign_in_cancel.lock().take() {
            c.store(true, Ordering::SeqCst);
        }
    }

    fn finish_sign_in(&self, profile: Profile) {
        // A different account than last time: forget the old account's
        // copies of other devices' data. This computer's own data stays.
        let last_user = self.db.sync_get("last_user_id");
        if last_user.as_deref().is_some_and(|u| u != profile.user_id) {
            let _ = self.db.sync_reset();
        }
        let _ = self.db.sync_set("last_user_id", &profile.user_id);
        let _ = self.db.sync_set("profile", &serde_json::to_string(&profile).unwrap_or_default());
        self.set_status(|s| {
            s.profile = Some(profile);
            s.state = State::Syncing;
            s.message = None;
        });
        self.sync_once();
    }

    pub fn sign_out(&self) {
        self.cancel_sign_in();
        let _guard = self.cycle_lock.lock();
        auth::sign_out();
        let _ = self.db.sync_reset();
        self.set_status(|s| {
            s.state = State::SignedOut;
            s.profile = None;
            s.last_synced_at = None;
            s.message = None;
        });
        self.emit_changed(&Changed { insights: true, history: true, ..Default::default() });
    }

    // ---------- "Sync past dictations" ----------

    pub fn set_history_sync(&self, on: bool) -> Result<(), String> {
        let mut s = self.settings.get();
        if s.sync_history == on {
            return Ok(());
        }
        s.sync_history = on;
        self.settings.replace(s)?;
        self.apply_history_flag(on, true);
        note_settings_changed(&self.db);
        self.set_status(|_| {});
        Ok(())
    }

    /// `local`: the switch was flipped here (so this device clears the
    /// online copies). A flip pulled from another device only adjusts here.
    fn apply_history_flag(&self, on: bool, local: bool) {
        if on {
            // Send this computer's dictations again, now with text.
            let _ = self.db.sync_set("push.transcriptions", "0");
        } else {
            let _ = self.db.clear_remote_transcription_text();
            if local {
                let _ = self.db.sync_set("pending.clear_text", "1");
            }
            self.emit_changed(&Changed { history: true, ..Default::default() });
        }
    }

    // ---------- pull ----------

    fn cursor(&self, table: &str) -> String {
        self.db.sync_get(&format!("cursor.{table}")).unwrap_or_else(|| EPOCH.into())
    }

    fn advance_cursor(&self, table: &str, rows: &[Value]) {
        let prev = time::parse_ms(&self.cursor(table)).unwrap_or(0);
        let max = rows
            .iter()
            .filter_map(|r| r.get("server_updated_at").and_then(|v| v.as_str()).and_then(time::parse_ms))
            .max();
        if let Some(max) = max {
            let next = (max - CURSOR_OVERLAP_MS).max(prev);
            let _ = self.db.sync_set(&format!("cursor.{table}"), &time::format_ms(next));
        }
    }

    fn fetch<T: serde::de::DeserializeOwned>(&self, table: &str) -> Result<(Vec<T>, Vec<Value>), SyncError> {
        let raw = client::changed_since_raw(table, &self.cursor(table))?;
        let rows = raw
            .iter()
            .filter_map(|v| match serde_json::from_value::<T>(v.clone()) {
                Ok(r) => Some(r),
                Err(e) => {
                    log::warn!("[sync] skipping bad {table} row: {e}");
                    None
                }
            })
            .collect();
        Ok((rows, raw))
    }

    fn pull(&self, changed: &mut Changed) -> Result<(), SyncError> {
        let me = self.db.device_id()?;

        let (rows, raw) = self.fetch::<RDictEntry>("dictionary_entries")?;
        let applied = self.db.apply_remote_dict(&rows)?;
        changed.dictionary |= applied.changed;
        for id in applied.reject_ids {
            client::patch(
                "dictionary_entries",
                &format!("id=eq.{}", client::urlencode(&id)),
                &json!({ "deleted": true, "updated_at": unix_ms_now() }),
            )?;
        }
        self.advance_cursor("dictionary_entries", &raw);

        let (rows, raw) = self.fetch::<RSuggestion>("dictionary_suggestions")?;
        changed.suggestions |= self.db.apply_remote_suggestions(&rows)?;
        self.advance_cursor("dictionary_suggestions", &raw);

        let (rows, raw) = self.fetch::<RTranscription>("transcriptions")?;
        if self.db.apply_remote_transcriptions(&rows, &me)? {
            changed.history = true;
            changed.insights = true;
        }
        self.advance_cursor("transcriptions", &raw);

        let devices = client::all::<RDevice>("devices", "id,name,platform")?;
        changed.insights |= self.db.replace_devices(&devices)?;

        let (rows, raw) = self.fetch::<RCounter>("device_counters")?;
        changed.insights |= self.db.apply_remote_counters(&rows, &me)?;
        self.advance_cursor("device_counters", &raw);

        let (rows, raw) = self.fetch::<RFillerEvent>("filler_events")?;
        changed.insights |= self.db.apply_remote_filler_events(&rows, &me)?;
        self.advance_cursor("filler_events", &raw);

        let (rows, raw) = self.fetch::<RMilestone>("milestones")?;
        self.db.apply_remote_milestones(&rows)?;
        self.advance_cursor("milestones", &raw);

        let (_, raw) = self.fetch::<Value>("settings")?;
        for row in &raw {
            let updated_at = row.get("updated_at").and_then(|v| v.as_i64()).unwrap_or(0);
            let local_at = self.db.sync_get_i64("settings.updated_at");
            if updated_at <= local_at {
                continue;
            }
            let data = row.get("data").cloned().unwrap_or(Value::Null);
            let current = self.settings.get();
            let merged = settings_sync::merge(&current, &data);
            if settings_sync::subset(&merged) != settings_sync::subset(&current) {
                let flipped = merged.sync_history != current.sync_history;
                self.settings.replace(merged.clone())?;
                if flipped {
                    self.apply_history_flag(merged.sync_history, false);
                }
                changed.settings = true;
            }
            self.db.sync_set("settings.updated_at", &updated_at.to_string())?;
            self.db.sync_set("settings.pushed_at", &updated_at.to_string())?;
        }
        self.advance_cursor("settings", &raw);
        Ok(())
    }

    // ---------- push ----------

    fn push(&self) -> Result<(), SyncError> {
        let me = self.db.device_id()?;
        let now = unix_ms_now();

        client::upsert(
            "devices",
            &[json!({
                "id": me,
                "name": super::device_name(),
                "platform": super::platform(),
                "app_version": env!("CARGO_PKG_VERSION"),
                "last_seen_at": time::format_ms(now),
            })],
            "user_id,id",
        )?;

        // Dictionary.
        let wm = self.db.sync_get_i64("push.dictionary_entries");
        let rows = self.db.dict_changed_since(wm)?;
        if !rows.is_empty() {
            client::upsert("dictionary_entries", &rows, "user_id,id")?;
            let max = rows.iter().map(|r| r.updated_at).max().unwrap_or(wm);
            self.db.sync_set("push.dictionary_entries", &max.to_string())?;
        }
        let tombs = self.db.tombstones("dictionary")?;
        for (id, at) in &tombs {
            client::patch(
                "dictionary_entries",
                &format!("id=eq.{}", client::urlencode(id)),
                &json!({ "deleted": true, "updated_at": at }),
            )?;
        }
        self.db.clear_tombstones("dictionary", &tombs.into_iter().map(|t| t.0).collect::<Vec<_>>())?;

        // Suggestions.
        let wm = self.db.sync_get_i64("push.dictionary_suggestions");
        let rows = self.db.suggestions_changed_since(wm)?;
        if !rows.is_empty() {
            client::upsert("dictionary_suggestions", &rows, "user_id,key")?;
            let max = rows.iter().map(|r| r.updated_at).max().unwrap_or(wm);
            self.db.sync_set("push.dictionary_suggestions", &max.to_string())?;
        }

        // Dictations (text only when "Sync past dictations" is on).
        if self.db.sync_get("pending.clear_text").as_deref() == Some("1") {
            client::patch("transcriptions", "text=not.is.null", &json!({ "text": null }))?;
            self.db.sync_set("pending.clear_text", "0")?;
        }
        let include_text = self.settings.get().sync_history;
        let wm = self.db.sync_get_i64("push.transcriptions");
        let rows = self.db.transcriptions_changed_since(wm, &me, include_text)?;
        if !rows.is_empty() {
            client::upsert("transcriptions", &rows, "user_id,id")?;
            let max = rows.iter().map(|r| r.updated_at).max().unwrap_or(wm);
            self.db.sync_set("push.transcriptions", &max.to_string())?;
        }
        let tombs = self.db.tombstones("transcription")?;
        for (id, at) in &tombs {
            client::patch(
                "transcriptions",
                &format!("id=eq.{}", client::urlencode(id)),
                &json!({ "deleted": true, "text": null, "updated_at": at }),
            )?;
        }
        self.db.clear_tombstones("transcription", &tombs.into_iter().map(|t| t.0).collect::<Vec<_>>())?;

        // This computer's counters (streak days, filler totals).
        let counters = self.db.counters_to_push()?;
        if !counters.is_empty() {
            let rows: Vec<RCounter> = counters
                .iter()
                .map(|(kind, key, value)| RCounter {
                    device_id: me.clone(),
                    kind: kind.clone(),
                    key: key.clone(),
                    value: *value,
                    updated_at: now,
                })
                .collect();
            client::upsert("device_counters", &rows, "user_id,device_id,kind,key")?;
            self.db.mark_counters_pushed(&counters)?;
        }

        // Filler events.
        let wm = self.db.sync_get_i64("push.filler_events");
        let rows = self.db.filler_events_since(wm, &me)?;
        if !rows.is_empty() {
            client::upsert("filler_events", &rows, "user_id,device_id,word,removed_at")?;
            let max = rows.iter().map(|r| r.removed_at).max().unwrap_or(wm);
            self.db.sync_set("push.filler_events", &max.to_string())?;
        }

        // Milestones.
        let wm = self.db.sync_get_i64("push.milestones");
        let rows = self.db.milestones_since(wm)?;
        if !rows.is_empty() {
            client::upsert("milestones", &rows, "user_id,key")?;
            let max = rows.iter().map(|r| r.reached_at).max().unwrap_or(wm);
            self.db.sync_set("push.milestones", &max.to_string())?;
        }

        // Settings subset. First sign-in on an account with none yet: send ours.
        let mut local_at = self.db.sync_get_i64("settings.updated_at");
        let pushed_at = self.db.sync_get_i64("settings.pushed_at");
        if local_at == 0 && pushed_at == 0 {
            local_at = now;
            self.db.sync_set("settings.updated_at", &local_at.to_string())?;
        }
        if local_at > pushed_at {
            client::upsert(
                "settings",
                &[json!({ "data": settings_sync::subset(&self.settings.get()), "updated_at": local_at })],
                "user_id",
            )?;
            self.db.sync_set("settings.pushed_at", &local_at.to_string())?;
        }
        Ok(())
    }
}

fn load_profile(db: &Db) -> Option<Profile> {
    let p: Profile = serde_json::from_str(&db.sync_get("profile")?).ok()?;
    // Profile without a keychain session (e.g. keychain wiped): signed out.
    if !auth::has_saved_session() {
        return None;
    }
    Some(p)
}
