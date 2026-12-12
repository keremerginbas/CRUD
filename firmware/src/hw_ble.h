#pragma once
#include "engine.h"

void bleBegin();                       // BLE hazır, ama reklam KAPALI
void bleOpenWindow(uint32_t t_ms);     // eşleşme/aktarım penceresi: kBleWindowMs boyunca görünür
void bleService(FocusEngine& engine, uint32_t t_ms);  // "TIME <epoch_ms>", "CSV", "CLEAR"
