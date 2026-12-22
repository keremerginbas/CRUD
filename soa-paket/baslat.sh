#!/usr/bin/env bash
# Mac / Linux: CRM'i bu bilgisayarda örnek müşterilerle açar.
cd "$(dirname "$0")" || exit 1
export SOA_DB="$PWD/yerel-veri/soa.db" BASE_PATH=/soa HOST=127.0.0.1 PORT="${PORT:-4181}"
node --no-warnings yerel/ornek-veri.js || exit 1
echo "Tarayıcıda açın: http://127.0.0.1:$PORT/soa/"; cd v2 && exec node --no-warnings --watch server.js
