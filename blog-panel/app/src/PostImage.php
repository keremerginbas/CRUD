<?php
declare(strict_types=1);

namespace BlogPanel;

/** n8n'den base64 gelen öne çıkan görseli doğrular. */
final class PostImage
{
    private const MAX_BYTES = 8 * 1024 * 1024;

    /**
     * @param mixed $payload ['b64' => base64, 'alt' => alt metni]
     * @return array{bytes:string, ext:string, mime:string, width:int, height:int, alt:string, filename:string}|null
     */
    public static function fromPayload(mixed $payload, string $slug, string $fallbackAlt): ?array
    {
        if (!is_array($payload) || empty($payload['b64']) || !is_string($payload['b64'])) {
            return null;
        }
        $bytes = base64_decode($payload['b64'], true);
        if ($bytes === false || $bytes === '') {
            throw new \RuntimeException('Görsel verisi geçerli base64 değil.');
        }
        if (strlen($bytes) > self::MAX_BYTES) {
            throw new \RuntimeException('Görsel 8 MB sınırını aşıyor.');
        }
        [$ext, $mime] = match (true) {
            str_starts_with($bytes, "RIFF") && substr($bytes, 8, 4) === 'WEBP' => ['webp', 'image/webp'],
            str_starts_with($bytes, "\x89PNG\r\n\x1a\n") => ['png', 'image/png'],
            str_starts_with($bytes, "\xFF\xD8\xFF") => ['jpg', 'image/jpeg'],
            default => throw new \RuntimeException('Görsel türü desteklenmiyor (yalnızca WebP, PNG, JPEG).'),
        };
        $size = @getimagesizefromstring($bytes);
        if (!$size || $size[0] < 200 || $size[1] < 100) {
            throw new \RuntimeException('Görsel okunamadı veya çok küçük.');
        }
        $alt = trim(strip_tags((string) ($payload['alt'] ?? ''))) ?: $fallbackAlt;

        return [
            'bytes' => $bytes, 'ext' => $ext, 'mime' => $mime, 'width' => (int) $size[0], 'height' => (int) $size[1],
            'alt' => mb_substr($alt, 0, 200), 'filename' => $slug . '.' . $ext,
        ];
    }

    public const WIDTH = 1536;
    public const HEIGHT = 1024;
    private const MAX_UPLOAD = 20 * 1024 * 1024;

    /**
     * Panelden yüklenen kapak görselini hazırlar: telefon fotoğraflarının yönünü düzeltir, ortadan 3:2 kırpar,
     * en fazla 1536×1024'e küçültür ve WebP'ye (GD'de WebP yoksa JPEG'e) çevirir. GD hiç yoksa dosya olduğu gibi kullanılır.
     *
     * @return array{bytes:string, ext:string, mime:string, width:int, height:int, alt:string, filename:string}
     */
    public static function fromUpload(string $path, string $slug, string $alt): array
    {
        $bytes = is_file($path) ? (string) file_get_contents($path) : '';
        if ($bytes === '') {
            throw new \RuntimeException('Görsel yüklenemedi.');
        }
        if (strlen($bytes) > self::MAX_UPLOAD) {
            throw new \RuntimeException('Görsel 20 MB sınırını aşıyor.');
        }
        $ext = match (true) {
            str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP' => 'webp',
            str_starts_with($bytes, "\x89PNG\r\n\x1a\n") => 'png',
            str_starts_with($bytes, "\xFF\xD8\xFF") => 'jpg',
            default => throw new \RuntimeException('Görsel türü desteklenmiyor (JPG, PNG veya WebP yükleyin).'),
        };
        $alt = mb_substr(trim(strip_tags($alt)), 0, 200);
        if (!function_exists('imagecreatefromstring')) {
            if (strlen($bytes) > self::MAX_BYTES) {
                throw new \RuntimeException('Görsel 8 MB sınırını aşıyor (sunucuda GD olmadığı için küçültülemedi).');
            }
            return self::fromPayload(['b64' => base64_encode($bytes), 'alt' => $alt], $slug, $alt ?: $slug);
        }
        $src = @imagecreatefromstring($bytes);
        if (!$src) {
            throw new \RuntimeException('Görsel okunamadı.');
        }
        $src = self::orient($src, $bytes, $ext);
        [$w, $h] = [imagesx($src), imagesy($src)];
        // ortadan 3:2 kırp
        $ratio = self::WIDTH / self::HEIGHT;
        [$cw, $ch] = $w / $h > $ratio ? [(int) round($h * $ratio), $h] : [$w, (int) round($w / $ratio)];
        if ($cw < 600) {
            throw new \RuntimeException("Görsel çok küçük ({$w}×{$h}); en az 600 piksel genişlikte bir görsel yükleyin.");
        }
        $tw = min(self::WIDTH, $cw);
        $th = (int) round($tw / $ratio);
        $dst = imagecreatetruecolor($tw, $th);
        imagecopyresampled($dst, $src, 0, 0, (int) (($w - $cw) / 2), (int) (($h - $ch) / 2), $tw, $th, $cw, $ch);
        ob_start();
        $webp = function_exists('imagewebp') && imagewebp($dst, null, 82);
        if (!$webp) {
            ob_clean();
            imagejpeg($dst, null, 85);
        }
        $out = (string) ob_get_clean();
        [$ext, $mime] = $webp ? ['webp', 'image/webp'] : ['jpg', 'image/jpeg'];
        return [
            'bytes' => $out, 'ext' => $ext, 'mime' => $mime, 'width' => $tw, 'height' => $th,
            'alt' => $alt, 'filename' => $slug . '.' . $ext,
        ];
    }

    /** JPEG'in EXIF yön bilgisine göre döndürür (telefonla dik çekilmiş fotoğraflar). */
    private static function orient(\GdImage $img, string $bytes, string $ext): \GdImage
    {
        if ($ext !== 'jpg' || !function_exists('exif_read_data')) {
            return $img;
        }
        $exif = @exif_read_data('data://image/jpeg;base64,' . base64_encode($bytes));
        $angle = match ((int) ($exif['Orientation'] ?? 1)) { 3 => 180, 6 => -90, 8 => 90, default => 0 };
        return $angle ? (imagerotate($img, $angle, 0) ?: $img) : $img;
    }
}
