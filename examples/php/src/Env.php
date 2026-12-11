<?php
declare(strict_types=1);

namespace App;

/** Reads `.env` (KEY=value lines) once, then falls back to real environment variables. */
final class Env
{
    /** @var array<string,string> */
    private static array $file = [];

    public static function load(string $path): void
    {
        if (!is_readable($path)) {
            return;
        }
        foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
            $line = trim($line);
            if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
                continue;
            }
            [$k, $v] = explode('=', $line, 2);
            self::$file[trim($k)] = trim($v, " \t\"'");
        }
    }

    public static function get(string $key, string $default = ''): string
    {
        $v = getenv($key);
        return $v !== false && $v !== '' ? $v : (self::$file[$key] ?? $default);
    }
}
