#pragma once
#include <string>
#include "button.h"
#include "calibrator.h"
#include "nudge.h"
#include "posture.h"
#include "safety.h"
#include "scorer.h"
#include "session.h"
#include "sessionlog.h"
#include "types.h"

// Hepsini bağlayan çekirdek. step() ~1 Hz, pollButton() >= 50 Hz çağrılır.
class FocusEngine {
public:
    static constexpr float kDistractedScore = 40.0f;

    explicit FocusEngine(uint32_t work_ms = 45u * 60000u, uint32_t break_ms = 5u * 60000u);

    EngineOutput step(const SensorSample& s);
    EngineOutput pollButton(uint32_t t_ms, bool pressed);
    void setPhoneTime(uint64_t epoch_ms);
    std::string exportCsv() const { return log_.toCsv(); }
    std::string csvHeader() const { return log_.csvHeader(); }
    std::string csvRow(size_t i) const { return log_.csvRow(i); }
    size_t logRows() const { return log_.rows(); }
    void clearLog() { log_.clear(); }
    Thresholds thresholds() const { return calib_.adjust(base_); }
    SessionState sessionState() const { return session_.state(); }

private:
    Thresholds base_;
    ButtonDecoder button_;
    PostureTracker posture_;
    FocusScorer scorer_;
    NudgePolicy nudge_;
    SessionManager session_;
    Calibrator calib_;
    SafetyGuard guard_;
    SessionLog log_;

    SensorSample last_;
    bool have_step_ = false;
    uint32_t last_step_t_ = 0;
    uint32_t now_ = 0;
    bool charging_ = false;
    bool trip_ = false;
    bool temp_unavailable_ = false;
    bool led_ = true;
    bool has_last_minute_ = false;
    uint32_t last_minute_ = 0;
    bool have_pulse_ = false;      // oturumda en az bir geçerli nabız örneği geldi
    uint32_t last_pulse_t_ = 0;
    double session_sum_ = 0;       // oturumun dakikalık skorlarının toplamı/sayısı
    uint32_t session_n_ = 0;
};
