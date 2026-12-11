//! Which settings follow the account, and how a remote copy is merged in.
//!
//! Only preferences that mean the same thing on every computer sync. Hotkeys,
//! microphone, model, GPU, AI key use, launch at login, HUD position and other
//! per-machine choices stay on the machine.

use serde_json::{Map, Value};

use crate::settings::Settings;

pub const SYNCED_KEYS: &[&str] = &[
    "appearance",
    "display_name",
    "auto_capitalize",
    "auto_period",
    "strip_fillers",
    "auto_numbered_lists",
    "auto_bulleted_lists",
    "auto_smart_lists",
    "smart_spacing",
    "literal_mode",
    "voice_command_period",
    "voice_command_comma",
    "voice_command_question",
    "voice_command_exclamation",
    "voice_command_new_line",
    "voice_command_new_paragraph",
    "voice_command_symbols",
    "filler_words",
    "fuzzy_dictionary",
    "milestone_notifications",
    "sound_start_click",
    "sound_complete_chime",
    "sound_error_beep",
    "sound_volume",
    "hud_show_waveform",
    "hud_show_timer",
    "sync_history",
];

/// The synced subset as a JSON object (stable key order).
pub fn subset(s: &Settings) -> Value {
    let full = serde_json::to_value(s).unwrap_or(Value::Null);
    let mut out = Map::new();
    for k in SYNCED_KEYS {
        if let Some(v) = full.get(*k) {
            out.insert((*k).to_string(), v.clone());
        }
    }
    Value::Object(out)
}

/// Local settings with the remote subset applied. Unknown or badly typed
/// remote values are ignored (an older or newer app may send them).
pub fn merge(local: &Settings, remote: &Value) -> Settings {
    let Some(remote) = remote.as_object() else {
        return local.clone();
    };
    let mut merged = local.clone();
    for k in SYNCED_KEYS {
        let Some(v) = remote.get(*k) else { continue };
        let mut candidate = serde_json::to_value(&merged).unwrap_or(Value::Null);
        if let Some(obj) = candidate.as_object_mut() {
            obj.insert((*k).to_string(), v.clone());
        }
        if let Ok(s) = serde_json::from_value::<Settings>(candidate) {
            merged = s;
        }
    }
    merged
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn subset_skips_per_machine_settings() {
        let mut s = Settings::default();
        s.dictation_hotkey = "F9".into();
        s.display_name = "Jon".into();
        let v = subset(&s);
        assert_eq!(v["display_name"], "Jon");
        assert!(v.get("dictation_hotkey").is_none());
        assert!(v.get("microphone_device").is_none());
        assert!(v.get("model_name").is_none());
        // Every listed key really exists on Settings.
        assert_eq!(v.as_object().unwrap().len(), SYNCED_KEYS.len());
    }

    #[test]
    fn merge_applies_shared_keys_and_keeps_local_ones() {
        let mut local = Settings::default();
        local.dictation_hotkey = "F9".into();
        local.strip_fillers = true;
        let remote = serde_json::json!({
            "strip_fillers": false,
            "dictation_hotkey": "F1",          // not synced: ignored
            "sound_volume": "loud",            // wrong type: ignored
            "filler_words": ["um", "like"],
            "some_future_key": 1
        });
        let m = merge(&local, &remote);
        assert!(!m.strip_fillers);
        assert_eq!(m.dictation_hotkey, "F9");
        assert_eq!(m.sound_volume, local.sound_volume);
        assert_eq!(m.filler_words, vec!["um".to_string(), "like".to_string()]);
    }
}
