#include "sessionlog.h"
#include <cstdio>

void SessionLog::setPhoneTime(uint32_t device_ms, uint64_t epoch_ms) {
    offset_ = (int64_t)epoch_ms - (int64_t)device_ms;
    has_phone_ = true;
}

void SessionLog::addMinute(uint32_t t_ms, float score, bool pulse_ok, bool temp_ok) {
    rows_.push_back({t_ms, score, pulse_ok, temp_ok, false});
}

void SessionLog::markDistracted(uint32_t t_ms) {
    rows_.push_back({t_ms, 0.0f, false, false, true});
}

std::string SessionLog::toCsv() const {
    std::string out = "t_device_ms,t_epoch_ms,score_estimate,pulse,temp,mark\n";
    char buf[128];
    for (const Row& r : rows_) {
        char epoch[32] = "";
        if (has_phone_) snprintf(epoch, sizeof epoch, "%lld", (long long)((int64_t)r.t + offset_));
        if (r.mark) {
            snprintf(buf, sizeof buf, "%u,%s,,,,1\n", (unsigned)r.t, epoch);
        } else {
            snprintf(buf, sizeof buf, "%u,%s,%.1f,%s,%s,0\n", (unsigned)r.t, epoch, r.score,
                     r.pulse ? "yes" : "no", r.temp ? "yes" : "no");
        }
        out += buf;
    }
    return out;
}
