#include <unity.h>
#include "nudge.h"

void setUp() {}
void tearDown() {}

static const uint32_t MIN = 60000;

void test_first_nudge_allowed_when_crossed() {
    NudgePolicy n;
    TEST_ASSERT_TRUE(n.onScore(1 * MIN, 20.0f, true) == Pattern::Distraction);
}

void test_no_nudge_when_not_crossed() {
    NudgePolicy n;
    TEST_ASSERT_TRUE(n.onScore(1 * MIN, 90.0f, false) == Pattern::None);
}

void test_second_nudge_within_10min_suppressed() {
    NudgePolicy n;
    n.onScore(1 * MIN, 20.0f, true);
    TEST_ASSERT_TRUE(n.onScore(10 * MIN, 20.0f, true) == Pattern::None);   // 9 dk sonra
}

void test_nudge_allowed_after_10min() {
    NudgePolicy n;
    n.onScore(1 * MIN, 20.0f, true);
    TEST_ASSERT_TRUE(n.onScore(11 * MIN, 20.0f, true) == Pattern::Distraction);  // tam 10 dk
}

void test_quiet_mode_suppresses_for_30min_then_ends() {
    NudgePolicy n;
    n.enterQuiet(0);
    TEST_ASSERT_TRUE(n.inQuiet(29 * MIN));
    TEST_ASSERT_TRUE(n.onScore(29 * MIN, 10.0f, true) == Pattern::None);
    TEST_ASSERT_FALSE(n.inQuiet(30 * MIN));
    TEST_ASSERT_TRUE(n.onScore(30 * MIN, 10.0f, true) == Pattern::Distraction);
}

void test_suppressed_nudge_does_not_reset_gap() {
    NudgePolicy n;
    n.onScore(1 * MIN, 20.0f, true);
    n.onScore(5 * MIN, 20.0f, true);  // bastırıldı
    TEST_ASSERT_TRUE(n.onScore(11 * MIN, 20.0f, true) == Pattern::Distraction);
}

void test_quiet_mode_survives_millis_rollover() {
    NudgePolicy n;
    uint32_t t0 = 0xFFFFFFFFu - 1 * MIN;     // rollover'a 1 dk var
    n.enterQuiet(t0);
    TEST_ASSERT_TRUE(n.inQuiet(t0 + 30000));      // taşmadan önce, sessiz
    TEST_ASSERT_TRUE(n.onScore(t0 + 30000, 10.0f, true) == Pattern::None);
    TEST_ASSERT_TRUE(n.inQuiet(t0 + 10 * MIN));   // taştı, hâlâ sessiz
    TEST_ASSERT_TRUE(n.onScore(t0 + 10 * MIN, 10.0f, true) == Pattern::None);
    TEST_ASSERT_FALSE(n.inQuiet(t0 + 30 * MIN));
    TEST_ASSERT_TRUE(n.onScore(t0 + 30 * MIN, 10.0f, true) == Pattern::Distraction);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_first_nudge_allowed_when_crossed);
    RUN_TEST(test_no_nudge_when_not_crossed);
    RUN_TEST(test_second_nudge_within_10min_suppressed);
    RUN_TEST(test_nudge_allowed_after_10min);
    RUN_TEST(test_quiet_mode_suppresses_for_30min_then_ends);
    RUN_TEST(test_suppressed_nudge_does_not_reset_gap);
    RUN_TEST(test_quiet_mode_survives_millis_rollover);
    return UNITY_END();
}
