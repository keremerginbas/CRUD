#include <unity.h>
#include <cmath>
#include "posture.h"
#include "scorer.h"
#include "sim.h"

void setUp() {}
void tearDown() {}

// Profil akışını verir; son 60 skorun ortalamasını döner.
static float tailMean(Profile p, int n, bool withPulse, bool* pulseUsed = nullptr) {
    SyntheticSource src(3);
    src.setProfile(p);
    PostureTracker post;
    FocusScorer sc{Thresholds{}};
    double sum = 0; int cnt = 0;
    for (int i = 0; i < n; i++) {
        SensorSample s = src.next();
        if (!withPulse) { s.hr_bpm = NAN; s.ibi_ms = NAN; }
        if (i == 0) post.setReference(s);
        sc.update(s, post.tiltDeltaDeg(s));
        if (i >= n - 60) { sum += sc.score(); cnt++; }
    }
    if (pulseUsed) *pulseUsed = sc.pulseUsed();
    return (float)(sum / cnt);
}

void test_focused_stream_scores_at_least_70() {
    TEST_ASSERT_TRUE(tailMean(Profile::Focused, 300, true) >= 70.0f);
}

void test_distracted_stream_scores_at_most_40() {
    TEST_ASSERT_TRUE(tailMean(Profile::Distracted, 300, true) <= 40.0f);
}

void test_works_without_pulse() {
    bool used = true;
    float f = tailMean(Profile::Focused, 300, false, &used);
    TEST_ASSERT_FALSE(used);
    TEST_ASSERT_TRUE(f >= 70.0f && f <= 100.0f);
    float d = tailMean(Profile::Distracted, 300, false, &used);
    TEST_ASSERT_TRUE(d >= 0.0f && d <= f - 30.0f);  // nabızsız da net ayrım
}

void test_pulse_used_when_present() {
    bool used = false;
    tailMean(Profile::Focused, 100, true, &used);
    TEST_ASSERT_TRUE(used);
}

void test_ignores_duplicate_or_backward_timestamp() {
    FocusScorer sc{Thresholds{}};
    SensorSample s; s.t_ms = 1000;
    sc.update(s, 0.0f);
    s.t_ms = 5000;
    sc.update(s, 0.0f);
    float before = sc.score();
    SensorSample bad; bad.t_ms = 5000; bad.ax = 1; bad.az = 0;  // aynı damga, kötü veri
    sc.update(bad, 90.0f);
    TEST_ASSERT_EQUAL_FLOAT(before, sc.score());
    bad.t_ms = 4000;  // geriye giden damga
    sc.update(bad, 90.0f);
    TEST_ASSERT_EQUAL_FLOAT(before, sc.score());
}

void test_score_always_in_0_100() {
    FocusScorer sc{Thresholds{}};
    uint32_t t = 0;
    float tilts[] = {1e9f, -1e9f, 180.0f, NAN, 0.0f};
    for (float tilt : tilts) {
        SensorSample s; s.t_ms = (t += 1000);
        s.ax = 1e9f; s.ay = -1e9f; s.az = 1e9f;
        sc.update(s, tilt);
        TEST_ASSERT_FALSE(std::isnan(sc.score()));
        TEST_ASSERT_TRUE(sc.score() >= 0.0f && sc.score() <= 100.0f);
    }
    SensorSample nan; nan.t_ms = (t += 1000); nan.ax = NAN;
    sc.update(nan, 0.0f);
    TEST_ASSERT_FALSE(std::isnan(sc.score()));
}

void test_timestamps_across_millis_rollover_are_accepted() {
    FocusScorer sc{Thresholds{}};
    SensorSample a; a.t_ms = 0xFFFFFFFFu - 500;
    sc.update(a, 0.0f);
    float before = sc.score();
    SensorSample b; b.t_ms = 500; b.ax = 1; b.az = 1;   // taştıktan sonra, kötü veri
    sc.update(b, 90.0f);
    TEST_ASSERT_TRUE(sc.score() < before);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_focused_stream_scores_at_least_70);
    RUN_TEST(test_distracted_stream_scores_at_most_40);
    RUN_TEST(test_works_without_pulse);
    RUN_TEST(test_pulse_used_when_present);
    RUN_TEST(test_ignores_duplicate_or_backward_timestamp);
    RUN_TEST(test_score_always_in_0_100);
    RUN_TEST(test_timestamps_across_millis_rollover_are_accepted);
    return UNITY_END();
}
