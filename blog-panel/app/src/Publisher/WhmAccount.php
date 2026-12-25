<?php
declare(strict_types=1);

namespace BlogPanel\Publisher;

use BlogPanel\WhmClient;

/** WHM üzerinden, bayi hesabındaki bir cPanel kullanıcısı adına çalışır. */
final class WhmAccount implements CpanelApi
{
    public function __construct(private WhmClient $whm, private string $cpUser)
    {
        if ($cpUser === '') {
            throw new \RuntimeException('Domain için cPanel kullanıcısı tanımlı değil (WHM senkronizasyonu yapın).');
        }
    }

    public function uapi(string $module, string $function, array $params = []): array
    {
        return $this->whm->uapi($this->cpUser, $module, $function, $params);
    }

    public function api2(string $module, string $function, array $params = []): array
    {
        return $this->whm->api2($this->cpUser, $module, $function, $params);
    }

    public function uploadFile(string $dir, string $filename, string $bytes, string $mime): void
    {
        $this->whm->uploadFile($this->cpUser, $dir, $filename, $bytes, $mime);
    }
}
