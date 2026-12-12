#include "session.h"

bool SessionManager::start(uint32_t t_ms, bool charging) {
    if (charging || state_ != SessionState::Idle) return false;
    state_ = SessionState::Working;
    phase_start_ = t_ms;
    index_++;
    return true;
}

void SessionManager::end(uint32_t) { state_ = SessionState::Idle; }

Pattern SessionManager::tick(uint32_t t_ms) {
    uint32_t elapsed = t_ms - phase_start_;
    if (state_ == SessionState::Working && elapsed >= work_ms_) {
        state_ = SessionState::Break;
        phase_start_ = t_ms;
        return Pattern::WorkDone;
    }
    if (state_ == SessionState::Break && elapsed >= break_ms_) {
        state_ = SessionState::Working;
        phase_start_ = t_ms;
        return Pattern::BreakOver;
    }
    return Pattern::None;
}

bool SessionManager::markDistracted(uint32_t) { return state_ == SessionState::Working; }
