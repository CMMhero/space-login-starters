<?php

use App\Http\Controllers\PageController;
use App\Http\Controllers\SpaceAuthController;
use Illuminate\Support\Facades\Route;

/*
 | Everything lives in the `web` group on purpose: it has the session, cookies and CSRF check.
 | Only POST /api/auth/logout changes state, and it keeps the CSRF check (no exemptions anywhere).
 | The auth GETs are not CSRF-checked by Laravel, and the OIDC `state` protects the callback.
 */
Route::get('/', [PageController::class, 'home']);
Route::get('/signed-out', [PageController::class, 'signedOut']);

Route::prefix('api')->group(function () {
    Route::get('/health', fn () => response()->json(['ok' => true]));

    Route::prefix('auth')->group(function () {
        Route::get('/login', [SpaceAuthController::class, 'login']);
        Route::get('/callback', [SpaceAuthController::class, 'callback']);
        Route::get('/me', [SpaceAuthController::class, 'me']);
        Route::post('/logout', [SpaceAuthController::class, 'logout']);
    });

    Route::get('/hello', [SpaceAuthController::class, 'hello'])->middleware('space.role');
    Route::get('/admin/stats', [SpaceAuthController::class, 'adminStats'])->middleware('space.role:admin');
});
