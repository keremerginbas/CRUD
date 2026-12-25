<?php
declare(strict_types=1);

namespace BlogPanel\Publisher;

/** Tek bir cPanel hesabında dosya işlemleri için gereken API çağrıları. */
interface CpanelApi
{
    /** UAPI çağrısı; başarısızsa RuntimeException. Dönen dizi UAPI yanıtıdır (status, data, errors). */
    public function uapi(string $module, string $function, array $params = []): array;

    /** cPanel API 2 çağrısı (UAPI karşılığı olmayan Fileman::mkdir ve fileop gibi). */
    public function api2(string $module, string $function, array $params = []): array;

    /** İkili dosyayı (görsel) dizine yükler; aynı adlı dosyanın üzerine yazar. */
    public function uploadFile(string $dir, string $filename, string $bytes, string $mime): void;
}
