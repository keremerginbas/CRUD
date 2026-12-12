#pragma once
#include <string>
#include <vector>
#include "types.h"

// Oturum kaydı. Süre hesabı burada yapılmaz; telefon saati yalnızca epoch damgası ekler.
class SessionLog {
public:
    void setPhoneTime(uint32_t device_ms, uint64_t epoch_ms);
    void addMinute(uint32_t t_ms, float score, bool pulse_ok, bool temp_ok);
    void markDistracted(uint32_t t_ms);
    std::string toCsv() const;
    size_t rows() const { return rows_.size(); }

private:
    struct Row { uint32_t t; float score; bool pulse, temp, mark; };
    std::vector<Row> rows_;
    bool has_phone_ = false;
    int64_t offset_ = 0;  // epoch_ms - device_ms
};
