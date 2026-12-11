-- Schema v5 — accounts + sync.
--
-- * Every synced row gets a stable `sync_id` (32 hex chars) shared across devices.
-- * `updated_at` (unix ms) decides last-write-wins. Triggers stamp it on local
--   edits; the sync code writes it explicitly when applying a remote change, so
--   the triggers (WHEN NEW.updated_at = OLD.updated_at) stay quiet then.
-- * `remote_*` tables hold OTHER devices' numbers. Insights read the `all_*`
--   views, which add this device's rows and the other devices' rows together.
-- * Nothing here sends anything anywhere: these tables are only used while
--   the user is signed in.

-- ---- dictionary entries ----
ALTER TABLE dictionary_entries ADD COLUMN sync_id TEXT;
UPDATE dictionary_entries SET sync_id = lower(hex(randomblob(16))) WHERE sync_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_dictionary_sync_id ON dictionary_entries(sync_id);
CREATE TRIGGER IF NOT EXISTS dictionary_entries_sync_id AFTER INSERT ON dictionary_entries
WHEN NEW.sync_id IS NULL BEGIN
    UPDATE dictionary_entries SET sync_id = lower(hex(randomblob(16))) WHERE id = NEW.id;
END;

-- ---- dictionary suggestions ----
ALTER TABLE dictionary_suggestions ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
UPDATE dictionary_suggestions SET updated_at = last_seen_at;
CREATE TRIGGER IF NOT EXISTS dictionary_suggestions_touch_insert AFTER INSERT ON dictionary_suggestions
WHEN NEW.updated_at = 0 BEGIN
    UPDATE dictionary_suggestions
       SET updated_at = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
     WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS dictionary_suggestions_touch AFTER UPDATE ON dictionary_suggestions
WHEN NEW.updated_at = OLD.updated_at BEGIN
    UPDATE dictionary_suggestions
       SET updated_at = max(OLD.updated_at + 1, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))
     WHERE id = NEW.id;
END;

-- ---- transcriptions ----
-- Re-create the FTS update trigger so it only fires when the text changes:
-- stamping sync_id / updated_at must not touch the search index.
-- sync_id and updated_at for new or edited rows are set by the Rust code
-- (Db::insert_transcription / update_transcription_text), not by triggers,
-- because a trigger UPDATE inside the FTS insert would corrupt the index.
DROP TRIGGER IF EXISTS transcriptions_au;
CREATE TRIGGER transcriptions_au AFTER UPDATE OF text ON transcriptions BEGIN
    INSERT INTO transcriptions_fts(transcriptions_fts, rowid, text)
        VALUES ('delete', old.id, old.text);
    INSERT INTO transcriptions_fts(rowid, text) VALUES (new.id, new.text);
END;
ALTER TABLE transcriptions ADD COLUMN sync_id TEXT;
ALTER TABLE transcriptions ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
UPDATE transcriptions SET sync_id = lower(hex(randomblob(16))), updated_at = created_at;
CREATE UNIQUE INDEX IF NOT EXISTS idx_transcriptions_sync_id ON transcriptions(sync_id);
CREATE INDEX IF NOT EXISTS idx_transcriptions_updated ON transcriptions(updated_at);

-- ---- deletions waiting to be sent ----
-- kind: 'dictionary' | 'transcription'
CREATE TABLE IF NOT EXISTS sync_tombstones (
    kind       TEXT    NOT NULL,
    sync_id    TEXT    NOT NULL,
    deleted_at INTEGER NOT NULL,
    PRIMARY KEY (kind, sync_id)
);

-- ---- other devices' data ----
CREATE TABLE IF NOT EXISTS remote_transcriptions (
    sync_id     TEXT    PRIMARY KEY,
    device_id   TEXT    NOT NULL,
    created_at  INTEGER NOT NULL,
    word_count  INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    target_app  TEXT,
    text        TEXT                -- only when "Sync past dictations" is on
);
CREATE INDEX IF NOT EXISTS idx_remote_transcriptions_created ON remote_transcriptions(created_at DESC);

-- kind: 'streak_day' (key = yyyymmdd) | 'filler' (key = word). value = that device's total.
CREATE TABLE IF NOT EXISTS remote_counters (
    device_id TEXT    NOT NULL,
    kind      TEXT    NOT NULL,
    key       TEXT    NOT NULL,
    value     INTEGER NOT NULL,
    PRIMARY KEY (device_id, kind, key)
);

CREATE TABLE IF NOT EXISTS remote_filler_events (
    device_id  TEXT    NOT NULL,
    word       TEXT    NOT NULL,
    removed_at INTEGER NOT NULL,
    count      INTEGER NOT NULL,
    PRIMARY KEY (device_id, word, removed_at)
);

-- What this device last sent for each counter, so only changes go out.
CREATE TABLE IF NOT EXISTS sync_pushed_counters (
    kind  TEXT    NOT NULL,
    key   TEXT    NOT NULL,
    value INTEGER NOT NULL,
    PRIMARY KEY (kind, key)
);

-- Cursors, watermarks, device id, account profile.
CREATE TABLE IF NOT EXISTS sync_state (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- ---- combined views for Insights ----
CREATE VIEW IF NOT EXISTS all_transcriptions AS
    SELECT id, text, word_count, duration_ms, target_app, created_at FROM transcriptions
    UNION ALL
    SELECT -rowid AS id, COALESCE(text, '') AS text, word_count, duration_ms, target_app, created_at
      FROM remote_transcriptions;

CREATE VIEW IF NOT EXISTS all_streak_days AS
    SELECT day, SUM(transcription_count) AS transcription_count FROM (
        SELECT day, transcription_count FROM streak_days
        UNION ALL
        SELECT CAST(key AS INTEGER) AS day, value AS transcription_count
          FROM remote_counters WHERE kind = 'streak_day'
    ) GROUP BY day;

CREATE VIEW IF NOT EXISTS all_filler_counts AS
    SELECT word, SUM(count) AS count FROM (
        SELECT word, count FROM filler_counts
        UNION ALL
        SELECT key AS word, value AS count FROM remote_counters WHERE kind = 'filler'
    ) GROUP BY word;

CREATE VIEW IF NOT EXISTS all_filler_events AS
    SELECT word, removed_at, count FROM filler_events
    UNION ALL
    SELECT word, removed_at, count FROM remote_filler_events;
