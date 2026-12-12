#include "hw_sensors.h"
#include <LSM6DS3.h>
#include <MAX30105.h>
#include <Wire.h>
#include <heartRate.h>
#include "hw_config.h"

static LSM6DS3 imu(I2C_MODE, 0x6A);
static MAX30105 ppg;
static bool imu_ok = false, ppg_ok = false, temp_ok = false;
static bool pulse_enabled = true, ppg_awake = true;
// MAX30102 örnekleme: 100 Hz / ortalama 4 = 25 Hz -> 40 ms. Vuruş aralığı sensörün kendi
// örnek sayacından hesaplanır (1 Hz döngü zamanından değil).
static constexpr uint32_t kPpgPeriodMs = 40;
static uint32_t ppg_samples = 0, last_beat_sample = 0;
static bool have_beat = false;

static float readSkinTempC() {
    Wire.beginTransmission(kMax30205Addr);
    Wire.write(0x00);
    if (Wire.endTransmission(false) != 0) return NAN;
    if (Wire.requestFrom((int)kMax30205Addr, 2) != 2) return NAN;
    int16_t raw = (int16_t)((Wire.read() << 8) | Wire.read());
    float c = raw * 0.00390625f;
    return (c < 15.0f || c > 60.0f) ? NAN : c;   // bozuk/yanlış ölçekli okuma: yok say
}

static bool usbPowered() {
    return (NRF_POWER->USBREGSTATUS & POWER_USBREGSTATUS_VBUSDETECT_Msk) != 0;
}

void sensorsBegin() {
    Wire.begin();
    imu_ok = imu.begin() == 0;
    if (imu_ok) {   // begin() çip kimliğini doğrulamaz: kendimiz bakıyoruz
        uint8_t id = 0;
        imu_ok = imu.readRegister(&id, 0x0F) == 0 && (id == 0x69 || id == 0x6A);
    }
    ppg_ok = ppg.begin(Wire, I2C_SPEED_FAST);
    if (ppg_ok) ppg.setup(0x1F, 4, 2, 100, 411, 4096);
    Wire.beginTransmission(kMax30205Addr);
    temp_ok = Wire.endTransmission() == 0;
}

void sensorsSetPulseEnabled(bool enabled) { pulse_enabled = enabled; }

SensorSample readSensors(uint32_t t_ms) {
    SensorSample s;
    s.t_ms = t_ms;
    s.charging = usbPowered();

    if (imu_ok) {
        s.ax = imu.readFloatAccelX();
        s.ay = imu.readFloatAccelY();
        s.az = imu.readFloatAccelZ();
    } else {
        s.ax = s.ay = s.az = NAN;
    }
    if (temp_ok) s.skin_c = readSkinTempC();

    if (ppg_ok) {
        bool want = pulse_enabled && (t_ms % 60000u) < kPulseWindowMs;
        if (want && !ppg_awake) {
            ppg.wakeUp(); ppg.clearFIFO();
            ppg_awake = true; have_beat = false; ppg_samples = 0;   // boşluk sonrası aralık hesaplanmaz
        }
        if (!want && ppg_awake) { ppg.shutDown(); ppg_awake = false; }
        if (ppg_awake) {
            float ibi = NAN;
            ppg.check();
            while (ppg.available()) {
                ppg_samples++;
                if (checkForBeat(ppg.getFIFOIR())) {
                    if (have_beat) {
                        float d = (float)((ppg_samples - last_beat_sample) * kPpgPeriodMs);
                        if (d >= 300.0f && d <= 2000.0f) ibi = d;   // 30-200 bpm dışı: yok say
                    }
                    last_beat_sample = ppg_samples;
                    have_beat = true;
                }
                ppg.nextSample();
            }
            if (!std::isnan(ibi)) { s.ibi_ms = ibi; s.hr_bpm = 60000.0f / ibi; }  // yeni vuruş yoksa NaN
        }
    }
    return s;
}
