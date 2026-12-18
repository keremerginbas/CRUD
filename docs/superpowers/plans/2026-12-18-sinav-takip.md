# Sınav Takip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Excel yükleyip sınavları tabloda düzenlemeyi ve özetini görmeyi sağlayan, bir siteye gömülebilir tek sayfalık araç.

**Architecture:** Arayüzden bağımsız saf mantık modülü (`js/cekirdek.js`, hem Node hem tarayıcı) + localStorage deposu + üç görünümü çizen arayüz betiği. Derleme adımı yok; `tools/build.js` isteğe bağlı tek dosya üretir.

**Tech Stack:** Düz HTML/CSS/JS, SheetJS (depoda `js/vendor/xlsx.full.min.js`), testler `node --test`, uçtan uca kontrol Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-sinav-takip-design.md`

## Global Constraints
- Arayüz metinleri Türkçe; tarihler ekranda `GG.AA.YYYY`, depoda `YYYY-AA-GG`.
- Dış ağ isteği yok (font, CDN yok); tüm yollar göreli.
- Tüm CSS seçicileri `#sinav-takip` altında.
- Kullanıcı verisi DOM'a yalnızca `textContent`/`value` ile yazılır (innerHTML yok).
- localStorage anahtarı: `sinavTakip.v1` → `{satirlar:[{id,okul,tarih,bb,ekstra:{}}], ekSutunlar:[string]}`.

## Review Focus
1. Başlık satırının üstünde unvan/boş satır olan Excel → başlık satırı yine bulunur.
2. Tarih hücresi Excel seri numarası, Date, `5.1.2027`, `05/01/2027` → hepsi aynı ISO tarihe çevrilir; çevrilemeyen metin kaybolmaz (olduğu gibi tutulur).
3. Aynı dosya iki kez yüklenir → satır sayısı artmaz.
4. Okul adında `<script>` gibi metin → yazı olarak görünür, çalışmaz.
5. Tanınan sütun hiç yoksa / dosya boşsa → anlaşılır Türkçe uyarı, mevcut veri bozulmaz.

---

### Task 1: Çekirdek mantık
**Files:** Create `js/cekirdek.js`, `tests/cekirdek.test.js`; replace `package.json` (name `sinav-takip`, scripts `test: node --test tests/`, `build: node tools/build.js`, bağımlılık yok).

**Interfaces — Produces** (`module.exports` ve `window.SinavCekirdek`):
- `normalize(s) -> string` — Türkçe küçük harf, aksansız, yalnız a-z0-9.
- `tarihCevir(v) -> string` — Date | Excel seri sayısı | `G.A.YYYY` | `G/A/YYYY` | `G-A-YYYY` | `YYYY-AA-GG` → `YYYY-AA-GG`; boş → `''`; çevrilemeyen → `String(v).trim()`.
- `tarihGoster(iso) -> string` — ISO ise `GG.AA.YYYY`, değilse aynen.
- `tabloyuCoz(matris) -> {satirlar:[{okul,tarih,bb,ekstra}], ekSutunlar:[string], tanindi:{okul,tarih,bb}}` — ilk 15 satırdan en çok alan tanınan satır başlıktır (eşitlikte ilk); hiç tanınmazsa ilk dolu satır başlık, ilk sütun okul. Tamamen boş satırlar atlanır. Eş anlamlılar: okul ← `okul`,`kurum`,`school` içeren; tarih ← `tarih`,`date` içeren; bb ← normalize hali `bb` ile başlayan veya `durum`,`status` içeren.
- `birlestir(mevcut, yeni, idUret) -> {satirlar, eklenen, guncellenen}` — anahtar `normalize(okul)+'|'+tarih`; eşleşende bb ve ekstra dolu değerlerle güncellenir.
- `ozet(satirlar, bugunIso) -> {toplam, yediGun, gecmis, bbSayilari:[{ad,sayi}], yaklasan:[satir]}` — `yediGun`: bugün ≤ tarih ≤ bugün+6; `gecmis`: tarih < bugün; `yaklasan`: tarih ≥ bugün, artan, en çok 8; boş bb `Belirtilmemiş` sayılır; geçersiz tarihli satır yalnız `toplam`a girer.
- `durumRengi(ad) -> number` — 0..5 arası kararlı palet indeksi (normalize edilmiş adın hash'i).

- [ ] Testleri yaz (yukarıdaki her kural ve Review Focus 1,2,3,5 için birer assert), çalıştır → FAIL
- [ ] Uygula, `npm test` → PASS
- [ ] Commit

### Task 2: Arayüz
**Files:** Create `index.html`, `css/stil.css`, `js/depo.js`, `js/uygulama.js`, `js/vendor/xlsx.full.min.js`; replace `README.md` (Türkçe: nasıl açılır, siteye nasıl gömülür).

**Interfaces — Consumes:** Task 1'in tümü. **Produces:** `window.SinavDepo = {oku(), yaz(durum)}`.

- Görünümler `#giris`, `#panel`, `#sinavlar`; hash yoksa veri varsa panel, yoksa giriş.
- Panel: 3 sayı kutusu (Toplam Sınav, Önümüzdeki 7 Gün, Geçmiş Sınav), BB durumu sayıları, Yaklaşan Sınavlar listesi; veri yoksa "Excel Yükle"ye yönlendiren boş durum.
- Sınavlar: Excel Yükle (.xlsx,.xls,.csv), Satır Ekle, Excel İndir, arama; hücreler `input`, değişince anında kaydolur; tarih hücresi blur'da `tarihCevir` ile düzeltilir; satır başına Sil (onay ister); "Tümünü Sil" (onay ister).
- Yükleme sonrası bildirim: "12 sınav eklendi, 3 güncellendi". Hata → Türkçe uyarı.

- [ ] Uygula
- [ ] Playwright ile doğrula: örnek xlsx yükle → tablo dolu; hücre düzenle + yenile → kalıcı; panel sayıları doğru; aynı dosya tekrar → sayı artmaz; `<script>` içeren okul adı çalışmaz; indirilen dosya okunur; 375px genişlikte kullanılabilir
- [ ] Commit

### Task 3: Tek dosya çıktısı
**Files:** Create `tools/build.js`; output `dist/sinav-takip.html` (depoya işlenir, kullanıcı doğrudan alsın).

- [ ] `index.html` içindeki `<link rel=stylesheet>` ve `<script src>` etiketlerini dosya içerikleriyle satır içi yap (`</script` kaçışlı)
- [ ] Playwright ile `dist/sinav-takip.html` üzerinde yükleme akışını tekrar doğrula
- [ ] Commit, push
