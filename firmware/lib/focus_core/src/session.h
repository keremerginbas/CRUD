#pragma once
#include "types.h"

// Çalışma/mola durum makinesi. Süreler monoton t_ms farklarıyla ölçülür.
class SessionManager {
public:
    explicit SessionManager(uint32_t work_ms = 45u * 60000u, uint32_t break_ms = 5u * 60000u)
        : work_ms_(work_ms), break_ms_(break_ms) {}

    bool start(uint32_t t_ms, bool charging);
    void end(uint32_t t_ms);
    Pattern tick(uint32_t t_ms);
    SessionState state() const { return state_; }
    uint32_t sessionIndex() const { return index_; }
    bool markDistracted(uint32_t t_ms);

private:
    uint32_t work_ms_, break_ms_;
    SessionState state_ = SessionState::Idle;
    uint32_t phase_start_ = 0;
    uint32_t index_ = 0;
};
