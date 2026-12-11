<?php

namespace App\Http\Middleware;

use App\Services\SpaceOidc;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * ->middleware('space.auth')        any signed-in user
 * ->middleware('space.role:admin')  signed in with role admin (or higher, per config/space.php role_order)
 *
 * /api/* and JSON callers get 401/403 JSON; browser pages are sent to sign in (403 page when the role is too low).
 */
class EnsureSpaceRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = SpaceOidc::user($request->session());
        if (! $user) {
            if ($this->wantsJson($request)) {
                return response()->json(['error' => 'unauthorized'], 401);
            }
            $back = $request->isMethod('GET') ? SpaceOidc::safeNext($request->getRequestUri()) : '/';

            return redirect()->away(SpaceOidc::absolute('/api/auth/login?next='.rawurlencode($back)));
        }
        if ($roles !== [] && ! $this->allows($user['role'], $roles)) {
            if ($this->wantsJson($request)) {
                return response()->json(['error' => 'forbidden'], 403);
            }
            abort(403);
        }

        return $next($request);
    }

    /** @param list<string> $required */
    private function allows(string $have, array $required): bool
    {
        $order = array_flip(config('space.role_order'));
        $need = min(array_map(fn (string $r) => $order[$r] ?? PHP_INT_MAX, $required)); // unknown role name: nobody passes

        return ($order[$have] ?? -1) >= $need;
    }

    private function wantsJson(Request $request): bool
    {
        return $request->is('api/*') || $request->expectsJson();
    }
}
