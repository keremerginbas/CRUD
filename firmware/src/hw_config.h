#pragma once
#include <Arduino.h>

// Prototip ayarları. BLE şifresi sabit: gerçek kullanımdan önce cihaza özel yapılmalı.
constexpr uint8_t  kButtonPin = D1;          // buton: D1 - GND, dahili pull-up
constexpr uint8_t  kMax30205Addr = 0x48;     // sıcaklık sensörü: yalnızca MAX30205 (TMP117'nin ölçeği farklı, desteklenmiyor)
constexpr uint32_t kPulseWindowMs = 15000;   // her dakikanın ilk 15 sn'sinde nabız LED'i açık
constexpr const char* kBlePin = "482913";
constexpr const char* kBleName = "FocusClip";
constexpr uint32_t kBleWindowMs = 120000;    // açılışta ve oturum dışı uzun basışta 2 dk görünür
