#include "scorer.h"

static float clamp01(float v) {
    if (!(v > 0.0f)) return 0.0f;  // NaN da 0'a düşer
    return v > 1.0f ? 1.0f : v;
}

float FocusScorer::hrvPenalty() {
    double sum = 0, sq = 0; int n = 0;
    for (int i = 0; i < ibi_n_; i++) {
        if (std::isnan(ibi_[i])) continue;
        sum += ibi_[i]; sq += (double)ibi_[i] * ibi_[i]; n++;
    }
    pulse_used_ = n >= kMinIbi;
    if (!pulse_used_) return 0.0f;
    double mean = sum / n;
    double var = sq / n - mean * mean;
    float sd = var > 0 ? (float)std::sqrt(var) : 0.0f;
    return sd < (1.0f - th_.hrv_drop) * kRefStdMs ? 1.0f : 0.0f;
}

void FocusScorer::update(const SensorSample& s, float tilt_deg) {
    if (std::isnan(s.ax) || std::isnan(s.ay) || std::isnan(s.az)) return;
    if (has_last_ && (int32_t)(s.t_ms - last_t_) <= 0) return;  // tekrar veya geriye giden damga
    has_last_ = true;
    last_t_ = s.t_ms;

    if (!ibi_init_) {
        for (int i = 0; i < kIbiWindow; i++) ibi_[i] = NAN;
        ibi_init_ = true;
    }
    ibi_[ibi_pos_] = s.ibi_ms;
    ibi_pos_ = (ibi_pos_ + 1) % kIbiWindow;
    if (ibi_n_ < kIbiWindow) ibi_n_++;

    float mag = std::sqrt(s.ax * s.ax + s.ay * s.ay + s.az * s.az);
    float tilt = std::isfinite(tilt_deg) ? std::fabs(tilt_deg) : 0.0f;
    float tiltP = clamp01(tilt / th_.tilt_deg);
    float motionP = clamp01(std::fabs(mag - 1.0f) / th_.motion_g);
    float hrvP = hrvPenalty();

    float p = pulse_used_ ? 0.4f * tiltP + 0.4f * motionP + 0.2f * hrvP
                          : 0.5f * tiltP + 0.5f * motionP;
    penalty_ += kAlpha * (clamp01(p) - penalty_);
}
