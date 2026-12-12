#pragma once
#include <string>
#include <vector>
#include "types.h"

enum class Profile { Focused, Distracted };

// Deterministik sahte sensör kaynağı, 1 Hz.
class SyntheticSource {
public:
    explicit SyntheticSource(uint32_t seed);
    void setProfile(Profile p);
    SensorSample next();

private:
    float rnd();  // [-1, 1)
    uint32_t state_;
    uint32_t t_ms_ = 0;
    float tilt_deg_ = 0;
    Profile profile_ = Profile::Focused;
};

// CSV: t_ms,ax,ay,az,hr_bpm,ibi_ms,skin_c,charging (boş alan = NaN)
std::vector<SensorSample> loadCsv(const std::string& path);
