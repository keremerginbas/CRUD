#include "hw_ble.h"
#include <bluefruit.h>
#include <string>
#include "hw_config.h"

static BLEUart bleuart;
static bool window_open = false;
static uint32_t window_start = 0;

// Dışa aktarma: her çağrıda küçük parça gönderir, döngüyü bloklamaz.
static bool exporting = false;
static bool header_sent = false;
static size_t row_idx = 0;
static std::string pending;
static size_t pend_off = 0;

void bleBegin() {
    Bluefruit.begin();
    Bluefruit.setName(kBleName);
    Bluefruit.Security.setIOCaps(true, false, false);  // ekran var (sabit şifre), klavye yok
    Bluefruit.Security.setPIN(kBlePin);
    bleuart.setPermission(SECMODE_ENC_WITH_MITM, SECMODE_ENC_WITH_MITM);
    bleuart.begin();
    Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
    Bluefruit.Advertising.addTxPower();
    Bluefruit.Advertising.addService(bleuart);
    Bluefruit.ScanResponse.addName();
    Bluefruit.Advertising.restartOnDisconnect(false);   // pencere dışında kimse bağlanamaz
    Bluefruit.Advertising.setInterval(160, 800);
}

void bleOpenWindow(uint32_t t_ms) {
    window_open = true;
    window_start = t_ms;
    if (!Bluefruit.Advertising.isRunning() && Bluefruit.connected() == 0) Bluefruit.Advertising.start(0);
}

static void pumpExport(FocusEngine& engine) {
    for (int i = 0; i < 10 && exporting; i++) {
        if (pend_off >= pending.size()) {
            pending.clear(); pend_off = 0;
            if (!header_sent) { pending = engine.csvHeader(); header_sent = true; }
            else if (row_idx < engine.logRows()) { pending = engine.csvRow(row_idx++); }
            else { exporting = false; return; }
        }
        size_t left = pending.size() - pend_off;
        size_t n = bleuart.write((const uint8_t*)pending.data() + pend_off, left < 20 ? left : 20);
        if (n == 0) return;          // tampon dolu: sonraki çağrıda devam
        pend_off += n;
    }
}

void bleService(FocusEngine& engine, uint32_t t_ms) {
    if (window_open && (uint32_t)(t_ms - window_start) >= kBleWindowMs && Bluefruit.connected() == 0) {
        Bluefruit.Advertising.stop();
        window_open = false;
    }
    static String line;
    while (bleuart.available()) {
        char c = (char)bleuart.read();
        if (c != '\n' && c != '\r') { line += c; continue; }
        if (line.startsWith("TIME ")) {
            engine.setPhoneTime(strtoull(line.c_str() + 5, nullptr, 10));
        } else if (line == "CSV") {
            exporting = true; header_sent = false; row_idx = 0; pending.clear(); pend_off = 0;
        } else if (line == "CLEAR") {
            exporting = false;
            engine.clearLog();
            bleuart.print("OK\n");
        }
        line = "";
    }
    if (exporting) pumpExport(engine);
}
