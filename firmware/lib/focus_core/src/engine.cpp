#include "engine.h"

FocusEngine::FocusEngine(uint32_t work_ms, uint32_t break_ms)
    : scorer_(Thresholds{}), session_(work_ms, break_ms) {}

EngineOutput FocusEngine::step(const SensorSample& s) {
    EngineOutput out;
    out.score = scorer_.score();
    out.led_enabled = led_;
    if (have_step_ && (int32_t)(s.t_ms - last_step_t_) <= 0) return out;  // tekrar / geriye giden damga (wrap-safe)
    have_step_ = true;
    last_step_t_ = s.t_ms;
    now_ = s.t_ms;
    last_ = s;
    charging_ = s.charging;

    if (!std::isnan(s.ibi_ms)) { have_pulse_ = true; last_pulse_t_ = s.t_ms; }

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
        // Nabız sensörü dakikada kısa bir pencerede çalışır: son 60 sn'de geçerli örnek var mı.
        bool pulse_ok = have_pulse_ && (uint32_t)(s.t_ms - last_pulse_t_) <= 60000u;
        log_.addMinute(s.t_ms, out.score, pulse_ok, !temp_unavailable_);
        session_sum_ += out.score;
        session_n_++;
        has_last_minute_ = true;
        last_minute_ = s.t_ms;
    }
    return out;
}

EngineOutput FocusEngine::pollButton(uint32_t t_ms, bool pressed) {
    EngineOutput out;
    out.score = scorer_.score();
    out.led_enabled = led_;
    now_ = t_ms;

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
                have_pulse_ = false;
                session_sum_ = 0;
                session_n_ = 0;
                log_.addStart(t_ms);
                out.haptic = Pattern::ConfirmStart;
            } else if (charging_) {
                out.refuse_start = true;
            }
            break;
        case ButtonEvent::EndSession:
            if (session_.state() != SessionState::Idle) {
                session_.end(t_ms);
                calib_.onSessionEnd();
                log_.addEnd(t_ms, session_n_ ? (float)(session_sum_ / session_n_) : 0.0f);
                out.haptic = Pattern::ConfirmEnd;
            } else {
                out.sync_requested = true;   // oturum dışında uzun basış: aktarım penceresi
                out.haptic = Pattern::ConfirmSync;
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
