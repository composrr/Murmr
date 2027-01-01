//! Local side of accounts + sync: read what changed here, apply what changed
//! elsewhere. No network code lives here (that is `crate::sync`), so every
//! merge rule can be tested against an in-memory database.
//!
//! Merge rules (shared with the iPhone app, see `supabase/migrations`):
//! * Dictionary entries and suggestions: last write wins by `updated_at`.
//!   The same word added on two devices before they ever synced keeps the
//!   copy with the smaller id, on both devices.
//! * Deletes travel as tombstones and win over older edits.
//! * Streak days and filler counts: each device keeps its own totals; Insights
//!   add them up (`all_*` views). Nothing is ever overwritten by another device.
//! * Milestones: the earliest crossing wins.
//! * Other devices' dictations live in `remote_transcriptions`; their text is
//!   only there when "Sync past dictations" is on.

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::{unix_ms_now, Db};

// ---------- wire types (same field names as the Supabase tables) ----------

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RDictEntry {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub trigger: String,
    pub expansion: Option<String>,
    pub description: Option<String>,
    pub is_regex: bool,
    pub enabled: bool,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub deleted: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RSuggestion {
    pub key: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub trigger: String,
    pub expansion: Option<String>,
    pub count: i64,
    pub status: String,
    pub example: Option<String>,
    pub first_seen_at: i64,
    pub last_seen_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RTranscription {
    pub id: String,
    pub device_id: String,
    pub created_at: i64,
    pub word_count: i64,
    pub duration_ms: i64,
    pub target_app: Option<String>,
    pub text: Option<String>,
    pub updated_at: i64,
    #[serde(default)]
    pub deleted: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RCounter {
    pub device_id: String,
    pub kind: String,
    pub key: String,
    pub value: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RFillerEvent {
    pub device_id: String,
    pub word: String,
    pub removed_at: i64,
    pub count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RMilestone {
    pub key: String,
    pub reached_at: i64,
}

/// A row of `murmr.devices`, without the parts Insights doesn't show.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RDevice {
    pub id: String,
    pub name: String,
    pub platform: String,
}

/// Result of applying remote dictionary rows.
#[derive(Debug, Default, PartialEq)]
pub struct DictApply {
    /// Local rows were added, changed or removed (the UI should refresh).
    pub changed: bool,
    /// Remote duplicates that lost to a local copy: mark them deleted online.
    pub reject_ids: Vec<String>,
}

fn norm(s: Option<&str>) -> String {
    s.unwrap_or("").trim().to_lowercase()
}

impl Db {
    // ---------- sync_state ----------

    pub fn sync_get(&self, key: &str) -> Option<String> {
        let conn = self.conn.lock();
        conn.query_row("SELECT value FROM sync_state WHERE key = ?1", params![key], |r| r.get(0))
            .optional()
            .ok()
            .flatten()
    }

    pub fn sync_set(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO sync_state (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|e| format!("sync_state set: {e}"))?;
        Ok(())
    }

    pub fn sync_get_i64(&self, key: &str) -> i64 {
        self.sync_get(key).and_then(|v| v.parse().ok()).unwrap_or(0)
    }

    /// A stable random id for this install, made on first use.
    pub fn device_id(&self) -> Result<String, String> {
        if let Some(id) = self.sync_get("device_id") {
            return Ok(id);
        }
        let id: String = {
            let conn = self.conn.lock();
            conn.query_row("SELECT lower(hex(randomblob(16)))", [], |r| r.get(0))
                .map_err(|e| format!("device id: {e}"))?
        };
        self.sync_set("device_id", &id)?;
        Ok(id)
    }

    /// Signing out: forget other devices' data and every cursor so a later
    /// sign-in (maybe to another account) starts clean. This device's own
    /// dictations, dictionary and stats are kept.
    pub fn sync_reset(&self) -> Result<(), String> {
        let conn = self.conn.lock();
        conn.execute_batch(
            "DELETE FROM remote_transcriptions;
             DELETE FROM remote_counters;
             DELETE FROM remote_filler_events;
             DELETE FROM devices;
             DELETE FROM sync_pushed_counters;
             DELETE FROM sync_tombstones;
             DELETE FROM sync_state WHERE key <> 'device_id';",
        )
        .map_err(|e| format!("sync reset: {e}"))
    }

    // ---------- tombstones ----------

    pub fn tombstones(&self, kind: &str) -> Result<Vec<(String, i64)>, String> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare("SELECT sync_id, deleted_at FROM sync_tombstones WHERE kind = ?1")
            .map_err(|e| format!("tombstones: {e}"))?;
        let rows = stmt
            .query_map(params![kind], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| format!("tombstones: {e}"))?;
        rows.collect::<Result<_, _>>().map_err(|e| format!("tombstones: {e}"))
    }

    pub fn clear_tombstones(&self, kind: &str, ids: &[String]) -> Result<(), String> {
        let conn = self.conn.lock();
        for id in ids {
            conn.execute(
                "DELETE FROM sync_tombstones WHERE kind = ?1 AND sync_id = ?2",
                params![kind, id],
            )
            .map_err(|e| format!("clear tombstone: {e}"))?;
        }
        Ok(())
    }

    // ---------- dictionary entries ----------

    pub fn dict_changed_since(&self, since: i64) -> Result<Vec<RDictEntry>, String> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "SELECT sync_id, type, trigger, expansion, description, is_regex, enabled, created_at, updated_at
                 FROM dictionary_entries WHERE updated_at > ?1 AND sync_id IS NOT NULL
                 ORDER BY updated_at",
            )
            .map_err(|e| format!("dict changed: {e}"))?;
        let rows = stmt
            .query_map(params![since], |r| {
                Ok(RDictEntry {
                    id: r.get(0)?,
                    kind: r.get(1)?,
                    trigger: r.get(2)?,
                    expansion: r.get(3)?,
                    description: r.get(4)?,
                    is_regex: r.get::<_, i64>(5)? != 0,
                    enabled: r.get::<_, i64>(6)? != 0,
                    created_at: r.get(7)?,
                    updated_at: r.get(8)?,
                    deleted: false,
                })
            })
            .map_err(|e| format!("dict changed: {e}"))?;
        rows.collect::<Result<_, _>>().map_err(|e| format!("dict changed: {e}"))
    }

    pub fn apply_remote_dict(&self, rows: &[RDictEntry]) -> Result<DictApply, String> {
        let mut out = DictApply::default();
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| format!("dict apply tx: {e}"))?;
        for r in rows {
            let local: Option<(i64, i64)> = tx
                .query_row(
                    "SELECT id, updated_at FROM dictionary_entries WHERE sync_id = ?1",
                    params![r.id],
                    |x| Ok((x.get(0)?, x.get(1)?)),
                )
                .optional()
                .map_err(|e| format!("dict lookup: {e}"))?;

            if r.deleted {
                if let Some((lid, lupd)) = local {
                    if r.updated_at >= lupd {
                        tx.execute("DELETE FROM dictionary_entries WHERE id = ?1", params![lid])
                            .map_err(|e| format!("dict remote delete: {e}"))?;
                        out.changed = true;
                    }
                }
                tx.execute(
                    "DELETE FROM sync_tombstones WHERE kind = 'dictionary' AND sync_id = ?1",
                    params![r.id],
                )
                .map_err(|e| format!("dict tomb clear: {e}"))?;
                continue;
            }

            if let Some((lid, lupd)) = local {
                if r.updated_at > lupd {
                    tx.execute(
                        "UPDATE dictionary_entries SET type = ?1, trigger = ?2, expansion = ?3,
                             description = ?4, is_regex = ?5, enabled = ?6, created_at = ?7, updated_at = ?8
                         WHERE id = ?9",
                        params![
                            r.kind, r.trigger, r.expansion, r.description, r.is_regex as i64,
                            r.enabled as i64, r.created_at, r.updated_at, lid
                        ],
                    )
                    .map_err(|e| format!("dict remote update: {e}"))?;
                    out.changed = true;
                }
                continue;
            }

            // Not here. Deleted here and not yet sent? A newer remote edit
            // brings it back; an older one stays deleted.
            let tomb: Option<i64> = tx
                .query_row(
                    "SELECT deleted_at FROM sync_tombstones WHERE kind = 'dictionary' AND sync_id = ?1",
                    params![r.id],
                    |x| x.get(0),
                )
                .optional()
                .map_err(|e| format!("dict tomb lookup: {e}"))?;
            if let Some(deleted_at) = tomb {
                if deleted_at >= r.updated_at {
                    continue;
                }
                tx.execute(
                    "DELETE FROM sync_tombstones WHERE kind = 'dictionary' AND sync_id = ?1",
                    params![r.id],
                )
                .map_err(|e| format!("dict tomb clear: {e}"))?;
            }

            // Same entry made separately on two devices: keep the smaller id.
            let dup: Option<(i64, String)> = tx
                .query_row(
                    "SELECT id, sync_id FROM dictionary_entries
                     WHERE type = ?1 AND lower(trim(trigger)) = ?2
                       AND lower(trim(COALESCE(expansion, ''))) = ?3 AND sync_id <> ?4
                     LIMIT 1",
                    params![r.kind, norm(Some(&r.trigger)), norm(r.expansion.as_deref()), r.id],
                    |x| Ok((x.get(0)?, x.get(1)?)),
                )
                .optional()
                .map_err(|e| format!("dict dup lookup: {e}"))?;
            if let Some((dup_id, dup_sync)) = dup {
                if dup_winner(&dup_sync, &r.id) == dup_sync.as_str() {
                    out.reject_ids.push(r.id.clone());
                    continue;
                }
                tx.execute(
                    "INSERT OR REPLACE INTO sync_tombstones (kind, sync_id, deleted_at)
                     VALUES ('dictionary', ?1, ?2)",
                    params![dup_sync, unix_ms_now()],
                )
                .map_err(|e| format!("dict dup tomb: {e}"))?;
                tx.execute("DELETE FROM dictionary_entries WHERE id = ?1", params![dup_id])
                    .map_err(|e| format!("dict dup delete: {e}"))?;
            }

            tx.execute(
                "INSERT INTO dictionary_entries
                     (type, trigger, expansion, description, is_regex, enabled, created_at, updated_at, sync_id)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    r.kind, r.trigger, r.expansion, r.description, r.is_regex as i64,
                    r.enabled as i64, r.created_at, r.updated_at, r.id
                ],
            )
            .map_err(|e| format!("dict remote insert: {e}"))?;
            out.changed = true;
        }
        tx.commit().map_err(|e| format!("dict apply commit: {e}"))?;
        Ok(out)
    }

    // ---------- dictionary suggestions ----------

    pub fn suggestions_changed_since(&self, since: i64) -> Result<Vec<RSuggestion>, String> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "SELECT key, type, trigger, expansion, count, status, example, first_seen_at, last_seen_at, updated_at
                 FROM dictionary_suggestions WHERE updated_at > ?1 ORDER BY updated_at",
            )
            .map_err(|e| format!("sugg changed: {e}"))?;
        let rows = stmt
            .query_map(params![since], |r| {
                Ok(RSuggestion {
                    key: r.get(0)?,
                    kind: r.get(1)?,
                    trigger: r.get(2)?,
                    expansion: r.get(3)?,
                    count: r.get(4)?,
                    status: r.get(5)?,
                    example: r.get(6)?,
                    first_seen_at: r.get(7)?,
                    last_seen_at: r.get(8)?,
                    updated_at: r.get(9)?,
                })
            })
            .map_err(|e| format!("sugg changed: {e}"))?;
        rows.collect::<Result<_, _>>().map_err(|e| format!("sugg changed: {e}"))
    }

    /// Returns true when anything changed locally.
    pub fn apply_remote_suggestions(&self, rows: &[RSuggestion]) -> Result<bool, String> {
        let mut changed = false;
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| format!("sugg tx: {e}"))?;
        for r in rows {
            let local: Option<i64> = tx
                .query_row(
                    "SELECT updated_at FROM dictionary_suggestions WHERE key = ?1",
                    params![r.key],
                    |x| x.get(0),
                )
                .optional()
                .map_err(|e| format!("sugg lookup: {e}"))?;
            if !lww_applies(local, r.updated_at) {
                continue;
            }
            tx.execute(
                "INSERT INTO dictionary_suggestions
                     (type, trigger, expansion, key, count, status, example, first_seen_at, last_seen_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                 ON CONFLICT(key) DO UPDATE SET
                     type = excluded.type, trigger = excluded.trigger, expansion = excluded.expansion,
                     count = excluded.count, status = excluded.status, example = excluded.example,
                     first_seen_at = excluded.first_seen_at, last_seen_at = excluded.last_seen_at,
                     updated_at = excluded.updated_at",
                params![
                    r.kind, r.trigger, r.expansion, r.key, r.count, r.status, r.example,
                    r.first_seen_at, r.last_seen_at, r.updated_at
                ],
            )
            .map_err(|e| format!("sugg apply: {e}"))?;
            changed = true;
        }
        tx.commit().map_err(|e| format!("sugg commit: {e}"))?;
        Ok(changed)
    }

    // ---------- transcriptions ----------

    pub fn transcriptions_changed_since(
        &self,
        since: i64,
        device_id: &str,
        include_text: bool,
    ) -> Result<Vec<RTranscription>, String> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "SELECT sync_id, created_at, word_count, duration_ms, target_app, text, updated_at
                 FROM transcriptions WHERE updated_at > ?1 AND sync_id IS NOT NULL
                 ORDER BY updated_at",
            )
            .map_err(|e| format!("tx changed: {e}"))?;
        let rows = stmt
            .query_map(params![since], |r| {
                Ok(RTranscription {
                    id: r.get(0)?,
                    device_id: device_id.to_string(),
                    created_at: r.get(1)?,
                    word_count: r.get(2)?,
                    duration_ms: r.get(3)?,
                    target_app: r.get(4)?,
                    text: if include_text { Some(r.get(5)?) } else { None },
                    updated_at: r.get(6)?,
                    deleted: false,
                })
            })
            .map_err(|e| format!("tx changed: {e}"))?;
        rows.collect::<Result<_, _>>().map_err(|e| format!("tx changed: {e}"))
    }

    /// Returns true when anything visible changed.
    pub fn apply_remote_transcriptions(
        &self,
        rows: &[RTranscription],
        own_device: &str,
    ) -> Result<bool, String> {
        let mut changed = false;
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| format!("rtx tx: {e}"))?;
        for r in rows {
            if r.device_id == own_device {
                // One of ours, deleted from another device's history list.
                if r.deleted {
                    for table in ["transcriptions", "remote_transcriptions"] {
                        let n = tx
                            .execute(&format!("DELETE FROM {table} WHERE sync_id = ?1"), params![r.id])
                            .map_err(|e| format!("rtx own delete: {e}"))?;
                        changed |= n > 0;
                    }
                    continue;
                }
                // Normally still here. If not, it was dropped by "keep for N days"
                // before this sign-in: keep its numbers (never its text), so this
                // device counts what every other one does. Just deleted here and
                // not sent yet: stays deleted.
                let n = tx
                    .execute(
                        "INSERT INTO remote_transcriptions
                             (sync_id, device_id, created_at, word_count, duration_ms, target_app, text)
                         SELECT ?1, ?2, ?3, ?4, ?5, ?6, NULL
                         WHERE NOT EXISTS (SELECT 1 FROM transcriptions WHERE sync_id = ?1)
                           AND NOT EXISTS (SELECT 1 FROM sync_tombstones WHERE kind = 'transcription' AND sync_id = ?1)
                         ON CONFLICT(sync_id) DO NOTHING",
                        params![r.id, r.device_id, r.created_at, r.word_count, r.duration_ms, r.target_app],
                    )
                    .map_err(|e| format!("rtx own keep: {e}"))?;
                changed |= n > 0;
                continue;
            }
            if r.deleted {
                let n = tx
                    .execute("DELETE FROM remote_transcriptions WHERE sync_id = ?1", params![r.id])
                    .map_err(|e| format!("rtx delete: {e}"))?;
                changed |= n > 0;
                continue;
            }
            tx.execute(
                "INSERT INTO remote_transcriptions
                     (sync_id, device_id, created_at, word_count, duration_ms, target_app, text)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(sync_id) DO UPDATE SET
                     device_id = excluded.device_id, created_at = excluded.created_at,
                     word_count = excluded.word_count, duration_ms = excluded.duration_ms,
                     target_app = excluded.target_app, text = excluded.text",
                params![r.id, r.device_id, r.created_at, r.word_count, r.duration_ms, r.target_app, r.text],
            )
            .map_err(|e| format!("rtx upsert: {e}"))?;
            changed = true;
        }
        tx.commit().map_err(|e| format!("rtx commit: {e}"))?;
        Ok(changed)
    }

    /// The account's device list. Returns true when it is different from before.
    pub fn replace_devices(&self, rows: &[RDevice]) -> Result<bool, String> {
        let mut new = rows.to_vec();
        new.sort_by(|a, b| a.id.cmp(&b.id));
        let mut conn = self.conn.lock();
        let tx = conn.transaction().map_err(|e| format!("devices tx: {e}"))?;
        let old = tx
            .prepare("SELECT id, name, platform FROM devices ORDER BY id")
            .and_then(|mut s| {
                s.query_map([], |r| Ok(RDevice { id: r.get(0)?, name: r.get(1)?, platform: r.get(2)? }))?
                    .collect::<Result<Vec<_>, _>>()
            })
            .map_err(|e| format!("devices read: {e}"))?;
        if old == new {
            return Ok(false);
        }
        tx.execute("DELETE FROM devices", []).map_err(|e| format!("devices clear: {e}"))?;
        for d in &new {
            tx.execute(
                "INSERT INTO devices (id, name, platform) VALUES (?1, ?2, ?3)",
                params![d.id, d.name, d.platform],
            )
            .map_err(|e| format!("devices insert: {e}"))?;
        }
        tx.commit().map_err(|e| format!("devices commit: {e}"))?;
        Ok(true)
    }

    /// "Sync past dictations" turned off: forget other devices' text here.
    pub fn clear_remote_transcription_text(&self) -> Result<(), String> {
        let conn = self.conn.lock();
        conn.execute("UPDATE remote_transcriptions SET text = NULL", [])
            .map_err(|e| format!("clear remote text: {e}"))?;
        Ok(())
    }

    // ---------- per-device counters ----------

    /// This device's counters that differ from what was last sent.
    pub fn counters_to_push(&self) -> Result<Vec<(String, String, i64)>, String> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "SELECT c.kind, c.key, c.value FROM (
                     SELECT 'streak_day' AS kind, CAST(day AS TEXT) AS key, transcription_count AS value FROM streak_days
                     UNION ALL
                     SELECT 'filler', word, count FROM filler_counts
                 ) c
                 LEFT JOIN sync_pushed_counters p ON p.kind = c.kind AND p.key = c.key
                 WHERE p.value IS NULL OR p.value <> c.value",
            )
            .map_err(|e| format!("counters: {e}"))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(|e| format!("counters: {e}"))?;
        rows.collect::<Result<_, _>>().map_err(|e| format!("counters: {e}"))
    }

    pub fn mark_counters_pushed(&self, rows: &[(String, String, i64)]) -> Result<(), String> {
        let conn = self.conn.lock();
        for (kind, key, value) in rows {
            conn.execute(
                "INSERT INTO sync_pushed_counters (kind, key, value) VALUES (?1, ?2, ?3)
                 ON CONFLICT(kind, key) DO UPDATE SET value = excluded.value",
                params![kind, key, value],
            )
            .map_err(|e| format!("mark counters: {e}"))?;
        }
        Ok(())
    }

    pub fn apply_remote_counters(&self, rows: &[RCounter], own_device: &str) -> Result<bool, String> {
        let mut changed = false;
        let conn = self.conn.lock();
        for r in rows.iter().filter(|r| r.device_id != own_device) {
            conn.execute(
                "INSERT INTO remote_counters (device_id, kind, key, value) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(device_id, kind, key) DO UPDATE SET value = excluded.value",
                params![r.device_id, r.kind, r.key, r.value],
            )
            .map_err(|e| format!("remote counter: {e}"))?;
            changed = true;
        }
        Ok(changed)
    }

    // ---------- filler events ----------

    /// Events after `since`, summed per (word, ms) so each key is sent once.
    pub fn filler_events_since(&self, since: i64, device_id: &str) -> Result<Vec<RFillerEvent>, String> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare(
                "SELECT word, removed_at, SUM(count) FROM filler_events
                 WHERE removed_at > ?1 GROUP BY word, removed_at ORDER BY removed_at",
            )
            .map_err(|e| format!("filler events: {e}"))?;
        let rows = stmt
            .query_map(params![since], |r| {
                Ok(RFillerEvent {
                    device_id: device_id.to_string(),
                    word: r.get(0)?,
                    removed_at: r.get(1)?,
                    count: r.get(2)?,
                })
            })
            .map_err(|e| format!("filler events: {e}"))?;
        rows.collect::<Result<_, _>>().map_err(|e| format!("filler events: {e}"))
    }

    pub fn apply_remote_filler_events(&self, rows: &[RFillerEvent], own_device: &str) -> Result<bool, String> {
        let mut changed = false;
        let conn = self.conn.lock();
        for r in rows.iter().filter(|r| r.device_id != own_device) {
            conn.execute(
                "INSERT OR REPLACE INTO remote_filler_events (device_id, word, removed_at, count)
                 VALUES (?1, ?2, ?3, ?4)",
                params![r.device_id, r.word, r.removed_at, r.count],
            )
            .map_err(|e| format!("remote filler event: {e}"))?;
            changed = true;
        }
        Ok(changed)
    }

    // ---------- milestones ----------

    pub fn milestones_since(&self, since: i64) -> Result<Vec<RMilestone>, String> {
        let conn = self.conn.lock();
        let mut stmt = conn
            .prepare("SELECT key, reached_at FROM milestones_reached WHERE reached_at > ?1")
            .map_err(|e| format!("milestones: {e}"))?;
        let rows = stmt
            .query_map(params![since], |r| Ok(RMilestone { key: r.get(0)?, reached_at: r.get(1)? }))
            .map_err(|e| format!("milestones: {e}"))?;
        rows.collect::<Result<_, _>>().map_err(|e| format!("milestones: {e}"))
    }

    /// Earliest crossing wins. A milestone reached on another device is
    /// recorded here too, so this device never announces it again.
    pub fn apply_remote_milestones(&self, rows: &[RMilestone]) -> Result<(), String> {
        let conn = self.conn.lock();
        for r in rows {
            conn.execute(
                "INSERT INTO milestones_reached (key, reached_at) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET reached_at = min(reached_at, excluded.reached_at)",
                params![r.key, r.reached_at],
            )
            .map_err(|e| format!("remote milestone: {e}"))?;
        }
        Ok(())
    }
}

/// Last write wins: apply the remote copy when there is no local one or the
/// remote one is strictly newer. Ties keep the local copy (it is the same edit).
pub fn lww_applies(local_updated_at: Option<i64>, remote_updated_at: i64) -> bool {
    match local_updated_at {
        None => true,
        Some(l) => remote_updated_at > l,
    }
}

/// Two devices made the same dictionary entry before syncing: both keep the
/// copy whose id sorts first, so they agree without talking to each other.
pub fn dup_winner<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a <= b {
        a
    } else {
        b
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::DeviceUsage;
    use parking_lot::Mutex;
    use rusqlite::Connection;

    fn mem_db() -> Db {
        let mut conn = Connection::open_in_memory().unwrap();
        Db::apply_migrations(&mut conn).unwrap();
        Db { conn: Mutex::new(conn) }
    }

    fn entry(id: &str, trigger: &str, updated_at: i64) -> RDictEntry {
        RDictEntry {
            id: id.into(),
            kind: "word".into(),
            trigger: trigger.into(),
            expansion: None,
            description: None,
            is_regex: false,
            enabled: true,
            created_at: 1,
            updated_at,
            deleted: false,
        }
    }

    fn sync_id_of(db: &Db, trigger: &str) -> Option<String> {
        let conn = db.conn.lock();
        conn.query_row(
            "SELECT sync_id FROM dictionary_entries WHERE trigger = ?1",
            params![trigger],
            |r| r.get(0),
        )
        .optional()
        .unwrap()
    }

    #[test]
    fn lww_rules() {
        assert!(lww_applies(None, 5));
        assert!(lww_applies(Some(4), 5));
        assert!(!lww_applies(Some(5), 5));
        assert!(!lww_applies(Some(6), 5));
        assert_eq!(dup_winner("b1", "a9"), "a9");
        assert_eq!(dup_winner("a9", "b1"), "a9");
    }

    #[test]
    fn local_entries_get_sync_ids_and_show_as_changed() {
        let db = mem_db();
        db.create_dictionary_entry("word", "Kubernetes", None, None, false).unwrap();
        let changed = db.dict_changed_since(0).unwrap();
        assert_eq!(changed.len(), 1);
        assert_eq!(changed[0].id.len(), 32);
        assert!(db.dict_changed_since(changed[0].updated_at).unwrap().is_empty());
    }

    #[test]
    fn newer_remote_edit_wins_older_is_ignored() {
        let db = mem_db();
        db.apply_remote_dict(&[entry("aaa", "Murmr", 100)]).unwrap();
        let mut older = entry("aaa", "Murmur", 50);
        older.enabled = false;
        assert!(!db.apply_remote_dict(&[older]).unwrap().changed);
        assert_eq!(sync_id_of(&db, "Murmr").as_deref(), Some("aaa"));

        let newer = entry("aaa", "Murmr app", 200);
        assert!(db.apply_remote_dict(&[newer]).unwrap().changed);
        assert!(sync_id_of(&db, "Murmr").is_none());
        assert_eq!(sync_id_of(&db, "Murmr app").as_deref(), Some("aaa"));
    }

    #[test]
    fn remote_delete_removes_and_local_delete_is_queued() {
        let db = mem_db();
        db.apply_remote_dict(&[entry("aaa", "Draper", 100)]).unwrap();
        let mut del = entry("aaa", "Draper", 150);
        del.deleted = true;
        assert!(db.apply_remote_dict(&[del]).unwrap().changed);
        assert!(sync_id_of(&db, "Draper").is_none());

        db.apply_remote_dict(&[entry("bbb", "Tauri", 100)]).unwrap();
        let id: i64 = db.conn.lock().query_row(
            "SELECT id FROM dictionary_entries WHERE sync_id = 'bbb'", [], |r| r.get(0)).unwrap();
        db.delete_dictionary_entry(id).unwrap();
        let t = db.tombstones("dictionary").unwrap();
        assert_eq!(t.len(), 1);
        assert_eq!(t[0].0, "bbb");
        // An older remote copy must not bring it back...
        assert!(!db.apply_remote_dict(&[entry("bbb", "Tauri", 100)]).unwrap().changed);
        // ...a newer edit made elsewhere after the delete does.
        let deleted_at = t[0].1;
        assert!(db.apply_remote_dict(&[entry("bbb", "Tauri", deleted_at + 1)]).unwrap().changed);
        assert!(db.tombstones("dictionary").unwrap().is_empty());
    }

    #[test]
    fn same_word_on_two_devices_keeps_smaller_id_on_both() {
        // Device A has "zzz", device B has "aaa", same word.
        let a = mem_db();
        a.apply_remote_dict(&[entry("zzz", "Milestone", 10)]).unwrap();
        a.clear_tombstones("dictionary", &["zzz".into()]).unwrap();
        let b = mem_db();
        b.apply_remote_dict(&[entry("aaa", "milestone ", 20)]).unwrap();

        // A receives B's copy: B's id is smaller, A swaps to it and deletes its own online.
        let ra = a.apply_remote_dict(&[entry("aaa", "milestone ", 20)]).unwrap();
        assert!(ra.reject_ids.is_empty());
        assert_eq!(sync_id_of(&a, "milestone ").as_deref(), Some("aaa"));
        assert_eq!(a.tombstones("dictionary").unwrap()[0].0, "zzz");

        // B receives A's copy: it loses, B asks for it to be deleted online.
        let rb = b.apply_remote_dict(&[entry("zzz", "Milestone", 10)]).unwrap();
        assert_eq!(rb.reject_ids, vec!["zzz".to_string()]);
        let n: i64 = b.conn.lock().query_row("SELECT COUNT(*) FROM dictionary_entries", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn suggestions_last_write_wins_by_key() {
        let db = mem_db();
        let s = RSuggestion {
            key: "word|kubernetes|".into(),
            kind: "word".into(),
            trigger: "Kubernetes".into(),
            expansion: None,
            count: 3,
            status: "pending".into(),
            example: None,
            first_seen_at: 1,
            last_seen_at: 2,
            updated_at: 100,
        };
        assert!(db.apply_remote_suggestions(&[s.clone()]).unwrap());
        let mut old = s.clone();
        old.status = "dismissed".into();
        old.updated_at = 90;
        assert!(!db.apply_remote_suggestions(&[old]).unwrap());
        let mut new = s.clone();
        new.status = "dismissed".into();
        new.updated_at = 110;
        assert!(db.apply_remote_suggestions(&[new]).unwrap());
        assert!(db.list_pending_suggestions().unwrap().is_empty());
        // A local change is stamped newer than what came in.
        let id: i64 = db.conn.lock().query_row("SELECT id FROM dictionary_suggestions", [], |r| r.get(0)).unwrap();
        db.dismiss_suggestion(id).unwrap();
        assert_eq!(db.suggestions_changed_since(110).unwrap().len(), 1);
    }

    #[test]
    fn counters_add_up_across_devices_and_never_overwrite() {
        let db = mem_db();
        let now = unix_ms_now();
        db.bump_streak_day(now).unwrap();
        db.bump_streak_day(now).unwrap();
        db.bump_fillers(&[("um".into(), 4)]).unwrap();
        let day = crate::db::local_day_with_4am_offset(now).to_string();

        let other = vec![
            RCounter { device_id: "mac".into(), kind: "streak_day".into(), key: day.clone(), value: 5, updated_at: 1 },
            RCounter { device_id: "mac".into(), kind: "filler".into(), key: "um".into(), value: 6, updated_at: 1 },
            // Our own rows coming back from the server are ignored.
            RCounter { device_id: "pc".into(), kind: "filler".into(), key: "um".into(), value: 999, updated_at: 1 },
        ];
        db.apply_remote_counters(&other, "pc").unwrap();

        let heat = db.heatmap_days(1).unwrap();
        assert_eq!(heat[0].count, 7);
        assert_eq!(db.total_fillers_removed().unwrap(), 10);
        assert_eq!(db.usage_totals().unwrap().current_streak, 1);

        // The Mac's numbers change: replaced, not added twice.
        let again = vec![RCounter { device_id: "mac".into(), kind: "filler".into(), key: "um".into(), value: 7, updated_at: 2 }];
        db.apply_remote_counters(&again, "pc").unwrap();
        assert_eq!(db.total_fillers_removed().unwrap(), 11);

        // Only changed local counters are sent.
        let push = db.counters_to_push().unwrap();
        assert_eq!(push.len(), 2);
        db.mark_counters_pushed(&push).unwrap();
        assert!(db.counters_to_push().unwrap().is_empty());
        db.bump_fillers(&[("um".into(), 1)]).unwrap();
        assert_eq!(db.counters_to_push().unwrap(), vec![("filler".into(), "um".into(), 5)]);
    }

    #[test]
    fn other_devices_dictations_count_in_insights_but_text_only_when_shared() {
        let db = mem_db();
        db.insert_transcription("hello there friend", 3, 1500, Some("Slack")).unwrap();
        let mac = RTranscription {
            id: "m1".into(),
            device_id: "mac".into(),
            created_at: unix_ms_now(),
            word_count: 10,
            duration_ms: 4000,
            target_app: Some("Notes".into()),
            text: None,
            updated_at: 1,
            deleted: false,
        };
        db.apply_remote_transcriptions(&[mac.clone()], "pc").unwrap();
        let totals = db.usage_totals().unwrap();
        assert_eq!(totals.total_transcriptions, 2);
        assert_eq!(totals.total_words, 13);
        // Without text it stays out of the Home list.
        assert_eq!(db.recent_transcriptions(10).unwrap().len(), 1);

        let mut shared = mac.clone();
        shared.text = Some("from the mac".into());
        db.apply_remote_transcriptions(&[shared], "pc").unwrap();
        let recent = db.recent_transcriptions(10).unwrap();
        assert_eq!(recent.len(), 2);
        let remote = recent.iter().find(|t| t.id < 0).unwrap();
        assert!(db.update_transcription_text(remote.id, "x").is_err());

        // Deleting it here queues a deletion for everyone.
        db.delete_transcription(remote.id).unwrap();
        assert_eq!(db.tombstones("transcription").unwrap()[0].0, "m1");
        assert_eq!(db.usage_totals().unwrap().total_transcriptions, 1);

        // Text is only sent when sharing is on.
        let dev = db.device_id().unwrap();
        let out = db.transcriptions_changed_since(0, &dev, false).unwrap();
        assert_eq!(out.len(), 1);
        assert!(out[0].text.is_none());
        assert_eq!(db.transcriptions_changed_since(0, &dev, true).unwrap()[0].text.as_deref(), Some("hello there friend"));
    }

    fn device(id: &str, name: &str, platform: &str) -> RDevice {
        RDevice { id: id.into(), name: name.into(), platform: platform.into() }
    }

    fn dictation(id: &str, device: &str, at: i64, words: i64, ms: i64) -> RTranscription {
        RTranscription {
            id: id.into(),
            device_id: device.into(),
            created_at: at,
            word_count: words,
            duration_ms: ms,
            target_app: None,
            text: None,
            updated_at: at,
            deleted: false,
        }
    }

    /// The parts must add up to the page's totals, whatever happened before.
    fn check_sum(db: &Db, me: &RDevice) -> Vec<DeviceUsage> {
        let devices = db.usage_by_device(me).unwrap();
        let t = db.usage_totals().unwrap();
        assert_eq!(devices.iter().map(|d| d.dictations).sum::<i64>(), t.total_transcriptions);
        assert_eq!(devices.iter().map(|d| d.words).sum::<i64>(), t.total_words);
        assert_eq!(devices.iter().map(|d| d.duration_ms).sum::<i64>(), t.total_speech_ms);
        devices
    }

    #[test]
    fn devices_add_up_to_the_total_and_nothing_counts_twice() {
        let db = mem_db();
        let me = device(&db.device_id().unwrap(), "DESKTOP-1", "windows");
        db.insert_transcription("one two three", 3, 1000, None).unwrap();
        let mine = db.transcriptions_changed_since(0, &me.id, false).unwrap();

        // Everything on the account comes back, our own row included, twice.
        let mut all = mine.clone();
        all.push(dictation("m1", "mac", 50, 20, 5000));
        all.push(dictation("m2", "mac", 90, 5, 2000));
        all.push(dictation("p1", "phone", 70, 9, 3000));
        db.apply_remote_transcriptions(&all, &me.id).unwrap();
        db.apply_remote_transcriptions(&all, &me.id).unwrap();
        assert!(db.replace_devices(&[device("mac", "Mac", "macos"), me.clone()]).unwrap());
        assert!(!db.replace_devices(&[me.clone(), device("mac", "Mac", "macos")]).unwrap());

        let d = check_sum(&db, &me);
        let got: Vec<_> = d.iter().map(|d| (d.id.as_str(), d.dictations, d.words, d.duration_ms, d.is_this)).collect();
        assert_eq!(got, vec![("mac", 2, 25, 7000, false), ("phone", 1, 9, 3000, false), (me.id.as_str(), 1, 3, 1000, true)]);
        assert_eq!(d[0].last_used_ms, 90);
        // No name on the account yet: still counted.
        assert_eq!(d[1].name, None);
        assert_eq!(d[2].name.as_deref(), Some("DESKTOP-1"));

        db.sync_reset().unwrap();
        assert_eq!(check_sum(&db, &me).len(), 1);
    }

    #[test]
    fn dictations_past_the_keep_limit_still_count_when_signed_in() {
        let db = mem_db();
        let me = device(&db.device_id().unwrap(), "PC", "windows");
        db.insert_transcription("old words here", 3, 1000, None).unwrap();
        db.insert_transcription("new", 1, 500, None).unwrap();
        db.conn.lock().execute("UPDATE transcriptions SET created_at = 1000 WHERE word_count = 3", []).unwrap();
        let online = db.transcriptions_changed_since(0, &me.id, true).unwrap();

        db.sync_set("profile", "{}").unwrap();
        assert_eq!(db.purge_older_than(30).unwrap(), 1);
        let d = check_sum(&db, &me);
        assert_eq!((d.len(), d[0].dictations, d[0].words), (1, 2, 4));
        assert_eq!(db.recent_transcriptions(10).unwrap().len(), 1);

        // Signed out it is gone; signing in again brings the numbers back, not the text.
        db.sync_reset().unwrap();
        assert_eq!(check_sum(&db, &me)[0].words, 1);
        db.apply_remote_transcriptions(&online, &me.id).unwrap();
        assert_eq!(check_sum(&db, &me)[0].words, 4);
        assert_eq!(db.recent_transcriptions(10).unwrap().len(), 1);

        // "Clear all" really clears all, also when the account's copy arrives before ours is deleted there.
        db.clear_all_transcriptions().unwrap();
        assert_eq!(db.tombstones("transcription").unwrap().len(), 2);
        db.apply_remote_transcriptions(&online, &me.id).unwrap();
        assert!(check_sum(&db, &me).is_empty());
    }

    /// Read-only look at a copy of a real database, to compare with the account:
    /// MURMR_DB_COPY=<folder with murmr.db> cargo test --lib real_copy -- --ignored --nocapture
    #[test]
    #[ignore]
    fn real_copy_by_device() {
        let db = Db::open(std::path::Path::new(&std::env::var("MURMR_DB_COPY").unwrap())).unwrap();
        let me = device(&db.device_id().unwrap(), "this", "windows");
        for d in check_sum(&db, &me) {
            println!("{} dictations={} words={} ms={} last={}", &d.id[..6], d.dictations, d.words, d.duration_ms, d.last_used_ms);
        }
    }

    #[test]
    fn own_dictation_deleted_elsewhere_is_removed_here() {
        let db = mem_db();
        db.insert_transcription("delete me", 2, 900, None).unwrap();
        let dev = db.device_id().unwrap();
        let mine = db.transcriptions_changed_since(0, &dev, true).unwrap().remove(0);
        let mut gone = mine.clone();
        gone.deleted = true;
        assert!(db.apply_remote_transcriptions(&[gone], &dev).unwrap());
        assert_eq!(db.transcription_count().unwrap(), 0);
    }

    #[test]
    fn editing_a_dictation_marks_it_changed() {
        let db = mem_db();
        let id = db.insert_transcription("helo", 1, 500, None).unwrap();
        let dev = db.device_id().unwrap();
        let first = db.transcriptions_changed_since(0, &dev, true).unwrap()[0].updated_at;
        db.update_transcription_text(id, "hello").unwrap();
        let after = db.transcriptions_changed_since(first, &dev, true).unwrap();
        assert_eq!(after.len(), 1);
        assert_eq!(after[0].text.as_deref(), Some("hello"));
    }

    #[test]
    fn earliest_milestone_wins() {
        let db = mem_db();
        db.record_milestone_reached("streak_7").unwrap();
        db.apply_remote_milestones(&[RMilestone { key: "streak_7".into(), reached_at: 5 }]).unwrap();
        assert_eq!(db.milestone_reached_at("streak_7").unwrap(), Some(5));
        db.apply_remote_milestones(&[RMilestone { key: "streak_7".into(), reached_at: 9 }]).unwrap();
        assert_eq!(db.milestone_reached_at("streak_7").unwrap(), Some(5));
        assert!(db.is_milestone_reached("streak_7").unwrap());
    }

    #[test]
    fn sign_out_forgets_other_devices_but_keeps_ours() {
        let db = mem_db();
        db.insert_transcription("mine", 1, 100, None).unwrap();
        let dev = db.device_id().unwrap();
        db.apply_remote_counters(
            &[RCounter { device_id: "mac".into(), kind: "filler".into(), key: "uh".into(), value: 3, updated_at: 1 }],
            &dev,
        )
        .unwrap();
        db.sync_set("cursor.x", "y").unwrap();
        db.sync_reset().unwrap();
        assert_eq!(db.total_fillers_removed().unwrap(), 0);
        assert_eq!(db.transcription_count().unwrap(), 1);
        assert_eq!(db.device_id().unwrap(), dev);
        assert!(db.sync_get("cursor.x").is_none());
    }
}
