#include <unity.h>
#include "calibrator.h"

void setUp() {}
void tearDown() {}

void test_active_for_first_three_sessions_only() {
    Calibrator c;
    TEST_ASSERT_TRUE(c.active());
    c.onSessionEnd(); c.onSessionEnd();
    TEST_ASSERT_TRUE(c.active());
    c.onSessionEnd();
    TEST_ASSERT_FALSE(c.active());
}

void test_marks_at_high_score_make_thresholds_more_sensitive() {
    Calibrator c;
    for (int i = 0; i < 5; i++) c.onMark(90.0f);  // skor yüksekti ama kullanıcı dağıldım dedi
    Thresholds t = c.adjust(Thresholds{});
    TEST_ASSERT_TRUE(t.tilt_deg < 20.0f);
    TEST_ASSERT_TRUE(t.motion_g < 0.15f);
}

void test_marks_at_low_score_leave_thresholds_unchanged() {
    Calibrator c;
    for (int i = 0; i < 5; i++) c.onMark(10.0f);  // sistem zaten dağınık görüyordu
    Thresholds t = c.adjust(Thresholds{});
    TEST_ASSERT_EQUAL_FLOAT(20.0f, t.tilt_deg);
    TEST_ASSERT_EQUAL_FLOAT(0.15f, t.motion_g);
}

void test_no_marks_leaves_thresholds_unchanged() {
    Calibrator c;
    Thresholds t = c.adjust(Thresholds{});
    TEST_ASSERT_EQUAL_FLOAT(20.0f, t.tilt_deg);
    TEST_ASSERT_EQUAL_FLOAT(0.15f, t.motion_g);
    TEST_ASSERT_EQUAL_FLOAT(0.3f, t.hrv_drop);
}

void test_thresholds_stay_within_sane_bounds() {
    Calibrator c;
    for (int i = 0; i < 500; i++) c.onMark(100.0f);
    Thresholds t = c.adjust(Thresholds{});
    TEST_ASSERT_TRUE(t.tilt_deg >= 8.0f);
    TEST_ASSERT_TRUE(t.motion_g >= 0.05f);
}

void test_marks_after_calibration_period_are_ignored() {
    Calibrator c;
    c.onSessionEnd(); c.onSessionEnd(); c.onSessionEnd();
    c.onMark(90.0f);
    Thresholds t = c.adjust(Thresholds{});
    TEST_ASSERT_EQUAL_FLOAT(20.0f, t.tilt_deg);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_active_for_first_three_sessions_only);
    RUN_TEST(test_marks_at_high_score_make_thresholds_more_sensitive);
    RUN_TEST(test_marks_at_low_score_leave_thresholds_unchanged);
    RUN_TEST(test_no_marks_leaves_thresholds_unchanged);
    RUN_TEST(test_thresholds_stay_within_sane_bounds);
    RUN_TEST(test_marks_after_calibration_period_are_ignored);
    return UNITY_END();
}
