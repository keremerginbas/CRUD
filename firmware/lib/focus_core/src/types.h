#pragma once
#include <cmath>
#include <cstdint>

// Bir saniyelik sensör örneği. NaN = o sensör yok / okunamadı.
struct SensorSample {
    uint32_t t_ms = 0;
    float ax = 0, ay = 0, az = 1;  // g
    float hr_bpm = NAN;
    float ibi_ms = NAN;
    float skin_c = NAN;
    bool charging = false;
};

enum class ButtonEvent { None, Distracted, StartSession, EndSession, Quiet30 };

enum class Pattern {
    None, Distraction, WorkDone, BreakOver,
    ConfirmMark, ConfirmStart, ConfirmEnd, ConfirmQuiet, ConfirmSync, ThermalWarn
};

enum class SessionState { Idle, Working, Break };

struct EngineOutput {
    Pattern haptic = Pattern::None;
    bool led_enabled = true;
    bool refuse_start = false;
    bool sync_requested = false;  // oturum dışında uzun basış: Bluetooth eşleşme/aktarım penceresini aç
    float score = 0;
};
