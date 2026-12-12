#pragma once
#include "scorer.h"

// İlk 3 oturumda, skor yüksekken verilen "dağıldım" işaretleri eşikleri sıkılaştırır.
class Calibrator {
public:
    static constexpr int kSessions = 3;

    void onMark(float score_at_mark);
    void onSessionEnd() { if (sessions_ended_ < kSessions) sessions_ended_++; }
    bool active() const { return sessions_ended_ < kSessions; }
    Thresholds adjust(Thresholds base) const;

private:
    static constexpr float kHighScore = 60.0f;
    static constexpr float kStep = 0.97f;
    int sessions_ended_ = 0;
    float factor_ = 1.0f;
};
