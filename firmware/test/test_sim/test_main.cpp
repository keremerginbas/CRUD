#include <unity.h>
#include <cmath>
#include <cstdio>
#include <string>
#include "sim.h"

void setUp() {}
void tearDown() {}

static float meanMotion(Profile p, int n) {
    SyntheticSource s(42);
    s.setProfile(p);
    double sum = 0;
    for (int i = 0; i < n; i++) {
        SensorSample x = s.next();
        float mag = std::sqrt(x.ax * x.ax + x.ay * x.ay + x.az * x.az);
        sum += std::fabs(mag - 1.0f);
    }
    return (float)(sum / n);
}

void test_focused_has_lower_motion_than_distracted() {
    TEST_ASSERT_TRUE(meanMotion(Profile::Focused, 100) < meanMotion(Profile::Distracted, 100));
}

void test_same_seed_is_deterministic() {
    SyntheticSource a(7), b(7);
    for (int i = 0; i < 20; i++) {
        SensorSample x = a.next(), y = b.next();
        TEST_ASSERT_EQUAL_FLOAT(x.ax, y.ax);
        TEST_ASSERT_EQUAL_FLOAT(x.az, y.az);
    }
}

void test_timestamps_advance_1000ms() {
    SyntheticSource s(1);
    uint32_t prev = s.next().t_ms;
    for (int i = 0; i < 5; i++) {
        uint32_t t = s.next().t_ms;
        TEST_ASSERT_EQUAL_UINT32(1000, t - prev);
        prev = t;
    }
}

void test_csv_roundtrip_preserves_nan_pulse() {
    const char* path = "/tmp/focus_sim_roundtrip.csv";
    FILE* f = fopen(path, "w");
    fputs("t_ms,ax,ay,az,hr_bpm,ibi_ms,skin_c,charging\n", f);
    fputs("1000,0.1,0.2,0.97,,,33.5,0\n", f);
    fputs("2000,0.1,0.2,0.97,72,830,33.6,1\n", f);
    fclose(f);
    std::vector<SensorSample> v = loadCsv(path);
    TEST_ASSERT_EQUAL_INT(2, (int)v.size());
    TEST_ASSERT_TRUE(std::isnan(v[0].hr_bpm));
    TEST_ASSERT_TRUE(std::isnan(v[0].ibi_ms));
    TEST_ASSERT_EQUAL_FLOAT(72.0f, v[1].hr_bpm);
    TEST_ASSERT_TRUE(v[1].charging);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_focused_has_lower_motion_than_distracted);
    RUN_TEST(test_same_seed_is_deterministic);
    RUN_TEST(test_timestamps_advance_1000ms);
    RUN_TEST(test_csv_roundtrip_preserves_nan_pulse);
    return UNITY_END();
}
