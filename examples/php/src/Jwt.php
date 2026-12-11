<?php
declare(strict_types=1);

namespace App;

use RuntimeException;

/** Verifies an RS256 ID token against a JWKS. No dependencies beyond ext-openssl. */
final class Jwt
{
    /**
     * @param array<string,mixed> $jwks
     * @return array<string,mixed> the verified claims
     */
    public static function verify(string $jwt, array $jwks, string $issuer, string $clientId, string $nonce): array
    {
        $parts = explode('.', $jwt);
        if (count($parts) !== 3) {
            throw new RuntimeException('Malformed ID token');
        }
        [$h, $p, $s] = $parts;
        $header = json_decode(self::b64d($h), true);
        $claims = json_decode(self::b64d($p), true);
        if (!is_array($header) || !is_array($claims)) {
            throw new RuntimeException('Malformed ID token');
        }
        // Pin the algorithm: never trust the token to pick "none" or HS256.
        if (($header['alg'] ?? '') !== 'RS256') {
            throw new RuntimeException('Unexpected token algorithm');
        }

        $key = null;
        foreach ($jwks['keys'] ?? [] as $jwk) {
            if (($jwk['kty'] ?? '') === 'RSA' && ($jwk['kid'] ?? null) === ($header['kid'] ?? null)) {
                $key = $jwk;
                break;
            }
        }
        if (!$key) {
            throw new RuntimeException('No matching signing key');
        }
        $ok = openssl_verify("$h.$p", self::b64d($s), self::pem($key), OPENSSL_ALGO_SHA256);
        if ($ok !== 1) {
            throw new RuntimeException('Bad ID token signature');
        }

        $now = time();
        $aud = (array) ($claims['aud'] ?? []);
        if (rtrim((string) ($claims['iss'] ?? ''), '/') !== rtrim($issuer, '/')) {
            throw new RuntimeException('Wrong issuer');
        }
        if (!in_array($clientId, $aud, true)) {
            throw new RuntimeException('Wrong audience');
        }
        if ((int) ($claims['exp'] ?? 0) + 30 < $now) {
            throw new RuntimeException('ID token expired');
        }
        if (!hash_equals($nonce, (string) ($claims['nonce'] ?? ''))) {
            throw new RuntimeException('Nonce mismatch');
        }
        if (empty($claims['sub'])) {
            throw new RuntimeException('Missing sub');
        }
        return $claims;
    }

    public static function b64d(string $s): string
    {
        return (string) base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true);
    }

    /** Builds a PEM public key from a JWK's modulus and exponent. */
    private static function pem(array $jwk): string
    {
        $int = static function (string $bin): string {
            $bin = ltrim($bin, "\x00");
            if ($bin === '' || ord($bin[0]) > 0x7f) {
                $bin = "\x00" . $bin;
            }
            return "\x02" . self::len($bin) . $bin;
        };
        $rsaKey = "\x30" . self::len($seq = $int(self::b64d($jwk['n'])) . $int(self::b64d($jwk['e']))) . $seq;
        $algo = hex2bin('300d06092a864886f70d0101010500'); // rsaEncryption + NULL
        $bits = "\x03" . self::len("\x00" . $rsaKey) . "\x00" . $rsaKey;
        $spki = "\x30" . self::len($algo . $bits) . $algo . $bits;
        return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
    }

    private static function len(string $s): string
    {
        $n = strlen($s);
        if ($n < 128) {
            return chr($n);
        }
        $b = ltrim(pack('N', $n), "\x00");
        return chr(0x80 | strlen($b)) . $b;
    }
}
