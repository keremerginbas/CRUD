#pragma once
#include "types.h"

struct Thresholds {
    float tilt_deg = 20.0f;   // referanstan bu kadar eğim = tam ceza
    float motion_g = 0.15f;   // bu kadar ivme sapması = tam ceza
    float hrv_drop = 0.3f;    // nabız değişkenliği referansın bu oranı kadar düşerse ceza
};

// Tahmini odak skoru, 0..100 (100 = tam odak).
class FocusScorer {
public:
    explicit FocusScorer(Thresholds t) : th_(t) {}
    void setThresholds(Thresholds t) { th_ = t; }
    Thresholds thresholds() const { return th_; }
    void update(const SensorSample& s, float tilt_deg);
    float score() const { return 100.0f * (1.0f - penalty_); }
    bool pulseUsed() const { return pulse_used_; }

private:
    static constexpr int kIbiWindow = 30;
    static constexpr int kMinIbi = 10;
    static constexpr float kRefStdMs = 20.0f;
    static constexpr float kAlpha = 0.1f;

    float hrvPenalty();

    Thresholds th_;
    float penalty_ = 0.0f;
    bool has_last_ = false;
    uint32_t last_t_ = 0;
    float ibi_[kIbiWindow];
    int ibi_n_ = 0;      // geçerli+NaN dahil yazılan sayı (üst sınır kIbiWindow)
    int ibi_pos_ = 0;
    bool ibi_init_ = false;
    bool pulse_used_ = false;
};
