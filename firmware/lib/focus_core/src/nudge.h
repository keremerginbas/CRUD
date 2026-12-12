#pragma once
#include "types.h"

// Dağılma titreşimi kuralı: iki titreşim arası >= 10 dk, sessiz modda yok.
// WorkDone/BreakOver/Confirm*/ThermalWarn bu sınıftan geçmez; çağıran doğrudan üretir.
class NudgePolicy {
public:
    static constexpr uint32_t kGapMs = 10u * 60000u;
    static constexpr uint32_t kQuietMs = 30u * 60000u;

    Pattern onScore(uint32_t t_ms, float score, bool distracted_threshold_crossed);
    void enterQuiet(uint32_t t_ms) { quiet_until_ = t_ms + kQuietMs; has_quiet_ = true; }
    bool inQuiet(uint32_t t_ms) const { return has_quiet_ && t_ms < quiet_until_; }

private:
    bool has_last_ = false;
    uint32_t last_nudge_ = 0;
    bool has_quiet_ = false;
    uint32_t quiet_until_ = 0;
};
