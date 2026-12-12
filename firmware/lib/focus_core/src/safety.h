#pragma once
#include "types.h"

struct SafetyState {
    bool thermal_trip = false;
    bool temp_unavailable = false;
};

// Cilt sıcaklığı > 40.0 °C ise trip; <= 38.0 °C olunca kalkar. Sensör yoksa trip durumu korunur.
class SafetyGuard {
public:
    SafetyState update(float skin_c);

private:
    bool tripped_ = false;
};
