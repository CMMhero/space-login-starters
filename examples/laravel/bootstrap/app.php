<?php

use App\Http\Controllers\SpaceAuthController;
use App\Http\Middleware\EnsureSpaceRole;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // The signed-out marker is read by the front end only through the server and holds no secret.
        $middleware->encryptCookies(except: [SpaceAuthController::SIGNED_OUT_COOKIE]);
        $middleware->alias([
            'space.role' => EnsureSpaceRole::class,
            'space.auth' => EnsureSpaceRole::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
