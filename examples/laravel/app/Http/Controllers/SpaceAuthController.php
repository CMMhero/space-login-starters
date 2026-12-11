<?php

namespace App\Http\Controllers;

use App\Services\SpaceAuthException;
use App\Services\SpaceOidc;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cookie;
use Symfony\Component\HttpFoundation\RedirectResponse;

/** The /api/auth/* routes from docs/CONTRACT.md, on top of Laravel's session. */
class SpaceAuthController extends Controller
{
    public const SIGNED_OUT_COOKIE = 'space_signed_out';

    public function __construct(private readonly SpaceOidc $oidc) {}

    public function login(Request $request): RedirectResponse|Response
    {
        if (! SpaceOidc::configured()) {
            return response('<!doctype html><meta charset="utf-8"><title>Not configured</title>'
                .'<p>Sign-in is not configured. Set APP_BASE_URL, SPACE_OIDC_ISSUER, SPACE_CLIENT_ID and SPACE_CLIENT_SECRET.</p>', 503);
        }
        $next = $request->query('next');
        try {
            $url = $this->oidc->begin($request->session(), is_string($next) ? $next : null);
        } catch (SpaceAuthException $e) {
            return $this->fail($e->loginError);
        }

        return redirect()->away($url);
    }

    public function callback(Request $request): RedirectResponse
    {
        if (! SpaceOidc::configured()) {
            return $this->fail(SpaceAuthException::CONFIG);
        }
        try {
            $next = $this->oidc->complete($request->session(), $request->query());
        } catch (SpaceAuthException $e) {
            return $this->fail($e->loginError);
        }

        return redirect()->away(SpaceOidc::absolute($next))
            ->withCookie(Cookie::forget(self::SIGNED_OUT_COOKIE));
    }

    public function me(Request $request): JsonResponse
    {
        if (! SpaceOidc::configured()) {
            return response()->json(['error' => 'not_configured'], 503);
        }
        $user = SpaceOidc::user($request->session());
        if (! $user) {
            return response()->json(['error' => 'unauthorized', 'signed_out' => $request->cookies->has(self::SIGNED_OUT_COOKIE)], 401);
        }
        $role = $user['role'];
        unset($user['role']);

        return response()->json(['user' => $user, 'role' => $role]);
    }

    /** Signs out of this app only; the Space session stays alive. */
    public function logout(Request $request): JsonResponse|RedirectResponse
    {
        SpaceOidc::signOut($request->session());
        // Browser-session cookie (no expiry): stops the auto sign-in bounce until the person clicks the button.
        $cookie = cookie(self::SIGNED_OUT_COOKIE, '1', 0, '/', null, (bool) config('session.secure'), true, false, 'lax');

        // The contract answers JSON. Only a browser form post (Accept names text/html) is sent on to the signed-out page.
        $form = str_contains((string) $request->header('Accept'), 'text/html');
        $response = $form ? redirect('/signed-out', 303) : response()->json(['ok' => true]);

        return $response->withCookie($cookie);
    }

    public function hello(Request $request): JsonResponse
    {
        $user = SpaceOidc::user($request->session());

        return response()->json(['message' => 'Hello, '.$user['name'], 'role' => $user['role']]);
    }

    public function adminStats(): JsonResponse
    {
        return response()->json(['stats' => ['note' => 'Only admins see this.', 'generated_at' => now()->toIso8601String()]]);
    }

    private function fail(string $code): RedirectResponse
    {
        return redirect()->away(SpaceOidc::absolute('/?login_error='.$code));
    }
}
