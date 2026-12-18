# Sınav Takip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Excel yükleyip sınavları tabloda düzenlemeyi ve özetini görmeyi sağlayan, bir siteye gömülebilir tek sayfalık araç.

**Architecture:** Arayüzden bağımsız saf mantık modülü (`js/cekirdek.js`) + PHP/SQLite sunucu (`api.php`) + görünümleri çizen arayüz betiği. Derleme adımı yok.

**Tech Stack:** Düz HTML/CSS/JS, SheetJS (depoda `js/vendor/xlsx.full.min.js`), testler `node --test`, uçtan uca kontrol Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-sinav-takip-design.md`

## Global Constraints
- Arayüz metinleri Türkçe; tarihler ekranda `GG.AA.YYYY`, depoda `YYYY-AA-GG`.
- Dış ağ isteği yok (font, CDN yok); tüm yollar göreli.
- Tüm CSS seçicileri `#sinav-takip` altında.
- Kullanıcı verisi DOM'a yalnızca `textContent`/`value` ile yazılır (innerHTML yok).
- Sunucu PHP 7.4+ ile uyumlu, yalnız PDO SQLite; ek kurulum yok.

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

### Task 2: Sunucu (api.php)
**Files:** Create `api.php`, `veri/.htaccess`, `tests/api.test.js` (php -S üzerinde fetch ile).

**Interfaces — Produces:** `api.php?islem=<ad>`; yanıt `{tamam:true,...}` ya da `{tamam:false,hata}`; POST gövdesi JSON, başlık `X-CSRF-Token`.
- GET `durum` → `{kurulumGerekli, kullanici:null|{id,kullaniciAdi,ad,rol}, csrf}`
- POST `kurulum` `{kullaniciAdi,ad,sifre}` (yalnız kullanıcı yokken) · `giris` `{kullaniciAdi,sifre}` · `cikis` · `sifre-degistir` `{eski,yeni}`
- GET `sinavlar` → `{satirlar:[{id,okul,tarih,bb,ekstra}], ekSutunlar}` · POST `sinav-kaydet` `{satirlar:[{id?,...}], ekSutunlar?}` → `{satirlar}` · `sinav-sil` `{id}` · `sinav-temizle`
- Yönetici: GET `kullanicilar` · POST `kullanici-ekle` `{kullaniciAdi,ad,sifre,rol}` · `kullanici-sil` `{id}` · `kullanici-sifre` `{id,sifre}`
- Durum kodları: 400 geçersiz girdi, 401 giriş yok, 403 yetki/CSRF, 429 çok deneme. Şifre en az 8 karakter. Roller `yonetici`|`kullanici`.

- [ ] API testlerini yaz, çalıştır → FAIL
- [ ] Uygula → PASS
- [ ] Commit

### Task 3: Arayüz
**Files:** Create `index.html`, `css/stil.css`, `js/api.js`, `js/uygulama.js`, `js/vendor/xlsx.full.min.js`; replace `README.md`.

- Görünümler: giriş (tanıtım + giriş formu; kullanıcı yoksa ilk yönetici formu), panel, sınavlar, kullanıcılar (yalnız yönetici). Üstte kullanıcı adı ve Çıkış.
- Panel: Toplam Sınav, Önümüzdeki 7 Gün, Geçmiş Sınav kutuları, BB durumu sayıları, Yaklaşan Sınavlar.
- Sınavlar: Excel Yükle, Satır Ekle, Excel İndir, arama; hücreler `input`, değişince sunucuya kaydolur; satır Sil ve Tümünü Sil onay ister.
- Kullanıcılar: liste, kullanıcı ekle formu, şifre sıfırla, sil.

- [ ] Uygula
- [ ] Playwright ile doğrula: kurulum → giriş → xlsx yükle → düzenle + yenile kalıcı → panel sayıları → tekrar yükleme çoğaltmaz → `<script>` çalışmaz → kullanıcı ekle → o kullanıcıyla giriş, Kullanıcılar sekmesi yok → çıkış; 375px
- [ ] Commit, push
