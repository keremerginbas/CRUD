#include <unity.h>
#include "safety.h"

void setUp() {}
void tearDown() {}

void test_exactly_40_does_not_trip() {
    SafetyGuard g;
    TEST_ASSERT_FALSE(g.update(40.0f).thermal_trip);
}

void test_40_1_trips() {
    SafetyGuard g;
    TEST_ASSERT_TRUE(g.update(40.1f).thermal_trip);
}

void test_trip_clears_below_38_only() {
    SafetyGuard g;
    g.update(41.0f);
    TEST_ASSERT_TRUE(g.update(39.0f).thermal_trip);   // histerezis: hâlâ açık
    TEST_ASSERT_TRUE(g.update(38.1f).thermal_trip);
    TEST_ASSERT_FALSE(g.update(38.0f).thermal_trip);
}

void test_nan_temp_flags_unavailable_without_trip() {
    SafetyGuard g;
    SafetyState s = g.update(NAN);
    TEST_ASSERT_TRUE(s.temp_unavailable);
    TEST_ASSERT_FALSE(s.thermal_trip);
    TEST_ASSERT_FALSE(g.update(34.0f).temp_unavailable);
}

void test_trip_stays_when_sensor_drops_out() {
    SafetyGuard g;
    g.update(41.0f);
    SafetyState s = g.update(NAN);
    TEST_ASSERT_TRUE(s.thermal_trip);   // güvenli taraf: okunamıyorsa kapalı kal
    TEST_ASSERT_TRUE(s.temp_unavailable);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_exactly_40_does_not_trip);
    RUN_TEST(test_40_1_trips);
    RUN_TEST(test_trip_clears_below_38_only);
    RUN_TEST(test_nan_temp_flags_unavailable_without_trip);
    RUN_TEST(test_trip_stays_when_sensor_drops_out);
    return UNITY_END();
}
