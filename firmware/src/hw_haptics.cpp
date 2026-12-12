#include "hw_haptics.h"
#include <Adafruit_DRV2605.h>

static Adafruit_DRV2605 drv;
static bool ok = false;

void hapticsBegin() {
    ok = drv.begin();
    if (!ok) return;
    drv.selectLibrary(1);
    drv.setMode(DRV2605_MODE_INTTRIG);
}

// DRV2605 dahili efekt numaraları; her desen ayırt edilebilir olsun diye farklı.
static void play(uint8_t a, uint8_t b = 0) {
    drv.setWaveform(0, a);
    drv.setWaveform(1, b);
    drv.setWaveform(2, 0);
    drv.go();
}

void playPattern(Pattern p) {
    if (!ok) return;
    switch (p) {
        case Pattern::Distraction:  play(7); break;        // yumuşak tık
        case Pattern::WorkDone:     play(14, 14); break;   // iki güçlü zırıltı
        case Pattern::BreakOver:    play(12); break;       // üçlü tık
        case Pattern::ConfirmMark:  play(1); break;        // güçlü tık
        case Pattern::ConfirmStart: play(10); break;       // çift tık
        case Pattern::ConfirmEnd:   play(4); break;        // keskin tık
        case Pattern::ConfirmQuiet: play(27); break;       // kısa çift tık
        case Pattern::ConfirmSync:  play(47); break;       // tek vızıltı
        case Pattern::ThermalWarn:  play(15); break;       // uzun uyarı
        case Pattern::None:         break;
    }
}
