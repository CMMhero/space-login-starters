<?php
declare(strict_types=1);

namespace App;

use RuntimeException;

/**
 * Sign in with Space: OIDC authorization code + PKCE (S256), confidential client.
 * The app session is a native PHP session that lasts one hour (the token lifetime),
 * then the browser goes through Space again, which re-reads the role.
 */
final class Auth
{
    public const SESSION_TTL = 3600;
    /** Roles this app knows, lowest first. Anything else is treated as the lowest. */
    public const ROLES = ['member', 'admin'];

    public static function issuer(): string
    {
        return rtrim(Env::get('SPACE_OIDC_ISSUER', 'https://space.example.com/auth/oidc'), '/');
    }

    public static function redirectUri(): string
    {
        return rtrim(Env::get('APP_BASE_URL'), '/') . '/callback';
    }

    public static function startSession(): void
    {
        session_name('app_session');
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'httponly' => true,
            'samesite' => 'Lax',
            'secure' => str_starts_with(Env::get('APP_BASE_URL'), 'https://'),
        ]);
        session_start();
    }

    /** @return array{id:string,name:string,email:string,role:string}|null */
    public static function user(): ?array
    {
        $u = $_SESSION['user'] ?? null;
        if (!$u || ($_SESSION['expires'] ?? 0) < time()) {
            unset($_SESSION['user'], $_SESSION['expires']);
            return null;
        }
        return $u;
    }

    /** @return array<string,mixed> */
    private static function discovery(): array
    {
        $cache = sys_get_temp_dir() . '/oidc-discovery-' . md5(self::issuer()) . '.json';
        if (is_file($cache) && filemtime($cache) > time() - 3600) {
            return json_decode((string) file_get_contents($cache), true);
        }
        $doc = Http::json(self::issuer() . '/.well-known/openid-configuration');
        if (rtrim((string) ($doc['issuer'] ?? ''), '/') !== self::issuer()) {
            throw new RuntimeException('Unexpected issuer in discovery document');
        }
        file_put_contents($cache, json_encode($doc));
        return $doc;
    }

    /** Builds the Space authorize URL and remembers state, nonce and the PKCE verifier in the session. */
    public static function loginUrl(string $next = '/'): string
    {
        $conf = self::discovery();
        $verifier = rtrim(strtr(base64_encode(random_bytes(48)), '+/', '-_'), '=');
        $_SESSION['oidc'] = [
            'state' => bin2hex(random_bytes(16)),
            'nonce' => bin2hex(random_bytes(16)),
            'verifier' => $verifier,
            'next' => self::safeNext($next),
            'at' => time(),
        ];
        return $conf['authorization_endpoint'] . '?' . http_build_query([
            'response_type' => 'code',
            'client_id' => Env::get('SPACE_CLIENT_ID'),
            'redirect_uri' => self::redirectUri(),
            'scope' => 'openid profile email',
            'state' => $_SESSION['oidc']['state'],
            'nonce' => $_SESSION['oidc']['nonce'],
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='),
            'code_challenge_method' => 'S256',
        ]);
    }

    /**
     * Finishes sign-in: checks state and iss, swaps the code, verifies the ID token, starts the session.
     * @param array<string,mixed> $query the callback's $_GET
     * @return string where to send the browser next
     */
    public static function handleCallback(array $query): string
    {
        $pending = $_SESSION['oidc'] ?? null;
        unset($_SESSION['oidc']);
        if (!$pending || $pending['at'] < time() - 600) {
            throw new RuntimeException('This sign-in expired or did not start here. Try again.');
        }
        if (!empty($query['error'])) {
            throw new RuntimeException('Space did not let you in (' . $query['error'] . ').');
        }
        if (!hash_equals($pending['state'], (string) ($query['state'] ?? ''))) {
            throw new RuntimeException('State mismatch.');
        }
        // RFC 9207: the authorization response names its issuer.
        if (isset($query['iss']) && rtrim((string) $query['iss'], '/') !== self::issuer()) {
            throw new RuntimeException('Unexpected issuer in the response.');
        }
        if (empty($query['code'])) {
            throw new RuntimeException('No sign-in code.');
        }

        $conf = self::discovery();
        $cid = Env::get('SPACE_CLIENT_ID');
        $tokens = Http::json($conf['token_endpoint'], [], [
            'grant_type' => 'authorization_code',
            'code' => (string) $query['code'],
            'redirect_uri' => self::redirectUri(),
            'code_verifier' => $pending['verifier'],
        ], urlencode($cid) . ':' . urlencode(Env::get('SPACE_CLIENT_SECRET'))); // client_secret_basic

        $claims = Jwt::verify((string) ($tokens['id_token'] ?? ''), Http::json($conf['jwks_uri']), self::issuer(), $cid, $pending['nonce']);

        // Space sends the role of *this app*. Unknown roles fall to the lowest, never higher.
        $role = in_array($claims['role'] ?? '', self::ROLES, true) ? $claims['role'] : self::ROLES[0];

        session_regenerate_id(true); // new id on privilege change: no session fixation
        $_SESSION['user'] = [
            'id' => (string) $claims['sub'],               // key users on this, never on email
            'name' => (string) ($claims['name'] ?? $claims['preferred_username'] ?? ''),
            'email' => (string) ($claims['email'] ?? ''),
            'role' => $role,
        ];
        $_SESSION['expires'] = time() + self::SESSION_TTL;
        setcookie('space_signed_out', '', ['expires' => 1, 'path' => '/']);
        return $pending['next'];
    }

    /** Signs out of this app only; the Space session stays alive, as the other internal apps do. */
    public static function logout(): void
    {
        $_SESSION = [];
        session_destroy();
        // Browser-session cookie: stops the auto sign-in bounce until the person clicks the button.
        setcookie('space_signed_out', '1', ['path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    }

    /** Only paths inside this app, never another site. */
    public static function safeNext(?string $p): string
    {
        $p = trim((string) $p);
        if ($p === '' || $p[0] !== '/' || str_starts_with($p, '//') || str_contains($p, '\\') || preg_match('/[\x00-\x1f]/', $p)) {
            return '/';
        }
        return $p;
    }
}
