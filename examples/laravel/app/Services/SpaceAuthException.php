<?php

namespace App\Services;

use RuntimeException;

/** A failed sign-in. `$code` is one of the contract's login_error codes. */
final class SpaceAuthException extends RuntimeException
{
    public const EXPIRED = 'expired';

    public const DENIED = 'denied';

    public const STATE = 'state';

    public const UPSTREAM = 'upstream';

    public const TOKEN = 'token';

    public const CONFIG = 'config';

    public function __construct(public readonly string $loginError, string $message = '', ?\Throwable $previous = null)
    {
        parent::__construct($message !== '' ? $message : $loginError, 0, $previous);
    }
}
