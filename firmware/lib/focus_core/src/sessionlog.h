#pragma once
#include <deque>
#include <string>
#include "types.h"

// Oturum kaydı. Süre hesabı burada yapılmaz; telefon saati yalnızca epoch damgası ekler.
// RAM sınırlı: kMaxRows satırı aşınca en eski satırlar atılır.
class SessionLog {
public:
    static constexpr size_t kMaxRows = 2000;

    void setPhoneTime(uint32_t device_ms, uint64_t epoch_ms);
    void addMinute(uint32_t t_ms, float score, bool pulse_ok, bool temp_ok);
    void markDistracted(uint32_t t_ms);
    void addStart(uint32_t t_ms);
    void addEnd(uint32_t t_ms, float mean_score);
    void clear() { rows_.clear(); }
    size_t rows() const { return rows_.size(); }

    std::string csvHeader() const;
    std::string csvRow(size_t i) const;  // sonunda '\n' var
    std::string toCsv() const;

private:
    enum class Event { Minute, Mark, Start, End };
    struct Row { uint32_t t; float score; bool pulse, temp; Event ev; };
    void push(const Row& r);

    std::deque<Row> rows_;
    bool has_phone_ = false;
    int64_t offset_ = 0;  // epoch_ms - device_ms
};
