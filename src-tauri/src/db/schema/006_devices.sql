-- Schema v6: names of the account's devices, for the per-device numbers in Insights.
-- A copy of `murmr.devices`; replaced on every sync, emptied on sign-out.
CREATE TABLE IF NOT EXISTS devices (
    id       TEXT PRIMARY KEY,
    name     TEXT NOT NULL,
    platform TEXT NOT NULL            -- windows | macos | ios
);
