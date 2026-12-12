#include <unity.h>
#include "posture.h"

void setUp() {}
void tearDown() {}

static SensorSample vec(float x, float y, float z) {
    SensorSample s; s.ax = x; s.ay = y; s.az = z; return s;
}

void test_identical_vector_is_zero_degrees() {
    PostureTracker p;
    p.setReference(vec(0, 0, 1));
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 0.0f, p.tiltDeltaDeg(vec(0, 0, 1)));
}

void test_ninety_degree_rotation_is_90() {
    PostureTracker p;
    p.setReference(vec(0, 0, 1));
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 90.0f, p.tiltDeltaDeg(vec(1, 0, 0)));
}

void test_no_reference_returns_zero() {
    PostureTracker p;
    TEST_ASSERT_FALSE(p.hasReference());
    TEST_ASSERT_EQUAL_FLOAT(0.0f, p.tiltDeltaDeg(vec(1, 0, 0)));
}

void test_zero_vector_does_not_divide_by_zero() {
    PostureTracker p;
    p.setReference(vec(0, 0, 1));
    float d = p.tiltDeltaDeg(vec(0, 0, 0));
    TEST_ASSERT_FALSE(std::isnan(d));
    TEST_ASSERT_EQUAL_FLOAT(0.0f, d);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_identical_vector_is_zero_degrees);
    RUN_TEST(test_ninety_degree_rotation_is_90);
    RUN_TEST(test_no_reference_returns_zero);
    RUN_TEST(test_zero_vector_does_not_divide_by_zero);
    return UNITY_END();
}
