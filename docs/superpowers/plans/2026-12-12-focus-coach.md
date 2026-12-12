# Odak Koçu Kulak Klipsi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kulak klipsi için, donanımdan bağımsız ve bilgisayarda test edilen bir odak skoru / oturum / titreşim çekirdeği ile onu XIAO nRF52840 Sense'e bağlayan ince bir donanım katmanı yazmak.

**Architecture:** `firmware/lib/focus_core` altında saf C++ (Arduino bağımlılığı yok) çekirdek kütüphane: küçük, tek sorumluluklu sınıflar ve hepsini bağlayan bir `FocusEngine`. Çekirdek PlatformIO `native` ortamında Unity ile test edilir. Donanım katmanı (`firmware/src`) yalnızca sensörleri okuyup `SensorSample` üretir ve `EngineOutput` komutlarını titreşim/BLE'ye çevirir.

**Tech Stack:** C++17, PlatformIO (`native` + `seeed_xiao_nrf52840_sense` ortamları), Unity test çerçevesi.

**Spec:** `docs/superpowers/specs/2026-12-12-focus-coach-design.md`

Depodaki mevcut Node projesine (`package.json`, `README.md`) dokunulmaz. Her şey `firmware/` ve `docs/` altındadır.

## Global Constraints

- Çalışma/mola varsayılanı: **45 dk çalışma, 5 dk mola**, ikisi de ayarlanabilir.
- Skor: **0-100**, bir *tahmin*dir; arayüzde/CSV'de "tahmini" olarak adlandırılır.
- Dağılma titreşimleri arasında **en az 10 dk**; oturum süresi dolma ve mola titreşimi bu kuraldan muaf ve ayrı desen.
- Buton: kısa basış = "dağıldım" işareti; çift basış = oturum başlat; uzun basış = oturum bitir; üç kısa basış = **30 dk sessiz mod**. Her işlem farklı desenle onaylanır. (Çoklu-basış penceresi 400 ms, uzun basış ≥ 1500 ms: plan kararı.)
- Kalibrasyon: ilk **3 oturum** boyunca biriken işaretler eşikleri kişiye göre ayarlar; ayrı kalibrasyon modu yok.
- Birincil sinyal hareket sensörü (IMU). Nabız ve cilt sıcaklığı destek sinyali; nabız yoksa skor IMU + buton ile çalışır. Sıcaklık v1'de skora girmez, yalnızca kaydedilir ve güvenlik için okunur.
- Güvenlik: cilt sıcaklığı **> 40 °C** ise LED ve titreşim kapatılır ve uyarı verilir; şarj sırasında oturum başlatılmaz.
- Veri: dakikalık skor serisi + oturum özeti; telefona CSV (metin servisi) ile aktarılır; bulut yok; bonding + şifre doğrulamalı eşleştirme.
- Zaman: süre ölçümü monoton cihaz saatiyle yapılır; telefon saati yalnızca damga için bir ofset olarak eklenir.
- Oturum başında dik oturma referansı alınır; duruş bu referansa göre göreli eğim olarak hesaplanır.
- Elektriksel uyarım, tıbbi iddia, bulut: yok.

## Review Focus

1. Nabız hiç gelmiyorsa (NaN) skor yine hesaplanır ve oturum kaydı "nabız yok" der (Task 4, Task 9).
2. Tekrarlanan veya geriye giden zaman damgalı örnekler yok sayılır, çökme/negatif süre olmaz (Task 4, Task 9).
3. Oturum dışında veya molada gelen "dağıldım" basışı skoru/kalibrasyonu bozmaz; sessiz mod 30 dk sonra biter (Task 6, Task 7).
4. Oturum ortasında telefon saati ayarlanırsa oturum süreleri ve mola zamanlaması değişmez (Task 8, Task 9).
5. Sıcaklık tam 40.0 °C iken tetiklenmez, 40.1 °C'de tetiklenir; sıcaklık sensörü yoksa (NaN) termal kapanma tetiklenmez ama kayıt "sıcaklık yok" der; şarjdayken oturum başlamaz (Task 8).

---

## File Structure

```
firmware/
  platformio.ini
  lib/focus_core/src/
    types.h            # SensorSample, EngineOutput, enum'lar
    posture.{h,cpp}    # PostureTracker
    scorer.{h,cpp}     # FocusScorer
    button.{h,cpp}     # ButtonDecoder
    nudge.{h,cpp}      # NudgePolicy
    session.{h,cpp}    # SessionManager (45/5 durum makinesi)
    calibrator.{h,cpp} # Calibrator
    safety.{h,cpp}     # SafetyGuard
    sessionlog.{h,cpp} # SessionLog + CSV
    engine.{h,cpp}     # FocusEngine (hepsini bağlar)
    sim.{h,cpp}        # SyntheticSource, CsvReplay
  test/test_<birim>/test_main.cpp
  src/main.cpp         # donanım katmanı (Task 11)
docs/hardware.md       # alışveriş listesi (Task 10)
```

### Task 1: İskele, ortak tipler, simülasyon verisi

**Files:**
- Create: `firmware/platformio.ini`, `firmware/lib/focus_core/src/types.h`, `firmware/lib/focus_core/src/sim.{h,cpp}`
- Test: `firmware/test/test_sim/test_main.cpp`

**Interfaces:**
- Produces:
  - `struct SensorSample { uint32_t t_ms; float ax, ay, az; /* g */ float hr_bpm; /* NaN = yok */ float ibi_ms; /* NaN = yok */ float skin_c; /* NaN = yok */ bool charging; };`
  - `enum class ButtonEvent { None, Distracted, StartSession, EndSession, Quiet30 };`
  - `class SyntheticSource { SyntheticSource(uint32_t seed); SensorSample next(); void setProfile(Profile p); }` ve `enum class Profile { Focused, Distracted };` — 1 Hz örnek, `t_ms` 1000'er artar.
  - `std::vector<SensorSample> loadCsv(const std::string& path)` (CsvReplay).

- [ ] **Step 1:** `platformio.ini` yaz: `[env:native]` (platform=native, test_framework=unity) ve `[env:xiao]` (board=seeed_xiao_nrf52840_sense, framework=arduino). `pip install platformio` ile kur.
- [ ] **Step 2: Failing test** `test_sim`: `focused_has_lower_motion_than_distracted` (100 örnekte ortalama `|a|-1g` sapması Focused < Distracted), `same_seed_is_deterministic`, `timestamps_advance_1000ms`, `csv_roundtrip_preserves_nan_pulse`.
- [ ] **Step 3:** `pio test -e native -f test_sim` → FAIL (derlenmez).
- [ ] **Step 4:** `types.h` ve `sim.{h,cpp}` uygula. Odaklı profil: duruş sabit, küçük gürültü; dağınık profil: büyük eğim kayması ve sık hareket patlamaları.
- [ ] **Step 5:** `pio test -e native -f test_sim` → PASS.
- [ ] **Step 6:** `git add firmware && git commit -m "firmware: scaffold, shared types, synthetic data"`

### Task 2: PostureTracker

**Files:** Create `posture.{h,cpp}`; Test `firmware/test/test_posture/test_main.cpp`

**Interfaces:**
- Produces: `class PostureTracker { void setReference(const SensorSample&); bool hasReference() const; float tiltDeltaDeg(const SensorSample&) const; }` — referans ivme vektörü ile mevcut vektör arasındaki açı (derece), `hasReference()==false` iken `0`.

- [ ] **Step 1: Failing tests:** `identical_vector_is_zero_degrees`, `ninety_degree_rotation_is_90` (ref (0,0,1), örnek (1,0,0)), `no_reference_returns_zero`, `zero_vector_does_not_divide_by_zero` (örnek (0,0,0) → 0, NaN değil).
- [ ] **Step 2:** `pio test -e native -f test_posture` → FAIL.
- [ ] **Step 3:** Birim vektörlerin iç çarpımının `acos`'u; `clamp(-1,1)`.
- [ ] **Step 4:** PASS. **Step 5:** commit `"firmware: posture tracker"`.

### Task 3: ButtonDecoder

**Files:** Create `button.{h,cpp}`; Test `test_button`

**Interfaces:**
- Produces: `class ButtonDecoder { ButtonEvent update(uint32_t t_ms, bool pressed); }` — her çağrıda ham buton durumu; olay, çoklu-basış penceresi (400 ms) dolunca tek seferde döner. Kısa=Distracted, çift=StartSession, üç=Quiet30, basılı ≥1500 ms=EndSession.

- [ ] **Step 1: Failing tests** (örnek zaman çizelgeleriyle): `single_short_press_emits_distracted_after_window`, `double_press_emits_start_not_distracted`, `triple_press_emits_quiet30`, `long_press_emits_end_once` (basılı tutarken tekrar etmez), `no_event_before_window_closes`.
- [ ] **Step 2:** FAIL. **Step 3:** Basış sayacı + pencere zamanlayıcısı + basılı süre ölçümü. **Step 4:** PASS. **Step 5:** commit `"firmware: button decoder"`.

### Task 4: FocusScorer

**Files:** Create `scorer.{h,cpp}`; Test `test_scorer`

**Interfaces:**
- Consumes: `SensorSample`, `PostureTracker::tiltDeltaDeg`.
- Produces: `struct Thresholds { float tilt_deg = 20; float motion_g = 0.15; float hrv_drop = 0.3; };` ve `class FocusScorer { explicit FocusScorer(Thresholds); void setThresholds(Thresholds); void update(const SensorSample&, float tilt_deg); float score() const; /* 0..100 */ bool pulseUsed() const; }`

- [ ] **Step 1: Failing tests:** `focused_stream_scores_at_least_70` (SyntheticSource Focused, 300 örnek, son 60 ortalaması ≥ 70), `distracted_stream_scores_at_most_40`, `works_without_pulse` (hr/ibi hep NaN: skor 0-100 arası, `pulseUsed()==false`), `ignores_duplicate_or_backward_timestamp` (aynı `t_ms` ikinci kez skoru değiştirmez, çökmez), `score_always_in_0_100` (aşırı girdilerle).
- [ ] **Step 2:** FAIL. **Step 3:** Hareket ve eğim kaymasının üstel hareketli ortalaması; nabız varsa ibi değişkenliği düşüşü ek ceza. Ağırlıkların ince ayarı builder'a aittir; test eşikleri yukarıdaki değerlerdir.
- [ ] **Step 4:** PASS. **Step 5:** commit `"firmware: focus scorer"`.

### Task 5: NudgePolicy

**Files:** Create `nudge.{h,cpp}`; Test `test_nudge`

**Interfaces:**
- Produces: `enum class Pattern { None, Distraction, WorkDone, BreakOver, ConfirmMark, ConfirmStart, ConfirmEnd, ConfirmQuiet, ThermalWarn };` ve `class NudgePolicy { Pattern onScore(uint32_t t_ms, float score, bool distracted_threshold_crossed); void enterQuiet(uint32_t t_ms); bool inQuiet(uint32_t t_ms) const; }` — Distraction yalnızca son Distraction'dan ≥10 dk sonra ve sessiz mod dışında. Diğer desenler (WorkDone/BreakOver/Confirm*/ThermalWarn) bu kurala tabi değildir ve çağıran taraf doğrudan üretir.

- [ ] **Step 1: Failing tests:** `second_nudge_within_10min_suppressed`, `nudge_allowed_after_10min`, `quiet_mode_suppresses_for_30min_then_ends`, `quiet_does_not_block_work_done_pattern` (WorkDone, `Pattern`'i doğrudan üretir; sessiz modda da çıkar).
- [ ] **Step 2:** FAIL. **Step 3:** Son-nudge ve sessiz-bitiş zaman damgaları. **Step 4:** PASS. **Step 5:** commit `"firmware: nudge policy"`.

### Task 6: SessionManager (45/5)

**Files:** Create `session.{h,cpp}`; Test `test_session`

**Interfaces:**
- Produces: `enum class SessionState { Idle, Working, Break };` ve `class SessionManager { SessionManager(uint32_t work_ms = 45*60000, uint32_t break_ms = 5*60000); bool start(uint32_t t_ms, bool charging); void end(uint32_t t_ms); Pattern tick(uint32_t t_ms); SessionState state() const; uint32_t sessionIndex() const; bool markDistracted(uint32_t t_ms); }` — `tick` süre dolunca `WorkDone`, mola bitince `BreakOver` döner; `markDistracted` yalnızca `Working`'te `true` döner.

- [ ] **Step 1: Failing tests:** `start_while_charging_refused`, `working_for_45min_emits_work_done_then_break`, `break_for_5min_emits_break_over_and_returns_to_working`, `mark_distracted_ignored_in_idle_and_break`, `end_returns_to_idle`, `custom_durations_respected`.
- [ ] **Step 2:** FAIL. **Step 3:** Süreler monoton `t_ms` farklarıyla. **Step 4:** PASS. **Step 5:** commit `"firmware: session manager"`.

### Task 7: Calibrator

**Files:** Create `calibrator.{h,cpp}`; Test `test_calibrator`

**Interfaces:**
- Consumes: `Thresholds`.
- Produces: `class Calibrator { void onMark(float score_at_mark); void onSessionEnd(); Thresholds adjust(Thresholds) const; bool active() const; }` — `active()` ilk 3 `onSessionEnd` boyunca true; sonra eşikler sabit.

- [ ] **Step 1: Failing tests:** `active_for_first_three_sessions_only`, `marks_at_high_score_make_thresholds_more_sensitive` (kullanıcı yüksek skorda "dağıldım" derse eşikler sıkılaşır: `tilt_deg` ve `motion_g` azalır), `no_marks_leaves_thresholds_unchanged`, `thresholds_stay_within_sane_bounds` (alt/üst sınır; 50 işaretten sonra bile sınırlar aşılmaz).
- [ ] **Step 2:** FAIL. **Step 3:** İşaret anındaki skora göre küçük adımlı ayar, sınırlı. **Step 4:** PASS. **Step 5:** commit `"firmware: calibrator"`.

### Task 8: SafetyGuard ve SessionLog

**Files:** Create `safety.{h,cpp}`, `sessionlog.{h,cpp}`; Test `test_safety`, `test_sessionlog`

**Interfaces:**
- Produces: `struct SafetyState { bool thermal_trip; bool temp_unavailable; };` ve `class SafetyGuard { SafetyState update(float skin_c); }` — `skin_c > 40.0` → trip; NaN → `temp_unavailable=true`, trip yok; trip, sıcaklık ≤ 38 olunca kalkar (histerezis).
- `class SessionLog { void setPhoneTime(uint32_t device_ms, uint64_t epoch_ms); void addMinute(uint32_t t_ms, float score, bool pulse_ok, bool temp_ok); void markDistracted(uint32_t t_ms); std::string toCsv() const; }` — CSV başlığı: `t_device_ms,t_epoch_ms,score_estimate,pulse,temp,mark`. Telefon saati gelmeden önce `t_epoch_ms` boş; geldikten sonra geçmiş satırlar da ofsetle doldurulur. Süre hesaplamaları bu sınıfa girmez.

- [ ] **Step 1: Failing tests (`test_safety`):** `exactly_40_does_not_trip`, `40_1_trips`, `trip_clears_below_38`, `nan_temp_flags_unavailable_without_trip`. **(`test_sessionlog`):** `csv_has_header_and_rows`, `epoch_blank_until_phone_time_set_then_backfilled`, `pulse_missing_written_as_no`, `phone_time_set_midway_does_not_change_device_ms`.
- [ ] **Step 2:** FAIL. **Step 3:** İmplement. **Step 4:** PASS. **Step 5:** commit `"firmware: safety guard and session log"`.

### Task 9: FocusEngine ve uçtan uca simülasyon

**Files:** Create `engine.{h,cpp}`; Test `test_engine`

**Interfaces:**
- Consumes: Task 1-8'deki tüm sınıflar.
- Produces: `struct EngineOutput { Pattern haptic; bool led_enabled; bool refuse_start; float score; };` ve `class FocusEngine { FocusEngine(); EngineOutput step(const SensorSample&, bool button_pressed); void setPhoneTime(uint64_t epoch_ms); std::string exportCsv() const; }` — `step` 1 Hz çağrılır. Oturum başında (`StartSession`) referans alınır; her dakika `SessionLog::addMinute`; termal trip'te `led_enabled=false` ve `ThermalWarn`.

- [ ] **Step 1: Failing tests:** `focused_hour_has_no_distraction_nudges` (SyntheticSource Focused, 45 dk), `distracted_stream_nudges_at_most_once_per_10min` (Distracted, 45 dk: nudge sayısı ≤ 4 ve ≥ 1), `session_emits_work_done_at_45min_then_break_over_at_50min`, `works_with_pulse_always_nan`, `button_marks_calibrate_over_three_sessions`, `thermal_trip_turns_led_off`, `start_refused_when_charging`, `export_csv_contains_session_rows`.
- [ ] **Step 2:** FAIL. **Step 3:** Bağlama kodu: buton → `SessionManager`/`Calibrator`/`NudgePolicy`; skor → `NudgePolicy::onScore`; `SafetyGuard` → `led_enabled`.
- [ ] **Step 4:** `pio test -e native` (tüm testler) → PASS.
- [ ] **Step 5:** commit `"firmware: engine and end-to-end simulation"`.

### Task 10: Donanım alışveriş listesi

**Files:** Create `docs/hardware.md`

- [ ] **Step 1:** Belgeyi yaz: spec'teki parça listesi (XIAO nRF52840 Sense, MAX30102, MAX30205 veya TMP117, DRV2605L + titreşim motoru, 100-200 mAh LiPo, buton, pimli modüller, breadboard, kablo), her parça için neden gerektiği, "isteğe bağlı: nabız, sıcaklık" notu ve **güncel stok/fiyat satın almadan önce doğrulanmalı** uyarısı. Kulak arkası/kulak memesi ve ense konumlarını karşılaştırmak için nabız sensörünün kısa kablolu denemesi notu.
- [ ] **Step 2:** commit `"docs: hardware shopping list"`.

### Task 11: Donanım katmanı (donanım gelince)

**Files:** Create `firmware/src/main.cpp`, `firmware/src/hw_sensors.{h,cpp}`, `firmware/src/hw_haptics.{h,cpp}`, `firmware/src/hw_ble.{h,cpp}`

**Interfaces:**
- Consumes: `FocusEngine::step`, `FocusEngine::setPhoneTime`, `FocusEngine::exportCsv`.
- Produces: `SensorSample readSensors(uint32_t t_ms)` (yoksa NaN alanlar), `void playPattern(Pattern)`, BLE metin servisi (`exportCsv` çıktısını gönderir, `TIME <epoch_ms>` komutunu alır, bonding + şifre).

- [ ] **Step 1:** `pio run -e xiao` derlenir (donanım olmadan yapılabilir). Beklenen: `SUCCESS`.
- [ ] **Step 2 (donanım gelince):** Kartı bağla, 1 saatlik bir oturum yap; seri çıktıda skor ve titreşimlerin geldiğini, nabız bağlı değilken de çalıştığını doğrula. Pil süresini ve LED penceresini ölç, sonucu `docs/hardware.md`'ye yaz.
- [ ] **Step 3 (donanım gelince):** Kulak arkası ve ense konumunda nabız kalitesini kıyasla; sonuç `docs/hardware.md`'ye.
- [ ] **Step 4:** commit `"firmware: xiao hardware layer"`.
