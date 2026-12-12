#include "button.h"

ButtonEvent ButtonDecoder::update(uint32_t t_ms, bool pressed) {
    if (pressed && !was_pressed_) {
        press_start_ = t_ms;
        long_fired_ = false;
    }
    if (pressed && !long_fired_ && t_ms - press_start_ >= kLongMs) {
        long_fired_ = true;
        clicks_ = 0;  // bekleyen kısa basışlar iptal
        was_pressed_ = pressed;
        return ButtonEvent::EndSession;
    }
    if (!pressed && was_pressed_ && !long_fired_) {
        clicks_++;
        last_release_ = t_ms;
    }
    was_pressed_ = pressed;

    if (!pressed && clicks_ > 0 && t_ms - last_release_ >= kWindowMs) {
        int n = clicks_;
        clicks_ = 0;
        if (n == 1) return ButtonEvent::Distracted;
        if (n == 2) return ButtonEvent::StartSession;
        return ButtonEvent::Quiet30;
    }
    return ButtonEvent::None;
}
