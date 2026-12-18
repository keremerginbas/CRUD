<?php
/**
 * Sınav Takip — sunucu tarafı.
 * Tek dosya: giriş/çıkış, kullanıcılar ve sınav verisi. Veriler veri/ klasöründeki
 * SQLite dosyasında durur. PHP 7.4 ve üzeri, PDO SQLite gerekir.
 */
declare(strict_types=1);

const SIFRE_EN_AZ = 8;
const SIFRE_EN_COK = 200;
const DENEME_SINIRI = 5;
const DENEME_SURESI = 900; // saniye
const SATIR_SINIRI = 50000;
const EK_SUTUN_SINIRI = 60;
const GOVDE_SINIRI = 67108864; // 64 MB

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

class IstekHatasi extends Exception {}

function yanit(array $veri, int $kod = 200): void
{
    http_response_code($kod);
    echo json_encode(['tamam' => $kod < 400] + $veri, JSON_UNESCAPED_UNICODE);
    exit;
}

function hata(string $mesaj, int $kod = 400): void
{
    throw new IstekHatasi($mesaj, $kod);
}

function veriDizini(): string
{
    $ozel = getenv('SINAV_VERI_DIZINI');
    return $ozel ? rtrim($ozel, '/\\') : __DIR__ . '/veri';
}

function vt(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    if (!in_array('sqlite', PDO::getAvailableDrivers(), true)) {
        hata('Sunucuda PDO SQLite açık değil. Barındırma panelinden pdo_sqlite eklentisini açın.', 500);
    }
    $dizin = veriDizini();
    if (!is_dir($dizin) && !@mkdir($dizin, 0700, true)) {
        hata('"veri" klasörü oluşturulamadı.', 500);
    }
    if (!is_writable($dizin)) {
        hata('"veri" klasörüne yazılamıyor. Klasörün yazma iznini açın.', 500);
    }
    if (!file_exists($dizin . '/.htaccess')) {
        file_put_contents($dizin . '/.htaccess', "Require all denied\nDeny from all\n");
    }
    // Dosya adı tahmin edilemesin diye rastgele; .htaccess'i tanımayan sunucularda da korur.
    $dosyalar = glob($dizin . '/sinav-*.sqlite');
    $yol = $dosyalar ? $dosyalar[0] : $dizin . '/sinav-' . bin2hex(random_bytes(16)) . '.sqlite';

    $pdo = new PDO('sqlite:' . $yol, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA busy_timeout = 5000');
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('CREATE TABLE IF NOT EXISTS kullanicilar (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kullanici_adi TEXT NOT NULL UNIQUE,
        ad TEXT NOT NULL,
        sifre_hash TEXT NOT NULL,
        rol TEXT NOT NULL,
        olusturuldu TEXT NOT NULL
    )');
    $pdo->exec('CREATE TABLE IF NOT EXISTS sinavlar (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        hucreler TEXT NOT NULL,
        guncelleyen INTEGER,
        guncellendi TEXT NOT NULL
    )');
    $pdo->exec('CREATE TABLE IF NOT EXISTS ayarlar (anahtar TEXT PRIMARY KEY, deger TEXT NOT NULL)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS denemeler (anahtar TEXT PRIMARY KEY, sayi INTEGER NOT NULL, ilk INTEGER NOT NULL)');
    return $pdo;
}

function sorgu(string $sql, array $p = []): PDOStatement
{
    $s = vt()->prepare($sql);
    $s->execute($p);
    return $s;
}

function oturumBaslat(): void
{
    $guvenli = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    session_name('SINAVTAKIP');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $guvenli,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_start();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
}

function sifreIzi(string $hash): string
{
    return substr(hash('sha256', $hash), 0, 16);
}

function disKullanici(array $k): array
{
    return ['id' => (int) $k['id'], 'kullaniciAdi' => $k['kullanici_adi'], 'ad' => $k['ad'], 'rol' => $k['rol']];
}

/** Oturumdaki kullanıcıyı her istekte veritabanından doğrular (silinmiş ya da şifresi değişmişse düşer). */
function simdikiKullanici(): ?array
{
    if (empty($_SESSION['kid'])) {
        return null;
    }
    $k = sorgu('SELECT * FROM kullanicilar WHERE id = ?', [$_SESSION['kid']])->fetch();
    if (!$k || !hash_equals(sifreIzi($k['sifre_hash']), (string) ($_SESSION['iz'] ?? ''))) {
        unset($_SESSION['kid'], $_SESSION['iz']);
        return null;
    }
    return $k;
}

function oturumAc(array $k): void
{
    session_regenerate_id(true);
    $_SESSION['kid'] = (int) $k['id'];
    $_SESSION['iz'] = sifreIzi($k['sifre_hash']);
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

function girisGerekli(): array
{
    $k = simdikiKullanici();
    if (!$k) {
        hata('Önce giriş yapın.', 401);
    }
    return $k;
}

function yoneticiGerekli(): array
{
    $k = girisGerekli();
    if ($k['rol'] !== 'yonetici') {
        hata('Bu işlem için yönetici olmanız gerekir.', 403);
    }
    return $k;
}

function govde(): array
{
    $ham = file_get_contents('php://input', false, null, 0, GOVDE_SINIRI + 1);
    if (strlen((string) $ham) > GOVDE_SINIRI) {
        hata('Gönderilen veri çok büyük.', 413);
    }
    $veri = json_decode((string) $ham, true);
    if (!is_array($veri)) {
        hata('Gönderilen veri okunamadı.');
    }
    return $veri;
}

function yazi($v, int $enCok, string $alan): string
{
    if ($v === null) {
        return '';
    }
    if (!is_string($v) && !is_int($v) && !is_float($v)) {
        hata($alan . ' geçersiz.');
    }
    $s = trim((string) $v);
    if (mb_strlen($s, 'UTF-8') > $enCok) {
        hata($alan . ' en çok ' . $enCok . ' karakter olabilir.');
    }
    return $s;
}

function kullaniciAdiDuzelt($v): string
{
    $s = strtolower(yazi($v, 64, 'Kullanıcı adı'));
    if (!preg_match('/^[a-z0-9._-]{3,32}$/', $s)) {
        hata('Kullanıcı adı 3-32 karakter olmalı; yalnızca harf (Türkçe karakter olmadan), rakam, nokta, tire kullanın.');
    }
    return $s;
}

function sifreDenetle($v): string
{
    if (!is_string($v) || strlen($v) < SIFRE_EN_AZ) {
        hata('Şifre en az ' . SIFRE_EN_AZ . ' karakter olmalı.');
    }
    if (strlen($v) > SIFRE_EN_COK) {
        hata('Şifre çok uzun.');
    }
    return $v;
}

function adDenetle($v): string
{
    $ad = yazi($v, 80, 'Ad');
    if ($ad === '') {
        hata('Ad boş olamaz.');
    }
    return $ad;
}

function kullaniciEkle(array $g, string $rol): array
{
    $kadi = kullaniciAdiDuzelt($g['kullaniciAdi'] ?? null);
    $ad = adDenetle($g['ad'] ?? null);
    $sifre = sifreDenetle($g['sifre'] ?? null);
    if (sorgu('SELECT 1 FROM kullanicilar WHERE kullanici_adi = ?', [$kadi])->fetch()) {
        hata('Bu kullanıcı adı zaten var.');
    }
    sorgu(
        'INSERT INTO kullanicilar (kullanici_adi, ad, sifre_hash, rol, olusturuldu) VALUES (?, ?, ?, ?, ?)',
        [$kadi, $ad, password_hash($sifre, PASSWORD_DEFAULT), $rol, gmdate('c')]
    );
    return sorgu('SELECT * FROM kullanicilar WHERE kullanici_adi = ?', [$kadi])->fetch();
}

function sutunlariOku(): array
{
    $r = sorgu("SELECT deger FROM ayarlar WHERE anahtar = 'sutunlar'")->fetch();
    $l = $r ? json_decode($r['deger'], true) : [];
    return is_array($l) ? array_values($l) : [];
}

function rolleriOku(): array
{
    $r = sorgu("SELECT deger FROM ayarlar WHERE anahtar = 'roller'")->fetch();
    $v = $r ? json_decode($r['deger'], true) : [];
    $v = is_array($v) ? $v : [];
    return [
        'etiket' => is_string($v['etiket'] ?? null) ? $v['etiket'] : '',
        'tarih' => is_string($v['tarih'] ?? null) ? $v['tarih'] : '',
        'durum' => is_string($v['durum'] ?? null) ? $v['durum'] : '',
    ];
}

function sinavSatiri(array $r): array
{
    $h = json_decode($r['hucreler'], true);
    return ['id' => (int) $r['id'], 'hucreler' => (object) (is_array($h) ? $h : [])];
}

function hucrelerDenetle($h): array
{
    if (!is_array($h)) {
        hata('Satır hücreleri geçersiz.');
    }
    if (count($h) > EK_SUTUN_SINIRI) {
        hata('Bir satırda en çok ' . EK_SUTUN_SINIRI . ' sütun olabilir.');
    }
    $temiz = [];
    foreach ($h as $ad => $deger) {
        $ad = yazi((string) $ad, 80, 'Sütun adı');
        if ($ad !== '') {
            $temiz[$ad] = yazi($deger, 1000, 'Hücre');
        }
    }
    return $temiz;
}

function sutunlarDenetle($l): array
{
    if (!is_array($l)) {
        hata('Sütun listesi geçersiz.');
    }
    $temiz = [];
    foreach ($l as $ad) {
        $ad = yazi($ad, 80, 'Sütun adı');
        if ($ad !== '' && !in_array($ad, $temiz, true)) {
            $temiz[] = $ad;
        }
    }
    if (count($temiz) > EK_SUTUN_SINIRI) {
        hata('En çok ' . EK_SUTUN_SINIRI . ' sütun olabilir.');
    }
    return $temiz;
}

function rolleriDuzelt($r, array $sutunlar): array
{
    $r = is_array($r) ? $r : [];
    $sec = function ($k) use ($r, $sutunlar) {
        $v = is_string($r[$k] ?? null) ? trim($r[$k]) : '';
        return ($v !== '' && in_array($v, $sutunlar, true)) ? $v : '';
    };
    return ['etiket' => $sec('etiket'), 'tarih' => $sec('tarih'), 'durum' => $sec('durum')];
}

function denemeAnahtari(string $kadi): string
{
    return hash('sha256', $kadi . '|' . ($_SERVER['REMOTE_ADDR'] ?? ''));
}

function islemYap(string $islem, string $yontem): array
{
    $okuma = ['durum', 'sinavlar', 'kullanicilar'];
    // Yalnızca GET (okuma) ve POST (yazma) kabul edilir; başka yöntem CSRF'i atlayamasın.
    if (!in_array($yontem, ['GET', 'POST'], true)) {
        hata('Böyle bir işlem yok.', 404);
    }
    if (in_array($islem, $okuma, true) !== ($yontem === 'GET')) {
        hata('Böyle bir işlem yok.', 404);
    }
    if ($yontem === 'POST') {
        $gelen = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
        if ($gelen === '' || !hash_equals($_SESSION['csrf'], $gelen)) {
            hata('Oturum doğrulanamadı. Sayfayı yenileyip tekrar deneyin.', 403);
        }
    }

    switch ($islem) {
        case 'durum':
            $k = simdikiKullanici();
            return [
                'kurulumGerekli' => (int) sorgu('SELECT COUNT(*) FROM kullanicilar')->fetchColumn() === 0,
                'kullanici' => $k ? disKullanici($k) : null,
                'csrf' => $_SESSION['csrf'],
            ];

        case 'kurulum':
            $g = govde();
            vt()->exec('BEGIN IMMEDIATE');
            if ((int) sorgu('SELECT COUNT(*) FROM kullanicilar')->fetchColumn() > 0) {
                hata('Kurulum zaten yapılmış. Giriş yapın.', 403);
            }
            $k = kullaniciEkle($g, 'yonetici');
            vt()->exec('COMMIT');
            oturumAc($k);
            return ['kullanici' => disKullanici($k), 'csrf' => $_SESSION['csrf']];

        case 'giris':
            $g = govde();
            $kadi = strtolower(trim((string) (is_string($g['kullaniciAdi'] ?? null) ? $g['kullaniciAdi'] : '')));
            $sifre = is_string($g['sifre'] ?? null) ? $g['sifre'] : '';
            $anahtar = denemeAnahtari($kadi);
            $simdi = time();
            sorgu('DELETE FROM denemeler WHERE ilk < ?', [$simdi - DENEME_SURESI]);
            $d = sorgu('SELECT sayi FROM denemeler WHERE anahtar = ?', [$anahtar])->fetch();
            if ($d && (int) $d['sayi'] >= DENEME_SINIRI) {
                hata('Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.', 429);
            }
            $k = sorgu('SELECT * FROM kullanicilar WHERE kullanici_adi = ?', [$kadi])->fetch();
            // Kullanıcı yoksa da aynı süre harcansın diye sahte bir özetle karşılaştır.
            $hash = $k ? $k['sifre_hash'] : '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';
            $dogru = strlen($sifre) <= SIFRE_EN_COK && password_verify($sifre, $hash);
            if (!$k || !$dogru) {
                sorgu(
                    'INSERT INTO denemeler (anahtar, sayi, ilk) VALUES (?, 1, ?)
                     ON CONFLICT(anahtar) DO UPDATE SET sayi = sayi + 1',
                    [$anahtar, $simdi]
                );
                hata('Kullanıcı adı ya da şifre yanlış.', 401);
            }
            sorgu('DELETE FROM denemeler WHERE anahtar = ?', [$anahtar]);
            if (password_needs_rehash($k['sifre_hash'], PASSWORD_DEFAULT)) {
                $k['sifre_hash'] = password_hash($sifre, PASSWORD_DEFAULT);
                sorgu('UPDATE kullanicilar SET sifre_hash = ? WHERE id = ?', [$k['sifre_hash'], $k['id']]);
            }
            oturumAc($k);
            return ['kullanici' => disKullanici($k), 'csrf' => $_SESSION['csrf']];

        case 'cikis':
            unset($_SESSION['kid'], $_SESSION['iz']);
            session_regenerate_id(true);
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
            return ['csrf' => $_SESSION['csrf']];

        case 'sifre-degistir':
            $k = girisGerekli();
            $g = govde();
            if (!is_string($g['eski'] ?? null) || !password_verify($g['eski'], $k['sifre_hash'])) {
                hata('Eski şifre yanlış.');
            }
            $yeni = password_hash(sifreDenetle($g['yeni'] ?? null), PASSWORD_DEFAULT);
            sorgu('UPDATE kullanicilar SET sifre_hash = ? WHERE id = ?', [$yeni, $k['id']]);
            $_SESSION['iz'] = sifreIzi($yeni);
            return [];

        case 'sinavlar':
            girisGerekli();
            $satirlar = array_map('sinavSatiri', sorgu('SELECT * FROM sinavlar ORDER BY id')->fetchAll());
            return ['satirlar' => $satirlar, 'sutunlar' => sutunlariOku(), 'roller' => rolleriOku()];

        case 'sinav-kaydet':
            $k = girisGerekli();
            $g = govde();
            $gelen = $g['satirlar'] ?? null;
            if (!is_array($gelen) || count($gelen) > SATIR_SINIRI) {
                hata('Sınav listesi geçersiz ya da çok uzun (en çok ' . SATIR_SINIRI . ' satır).');
            }
            $temiz = [];
            foreach (array_values($gelen) as $s) {
                if (!is_array($s)) {
                    hata('Sınav satırı geçersiz.');
                }
                $id = $s['id'] ?? null;
                if ($id !== null && !is_int($id)) {
                    hata('Sınav numarası geçersiz.');
                }
                $temiz[] = ['id' => $id, 'hucreler' => hucrelerDenetle($s['hucreler'] ?? [])];
            }
            vt()->exec('BEGIN IMMEDIATE');
            $sutunlar = sutunlariOku();
            foreach (sutunlarDenetle($g['sutunlar'] ?? []) as $ad) {
                if (!in_array($ad, $sutunlar, true)) {
                    $sutunlar[] = $ad;
                }
            }
            if (count($sutunlar) > EK_SUTUN_SINIRI) {
                hata('En çok ' . EK_SUTUN_SINIRI . ' sütun olabilir.');
            }
            sorgu("INSERT OR REPLACE INTO ayarlar (anahtar, deger) VALUES ('sutunlar', ?)", [json_encode($sutunlar, JSON_UNESCAPED_UNICODE)]);
            if (array_key_exists('roller', $g)) {
                sorgu("INSERT OR REPLACE INTO ayarlar (anahtar, deger) VALUES ('roller', ?)", [json_encode(rolleriDuzelt($g['roller'], $sutunlar), JSON_UNESCAPED_UNICODE)]);
            }
            $simdi = gmdate('c');
            $kimlikler = [];
            foreach ($temiz as $s) {
                $hucreler = json_encode((object) $s['hucreler'], JSON_UNESCAPED_UNICODE);
                if ($s['id'] === null) {
                    sorgu('INSERT INTO sinavlar (hucreler, guncelleyen, guncellendi) VALUES (?, ?, ?)', [$hucreler, $k['id'], $simdi]);
                    $kimlikler[] = (int) vt()->lastInsertId();
                } else {
                    $n = sorgu('UPDATE sinavlar SET hucreler = ?, guncelleyen = ?, guncellendi = ? WHERE id = ?', [$hucreler, $k['id'], $simdi, $s['id']])->rowCount();
                    if ($n === 0) {
                        hata('Düzenlenen kayıt artık yok (başka biri silmiş olabilir). Sayfayı yenileyin.');
                    }
                    $kimlikler[] = $s['id'];
                }
            }
            vt()->exec('COMMIT');
            $sonuc = [];
            foreach ($kimlikler as $id) {
                $sonuc[] = sinavSatiri(sorgu('SELECT * FROM sinavlar WHERE id = ?', [$id])->fetch());
            }
            return ['satirlar' => $sonuc, 'sutunlar' => $sutunlar, 'roller' => rolleriOku()];

        case 'roller-kaydet':
            girisGerekli();
            $g = govde();
            $roller = rolleriDuzelt($g['roller'] ?? null, sutunlariOku());
            sorgu("INSERT OR REPLACE INTO ayarlar (anahtar, deger) VALUES ('roller', ?)", [json_encode($roller, JSON_UNESCAPED_UNICODE)]);
            return ['roller' => $roller];

        case 'sinav-sil':
            girisGerekli();
            $g = govde();
            if (!is_int($g['id'] ?? null)) {
                hata('Sınav numarası geçersiz.');
            }
            sorgu('DELETE FROM sinavlar WHERE id = ?', [$g['id']]);
            return [];

        case 'sinav-temizle':
            yoneticiGerekli();
            vt()->exec('BEGIN IMMEDIATE');
            vt()->exec('DELETE FROM sinavlar');
            vt()->exec("DELETE FROM ayarlar WHERE anahtar IN ('sutunlar', 'roller')");
            vt()->exec('COMMIT');
            return [];

        case 'kullanicilar':
            yoneticiGerekli();
            return ['kullanicilar' => array_map('disKullanici', sorgu('SELECT * FROM kullanicilar ORDER BY id')->fetchAll())];

        case 'kullanici-ekle':
            yoneticiGerekli();
            $g = govde();
            $rol = $g['rol'] ?? 'kullanici';
            if (!in_array($rol, ['yonetici', 'kullanici'], true)) {
                hata('Rol geçersiz.');
            }
            vt()->exec('BEGIN IMMEDIATE');
            $k = kullaniciEkle($g, $rol);
            vt()->exec('COMMIT');
            return ['kullanici' => disKullanici($k)];

        case 'kullanici-sil':
            $ben = yoneticiGerekli();
            $g = govde();
            if (!is_int($g['id'] ?? null)) {
                hata('Kullanıcı numarası geçersiz.');
            }
            if ($g['id'] === (int) $ben['id']) {
                hata('Kendi hesabınızı silemezsiniz.');
            }
            sorgu('DELETE FROM kullanicilar WHERE id = ?', [$g['id']]);
            return [];

        case 'kullanici-sifre':
            yoneticiGerekli();
            $g = govde();
            if (!is_int($g['id'] ?? null)) {
                hata('Kullanıcı numarası geçersiz.');
            }
            $yeni = password_hash(sifreDenetle($g['sifre'] ?? null), PASSWORD_DEFAULT);
            $n = sorgu('UPDATE kullanicilar SET sifre_hash = ? WHERE id = ?', [$yeni, $g['id']])->rowCount();
            if ($n === 0) {
                hata('Kullanıcı bulunamadı.');
            }
            if ($g['id'] === (int) $_SESSION['kid']) {
                $_SESSION['iz'] = sifreIzi($yeni);
            }
            return [];
    }
    hata('Böyle bir işlem yok.', 404);
}

try {
    oturumBaslat();
    $sonuc = islemYap((string) ($_GET['islem'] ?? ''), $_SERVER['REQUEST_METHOD'] ?? 'GET');
    yanit($sonuc);
} catch (IstekHatasi $e) {
    if (isset($pdo) || true) {
        try {
            if (vt()->inTransaction()) {
                vt()->exec('ROLLBACK');
            }
        } catch (Throwable $yoksay) {
        }
    }
    yanit(['hata' => $e->getMessage()], $e->getCode() ?: 400);
} catch (Throwable $e) {
    error_log('Sınav Takip: ' . $e->getMessage());
    try {
        vt()->exec('ROLLBACK');
    } catch (Throwable $yoksay) {
    }
    yanit(['hata' => 'Sunucuda bir sorun oluştu. Biraz sonra tekrar deneyin.'], 500);
}
