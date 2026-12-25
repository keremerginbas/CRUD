<?php
declare(strict_types=1);

namespace BlogPanel;

use BlogPanel\Publisher\CpanelApi;

/**
 * Tek bir cPanel hesabına o hesabın kendi API token'ıyla bağlanır
 * (cPanel > Güvenlik > Manage API Tokens). WHM'de olmayan, başka firmada barındırılan siteler için.
 */
final class CpanelClient implements CpanelApi
{
    private string $base;

    public function __construct(string $host, private string $user, private string $token, private bool $verifySsl = true)
    {
        if (trim($host) === '' || $user === '' || $token === '') {
            throw new \RuntimeException('cPanel adresi, kullanıcı adı ve API token gerekli. Domain ayarlarında girip kaydedin.');
        }
        $this->base = self::normalizeHost($host);
    }

    /** Domain kaydından istemci oluşturur (token şifreli saklanır). */
    public static function forDomain(array $domain): self
    {
        $token = (string) ($domain['cpanel_token'] ?? '');
        return new self(
            (string) ($domain['cpanel_host'] ?? ''),
            (string) ($domain['cpanel_user'] ?? ''),
            $token !== '' ? App::crypto()->decrypt($token) : '',
            (int) ($domain['cpanel_verify_ssl'] ?? 1) === 1,
        );
    }

    /** "sunucu.firma.com", "https://sunucu.firma.com" veya portlu adres → https://sunucu.firma.com:2083 (http için 2082) */
    public static function normalizeHost(string $host): string
    {
        $host = trim($host);
        if (!preg_match('~^https?://~i', $host)) {
            $host = 'https://' . $host;
        }
        $p = parse_url($host);
        if (empty($p['host'])) {
            throw new \RuntimeException('cPanel adresi geçersiz: ' . $host);
        }
        $scheme = strtolower($p['scheme'] ?? 'https');
        return $scheme . '://' . strtolower($p['host']) . ':' . ($p['port'] ?? ($scheme === 'http' ? 2082 : 2083));
    }

    public function uapi(string $module, string $function, array $params = []): array
    {
        $r = $this->post('/execute/' . rawurlencode($module) . '/' . rawurlencode($function), $params);
        $res = $r['json'];
        if (!is_array($res) || !array_key_exists('status', $res)) {
            throw new \RuntimeException("cPanel $module::$function beklenmeyen yanıt döndü (HTTP {$r['status']}).");
        }
        if ((int) $res['status'] !== 1) {
            throw new \RuntimeException("cPanel $module::$function hatası: " . implode('; ', (array) ($res['errors'] ?? ['bilinmiyor'])));
        }
        return $res;
    }

    public function api2(string $module, string $function, array $params = []): array
    {
        $r = $this->post('/json-api/cpanel', [
            'cpanel_jsonapi_user' => $this->user,
            'cpanel_jsonapi_apiversion' => 2,
            'cpanel_jsonapi_module' => $module,
            'cpanel_jsonapi_func' => $function,
        ] + $params);
        $res = is_array($r['json']) ? ($r['json']['cpanelresult'] ?? $r['json']) : null;
        if (!is_array($res)) {
            throw new \RuntimeException("cPanel API2 $module::$function beklenmeyen yanıt döndü (HTTP {$r['status']}).");
        }
        if (!empty($res['error'])) {
            throw new \RuntimeException("cPanel API2 $module::$function hatası: " . $res['error']);
        }
        return $res;
    }

    public function uploadFile(string $dir, string $filename, string $bytes, string $mime): void
    {
        $tmp = tempnam(sys_get_temp_dir(), 'bpimg');
        file_put_contents($tmp, $bytes);
        try {
            $r = $this->send('/execute/Fileman/upload_files', [
                'dir' => $dir, 'overwrite' => '1', 'file-1' => new \CURLFile($tmp, $mime, $filename),
            ], 120);
        } finally {
            @unlink($tmp);
        }
        $res = $r['json'];
        if (!is_array($res) || (int) ($res['status'] ?? 0) !== 1) {
            $msg = is_array($res) ? implode('; ', (array) ($res['errors'] ?? [])) : "HTTP {$r['status']}";
            throw new \RuntimeException('Görsel yüklenemedi: ' . ($msg ?: 'bilinmeyen hata'));
        }
    }

    /** Bağlantıyı ve token'ı doğrular; hesabın ana domainini döndürür. */
    public function ping(): string
    {
        $res = $this->uapi('DomainInfo', 'list_domains');
        return (string) ($res['data']['main_domain'] ?? $this->user);
    }

    private function post(string $path, array $params): array
    {
        return $this->send($path, http_build_query($params), 60);
    }

    /** @param string|array $body form-urlencoded metin ya da multipart alanları */
    private function send(string $path, string|array $body, int $timeout): array
    {
        $ch = curl_init($this->base . $path);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => ["Authorization: cpanel {$this->user}:{$this->token}"],
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_USERAGENT => 'BlogPanel/1.0',
        ];
        if (!$this->verifySsl) {
            $opts[CURLOPT_SSL_VERIFYPEER] = false;
            $opts[CURLOPT_SSL_VERIFYHOST] = 0;
        }
        curl_setopt_array($ch, $opts);
        $resp = curl_exec($ch);
        $err = curl_error($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($resp === false) {
            throw new \RuntimeException("cPanel'e bağlanılamadı ({$this->base}): $err");
        }
        if ($status === 401 || $status === 403) {
            throw new \RuntimeException('cPanel yetkilendirme hatası: kullanıcı adı veya API token hatalı (ya da token\'ın süresi dolmuş).');
        }
        return ['status' => $status, 'json' => json_decode((string) $resp, true)];
    }
}
