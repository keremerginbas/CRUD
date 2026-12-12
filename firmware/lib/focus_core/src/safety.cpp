#include "safety.h"

SafetyState SafetyGuard::update(float skin_c) {
    SafetyState s;
    if (std::isnan(skin_c)) {
        s.temp_unavailable = true;
    } else if (skin_c > 40.0f) {
        tripped_ = true;
    } else if (skin_c <= 38.0f) {
        tripped_ = false;
    }
    s.thermal_trip = tripped_;
    return s;
}
