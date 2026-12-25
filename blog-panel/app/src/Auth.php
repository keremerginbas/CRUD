<?php
declare(strict_types=1);

namespace BlogPanel;

final class Auth
{
    private const MAX_FAILS = 5;
    private const LOCK_SECONDS = 900;

    public static function startSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        session_name('blogpanel');
        session_set_cookie_params([
            'httponly' => true,
            'samesite' => 'Lax',
            'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        ]);
        session_start();
    }

    /** Aynı IP'den 15 dakikada 5 hatalı denemeden sonra kalan kilit süresi (saniye); kilit yoksa 0. */
    public static function lockedFor(string $ip): int
    {
        $state = json_decode(App::settings()->get(self::failKey($ip)), true);
        if (!is_array($state) || ($state['count'] ?? 0) < self::MAX_FAILS) {
            return 0;
        }
        return max(0, (int) $state['since'] + self::LOCK_SECONDS - time());
    }

    public static function attempt(string $username, string $password, string $ip = ''): bool
    {
        if ($ip !== '' && self::lockedFor($ip) > 0) {
            return false;
        }
        $user = App::db()->one('SELECT * FROM users WHERE username = ?', [$username]);
        if (!$user || !password_verify($password, $user['password_hash'])) {
            usleep(random_int(400000, 900000)); // kaba kuvvet denemelerini yavaşlat
            if ($ip !== '') {
                $state = json_decode(App::settings()->get(self::failKey($ip)), true);
                $fresh = !is_array($state) || time() - (int) ($state['since'] ?? 0) > self::LOCK_SECONDS;
                $count = $fresh ? 1 : (int) $state['count'] + 1;
                App::settings()->set(self::failKey($ip), (string) json_encode(['count' => $count, 'since' => $fresh ? time() : (int) $state['since']]));
                if ($count === self::MAX_FAILS) {
                    Logger::error('auth', "Panel girişi $ip için 15 dakika kilitlendi (5 hatalı deneme).");
                }
            }
            return false;
        }
        if ($ip !== '') {
            App::settings()->set(self::failKey($ip), '');
        }
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
        $_SESSION['uid'] = (int) $user['id'];
        $_SESSION['username'] = $user['username'];
        App::db()->update('users', ['last_login_at' => Database::now()], 'id = :id', ['id' => $user['id']]);
        return true;
    }

    public static function require(): void
    {
        self::startSession();
        if (empty($_SESSION['uid'])) {
            if (str_contains($_SERVER['SCRIPT_NAME'] ?? '', '/api/')) {
                json_response(['ok' => false, 'error' => 'Oturum gerekli'], 401);
            }
            redirect('login.php');
        }
    }

    private static function failKey(string $ip): string
    {
        return 'login_fail_' . substr(hash('sha256', $ip), 0, 16);
    }

    public static function logout(): void
    {
        self::startSession();
        $_SESSION = [];
        session_destroy();
    }
}
