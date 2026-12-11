<?php

namespace App\Http\Controllers;

use App\Services\SpaceOidc;
use Illuminate\Http\Request;

class PageController extends Controller
{
    public const ERRORS = [
        'expired' => 'That sign-in expired or did not start here. Try again.',
        'denied' => 'Space did not let you in.',
        'state' => 'The sign-in response did not match the request. Try again.',
        'upstream' => 'Space could not be reached or refused the sign-in. Try again in a minute.',
        'token' => 'The sign-in could not be verified. Try again.',
        'config' => 'Sign-in is not configured on this server.',
    ];

    public function home(Request $request)
    {
        if ($user = SpaceOidc::user($request->session())) {
            return view('home', ['user' => $user]);
        }
        // A failed sign-in shows the message and a button; never bounce straight back (that would loop).
        if ($code = $request->query('login_error')) {
            return view('signed-out', ['error' => self::ERRORS[$code] ?? self::ERRORS['token'], 'heading' => 'Sign-in failed']);
        }
        if ($request->cookies->has(SpaceAuthController::SIGNED_OUT_COOKIE)) {
            return redirect('/signed-out');
        }

        return redirect('/api/auth/login?next=/');
    }

    public function signedOut()
    {
        return view('signed-out', ['error' => null, 'heading' => "You're signed out"]);
    }
}
