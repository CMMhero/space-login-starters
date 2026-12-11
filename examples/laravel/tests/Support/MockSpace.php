<?php

namespace Tests\Support;

use RuntimeException;

/** Runs the repo's mock provider (mock-space/server.mjs) as a subprocess on a free port. */
final class MockSpace
{
    private static mixed $process = null;

    private static int $port = 0;

    public static function start(): void
    {
        if (self::$process !== null) {
            return;
        }
        $script = getenv('MOCK_SPACE_SCRIPT') ?: dirname(__DIR__, 2).'/../../mock-space/server.mjs';
        if (! is_file($script)) {
            throw new RuntimeException("mock-space not found at $script");
        }

        // Ask the OS for a free port, then hand it to the mock.
        $probe = stream_socket_server('tcp://127.0.0.1:0');
        self::$port = (int) substr((string) strrchr((string) stream_socket_get_name($probe, false), ':'), 1);
        fclose($probe);

        self::$process = proc_open(['node', $script], [0 => ['pipe', 'r'], 1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes, null, ['PORT' => (string) self::$port] + getenv());
        if (! is_resource(self::$process)) {
            throw new RuntimeException('Could not start node');
        }
        register_shutdown_function([self::class, 'stop']);

        for ($i = 0; $i < 100; $i++) {
            $sock = @fsockopen('127.0.0.1', self::$port, $errno, $err, 0.1);
            if ($sock) {
                fclose($sock);

                return;
            }
            usleep(100_000);
        }
        self::stop();
        throw new RuntimeException('mock-space did not start');
    }

    public static function stop(): void
    {
        if (is_resource(self::$process)) {
            proc_terminate(self::$process);
            proc_close(self::$process);
        }
        self::$process = null;
    }

    public static function issuer(): string
    {
        return 'http://127.0.0.1:'.self::$port.'/auth/oidc';
    }
}
