<?php
declare(strict_types=1);

require __DIR__ . '/../src/Env.php';
require __DIR__ . '/../src/Http.php';
require __DIR__ . '/../src/Jwt.php';
require __DIR__ . '/../src/Auth.php';

use App\Auth;
use App\Env;

Env::load(__DIR__ . '/../.env');
Auth::startSession();

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$h = static fn (string $s): string => htmlspecialchars($s, ENT_QUOTES);

function page(string $title, string $body, int $status = 200): never
{
    http_response_code($status);
    echo "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>$title</title>"
        . "<body style='font:16px system-ui,sans-serif;max-width:32rem;margin:12vh auto;padding:0 1rem'>$body</body>";
    exit;
}

switch ($path) {
    case '/login':
        try {
            header('Location: ' . Auth::loginUrl($_GET['next'] ?? '/'));
        } catch (Throwable $e) {
            error_log($e->getMessage());
            page('Sign in', '<h1>Could not sign in</h1><p>Space is unreachable or not configured.</p>', 503);
        }
        exit;

    case '/callback':
        try {
            header('Location: ' . Auth::handleCallback($_GET));
        } catch (Throwable $e) {
            error_log($e->getMessage());
            page('Sign in', '<h1>Could not sign in</h1><p>' . $h($e->getMessage()) . '</p><p><a href="/login">Try again</a></p>', 400);
        }
        exit;

    case '/logout':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            header('Location: /');
            exit;
        }
        Auth::logout();
        header('Location: /');
        exit;

    case '/me': // JSON: who am I
        header('Content-Type: application/json');
        $u = Auth::user();
        http_response_code($u ? 200 : 401);
        echo json_encode($u ?? ['error' => 'not_signed_in']);
        exit;

    case '/admin': // role-gated example
        $u = Auth::user() ?? (header('Location: /login?next=/admin') ?: exit);
        $u['role'] === 'admin' || page('Forbidden', '<h1>403</h1><p>Admins only.</p><a href="/">Back</a>', 403);
        page('Admin', "<h1>Admin area</h1><p>Welcome, {$h($u['name'])}.</p><a href='/'>Back</a>");

    case '/':
        $u = Auth::user();
        if (!$u) {
            // Signed out on purpose: show a button. Otherwise sign in automatically (silent while Space is signed in).
            if (isset($_COOKIE['space_signed_out'])) {
                page('Signed out', "<h1>You're signed out</h1><p><a href='/login'><button>Sign in with Space</button></a></p>");
            }
            header('Location: /login');
            exit;
        }
        page('Home', "<h1>Hello, {$h($u['name'])}</h1><p>{$h($u['email'])} · role <b>{$h($u['role'])}</b></p>"
            . "<p>Space user id: <code>{$h($u['id'])}</code></p><p><a href='/admin'>Admin page</a> · <a href='/me'>/me (JSON)</a></p>"
            . "<form method=post action=/logout><button>Sign out</button></form>");
}

page('Not found', '<h1>404</h1>', 404);
