#include "nudge.h"

Pattern NudgePolicy::onScore(uint32_t t_ms, float /*score*/, bool crossed) {
    if (!crossed) return Pattern::None;
    if (inQuiet(t_ms)) return Pattern::None;
    if (has_last_ && t_ms - last_nudge_ < kGapMs) return Pattern::None;
    has_last_ = true;
    last_nudge_ = t_ms;
    return Pattern::Distraction;
}
