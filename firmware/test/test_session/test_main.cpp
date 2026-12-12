#include <unity.h>
#include "session.h"

void setUp() {}
void tearDown() {}

static const uint32_t MIN = 60000;

void test_start_while_charging_refused() {
    SessionManager s;
    TEST_ASSERT_FALSE(s.start(0, true));
    TEST_ASSERT_TRUE(s.state() == SessionState::Idle);
    TEST_ASSERT_EQUAL_UINT32(0, s.sessionIndex());
}

void test_start_moves_to_working_and_counts_session() {
    SessionManager s;
    TEST_ASSERT_TRUE(s.start(1000, false));
    TEST_ASSERT_TRUE(s.state() == SessionState::Working);
    TEST_ASSERT_EQUAL_UINT32(1, s.sessionIndex());
    TEST_ASSERT_FALSE(s.start(2000, false));  // zaten çalışıyor
}

void test_working_for_45min_emits_work_done_then_break() {
    SessionManager s;
    s.start(0, false);
    TEST_ASSERT_TRUE(s.tick(45 * MIN - 1) == Pattern::None);
    TEST_ASSERT_TRUE(s.state() == SessionState::Working);
    TEST_ASSERT_TRUE(s.tick(45 * MIN) == Pattern::WorkDone);
    TEST_ASSERT_TRUE(s.state() == SessionState::Break);
    TEST_ASSERT_TRUE(s.tick(45 * MIN + 1000) == Pattern::None);  // tekrar etmez
}

void test_break_for_5min_emits_break_over_and_returns_to_working() {
    SessionManager s;
    s.start(0, false);
    s.tick(45 * MIN);
    TEST_ASSERT_TRUE(s.tick(50 * MIN - 1) == Pattern::None);
    TEST_ASSERT_TRUE(s.tick(50 * MIN) == Pattern::BreakOver);
    TEST_ASSERT_TRUE(s.state() == SessionState::Working);
}

void test_mark_distracted_only_while_working() {
    SessionManager s;
    TEST_ASSERT_FALSE(s.markDistracted(0));          // Idle
    s.start(0, false);
    TEST_ASSERT_TRUE(s.markDistracted(1000));        // Working
    s.tick(45 * MIN);
    TEST_ASSERT_FALSE(s.markDistracted(45 * MIN + 10));  // Break
}

void test_end_returns_to_idle() {
    SessionManager s;
    s.start(0, false);
    s.end(10 * MIN);
    TEST_ASSERT_TRUE(s.state() == SessionState::Idle);
    TEST_ASSERT_TRUE(s.tick(60 * MIN) == Pattern::None);
}

void test_custom_durations_respected() {
    SessionManager s(10 * MIN, 2 * MIN);
    s.start(0, false);
    TEST_ASSERT_TRUE(s.tick(10 * MIN) == Pattern::WorkDone);
    TEST_ASSERT_TRUE(s.tick(12 * MIN) == Pattern::BreakOver);
}

void test_second_session_increments_index() {
    SessionManager s;
    s.start(0, false);
    s.end(MIN);
    s.start(2 * MIN, false);
    TEST_ASSERT_EQUAL_UINT32(2, s.sessionIndex());
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_start_while_charging_refused);
    RUN_TEST(test_start_moves_to_working_and_counts_session);
    RUN_TEST(test_working_for_45min_emits_work_done_then_break);
    RUN_TEST(test_break_for_5min_emits_break_over_and_returns_to_working);
    RUN_TEST(test_mark_distracted_only_while_working);
    RUN_TEST(test_end_returns_to_idle);
    RUN_TEST(test_custom_durations_respected);
    RUN_TEST(test_second_session_increments_index);
    return UNITY_END();
}
