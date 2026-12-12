#pragma once
#include "types.h"

// Oturum başında alınan referans ivme vektörüne göre göreli eğim (derece).
class PostureTracker {
public:
    void setReference(const SensorSample& s);
    bool hasReference() const { return has_ref_; }
    float tiltDeltaDeg(const SensorSample& s) const;

private:
    float rx_ = 0, ry_ = 0, rz_ = 1;
    bool has_ref_ = false;
};
