#include "engine.h"

FocusEngine::FocusEngine(uint32_t work_ms, uint32_t break_ms)
    : scorer_(Thresholds{}), session_(work_ms, break_ms) {}

EngineOutput FocusEngine::step(const SensorSample& s) {
    EngineOutput out;
    out.score = scorer_.score();
    out.led_enabled = led_;
    if (have_step_ && s.t_ms <= last_step_t_) return out;  // tekrar / geriye giden damga
    have_step_ = true;
    last_step_t_ = s.t_ms;
    if (s.t_ms > now_) now_ = s.t_ms;
    last_ = s;
    charging_ = s.charging;

    SafetyState sf = guard_.update(s.skin_c);
    temp_unavailable_ = sf.temp_unavailable;
    bool rising = sf.thermal_trip && !trip_;
    trip_ = sf.thermal_trip;
    led_ = !trip_;
    out.led_enabled = led_;

    if (session_.state() != SessionState::Idle) {
        scorer_.setThresholds(calib_.adjust(base_));
        scorer_.update(s, posture_.tiltDeltaDeg(s));
    }
    out.score = scorer_.score();

    Pattern p = session_.tick(s.t_ms);

    if (trip_) {
        if (rising) out.haptic = Pattern::ThermalWarn;  // titreşim kapalı; tek uyarı
    } else {
        if (p != Pattern::None) {
            out.haptic = p;  // WorkDone/BreakOver 10 dk ve sessiz mod kuralından muaf
        } else if (session_.state() == SessionState::Working) {
            bool crossed = out.score < kDistractedScore;
            Pattern h = nudge_.onScore(s.t_ms, out.score, crossed);
            if (h != Pattern::None) out.haptic = h;
        }
    }

    if (session_.state() == SessionState::Working &&
        (!has_last_minute_ || s.t_ms - last_minute_ >= 60000u)) {
        log_.addMinute(s.t_ms, out.score, scorer_.pulseUsed(), !temp_unavailable_);
        has_last_minute_ = true;
        last_minute_ = s.t_ms;
    }
    return out;
}

EngineOutput FocusEngine::pollButton(uint32_t t_ms, bool pressed) {
    EngineOutput out;
    out.score = scorer_.score();
    out.led_enabled = led_;
    if (t_ms > now_) now_ = t_ms;

    switch (button_.update(t_ms, pressed)) {
        case ButtonEvent::Distracted:
            if (session_.markDistracted(t_ms)) {
                log_.markDistracted(t_ms);
                calib_.onMark(scorer_.score());
                out.haptic = Pattern::ConfirmMark;
            }
            break;
        case ButtonEvent::StartSession:
            if (session_.start(t_ms, charging_)) {
                posture_.setReference(last_);
                scorer_ = FocusScorer(calib_.adjust(base_));
                has_last_minute_ = false;
                out.haptic = Pattern::ConfirmStart;
            } else if (charging_) {
                out.refuse_start = true;
            }
            break;
        case ButtonEvent::EndSession:
            if (session_.state() != SessionState::Idle) {
                session_.end(t_ms);
                calib_.onSessionEnd();
                out.haptic = Pattern::ConfirmEnd;
            }
            break;
        case ButtonEvent::Quiet30:
            nudge_.enterQuiet(t_ms);
            out.haptic = Pattern::ConfirmQuiet;
            break;
        case ButtonEvent::None:
            break;
    }
    if (trip_) out.haptic = Pattern::None;  // termal kapanmada titreşim yok
    return out;
}

void FocusEngine::setPhoneTime(uint64_t epoch_ms) { log_.setPhoneTime(now_, epoch_ms); }
