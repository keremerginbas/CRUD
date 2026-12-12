#include <unity.h>
#include <string>
#include <vector>
#include "engine.h"
#include "sim.h"

void setUp() {}
void tearDown() {}

static const uint32_t MIN = 60000;
struct Fired { Pattern p; uint32_t t; };

// Sanal saat: 10 ms'de bir buton, 1 saniyede bir sensör örneği.
struct Driver {
    FocusEngine e;
    SyntheticSource src;
    uint32_t t = 0, next_sample = 1000;
    bool pulse = true, charging = false, refused = false, led = true, pulse_window = false, sync = false;
    float skin = 33.5f;
    std::vector<Fired> ev;

    explicit Driver(uint32_t w = 45 * MIN, uint32_t b = 5 * MIN, uint32_t t0 = 0) : e(w, b), src(5) { t = t0; next_sample = t0 + 1000; }

    void record(const EngineOutput& o) {
        if (o.haptic != Pattern::None) ev.push_back({o.haptic, t});
        if (o.refuse_start) refused = true;
        if (o.sync_requested) sync = true;
        led = o.led_enabled;
    }
    void tick(bool pressed) {
        t += 10;
        record(e.pollButton(t, pressed));
        if ((int32_t)(t - next_sample) >= 0) {
            SensorSample s = src.next();
            s.t_ms = t;
            if (!pulse || (pulse_window && (t % 60000u) >= 15000u)) { s.hr_bpm = NAN; s.ibi_ms = NAN; }
            s.skin_c = skin;
            s.charging = charging;
            record(e.step(s));
            next_sample += 1000;
        }
    }
    void run(uint32_t ms, bool pressed = false) { for (uint32_t i = 0; i < ms; i += 10) tick(pressed); }
    void startSession() { run(100, true); run(100); run(100, true); run(700); }
    void markPress() { run(100, true); run(700); }
    void endSession() { run(1600, true); run(300); }
    void quiet() { for (int i = 0; i < 3; i++) { run(80, true); run(80); } run(700); }
    int count(Pattern p) const { int n = 0; for (auto& f : ev) if (f.p == p) n++; return n; }
    uint32_t firstAt(Pattern p) const { for (auto& f : ev) if (f.p == p) return f.t; return 0; }
};

void test_focused_hour_has_no_distraction_nudges() {
    Driver d; d.run(2000); d.startSession();
    d.run(46 * MIN);
    TEST_ASSERT_EQUAL_INT(0, d.count(Pattern::Distraction));
}

void test_distracted_stream_nudges_respect_10min_gap() {
    Driver d; d.src.setProfile(Profile::Distracted);
    d.run(2000); d.startSession();
    d.run(44 * MIN);
    int n = d.count(Pattern::Distraction);
    TEST_ASSERT_TRUE(n >= 1 && n <= 5);
    uint32_t prev = 0; bool first = true;
    for (auto& f : d.ev) {
        if (f.p != Pattern::Distraction) continue;
        if (!first) TEST_ASSERT_TRUE(f.t - prev >= 10 * MIN);
        prev = f.t; first = false;
    }
}

void test_session_emits_work_done_at_45min_then_break_over_at_50min() {
    Driver d; d.run(2000); d.startSession();
    uint32_t t0 = d.firstAt(Pattern::ConfirmStart);
    TEST_ASSERT_TRUE(t0 > 0);
    d.run(51 * MIN);
    uint32_t wd = d.firstAt(Pattern::WorkDone), bo = d.firstAt(Pattern::BreakOver);
    TEST_ASSERT_TRUE(wd >= t0 + 45 * MIN && wd < t0 + 45 * MIN + 1100);
    TEST_ASSERT_TRUE(bo >= t0 + 50 * MIN && bo < t0 + 50 * MIN + 1100);
}

void test_works_with_pulse_always_nan() {
    Driver d; d.pulse = false;
    d.run(2000); d.startSession(); d.run(3 * MIN);
    std::string csv = d.e.exportCsv();
    TEST_ASSERT_TRUE(csv.find(",no,") != std::string::npos);
    TEST_ASSERT_TRUE(csv.find(",yes,yes,") == std::string::npos);
    TEST_ASSERT_TRUE(d.e.sessionState() == SessionState::Working);
}

void test_button_marks_calibrate_over_three_sessions() {
    Driver d; d.run(2000);
    for (int s = 0; s < 3; s++) {
        d.startSession(); d.run(2 * MIN);
        for (int i = 0; i < 3; i++) { d.markPress(); d.run(2000); }
        d.endSession();
    }
    float tilt = d.e.thresholds().tilt_deg;
    TEST_ASSERT_TRUE(tilt < 20.0f);
    d.startSession(); d.run(2 * MIN); d.markPress(); d.endSession();   // 4. oturum: değişmez
    TEST_ASSERT_EQUAL_FLOAT(tilt, d.e.thresholds().tilt_deg);
}

void test_mark_outside_session_is_ignored() {
    Driver d; d.run(2000);
    d.markPress();
    TEST_ASSERT_EQUAL_INT(0, d.count(Pattern::ConfirmMark));
    TEST_ASSERT_TRUE(d.e.exportCsv().find(",mark\n") == std::string::npos);
}

void test_thermal_trip_turns_led_off_and_warns_once() {
    Driver d; d.skin = 41.0f; d.run(4000);
    TEST_ASSERT_FALSE(d.led);
    TEST_ASSERT_EQUAL_INT(1, d.count(Pattern::ThermalWarn));
    d.skin = 37.0f; d.run(3000);
    TEST_ASSERT_TRUE(d.led);
}

void test_start_refused_when_charging() {
    Driver d; d.charging = true; d.run(2000);
    d.startSession();
    TEST_ASSERT_TRUE(d.refused);
    TEST_ASSERT_EQUAL_INT(0, d.count(Pattern::ConfirmStart));
    TEST_ASSERT_TRUE(d.e.sessionState() == SessionState::Idle);
}

void test_export_csv_contains_session_rows() {
    Driver d; d.run(2000); d.startSession(); d.run(3 * MIN); d.markPress();
    std::string csv = d.e.exportCsv();
    int rows = 0;
    for (size_t p = csv.find(",minute\n"); p != std::string::npos; p = csv.find(",minute\n", p + 1)) rows++;
    TEST_ASSERT_TRUE(rows >= 3);
    TEST_ASSERT_TRUE(csv.find(",mark\n") != std::string::npos);
}

void test_work_done_pattern_emitted_during_quiet_mode() {
    Driver d(10 * MIN, 2 * MIN); d.src.setProfile(Profile::Distracted);
    d.run(2000); d.startSession(); d.quiet();
    d.run(11 * MIN);
    TEST_ASSERT_EQUAL_INT(1, d.count(Pattern::ConfirmQuiet));
    TEST_ASSERT_EQUAL_INT(1, d.count(Pattern::WorkDone));
    TEST_ASSERT_EQUAL_INT(0, d.count(Pattern::Distraction));
}

void test_phone_time_mid_session_does_not_shift_work_done() {
    Driver d; d.run(2000); d.startSession();
    uint32_t t0 = d.firstAt(Pattern::ConfirmStart);
    d.run(5 * MIN);
    d.e.setPhoneTime(1700000000000ULL);
    d.run(46 * MIN);
    uint32_t wd = d.firstAt(Pattern::WorkDone);
    TEST_ASSERT_TRUE(wd >= t0 + 45 * MIN && wd < t0 + 45 * MIN + 1100);
}

void test_backward_timestamp_sample_does_not_trigger_session_events() {
    Driver d; d.run(2000); d.startSession(); d.run(10000);
    SensorSample bad; bad.t_ms = d.t - 5000;
    EngineOutput o = d.e.step(bad);
    TEST_ASSERT_TRUE(o.haptic == Pattern::None);
    TEST_ASSERT_TRUE(d.e.sessionState() == SessionState::Working);
    d.run(2000);
    TEST_ASSERT_EQUAL_INT(0, d.count(Pattern::WorkDone));
}

void test_engine_keeps_working_across_millis_rollover() {
    Driver d(45 * MIN, 5 * MIN, 0xFFFFFFFFu - 20 * MIN);
    d.run(2000); d.startSession();
    uint32_t t0 = d.firstAt(Pattern::ConfirmStart);
    d.run(46 * MIN);
    TEST_ASSERT_TRUE(d.t < 0x10000000u);   // saat gerçekten taştı
    uint32_t wd = d.firstAt(Pattern::WorkDone);
    TEST_ASSERT_TRUE(wd != 0);
    uint32_t dt = wd - t0;
    TEST_ASSERT_TRUE(dt >= 45 * MIN && dt < 45 * MIN + 1100);
}

void test_thermal_guard_still_works_after_rollover() {
    Driver d(45 * MIN, 5 * MIN, 0xFFFFFFFFu - 5000);
    d.run(10000);
    d.skin = 41.0f; d.run(3000);
    TEST_ASSERT_EQUAL_INT(1, d.count(Pattern::ThermalWarn));
    TEST_ASSERT_FALSE(d.led);
}

void test_pulse_reported_every_minute_when_sensor_runs_only_a_window() {
    Driver d; d.pulse_window = true;
    d.run(2000); d.startSession(); d.run(5 * MIN + 10000);
    std::string csv = d.e.exportCsv();
    TEST_ASSERT_TRUE(csv.find(",minute\n") != std::string::npos);
    TEST_ASSERT_TRUE(csv.find(",no,") == std::string::npos);
}

void test_long_press_while_idle_requests_sync() {
    Driver d; d.run(2000);
    d.endSession();
    TEST_ASSERT_TRUE(d.sync);
    TEST_ASSERT_EQUAL_INT(1, d.count(Pattern::ConfirmSync));
    TEST_ASSERT_EQUAL_INT(0, d.count(Pattern::ConfirmEnd));
}

void test_long_press_in_session_ends_it_without_sync() {
    Driver d; d.run(2000); d.startSession(); d.run(5000);
    d.endSession();
    TEST_ASSERT_FALSE(d.sync);
    TEST_ASSERT_EQUAL_INT(1, d.count(Pattern::ConfirmEnd));
}

void test_session_start_and_end_rows_in_csv() {
    Driver d; d.run(2000); d.startSession(); d.run(2 * MIN); d.endSession();
    std::string csv = d.e.exportCsv();
    TEST_ASSERT_TRUE(csv.find(",start\n") != std::string::npos);
    TEST_ASSERT_TRUE(csv.find(",end\n") != std::string::npos);
}

void test_clear_log_empties_export() {
    Driver d; d.run(2000); d.startSession(); d.run(2 * MIN);
    TEST_ASSERT_TRUE(d.e.logRows() > 0);
    d.e.clearLog();
    TEST_ASSERT_EQUAL_INT(0, (int)d.e.logRows());
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_focused_hour_has_no_distraction_nudges);
    RUN_TEST(test_distracted_stream_nudges_respect_10min_gap);
    RUN_TEST(test_session_emits_work_done_at_45min_then_break_over_at_50min);
    RUN_TEST(test_works_with_pulse_always_nan);
    RUN_TEST(test_button_marks_calibrate_over_three_sessions);
    RUN_TEST(test_mark_outside_session_is_ignored);
    RUN_TEST(test_thermal_trip_turns_led_off_and_warns_once);
    RUN_TEST(test_start_refused_when_charging);
    RUN_TEST(test_export_csv_contains_session_rows);
    RUN_TEST(test_work_done_pattern_emitted_during_quiet_mode);
    RUN_TEST(test_phone_time_mid_session_does_not_shift_work_done);
    RUN_TEST(test_backward_timestamp_sample_does_not_trigger_session_events);
    RUN_TEST(test_engine_keeps_working_across_millis_rollover);
    RUN_TEST(test_thermal_guard_still_works_after_rollover);
    RUN_TEST(test_pulse_reported_every_minute_when_sensor_runs_only_a_window);
    RUN_TEST(test_long_press_while_idle_requests_sync);
    RUN_TEST(test_long_press_in_session_ends_it_without_sync);
    RUN_TEST(test_session_start_and_end_rows_in_csv);
    RUN_TEST(test_clear_log_empties_export);
    return UNITY_END();
}
