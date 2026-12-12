#include "sessionlog.h"
#include <cstdio>

void SessionLog::setPhoneTime(uint32_t device_ms, uint64_t epoch_ms) {
    offset_ = (int64_t)epoch_ms - (int64_t)device_ms;
    has_phone_ = true;
}

void SessionLog::push(const Row& r) {
    rows_.push_back(r);
    if (rows_.size() > kMaxRows) rows_.pop_front();
}

void SessionLog::addMinute(uint32_t t_ms, float score, bool pulse_ok, bool temp_ok) {
    push({t_ms, score, pulse_ok, temp_ok, Event::Minute});
}
void SessionLog::markDistracted(uint32_t t_ms) { push({t_ms, 0.0f, false, false, Event::Mark}); }
void SessionLog::addStart(uint32_t t_ms) { push({t_ms, 0.0f, false, false, Event::Start}); }
void SessionLog::addEnd(uint32_t t_ms, float mean_score) {
    push({t_ms, mean_score, false, false, Event::End});
}

std::string SessionLog::csvHeader() const {
    return "t_device_ms,t_epoch_ms,score_estimate,pulse,temp,event\n";
}

std::string SessionLog::csvRow(size_t i) const {
    if (i >= rows_.size()) return "";
    const Row& r = rows_[i];
    char epoch[32] = "";
    if (has_phone_) snprintf(epoch, sizeof epoch, "%lld", (long long)((int64_t)r.t + offset_));
    char buf[96];
    switch (r.ev) {
        case Event::Minute:
            snprintf(buf, sizeof buf, "%u,%s,%.1f,%s,%s,minute\n", (unsigned)r.t, epoch, r.score,
                     r.pulse ? "yes" : "no", r.temp ? "yes" : "no");
            break;
        case Event::Mark:  snprintf(buf, sizeof buf, "%u,%s,,,,mark\n", (unsigned)r.t, epoch); break;
        case Event::Start: snprintf(buf, sizeof buf, "%u,%s,,,,start\n", (unsigned)r.t, epoch); break;
        case Event::End:   snprintf(buf, sizeof buf, "%u,%s,%.1f,,,end\n", (unsigned)r.t, epoch, r.score); break;
    }
    return buf;
}

std::string SessionLog::toCsv() const {
    std::string out = csvHeader();
    for (size_t i = 0; i < rows_.size(); i++) out += csvRow(i);
    return out;
}
