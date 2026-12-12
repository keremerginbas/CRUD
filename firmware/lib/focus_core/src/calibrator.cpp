#include "calibrator.h"

void Calibrator::onMark(float score_at_mark) {
    if (!active()) return;
    if (score_at_mark > kHighScore) factor_ *= kStep;
}

static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

Thresholds Calibrator::adjust(Thresholds base) const {
    base.tilt_deg = clampf(base.tilt_deg * factor_, 8.0f, 30.0f);
    base.motion_g = clampf(base.motion_g * factor_, 0.05f, 0.30f);
    return base;
}
