#pragma once
#include "types.h"

void sensorsBegin();
void sensorsSetPulseEnabled(bool enabled);  // false: nabız LED'i kapalı (termal kapanma dahil)
SensorSample readSensors(uint32_t t_ms);    // bulunmayan sensör alanları NaN
