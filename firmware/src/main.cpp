#include <Arduino.h>
#include "engine.h"
#include "hw_ble.h"
#include "hw_config.h"
#include "hw_haptics.h"
#include "hw_sensors.h"

static FocusEngine engine;

static void apply(const EngineOutput& out, uint32_t t) {
    sensorsSetPulseEnabled(out.led_enabled);
    playPattern(out.haptic);
    if (out.sync_requested) bleOpenWindow(t);   // oturum dışında uzun basış
}

void setup() {
    Serial.begin(115200);
    pinMode(kButtonPin, INPUT_PULLUP);
    sensorsBegin();
    hapticsBegin();
    bleBegin();
    bleOpenWindow(millis());   // ilk eşleşme için açılışta 2 dk görünür
}

void loop() {
    static uint32_t next_sample = 1000;
    uint32_t t = millis();

    apply(engine.pollButton(t, digitalRead(kButtonPin) == LOW), t);

    if ((int32_t)(t - next_sample) >= 0) {
        next_sample += 1000;
        EngineOutput out = engine.step(readSensors(t));
        apply(out, t);
        Serial.printf("t=%lu score=%.1f led=%d\n", (unsigned long)t, out.score, out.led_enabled);
    }
    bleService(engine, t);
    delay(10);
}
