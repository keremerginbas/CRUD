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
    TEST_ASSERT_EQUAL_INT(0, (int)c.find("t_device_ms,t_epoch_ms,score_estimate,pulse,temp,event\n"));
    TEST_ASSERT_TRUE(has(c, "60000,,87.5,yes,yes,minute\n"));
}

void test_epoch_blank_until_phone_time_set_then_backfilled() {
    SessionLog l;
    l.addMinute(60000, 87.5f, true, true);
    l.setPhoneTime(70000, 1700000070000ULL);
    l.addMinute(120000, 80.0f, true, true);
    std::string c = l.toCsv();
    TEST_ASSERT_TRUE(has(c, "60000,1700000060000,87.5,yes,yes,minute\n"));
    TEST_ASSERT_TRUE(has(c, "120000,1700000120000,80.0,yes,yes,minute\n"));
}

void test_pulse_and_temp_missing_written_as_no() {
    SessionLog l;
    l.addMinute(60000, 50.0f, false, false);
    TEST_ASSERT_TRUE(has(l.toCsv(), "60000,,50.0,no,no,minute\n"));
}

void test_mark_row_written() {
    SessionLog l;
    l.markDistracted(65000);
    TEST_ASSERT_TRUE(has(l.toCsv(), "65000,,,,,mark\n"));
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

void test_clear_empties_log() {
    SessionLog l;
    l.addMinute(60000, 70.0f, true, true);
    l.clear();
    TEST_ASSERT_EQUAL_INT(0, (int)l.rows());
    TEST_ASSERT_EQUAL_STRING("t_device_ms,t_epoch_ms,score_estimate,pulse,temp,event\n", l.toCsv().c_str());
}

void test_cap_drops_oldest_rows() {
    SessionLog l;
    for (size_t i = 0; i < SessionLog::kMaxRows + 5; i++) l.addMinute((uint32_t)(i + 1) * 1000, 50.0f, true, true);
    TEST_ASSERT_EQUAL_INT((int)SessionLog::kMaxRows, (int)l.rows());
    TEST_ASSERT_TRUE(has(l.csvRow(0), "6000,"));   // ilk 5 satır atıldı
}

void test_streamed_rows_equal_full_csv() {
    SessionLog l;
    l.addStart(1000);
    l.addMinute(60000, 80.0f, true, true);
    l.markDistracted(65000);
    std::string joined = l.csvHeader();
    for (size_t i = 0; i < l.rows(); i++) joined += l.csvRow(i);
    TEST_ASSERT_EQUAL_STRING(l.toCsv().c_str(), joined.c_str());
}

void test_start_and_end_rows() {
    SessionLog l;
    l.addStart(1000);
    l.addEnd(9000, 71.5f);
    std::string c = l.toCsv();
    TEST_ASSERT_TRUE(has(c, "1000,,,,,start\n"));
    TEST_ASSERT_TRUE(has(c, "9000,,71.5,,,end\n"));
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_csv_has_header_and_rows);
    RUN_TEST(test_epoch_blank_until_phone_time_set_then_backfilled);
    RUN_TEST(test_pulse_and_temp_missing_written_as_no);
    RUN_TEST(test_mark_row_written);
    RUN_TEST(test_phone_time_set_midway_does_not_change_device_ms);
    RUN_TEST(test_clear_empties_log);
    RUN_TEST(test_cap_drops_oldest_rows);
    RUN_TEST(test_streamed_rows_equal_full_csv);
    RUN_TEST(test_start_and_end_rows);
    return UNITY_END();
}
