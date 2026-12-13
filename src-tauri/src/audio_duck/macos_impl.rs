//! macOS audio ducking via the default output device's volume.
//!
//! Why device volume and not per-app volume?
//!   macOS has no public per-app volume API (no equivalent of Windows'
//!   `ISimpleAudioVolume`). The one control every app's audio goes through is
//!   the output device's volume, the same one the volume keys move. So we
//!   lower that while recording and put it back afterwards. It also dims
//!   Murmr's own chimes, which is fine: `unduck()` runs before the stop chime.
//!
//! Which control?
//!   Devices expose volume in different ways, so we try, in order:
//!   1. the "virtual main volume" (`vmvc`), which the volume keys and the
//!      menu-bar slider use and which also works on devices that only have
//!      per-channel volume (most USB audio interfaces);
//!   2. the main-element volume scalar (`volm`, element 0);
//!   3. each of the preferred stereo channels' volume scalars.
//!   A device with none of these settable has no software volume at all
//!   (macOS greys out its slider and the volume keys do nothing), like many
//!   USB audio interfaces. For those we lower the sound itself with a
//!   process tap (macOS 14.2+, needs the System Audio Recording permission):
//!   see `native/duck_tap.m`.
//!
//! State:
//!   On `duck()` we save the device id plus, per control, the original value
//!   and the ducked value the device actually took (volume often snaps to
//!   hardware steps). `unduck()` restores each control to the original unless
//!   its live value drifted away from the ducked value, which means the user
//!   moved the volume by hand mid-dictation and we leave their choice alone.
//!   We restore the device we ducked even if the default output changed.
//!
//! Crash isolation:
//!   Both entry points are wrapped in `catch_unwind`, like the Windows code.

use std::ffi::c_void;
use std::panic::AssertUnwindSafe;

use core_foundation::base::TCFType;
use core_foundation::string::{CFString, CFStringRef};
use parking_lot::Mutex;

use crate::perf_log;

type AudioObjectID = u32;
type OSStatus = i32;

#[repr(C)]
#[derive(Debug, Clone, Copy)]
struct PropAddr {
    selector: u32,
    scope: u32,
    element: u32,
}

#[link(name = "CoreAudio", kind = "framework")]
extern "C" {
    fn AudioObjectHasProperty(id: AudioObjectID, addr: *const PropAddr) -> u8;
    fn AudioObjectIsPropertySettable(
        id: AudioObjectID,
        addr: *const PropAddr,
        out_settable: *mut u8,
    ) -> OSStatus;
    fn AudioObjectGetPropertyData(
        id: AudioObjectID,
        addr: *const PropAddr,
        qualifier_size: u32,
        qualifier: *const c_void,
        io_size: *mut u32,
        out_data: *mut c_void,
    ) -> OSStatus;
    fn AudioObjectSetPropertyData(
        id: AudioObjectID,
        addr: *const PropAddr,
        qualifier_size: u32,
        qualifier: *const c_void,
        data_size: u32,
        data: *const c_void,
    ) -> OSStatus;
}

// native/duck_tap.m
extern "C" {
    fn murmr_duck_tap_start(gain: f32) -> bool;
    fn murmr_duck_tap_stop();
}

/// Called by native/duck_tap.m to write to perf.log.
#[no_mangle]
extern "C" fn murmr_duck_tap_log(line: *const std::ffi::c_char) {
    if line.is_null() {
        return;
    }
    let line = unsafe { std::ffi::CStr::from_ptr(line) }.to_string_lossy();
    let _ = std::panic::catch_unwind(AssertUnwindSafe(|| {
        perf_log::append(&format!("[duck] mac tap: {line}"));
    }));
}

const fn fourcc(s: &[u8; 4]) -> u32 {
    ((s[0] as u32) << 24) | ((s[1] as u32) << 16) | ((s[2] as u32) << 8) | (s[3] as u32)
}

const SYSTEM_OBJECT: AudioObjectID = 1;
const SCOPE_GLOBAL: u32 = fourcc(b"glob");
const SCOPE_OUTPUT: u32 = fourcc(b"outp");
const ELEMENT_MAIN: u32 = 0;
const DEFAULT_OUTPUT_DEVICE: u32 = fourcc(b"dOut");
const OBJECT_NAME: u32 = fourcc(b"lnam");
const VIRTUAL_MAIN_VOLUME: u32 = fourcc(b"vmvc");
const VOLUME_SCALAR: u32 = fourcc(b"volm");
const PREFERRED_STEREO_CHANNELS: u32 = fourcc(b"dch2");

/// How far a control may drift from the ducked value before we treat it as
/// a deliberate manual change and skip the restore. Same as Windows.
const MANUAL_CHANGE_TOLERANCE: f32 = 0.05;

#[derive(Debug, Clone, Copy)]
struct SavedCtl {
    addr: PropAddr,
    original: f32,
    ducked: f32,
}

struct Saved {
    device: AudioObjectID,
    controls: Vec<SavedCtl>,
}

static SAVED: Mutex<Option<Saved>> = Mutex::new(None);

fn addr(selector: u32, scope: u32, element: u32) -> PropAddr {
    PropAddr { selector, scope, element }
}

fn default_output_device() -> Option<AudioObjectID> {
    let a = addr(DEFAULT_OUTPUT_DEVICE, SCOPE_GLOBAL, ELEMENT_MAIN);
    let mut dev: AudioObjectID = 0;
    let mut size = std::mem::size_of::<AudioObjectID>() as u32;
    let st = unsafe {
        AudioObjectGetPropertyData(
            SYSTEM_OBJECT,
            &a,
            0,
            std::ptr::null(),
            &mut size,
            &mut dev as *mut _ as *mut c_void,
        )
    };
    (st == 0 && dev != 0).then_some(dev)
}

fn device_name(dev: AudioObjectID) -> String {
    let a = addr(OBJECT_NAME, SCOPE_GLOBAL, ELEMENT_MAIN);
    let mut cf: CFStringRef = std::ptr::null();
    let mut size = std::mem::size_of::<CFStringRef>() as u32;
    let st = unsafe {
        AudioObjectGetPropertyData(
            dev,
            &a,
            0,
            std::ptr::null(),
            &mut size,
            &mut cf as *mut _ as *mut c_void,
        )
    };
    if st != 0 || cf.is_null() {
        return format!("device {dev}");
    }
    // The HAL hands back a +1 reference; wrap_under_create_rule releases it.
    unsafe { CFString::wrap_under_create_rule(cf) }.to_string()
}

fn has_settable(dev: AudioObjectID, a: PropAddr) -> bool {
    if unsafe { AudioObjectHasProperty(dev, &a) } == 0 {
        return false;
    }
    let mut settable: u8 = 0;
    let st = unsafe { AudioObjectIsPropertySettable(dev, &a, &mut settable) };
    st == 0 && settable != 0
}

fn get_f32(dev: AudioObjectID, a: PropAddr) -> Option<f32> {
    let mut v: f32 = 0.0;
    let mut size = std::mem::size_of::<f32>() as u32;
    let st = unsafe {
        AudioObjectGetPropertyData(
            dev,
            &a,
            0,
            std::ptr::null(),
            &mut size,
            &mut v as *mut _ as *mut c_void,
        )
    };
    (st == 0 && v.is_finite()).then_some(v)
}

fn set_f32(dev: AudioObjectID, a: PropAddr, v: f32) -> Result<(), OSStatus> {
    let v = v.clamp(0.0, 1.0);
    let st = unsafe {
        AudioObjectSetPropertyData(
            dev,
            &a,
            0,
            std::ptr::null(),
            std::mem::size_of::<f32>() as u32,
            &v as *const _ as *const c_void,
        )
    };
    if st == 0 {
        Ok(())
    } else {
        Err(st)
    }
}

/// The volume controls to move, plus a short label for the log.
fn volume_controls(dev: AudioObjectID) -> (Vec<PropAddr>, &'static str) {
    let virt = addr(VIRTUAL_MAIN_VOLUME, SCOPE_OUTPUT, ELEMENT_MAIN);
    if has_settable(dev, virt) {
        return (vec![virt], "virtual-main");
    }
    let main = addr(VOLUME_SCALAR, SCOPE_OUTPUT, ELEMENT_MAIN);
    if has_settable(dev, main) {
        return (vec![main], "main-scalar");
    }
    let mut chans: [u32; 2] = [1, 2];
    let a = addr(PREFERRED_STEREO_CHANNELS, SCOPE_OUTPUT, ELEMENT_MAIN);
    let mut size = std::mem::size_of::<[u32; 2]>() as u32;
    let st = unsafe {
        AudioObjectGetPropertyData(
            dev,
            &a,
            0,
            std::ptr::null(),
            &mut size,
            chans.as_mut_ptr() as *mut c_void,
        )
    };
    if st != 0 {
        chans = [1, 2];
    }
    let mut out: Vec<PropAddr> = chans
        .iter()
        .map(|&ch| addr(VOLUME_SCALAR, SCOPE_OUTPUT, ch))
        .filter(|&c| has_settable(dev, c))
        .collect();
    out.dedup_by_key(|c| c.element);
    (out, "per-channel")
}

pub fn duck(amount: f32) {
    if std::panic::catch_unwind(AssertUnwindSafe(|| duck_inner(amount))).is_err() {
        perf_log::append("[duck] mac: panic caught in duck(); volume left as-is");
    }
}

pub fn unduck() {
    if std::panic::catch_unwind(AssertUnwindSafe(unduck_inner)).is_err() {
        perf_log::append("[duck] mac: panic caught in unduck()");
    }
}

fn duck_inner(amount: f32) {
    let mut saved = SAVED.lock();
    if saved.is_some() {
        perf_log::append("[duck] mac: already ducked, skipping");
        return;
    }
    let Some(dev) = default_output_device() else {
        perf_log::append("[duck] mac: no default output device");
        return;
    };
    let name = device_name(dev);
    let (ctls, kind) = volume_controls(dev);
    if ctls.is_empty() {
        let ok = unsafe { murmr_duck_tap_start(1.0 - amount) };
        perf_log::append(&format!(
            "[duck] mac: output \"{name}\" has no software volume control; {}",
            if ok { "using a tap" } else { "not ducking (needs macOS 14.2)" }
        ));
        return;
    }
    let mut done = Vec::with_capacity(ctls.len());
    for a in ctls {
        let Some(original) = get_f32(dev, a) else {
            perf_log::append(&format!("[duck] mac: could not read volume element={}", a.element));
            continue;
        };
        let target = (original * (1.0 - amount)).clamp(0.0, 1.0);
        match set_f32(dev, a, target) {
            Ok(()) => {
                let ducked = get_f32(dev, a).unwrap_or(target);
                done.push(SavedCtl { addr: a, original, ducked });
            }
            Err(st) => perf_log::append(&format!(
                "[duck] mac: set volume failed element={} status={st}",
                a.element
            )),
        }
    }
    if done.is_empty() {
        perf_log::append(&format!("[duck] mac: could not duck \"{name}\" ({kind})"));
        return;
    }
    let summary: Vec<String> = done
        .iter()
        .map(|c| format!("{:.2}->{:.2}", c.original, c.ducked))
        .collect();
    perf_log::append(&format!(
        "[duck] mac: ducked \"{name}\" via {kind} [{}]",
        summary.join(", ")
    ));
    *saved = Some(Saved { device: dev, controls: done });
}

fn unduck_inner() {
    // No-op unless a tap is running.
    unsafe { murmr_duck_tap_stop() };
    let Some(saved) = SAVED.lock().take() else {
        return;
    };
    for c in saved.controls {
        if let Some(cur) = get_f32(saved.device, c.addr) {
            if (cur - c.ducked).abs() > MANUAL_CHANGE_TOLERANCE {
                perf_log::append(&format!(
                    "[duck] mac: volume moved by hand ({:.2} vs ducked {:.2}); leaving it",
                    cur, c.ducked
                ));
                continue;
            }
        }
        match set_f32(saved.device, c.addr, c.original) {
            Ok(()) => perf_log::append(&format!(
                "[duck] mac: restored element={} to {:.2}",
                c.addr.element, c.original
            )),
            Err(st) => perf_log::append(&format!(
                "[duck] mac: restore failed element={} status={st} (device unplugged?)",
                c.addr.element
            )),
        }
    }
}
