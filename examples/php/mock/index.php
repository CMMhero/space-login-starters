<?php
declare(strict_types=1);

/**
 * Local stand-in for Space (an OIDC provider), for trying the flow without real credentials.
 * Same endpoints, same rules: code flow, PKCE S256 required, client_secret_basic, RS256 ID token, `iss` on the redirect.
 * NOT for production: anyone can pick a user.
 *
 *   php -S 127.0.0.1:8011 mock/index.php
 */

const CLIENT_ID = 'demo-client';
const CLIENT_SECRET = 'demo-secret';
const USERS = [
    'alice' => ['sub' => '11111111-1111-4111-8111-111111111111', 'name' => 'Alice Admin', 'email' => 'alice@example.com', 'role' => 'admin'],
    'bob' => ['sub' => '22222222-2222-4222-8222-222222222222', 'name' => 'Bob Member', 'email' => 'bob@example.com', 'role' => 'member'],
];

$base = 'http://' . $_SERVER['HTTP_HOST'];
$iss = "$base/auth/oidc";
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$store = sys_get_temp_dir() . '/mock-space';
@mkdir($store, 0700, true);

$b64 = static fn (string $s): string => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
$json = static function (array $d, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($d);
    exit;
};

$keyFile = "$store/key.pem";
if (!is_file($keyFile)) {
    openssl_pkey_export(openssl_pkey_new(['private_key_bits' => 2048]), $pem);
    file_put_contents($keyFile, $pem);
}
$key = openssl_pkey_get_private(file_get_contents($keyFile));
$details = openssl_pkey_get_details($key)['rsa'];

switch ($path) {
    case '/auth/oidc/.well-known/openid-configuration':
        $json([
            'issuer' => $iss,
            'authorization_endpoint' => "$iss/authorize/",
            'token_endpoint' => "$iss/token/",
            'userinfo_endpoint' => "$iss/userinfo/",
            'jwks_uri' => "$iss/.well-known/jwks.json",
            'code_challenge_methods_supported' => ['S256'],
            'id_token_signing_alg_values_supported' => ['RS256'],
        ]);

    case '/auth/oidc/.well-known/jwks.json':
        $json(['keys' => [['kty' => 'RSA', 'use' => 'sig', 'alg' => 'RS256', 'kid' => 'mock-1', 'n' => $b64($details['n']), 'e' => $b64($details['e'])]]]);

    case '/auth/oidc/authorize/':
        $q = $_GET;
        if (($q['client_id'] ?? '') !== CLIENT_ID || ($q['response_type'] ?? '') !== 'code') {
            $json(['error' => 'invalid_request'], 400);
        }
        if (($q['code_challenge_method'] ?? '') !== 'S256' || empty($q['code_challenge'])) {
            $json(['error' => 'invalid_request', 'error_description' => 'PKCE S256 required'], 400);
        }
        $as = $_GET['as'] ?? null;
        if (!isset(USERS[$as])) { // stands in for the Space sign-in screen
            $links = '';
            foreach (USERS as $name => $u) {
                $links .= '<li><a href="?' . htmlspecialchars(http_build_query($q + ['as' => $name])) . "\">Sign in as {$u['name']} ({$u['role']})</a></li>";
            }
            exit("<!doctype html><meta charset=utf-8><body style='font:16px system-ui;max-width:30rem;margin:12vh auto'><h1>Mock Space</h1><ul>$links</ul>");
        }
        $code = bin2hex(random_bytes(16));
        file_put_contents("$store/$code.json", json_encode([
            'user' => $as, 'challenge' => $q['code_challenge'], 'nonce' => $q['nonce'] ?? '', 'redirect_uri' => $q['redirect_uri'] ?? '', 'at' => time(),
        ]));
        header('Location: ' . $q['redirect_uri'] . '?' . http_build_query(['code' => $code, 'state' => $q['state'] ?? '', 'iss' => $iss]));
        exit;

    case '/auth/oidc/token/':
        [$id, $secret] = [urldecode($_SERVER['PHP_AUTH_USER'] ?? ''), urldecode($_SERVER['PHP_AUTH_PW'] ?? '')];
        if ($id !== CLIENT_ID || !hash_equals(CLIENT_SECRET, $secret)) {
            $json(['error' => 'invalid_client'], 401);
        }
        $f = "$store/" . preg_replace('/\W/', '', (string) ($_POST['code'] ?? 'x')) . '.json';
        $grant = is_file($f) ? json_decode(file_get_contents($f), true) : null;
        @unlink($f); // one use
        $verifier = (string) ($_POST['code_verifier'] ?? '');
        if (!$grant || $grant['at'] < time() - 60 || $grant['redirect_uri'] !== ($_POST['redirect_uri'] ?? '')
            || !hash_equals($grant['challenge'], $b64(hash('sha256', $verifier, true)))) {
            $json(['error' => 'invalid_grant'], 400);
        }
        $u = USERS[$grant['user']];
        $now = time();
        $h = $b64(json_encode(['alg' => 'RS256', 'typ' => 'JWT', 'kid' => 'mock-1']));
        $p = $b64(json_encode(['iss' => $iss, 'aud' => CLIENT_ID, 'iat' => $now, 'exp' => $now + 3600, 'nonce' => $grant['nonce'],
            'sub' => $u['sub'], 'name' => $u['name'], 'preferred_username' => $grant['user'], 'email' => $u['email'], 'email_verified' => true, 'role' => $u['role']]));
        openssl_sign("$h.$p", $sig, $key, OPENSSL_ALGO_SHA256);
        $json(['token_type' => 'Bearer', 'expires_in' => 3600, 'access_token' => bin2hex(random_bytes(16)), 'id_token' => "$h.$p." . $b64($sig)]);
}

$json(['error' => 'not_found'], 404);
