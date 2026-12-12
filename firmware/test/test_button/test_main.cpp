#include <unity.h>
#include <vector>
#include "button.h"

void setUp() {}
void tearDown() {}

struct Seg { bool pressed; uint32_t ms; };

// 10 ms adımlarla ham buton durumunu besler; (olay, zaman) listesi döner.
struct Fired { ButtonEvent e; uint32_t t; };
static std::vector<Fired> run(ButtonDecoder& d, const std::vector<Seg>& segs, uint32_t& t) {
    std::vector<Fired> out;
    for (const Seg& s : segs) {
        for (uint32_t i = 0; i < s.ms; i += 10) {
            t += 10;
            ButtonEvent e = d.update(t, s.pressed);
            if (e != ButtonEvent::None) out.push_back({e, t});
        }
    }
    return out;
}

void test_single_short_press_emits_distracted_after_window() {
    ButtonDecoder d; uint32_t t = 0;
    auto ev = run(d, {{false, 100}, {true, 100}, {false, 800}}, t);
    TEST_ASSERT_EQUAL_INT(1, (int)ev.size());
    TEST_ASSERT_TRUE(ev[0].e == ButtonEvent::Distracted);
}

void test_double_press_emits_start_not_distracted() {
    ButtonDecoder d; uint32_t t = 0;
    auto ev = run(d, {{false, 100}, {true, 100}, {false, 100}, {true, 100}, {false, 800}}, t);
    TEST_ASSERT_EQUAL_INT(1, (int)ev.size());
    TEST_ASSERT_TRUE(ev[0].e == ButtonEvent::StartSession);
}

void test_triple_press_emits_quiet30() {
    ButtonDecoder d; uint32_t t = 0;
    auto ev = run(d, {{false, 50}, {true, 80}, {false, 80}, {true, 80}, {false, 80}, {true, 80}, {false, 800}}, t);
    TEST_ASSERT_EQUAL_INT(1, (int)ev.size());
    TEST_ASSERT_TRUE(ev[0].e == ButtonEvent::Quiet30);
}

void test_long_press_emits_end_once() {
    ButtonDecoder d; uint32_t t = 0;
    auto ev = run(d, {{false, 100}, {true, 3000}, {false, 1000}}, t);
    TEST_ASSERT_EQUAL_INT(1, (int)ev.size());
    TEST_ASSERT_TRUE(ev[0].e == ButtonEvent::EndSession);
}

void test_no_event_before_window_closes() {
    ButtonDecoder d; uint32_t t = 0;
    auto ev = run(d, {{false, 100}, {true, 100}, {false, 300}}, t);
    TEST_ASSERT_EQUAL_INT(0, (int)ev.size());
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_single_short_press_emits_distracted_after_window);
    RUN_TEST(test_double_press_emits_start_not_distracted);
    RUN_TEST(test_triple_press_emits_quiet30);
    RUN_TEST(test_long_press_emits_end_once);
    RUN_TEST(test_no_event_before_window_closes);
    return UNITY_END();
}
