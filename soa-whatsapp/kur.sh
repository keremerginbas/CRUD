#!/usr/bin/env bash
# SOA CRM'e WhatsApp kurar. Hostinger sunucusunda root olarak: bash kur.sh   |   kaldırmak için: bash kur.sh --kaldir
# Kendi WhatsApp motorunu (ayrı kapsayıcılar, /opt/soa-whatsapp) açar; sunucudaki öbür WhatsApp kurulumuna dokunmaz.
# Uygulamanın kendi dosyalarından yalnız index.html'e bir satır ekler. Tekrar çalıştırılabilir: bağlı hatlar ve yazışmalar korunur.
set -euo pipefail
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then echo "HATA: SOA CRM bu sunucudan taşındı. Bu komutu yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; exit 1; fi
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
MOTOR="${MOTOR:-/opt/soa-whatsapp}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/soa-whatsapp}"
SERVIS="${SERVIS-anahtar-crm-v2}"
DINLE=4192
DOSYA="api/60-whatsapp.js api/61-wa-asistan.js js/whatsapp-bildirim.js js/whatsapp-ortak.js js/sayfalar/whatsapp.js js/sayfalar/whatsapp-yonetim.js js/sayfalar/whatsapp-asistan.js css/whatsapp.css motor/docker-compose.yml"
SAYFA="$HEDEF/public/index.html"
hata() { echo "HATA: $*"; exit 1; }
yer() { case "$1" in api/*) echo "$HEDEF/$1";; *) echo "$HEDEF/public/$1";; esac; }
baslat() { [ -z "$SERVIS" ] && return 0; systemctl restart "$SERVIS" || return 1; for _ in 1 2 3; do sleep 2; systemctl is-active --quiet "$SERVIS" || return 1; done; }
compose() { docker compose --project-directory "$MOTOR" -f "$MOTOR/docker-compose.yml" --env-file "$MOTOR/.env" "$@"; }
sok() { sed -i '/js\/whatsapp-bildirim\.js/d' "$SAYFA"; rm -f "$HEDEF/api/60-whatsapp.js" "$HEDEF/api/61-wa-asistan.js"; }

[ -f "$HEDEF/server.js" ] && [ -f "$HEDEF/public/js/cekirdek.js" ] && grep -q '</head>' "$SAYFA" 2>/dev/null || hata "$HEDEF bir SOA CRM v2 klasörü değil (Hostinger sunucusunda mısınız?). Hiçbir şey değiştirilmedi."
if [ "${1:-}" = "--kaldir" ]; then
  sok; baslat || hata "servis açılmadı: journalctl -u $SERVIS -n 30"; [ -f "$MOTOR/.env" ] && compose stop
  echo "WhatsApp kaldırıldı. Yazışmalar ve hat bağlantıları saklandı; yeniden kurarsanız geri gelir."; exit 0
fi
for k in docker node curl openssl; do command -v $k >/dev/null || hata "$k bu sunucuda yok. Hiçbir şey değiştirilmedi."; done
docker compose version >/dev/null 2>&1 || hata "docker compose bulunamadı. Hiçbir şey değiştirilmedi."
grep -q 'export function rota' "$HEDEF/public/js/cekirdek.js" || hata "uygulamanın çekirdeği beklenenden farklı. Hiçbir şey değiştirilmedi."

echo "1/5 Dosyalar indiriliyor..."
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
for d in $DOSYA; do mkdir -p "$GECICI/$(dirname "$d")"; if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$d" "$GECICI/$d"; else curl -fsSL --retry 3 "$KAYNAK/$d" -o "$GECICI/$d"; fi; done
for d in 60-whatsapp 61-wa-asistan; do node --check "$GECICI/api/$d.js"; done

echo "2/5 WhatsApp motoru hazırlanıyor (ilk kurulumda birkaç dakika sürebilir)..."
if [ ! -f "$MOTOR/.env" ]; then
  BOS=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); [ "$BOS" -ge 700 ] || hata "sunucuda boş bellek az ($BOS MB). WhatsApp motoru en az 700 MB ister. Hiçbir şey değiştirilmedi."
  YER=$(df -Pm "$(docker info -f '{{.DockerRootDir}}')" | awk 'NR==2{print $4}'); [ "$YER" -ge 4000 ] || hata "sunucuda boş disk az ($YER MB). En az 4 GB gerekir. Hiçbir şey değiştirilmedi."
fi
if ! docker network inspect soa-whatsapp >/dev/null 2>&1; then
  for n in 77 78 79 80 81; do docker network create --subnet "172.30.$n.0/24" --gateway "172.30.$n.1" soa-whatsapp >/dev/null 2>&1 && break; done
fi
AG=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' soa-whatsapp 2>/dev/null) || hata "motor için ağ açılamadı."
KAPI=$(docker network inspect -f '{{(index .IPAM.Config 0).Gateway}}' soa-whatsapp)
mkdir -p "$MOTOR"; chmod 700 "$MOTOR"; install -m 600 "$GECICI/motor/docker-compose.yml" "$MOTOR/docker-compose.yml"
if [ ! -f "$MOTOR/.env" ]; then
  PORT=8095; while (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; do PORT=$((PORT+1)); done
  (umask 077; printf 'PORT=%s\nANAHTAR=%s\nPG_SIFRE=%s\nSIR=%s\n' "$PORT" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > "$MOTOR/.env")
fi
oku() { sed -n "s/^$1=//p" "$MOTOR/.env" | tail -1; }
# Kalıplar sunucuda varsa indirilmez; Docker Hub sınır koyarsa yedek adresten alınır
kalip() { # değişken, asıl ad, yedek ad
  grep -q "^$1=" "$MOTOR/.env" && return 0
  if docker image inspect "$2" >/dev/null 2>&1 || docker pull -q "$2" >/dev/null 2>&1; then echo "$1=$2" >> "$MOTOR/.env"
  elif docker image inspect "$3" >/dev/null 2>&1 || docker pull -q "$3" >/dev/null 2>&1; then echo "$1=$3" >> "$MOTOR/.env"
  else hata "$2 indirilemedi. Birkaç dakika sonra aynı komutu yeniden çalıştırın."; fi
}
kalip EVOLUTION_IMAJ evoapicloud/evolution-api:v2.3.7 mirror.gcr.io/evoapicloud/evolution-api:v2.3.7
kalip POSTGRES_IMAJ postgres:16-alpine mirror.gcr.io/library/postgres:16-alpine
kalip REDIS_IMAJ redis:7-alpine mirror.gcr.io/library/redis:7-alpine
compose up -d --quiet-pull 2>&1 | tail -3 || hata "WhatsApp motoru başlatılamadı."
PORT=$(oku PORT); TAMAM=
for _ in $(seq 1 60); do curl -fsS -m 5 -H "apikey: $(oku ANAHTAR)" "http://127.0.0.1:$PORT/instance/fetchInstances" >/dev/null 2>&1 && { TAMAM=1; break; }; sleep 3; done
[ -n "$TAMAM" ] || hata "WhatsApp motoru 3 dakikada açılmadı. Uygulamaya dokunulmadı. Şu çıktıyı gönderin: docker logs --tail 30 soa-whatsapp"

echo "3/5 Uygulamaya ekleniyor..."
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
VT="${SOA_DB:-}"; [ -z "$VT" ] && [ -n "$SERVIS" ] && VT=$(systemctl show -p Environment "$SERVIS" | tr ' ' '\n' | sed -n 's/^\(Environment=\)\?SOA_DB=//p' | head -1)
VERI=$(dirname "${VT:-$HEDEF/../data/soa.db}"); [ -d "$VERI" ] || hata "veri klasörü bulunamadı ($VERI). Uygulamaya dokunulmadı."
(umask 077; printf '{"adres":"http://127.0.0.1:%s","anahtar":"%s","kanca":"http://%s:%s/","sir":"%s"}\n' "$PORT" "$(oku ANAHTAR)" "$KAPI" "$DINLE" "$(oku SIR)" > "$VERI/whatsapp.json")
chown "$(stat -c '%U:%G' "$VERI")" "$VERI/whatsapp.json"
for d in $DOSYA; do [ "$d" = motor/docker-compose.yml ] && continue; install -D -m 644 "$GECICI/$d" "$(yer "$d")"; chown "$SAHIP" "$(yer "$d")"; done
grep -q 'js/whatsapp-bildirim\.js' "$SAYFA" || sed -i 's#</head>#<script type="module" src="js/whatsapp-bildirim.js"></script>\n</head>#' "$SAYFA"

echo "4/5 Servis yeniden başlatılıyor..."
if ! baslat; then sok; baslat || true; hata "servis yeni dosyayla açılmadı, eski haline alındı. Şu çıktıyı gönderin: journalctl -u $SERVIS -n 30"; fi
[ -z "$SERVIS" ] && { echo "    Servis adı verilmedi; uygulamayı elle yeniden başlatın."; exit 0; }

echo "5/5 Motor ile uygulama arasındaki yol deneniyor..."
ulasir() { for _ in 1 2 3 4 5 6; do docker exec soa-whatsapp node -e "fetch('http://$KAPI:$DINLE/saglik',{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" && return 0; sleep 2; done; return 1; }
if ! ulasir; then
  # Güvenlik duvarı kapalı tutuyorsa yalnız motorun kendi ağına, yalnız bu kapı açılır
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow from "$AG" to "$KAPI" port "$DINLE" proto tcp comment 'SOA CRM WhatsApp' >/dev/null; fi
  ulasir || { echo "UYARI: motor uygulamaya haber veremiyor (güvenlik duvarı olabilir). Mesajlar yine gelir ama 3 dakikaya kadar gecikir. Bu satırı bana gönderin."; exit 0; }
fi
echo "TAMAM: WhatsApp kuruldu. CRM'i yenileyin (Ctrl+Shift+R), sol menüden WhatsApp'a girip hattınızı bağlayın."
