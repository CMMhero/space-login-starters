<?php

namespace App\Services;

use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Sign in with Space: OIDC authorization code + PKCE (S256), confidential client (client_secret_basic).
 * Pending login state and the signed-in user live in Laravel's session.
 */
final class SpaceOidc
{
    private const PENDING = 'space.pending';

    private const USER = 'space.user';

    private const EXPIRES = 'space.expires';

    public static function configured(): bool
    {
        foreach (['base_url', 'issuer', 'client_id', 'client_secret'] as $key) {
            if (trim((string) config("space.$key")) === '') {
                return false;
            }
        }

        return true;
    }

    public static function redirectUri(): string
    {
        return config('space.base_url').'/api/auth/callback';
    }

    /** Where `$path` (already checked by safeNext) lives on this app's public origin. */
    public static function absolute(string $path): string
    {
        return config('space.base_url').$path;
    }

    /** The signed-in user, or null (also when the one-hour window has passed). */
    public static function user(Session $session): ?array
    {
        $user = $session->get(self::USER);
        if (! $user || (int) $session->get(self::EXPIRES, 0) < now()->getTimestamp()) {
            $session->forget([self::USER, self::EXPIRES]);

            return null;
        }

        return $user;
    }

    public static function signOut(Session $session): void
    {
        $session->invalidate();
    }

    /** Builds the authorize URL and keeps state, nonce, verifier and `next` in the session. */
    public function begin(Session $session, ?string $next): string
    {
        $conf = $this->discovery();
        $verifier = self::b64url(random_bytes(48));
        $pending = [
            'state' => bin2hex(random_bytes(16)),
            'nonce' => bin2hex(random_bytes(16)),
            'verifier' => $verifier,
            'next' => self::safeNext($next),
            'at' => now()->getTimestamp(),
        ];
        $session->put(self::PENDING, $pending);

        return $conf['authorization_endpoint'].'?'.http_build_query([
            'response_type' => 'code',
            'client_id' => config('space.client_id'),
            'redirect_uri' => self::redirectUri(),
            'scope' => 'openid profile email',
            'state' => $pending['state'],
            'nonce' => $pending['nonce'],
            'code_challenge' => self::b64url(hash('sha256', $verifier, true)),
            'code_challenge_method' => 'S256',
        ], '', '&', PHP_QUERY_RFC3986);
    }

    /**
     * Finishes sign-in: pending state (single use), state, iss, code exchange, ID token.
     * On success the session id is regenerated and the user stored.
     *
     * @param  array<string,mixed>  $query  the callback's query string
     * @return string the safe path to send the browser to
     *
     * @throws SpaceAuthException
     */
    public function complete(Session $session, array $query): string
    {
        $pending = $session->pull(self::PENDING); // single use: a replayed callback finds nothing
        if (! is_array($pending) || ($pending['at'] ?? 0) < now()->getTimestamp() - (int) config('space.pending_ttl')) {
            throw new SpaceAuthException(SpaceAuthException::EXPIRED);
        }
        if (! empty($query['error'])) {
            throw new SpaceAuthException(SpaceAuthException::DENIED);
        }
        if (! hash_equals($pending['state'], (string) ($query['state'] ?? ''))) {
            throw new SpaceAuthException(SpaceAuthException::STATE);
        }
        // RFC 9207: the authorization response names its issuer.
        if (isset($query['iss']) && rtrim((string) $query['iss'], '/') !== config('space.issuer')) {
            throw new SpaceAuthException(SpaceAuthException::STATE, 'Unexpected iss');
        }
        if (empty($query['code']) || ! is_string($query['code'])) {
            throw new SpaceAuthException(SpaceAuthException::UPSTREAM, 'No code');
        }

        $conf = $this->discovery();
        try {
            $tokens = Http::asForm()
                ->withBasicAuth(rawurlencode((string) config('space.client_id')), rawurlencode((string) config('space.client_secret')))
                ->acceptJson()->timeout(10)
                ->post($conf['token_endpoint'], [
                    'grant_type' => 'authorization_code',
                    'code' => $query['code'],
                    'redirect_uri' => self::redirectUri(),
                    'code_verifier' => $pending['verifier'],
                ])->throw()->json();
        } catch (Throwable $e) {
            throw new SpaceAuthException(SpaceAuthException::UPSTREAM, 'Token exchange failed', $e);
        }

        $claims = $this->verifyIdToken((string) ($tokens['id_token'] ?? ''), $conf, $pending['nonce']);

        // New session id on privilege change: no session fixation.
        $session->regenerate();
        $user = [
            'id' => (string) $claims['sub'], // key users on this, never on email
            'name' => (string) ($claims['name'] ?? $claims['preferred_username'] ?? ''),
            'email' => (string) ($claims['email'] ?? ''),
            'role' => self::mapRole($claims['role'] ?? null),
        ];
        if (! empty($claims['picture']) && is_string($claims['picture'])) {
            $user['picture'] = $claims['picture'];
        }
        $session->put(self::USER, $user);
        $session->put(self::EXPIRES, now()->getTimestamp() + (int) config('space.session_ttl'));

        return $pending['next'];
    }

    /** Provider role key to app role; anything unknown is the lowest role, never higher. */
    public static function mapRole(mixed $key): string
    {
        $map = config('space.roles');

        return is_string($key) && isset($map[$key]) ? $map[$key] : config('space.default_role');
    }

    /** Only a path inside this app: starts with a single "/", no backslash, no control characters, no scheme or host. */
    public static function safeNext(?string $p): string
    {
        $p = (string) $p;
        if ($p === '' || $p[0] !== '/' || str_starts_with($p, '//') || str_contains($p, '\\') || preg_match('/[\x00-\x1f\x7f]/', $p)) {
            return '/';
        }
        $parts = parse_url($p);
        if ($parts === false || isset($parts['scheme']) || isset($parts['host'])) {
            return '/';
        }

        return $p;
    }

    /** @return array<string,mixed> */
    private function discovery(): array
    {
        $issuer = config('space.issuer');
        $conf = Cache::remember('space.discovery.'.md5($issuer), (int) config('space.discovery_ttl'), function () use ($issuer) {
            try {
                $doc = Http::acceptJson()->timeout(10)->get($issuer.'/.well-known/openid-configuration')->throw()->json();
            } catch (Throwable $e) {
                throw new SpaceAuthException(SpaceAuthException::UPSTREAM, 'Discovery failed', $e);
            }
            $ok = is_array($doc) && rtrim((string) ($doc['issuer'] ?? ''), '/') === $issuer
                && isset($doc['authorization_endpoint'], $doc['token_endpoint'], $doc['jwks_uri']);
            if (! $ok) {
                throw new SpaceAuthException(SpaceAuthException::UPSTREAM, 'Unexpected discovery document');
            }

            return $doc;
        });

        return $conf;
    }

    /** @return array<string,Key> */
    private function keys(array $conf, bool $refresh): array
    {
        $cacheKey = 'space.jwks.'.md5($conf['jwks_uri']);
        if ($refresh) {
            Cache::forget($cacheKey);
        }
        $jwks = Cache::remember($cacheKey, (int) config('space.jwks_ttl'), function () use ($conf) {
            try {
                return Http::acceptJson()->timeout(10)->get($conf['jwks_uri'])->throw()->json();
            } catch (Throwable $e) {
                throw new SpaceAuthException(SpaceAuthException::UPSTREAM, 'JWKS fetch failed', $e);
            }
        });
        try {
            return JWK::parseKeySet($jwks, 'RS256');
        } catch (Throwable $e) {
            Cache::forget($cacheKey);
            throw new SpaceAuthException(SpaceAuthException::TOKEN, 'Unusable JWKS', $e);
        }
    }

    /**
     * RS256 only, key by `kid` (one refetch on an unknown kid), then iss, aud, exp, iat, sub and nonce.
     *
     * @return array<string,mixed>
     */
    private function verifyIdToken(string $jwt, array $conf, string $nonce): array
    {
        $parts = explode('.', $jwt);
        if (count($parts) !== 3) {
            throw new SpaceAuthException(SpaceAuthException::TOKEN, 'Malformed ID token');
        }
        try {
            $header = (array) JWT::jsonDecode(JWT::urlsafeB64Decode($parts[0]));
        } catch (Throwable $e) {
            throw new SpaceAuthException(SpaceAuthException::TOKEN, 'Malformed ID token', $e);
        }
        // Pin the algorithm: never let the token pick "none" or HS256.
        if (($header['alg'] ?? null) !== 'RS256' || ! isset($header['kid']) || ! is_string($header['kid'])) {
            throw new SpaceAuthException(SpaceAuthException::TOKEN, 'Unexpected token header');
        }

        $keys = $this->keys($conf, false);
        if (! isset($keys[$header['kid']])) {
            $keys = $this->keys($conf, true);
        }
        if (! isset($keys[$header['kid']])) {
            throw new SpaceAuthException(SpaceAuthException::TOKEN, 'No matching signing key');
        }

        $previous = JWT::$leeway;
        JWT::$leeway = (int) config('space.leeway');
        try {
            // Checks the signature plus exp, nbf and iat with the leeway.
            $claims = (array) JWT::decode($jwt, [$header['kid'] => $keys[$header['kid']]]);
        } catch (Throwable $e) {
            throw new SpaceAuthException(SpaceAuthException::TOKEN, $e->getMessage(), $e);
        } finally {
            JWT::$leeway = $previous;
        }

        $aud = (array) ($claims['aud'] ?? []);
        $checks = [
            rtrim((string) ($claims['iss'] ?? ''), '/') === config('space.issuer'),
            in_array(config('space.client_id'), $aud, true),
            isset($claims['exp']) && is_numeric($claims['exp']),
            isset($claims['iat']) && is_numeric($claims['iat']),
            ! empty($claims['sub']) && is_string($claims['sub']),
            hash_equals($nonce, (string) ($claims['nonce'] ?? '')),
        ];
        if (in_array(false, $checks, true)) {
            throw new SpaceAuthException(SpaceAuthException::TOKEN, 'ID token claims rejected');
        }

        return $claims;
    }

    private static function b64url(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }
}
