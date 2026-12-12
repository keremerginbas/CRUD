#include "hw_ble.h"
#include <bluefruit.h>
#include <string>
#include "hw_config.h"

static BLEUart bleuart;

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
    Bluefruit.Advertising.restartOnDisconnect(true);
    Bluefruit.Advertising.setInterval(160, 800);  // düşük güç
    Bluefruit.Advertising.start(0);
}

static void sendCsv(const std::string& csv) {
    for (size_t i = 0; i < csv.size(); i += 20) {
        bleuart.write((const uint8_t*)csv.data() + i, csv.size() - i < 20 ? csv.size() - i : 20);
        delay(8);
    }
}

void bleService(FocusEngine& engine) {
    static String line;
    while (bleuart.available()) {
        char c = (char)bleuart.read();
        if (c != '\n' && c != '\r') { line += c; continue; }
        if (line.startsWith("TIME ")) {
            engine.setPhoneTime(strtoull(line.c_str() + 5, nullptr, 10));
        } else if (line == "CSV") {
            sendCsv(engine.exportCsv());
        }
        line = "";
    }
}
