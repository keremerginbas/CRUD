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
static uint32_t last_beat_ms = 0;
static float last_ibi = NAN, last_bpm = NAN;

static float readSkinTempC() {
    Wire.beginTransmission(kMax30205Addr);
    Wire.write(0x00);
    if (Wire.endTransmission(false) != 0) return NAN;
    if (Wire.requestFrom((int)kMax30205Addr, 2) != 2) return NAN;
    int16_t raw = (int16_t)((Wire.read() << 8) | Wire.read());
    return raw * 0.00390625f;
}

static bool usbPowered() {
    return (NRF_POWER->USBREGSTATUS & POWER_USBREGSTATUS_VBUSDETECT_Msk) != 0;
}

void sensorsBegin() {
    Wire.begin();
    imu_ok = imu.begin() == 0;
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
        if (want && !ppg_awake) { ppg.wakeUp(); ppg_awake = true; }
        if (!want && ppg_awake) { ppg.shutDown(); ppg_awake = false; }
        if (ppg_awake) {
            // 1 Hz çağrıda arada kalan örnekleri tüket ve vuruş ara.
            ppg.check();
            while (ppg.available()) {
                if (checkForBeat(ppg.getFIFOIR())) {
                    if (last_beat_ms != 0) {
                        last_ibi = (float)(t_ms - last_beat_ms);
                        last_bpm = 60000.0f / last_ibi;
                    }
                    last_beat_ms = t_ms;
                }
                ppg.nextSample();
            }
            s.ibi_ms = last_ibi;
            s.hr_bpm = last_bpm;
        }
    }
    return s;
}
