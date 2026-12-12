#include "posture.h"

static bool unit(float x, float y, float z, float& ox, float& oy, float& oz) {
    float n = std::sqrt(x * x + y * y + z * z);
    if (!(n > 1e-6f)) return false;
    ox = x / n; oy = y / n; oz = z / n;
    return true;
}

void PostureTracker::setReference(const SensorSample& s) {
    has_ref_ = unit(s.ax, s.ay, s.az, rx_, ry_, rz_);
}

float PostureTracker::tiltDeltaDeg(const SensorSample& s) const {
    if (!has_ref_) return 0.0f;
    float x, y, z;
    if (!unit(s.ax, s.ay, s.az, x, y, z)) return 0.0f;
    float dot = x * rx_ + y * ry_ + z * rz_;
    if (dot > 1.0f) dot = 1.0f;
    if (dot < -1.0f) dot = -1.0f;
    return std::acos(dot) * 180.0f / 3.14159265f;
}
