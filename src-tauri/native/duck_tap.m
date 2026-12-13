// Ducking for macOS outputs that have no software volume control (many USB
// audio interfaces, e.g. the UA Volt: macOS greys out its volume slider).
//
// There is no volume to lower, so we lower the sound itself: a CoreAudio
// process tap (macOS 14.2+) captures what other apps play to the default
// output, stops that from reaching the hardware, and we play it back quieter
// through a private aggregate device. Murmr's own sounds are left out of the
// tap, so its chimes stay at full volume.
//
// Safety: the tap starts UNMUTED. We only take over once real (non-zero)
// sound has arrived, because macOS hands an app without the "System Audio
// Recording" permission a working tap that only ever contains silence. So if
// permission is refused, or anything fails, the music just keeps playing at
// its normal level. The tap and aggregate are private to this process: if
// Murmr quits or crashes, macOS removes them and the sound is back to normal.
//
// Everything except the IO callback runs on one serial queue, so duck and
// unduck never overlap. The first start can block on the permission prompt;
// that only holds up this queue.

#import <CoreAudio/AudioHardwareTapping.h>
#import <CoreAudio/CATapDescription.h>
#import <CoreAudio/CoreAudio.h>
#import <Foundation/Foundation.h>
#include <math.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

// Implemented in audio_duck/macos_impl.rs; appends one line to perf.log.
extern void murmr_duck_tap_log(const char *line);

static void tapLog(NSString *line) { murmr_duck_tap_log(line.UTF8String); }

enum { kPollMs = 20, kFadeMs = 80 };

// Shared with the realtime IO callback: atomics and plain values only.
typedef struct {
    atomic_bool heard;   // the tap delivered real sound
    atomic_bool routed;  // other apps are muted, we are playing them back
    _Atomic float target;
    float gain;          // IO callback only
    float step;          // gain change per frame
    UInt32 tapBuffer;    // index of the tap in the input buffer list
} TapState;

static OSStatus tapIO(AudioObjectID device, const AudioTimeStamp *now, const AudioBufferList *input,
                      const AudioTimeStamp *inputTime, AudioBufferList *output,
                      const AudioTimeStamp *outputTime, void *context) {
    (void)device; (void)now; (void)inputTime; (void)outputTime;
    TapState *s = context;
    for (UInt32 i = 0; i < output->mNumberBuffers; i++) {
        if (output->mBuffers[i].mData) memset(output->mBuffers[i].mData, 0, output->mBuffers[i].mDataByteSize);
    }
    if (s->tapBuffer >= input->mNumberBuffers || output->mNumberBuffers == 0) return noErr;
    const AudioBuffer *in = &input->mBuffers[s->tapBuffer];
    AudioBuffer *out = &output->mBuffers[0];
    if (!in->mData || !out->mData || !in->mNumberChannels || !out->mNumberChannels) return noErr;
    const float *src = in->mData;
    float *dst = out->mData;
    const UInt32 inCh = in->mNumberChannels, outCh = out->mNumberChannels;
    const UInt32 inFrames = in->mDataByteSize / (sizeof(float) * inCh);
    const UInt32 outFrames = out->mDataByteSize / (sizeof(float) * outCh);

    if (!atomic_load_explicit(&s->routed, memory_order_acquire)) {
        // Other apps are still audible: play nothing, only listen for sound.
        if (!atomic_load_explicit(&s->heard, memory_order_relaxed)) {
            for (UInt32 i = 0; i < inFrames * inCh; i++) {
                if (src[i] != 0.0f) {
                    atomic_store_explicit(&s->heard, true, memory_order_release);
                    break;
                }
            }
        }
        return noErr;
    }
    const UInt32 frames = MIN(inFrames, outFrames), channels = MIN(inCh, outCh);
    const float target = atomic_load_explicit(&s->target, memory_order_relaxed);
    float gain = s->gain;
    for (UInt32 f = 0; f < frames; f++) {
        if (gain > target) gain = MAX(target, gain - s->step);
        else if (gain < target) gain = MIN(target, gain + s->step);
        for (UInt32 c = 0; c < channels; c++) dst[f * outCh + c] = src[f * inCh + c] * gain;
    }
    s->gain = gain;
    return noErr;
}

static OSStatus readProp(AudioObjectID obj, AudioObjectPropertySelector sel, AudioObjectPropertyScope scope,
                         void *value, UInt32 size) {
    AudioObjectPropertyAddress a = {sel, scope, kAudioObjectPropertyElementMain};
    return AudioObjectGetPropertyData(obj, &a, 0, NULL, &size, value);
}

static AudioObjectID defaultOutput(void) {
    AudioObjectID dev = kAudioObjectUnknown;
    readProp(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice,
             kAudioObjectPropertyScopeGlobal, &dev, sizeof(dev));
    return dev;
}

static UInt32 inputStreamCount(AudioObjectID dev) {
    AudioObjectPropertyAddress a = {kAudioDevicePropertyStreams, kAudioObjectPropertyScopeInput,
                                    kAudioObjectPropertyElementMain};
    UInt32 size = 0;
    if (AudioObjectGetPropertyDataSize(dev, &a, 0, NULL, &size) != noErr) return 0;
    return size / sizeof(AudioStreamID);
}

static BOOL isFloat32(const AudioStreamBasicDescription *f) {
    BOOL planar = (f->mFormatFlags & kAudioFormatFlagIsNonInterleaved) && f->mChannelsPerFrame > 1;
    return f->mFormatID == kAudioFormatLinearPCM && (f->mFormatFlags & kAudioFormatFlagIsFloat) &&
           f->mBitsPerChannel == 32 && !planar;
}

API_AVAILABLE(macos(14.2))
@interface MurmrDuckTap : NSObject
@end

@implementation MurmrDuckTap {
    AudioObjectID _output, _tap, _aggregate;
    AudioDeviceIOProcID _io;
    CATapDescription *_desc;
    TapState *_state;
}

// Returns nil on success, otherwise what went wrong (for the log).
- (NSString *)startWithGain:(float)gain {
    _output = defaultOutput();
    CFStringRef uidRef = NULL;
    OSStatus st = readProp(_output, kAudioDevicePropertyDeviceUID, kAudioObjectPropertyScopeGlobal,
                           &uidRef, sizeof(uidRef));
    if (st != noErr || !uidRef) return [NSString stringWithFormat:@"no output device id (status=%d)", (int)st];
    NSString *uid = CFBridgingRelease(uidRef);

    // Leave Murmr's own sounds out of the tap.
    NSMutableArray<NSNumber *> *exclude = [NSMutableArray array];
    pid_t pid = getpid();
    AudioObjectID me = kAudioObjectUnknown;
    UInt32 size = sizeof(me);
    AudioObjectPropertyAddress pidAddr = {kAudioHardwarePropertyTranslatePIDToProcessObject,
                                          kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    st = AudioObjectGetPropertyData(kAudioObjectSystemObject, &pidAddr, sizeof(pid), &pid, &size, &me);
    // Without this we would hear (and mute) our own playback. Never go on.
    if (st != noErr || me == kAudioObjectUnknown)
        return [NSString stringWithFormat:@"couldn't identify Murmr's own sound (status=%d)", (int)st];
    [exclude addObject:@(me)];

    _desc = [[CATapDescription alloc] initExcludingProcesses:exclude andDeviceUID:uid withStream:0];
    _desc.name = @"Murmr ducking";
    _desc.privateTap = YES;
    _desc.muteBehavior = CATapUnmuted;
    st = AudioHardwareCreateProcessTap(_desc, &_tap);
    if (st != noErr) return [NSString stringWithFormat:@"create tap failed (status=%d)", (int)st];

    NSDictionary *config = @{
        @kAudioAggregateDeviceNameKey : @"Murmr ducking",
        @kAudioAggregateDeviceUIDKey : NSUUID.UUID.UUIDString,
        @kAudioAggregateDeviceIsPrivateKey : @YES,
        @kAudioAggregateDeviceIsStackedKey : @NO,
        @kAudioAggregateDeviceMainSubDeviceKey : uid,
        @kAudioAggregateDeviceSubDeviceListKey : @[ @{@kAudioSubDeviceUIDKey : uid} ],
        @kAudioAggregateDeviceTapListKey : @[ @{
            @kAudioSubTapUIDKey : _desc.UUID.UUIDString,
            @kAudioSubTapDriftCompensationKey : @YES,
        } ],
    };
    st = AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)config, &_aggregate);
    if (st != noErr) return [NSString stringWithFormat:@"create aggregate failed (status=%d)", (int)st];

    // The aggregate's inputs are the interface's own inputs (its mics!), then
    // the tap. Playing a mic through the speakers would feed back, so go on
    // only if the layout is exactly what we expect.
    UInt32 hardwareInputs = inputStreamCount(_output), inputs = inputStreamCount(_aggregate);
    if (inputs != hardwareInputs + 1)
        return [NSString stringWithFormat:@"unexpected inputs (%u hardware, %u total)", hardwareInputs, inputs];

    AudioStreamBasicDescription tapFmt = {0}, outFmt = {0};
    if (readProp(_tap, kAudioTapPropertyFormat, kAudioObjectPropertyScopeGlobal, &tapFmt, sizeof(tapFmt)) ||
        readProp(_aggregate, kAudioDevicePropertyStreamFormat, kAudioObjectPropertyScopeOutput, &outFmt,
                 sizeof(outFmt)) ||
        !isFloat32(&tapFmt) || !isFloat32(&outFmt) || outFmt.mSampleRate < 8000)
        return [NSString stringWithFormat:@"unsupported format (tap %uch %.0f, out %uch %.0f)",
                                          tapFmt.mChannelsPerFrame, tapFmt.mSampleRate,
                                          outFmt.mChannelsPerFrame, outFmt.mSampleRate];

    _state = calloc(1, sizeof(TapState));
    if (!_state) return @"out of memory";
    atomic_init(&_state->heard, false);
    atomic_init(&_state->routed, false);
    atomic_init(&_state->target, gain);
    _state->gain = 1.0f;
    _state->step = (float)(1000.0 / (kFadeMs * outFmt.mSampleRate));
    _state->tapBuffer = hardwareInputs;

    st = AudioDeviceCreateIOProcID(_aggregate, tapIO, _state, &_io);
    if (st != noErr || !_io) return [NSString stringWithFormat:@"create io failed (status=%d)", (int)st];

    // Read only the tap; don't open the interface's own inputs.
    UInt32 usageSize = (UInt32)(offsetof(AudioHardwareIOProcStreamUsage, mStreamIsOn) + inputs * sizeof(UInt32));
    AudioHardwareIOProcStreamUsage *usage = calloc(1, usageSize);
    if (usage) {
        usage->mIOProc = (void *)_io;
        usage->mNumberStreams = inputs;
        usage->mStreamIsOn[hardwareInputs] = 1;
        AudioObjectPropertyAddress a = {kAudioDevicePropertyIOProcStreamUsage, kAudioObjectPropertyScopeInput,
                                        kAudioObjectPropertyElementMain};
        st = AudioObjectSetPropertyData(_aggregate, &a, 0, NULL, usageSize, usage);
        free(usage);
        if (st != noErr) tapLog([NSString stringWithFormat:@"couldn't switch off unused inputs (status=%d)", (int)st]);
    }

    st = AudioDeviceStart(_aggregate, _io);
    if (st != noErr) return [NSString stringWithFormat:@"start failed (status=%d)", (int)st];
    return nil;
}

- (BOOL)heard { return _state && atomic_load_explicit(&_state->heard, memory_order_acquire); }
- (BOOL)routed { return _state && atomic_load_explicit(&_state->routed, memory_order_acquire); }
- (BOOL)outputChanged { return defaultOutput() != _output; }

// Mute the other apps' direct sound and start playing it back ourselves.
- (NSString *)takeOver {
    _desc.muteBehavior = CATapMutedWhenTapped;
    CATapDescription *desc = _desc;
    AudioObjectPropertyAddress a = {kAudioTapPropertyDescription, kAudioObjectPropertyScopeGlobal,
                                    kAudioObjectPropertyElementMain};
    OSStatus st = AudioObjectSetPropertyData(_tap, &a, 0, NULL, sizeof(desc), &desc);
    if (st != noErr) return [NSString stringWithFormat:@"mute failed (status=%d)", (int)st];
    // Check it took: playing back over unmuted music would make it louder.
    CFTypeRef ref = NULL;
    st = readProp(_tap, kAudioTapPropertyDescription, kAudioObjectPropertyScopeGlobal, &ref, sizeof(ref));
    CATapDescription *applied = CFBridgingRelease(ref);
    if (st != noErr || applied.muteBehavior != CATapMutedWhenTapped)
        return [NSString stringWithFormat:@"mute didn't apply (status=%d)", (int)st];
    atomic_store_explicit(&_state->routed, true, memory_order_release);
    return nil;
}

- (void)fadeUp {
    if (![self routed]) return;
    atomic_store_explicit(&_state->target, 1.0f, memory_order_relaxed);
    usleep((kFadeMs + 20) * 1000);
}

- (void)stop {
    if (_io) {
        AudioDeviceStop(_aggregate, _io);
        AudioDeviceDestroyIOProcID(_aggregate, _io);
        _io = NULL;
    }
    if (_aggregate) AudioHardwareDestroyAggregateDevice(_aggregate);
    if (_tap) AudioHardwareDestroyProcessTap(_tap);
    _aggregate = _tap = kAudioObjectUnknown;
    free(_state);
    _state = NULL;
}

- (void)dealloc { [self stop]; }
@end

static dispatch_queue_t tapQueue(void) {
    static dispatch_queue_t q;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ q = dispatch_queue_create("com.murmr.duck-tap", DISPATCH_QUEUE_SERIAL); });
    return q;
}

// Only touched on tapQueue. Holds a MurmrDuckTap (id: the class needs 14.2).
static id sCurrent;
// Bumped by every duck/unduck, so a start that was overtaken gives up.
static atomic_uint sWanted;

API_AVAILABLE(macos(14.2))
static void poll(MurmrDuckTap *tap) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, kPollMs * NSEC_PER_MSEC), tapQueue(), ^{
        @autoreleasepool {
            if (sCurrent != tap) return;  // unducked
            if ([tap outputChanged]) {
                [tap stop];
                sCurrent = nil;
                tapLog(@"output device changed; sound back to normal");
                return;
            }
            if (![tap routed] && [tap heard]) {
                NSString *err = [tap takeOver];
                if (err) {
                    [tap stop];
                    sCurrent = nil;
                    tapLog([NSString stringWithFormat:@"%@; not ducking", err]);
                    return;
                }
                tapLog(@"ducked");
            }
            poll(tap);
        }
    });
}

// Returns false when this macOS can't do it (older than 14.2).
bool murmr_duck_tap_start(float gain) {
    if (@available(macOS 14.2, *)) {
        unsigned ticket = atomic_fetch_add(&sWanted, 1) + 1;
        dispatch_async(tapQueue(), ^{
            @autoreleasepool {
                if (atomic_load(&sWanted) != ticket || sCurrent) return;
                MurmrDuckTap *tap = [MurmrDuckTap new];
                NSString *err;
                @try {
                    err = [tap startWithGain:fminf(fmaxf(gain, 0.0f), 1.0f)];
                } @catch (NSException *e) {
                    err = [NSString stringWithFormat:@"exception %@", e.name];
                }
                if (err) {
                    [tap stop];
                    tapLog([NSString stringWithFormat:@"%@; not ducking", err]);
                    return;
                }
                sCurrent = tap;
                tapLog(@"started, waiting for sound");
                poll(tap);
            }
        });
        return true;
    }
    return false;
}

void murmr_duck_tap_stop(void) {
    if (@available(macOS 14.2, *)) {
        atomic_fetch_add(&sWanted, 1);
        dispatch_async(tapQueue(), ^{
            @autoreleasepool {
                MurmrDuckTap *tap = sCurrent;
                if (!tap) return;
                BOOL routed = [tap routed];
                [tap fadeUp];
                [tap stop];
                sCurrent = nil;
                tapLog(routed ? @"restored"
                              : @"stopped without ducking: no sound arrived (nothing playing, or System Audio "
                                @"Recording is not allowed for Murmr)");
            }
        });
    }
}
