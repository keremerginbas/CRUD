#pragma once
#include "types.h"

// Ham buton durumunu olaya çevirir. Çoklu-basış penceresi 400 ms, uzun basış >= 1500 ms.
class ButtonDecoder {
public:
    static constexpr uint32_t kWindowMs = 400;
    static constexpr uint32_t kLongMs = 1500;

    ButtonEvent update(uint32_t t_ms, bool pressed);

private:
    bool was_pressed_ = false;
    bool long_fired_ = false;
    uint32_t press_start_ = 0;
    uint32_t last_release_ = 0;
    int clicks_ = 0;
};
