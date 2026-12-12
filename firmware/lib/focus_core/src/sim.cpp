#include "sim.h"
#include <cstdlib>
#include <fstream>
#include <sstream>

SyntheticSource::SyntheticSource(uint32_t seed) : state_(seed * 2654435761u + 1u) {}

void SyntheticSource::setProfile(Profile p) { profile_ = p; }

float SyntheticSource::rnd() {
    state_ = state_ * 1664525u + 1013904223u;
    return (float)((state_ >> 8) & 0xFFFF) / 32768.0f - 1.0f;
}

SensorSample SyntheticSource::next() {
    const bool focused = profile_ == Profile::Focused;
    t_ms_ += 1000;

    // Duruş: odaklıyken sabit, dağınıkken yavaşça kayan eğim.
    tilt_deg_ += focused ? rnd() * 0.3f : rnd() * 6.0f;
    float limit = focused ? 3.0f : 45.0f;
    if (tilt_deg_ > limit) tilt_deg_ = limit;
    if (tilt_deg_ < -limit) tilt_deg_ = -limit;

    float rad = tilt_deg_ * 3.14159265f / 180.0f;
    float mag = 1.0f + rnd() * (focused ? 0.01f : 0.05f);
    if (!focused && rnd() > 0.6f) mag += rnd() * 0.5f;  // hareket patlaması

    SensorSample s;
    s.t_ms = t_ms_;
    s.ax = mag * std::sin(rad);
    s.ay = rnd() * (focused ? 0.01f : 0.05f);
    s.az = mag * std::cos(rad);
    s.hr_bpm = focused ? 68.0f + rnd() * 2.0f : 80.0f + rnd() * 5.0f;
    s.ibi_ms = focused ? 880.0f + rnd() * 40.0f : 750.0f + rnd() * 8.0f;
    s.skin_c = 33.5f;
    s.charging = false;
    return s;
}

static float field(const std::string& f) {
    if (f.empty()) return NAN;
    return std::strtof(f.c_str(), nullptr);
}

std::vector<SensorSample> loadCsv(const std::string& path) {
    std::vector<SensorSample> out;
    std::ifstream in(path);
    std::string line;
    bool header = true;
    while (std::getline(in, line)) {
        if (header) { header = false; continue; }
        if (line.empty()) continue;
        std::vector<std::string> f;
        std::stringstream ss(line);
        std::string cell;
        while (std::getline(ss, cell, ',')) f.push_back(cell);
        while (f.size() < 8) f.push_back("");
        SensorSample s;
        s.t_ms = (uint32_t)std::strtoul(f[0].c_str(), nullptr, 10);
        s.ax = field(f[1]); s.ay = field(f[2]); s.az = field(f[3]);
        s.hr_bpm = field(f[4]); s.ibi_ms = field(f[5]); s.skin_c = field(f[6]);
        s.charging = f[7] == "1";
        out.push_back(s);
    }
    return out;
}
