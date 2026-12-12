#include <unity.h>
#include <string>
#include "sessionlog.h"

void setUp() {}
void tearDown() {}

static bool has(const std::string& s, const char* sub) { return s.find(sub) != std::string::npos; }

void test_csv_has_header_and_rows() {
    SessionLog l;
    l.addMinute(60000, 87.5f, true, true);
    std::string c = l.toCsv();
    TEST_ASSERT_EQUAL_INT(0, (int)c.find("t_device_ms,t_epoch_ms,score_estimate,pulse,temp,mark\n"));
    TEST_ASSERT_TRUE(has(c, "60000,,87.5,yes,yes,0\n"));
}

void test_epoch_blank_until_phone_time_set_then_backfilled() {
    SessionLog l;
    l.addMinute(60000, 87.5f, true, true);
    l.setPhoneTime(70000, 1700000070000ULL);
    l.addMinute(120000, 80.0f, true, true);
    std::string c = l.toCsv();
    TEST_ASSERT_TRUE(has(c, "60000,1700000060000,87.5,yes,yes,0\n"));
    TEST_ASSERT_TRUE(has(c, "120000,1700000120000,80.0,yes,yes,0\n"));
}

void test_pulse_and_temp_missing_written_as_no() {
    SessionLog l;
    l.addMinute(60000, 50.0f, false, false);
    TEST_ASSERT_TRUE(has(l.toCsv(), "60000,,50.0,no,no,0\n"));
}

void test_mark_row_written() {
    SessionLog l;
    l.markDistracted(65000);
    TEST_ASSERT_TRUE(has(l.toCsv(), "65000,,,,,1\n"));
}

void test_phone_time_set_midway_does_not_change_device_ms() {
    SessionLog l;
    l.addMinute(60000, 70.0f, true, true);
    std::string before = l.toCsv();
    l.setPhoneTime(61000, 5000000ULL);
    std::string after = l.toCsv();
    TEST_ASSERT_TRUE(has(before, "60000,,70.0,"));
    TEST_ASSERT_TRUE(has(after, "60000,4999000,70.0,"));  // device ms aynı, sadece epoch eklendi
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_csv_has_header_and_rows);
    RUN_TEST(test_epoch_blank_until_phone_time_set_then_backfilled);
    RUN_TEST(test_pulse_and_temp_missing_written_as_no);
    RUN_TEST(test_mark_row_written);
    RUN_TEST(test_phone_time_set_midway_does_not_change_device_ms);
    return UNITY_END();
}
