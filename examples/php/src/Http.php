<?php
declare(strict_types=1);

namespace App;

use RuntimeException;

/** Minimal JSON-over-HTTP client (curl, 10 s timeout). */
final class Http
{
    /**
     * @param array<string,string> $headers
     * @param array<string,string>|null $form  Sent as application/x-www-form-urlencoded (makes it a POST).
     * @return array<string,mixed>
     */
    public static function json(string $url, array $headers = [], ?array $form = null, ?string $basicAuth = null): array
    {
        $ch = curl_init($url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_HTTPHEADER => array_map(fn ($k, $v) => "$k: $v", array_keys($headers + ['Accept' => 'application/json']), array_values($headers + ['Accept' => 'application/json'])),
        ];
        if ($form !== null) {
            $opts[CURLOPT_POST] = true;
            $opts[CURLOPT_POSTFIELDS] = http_build_query($form);
        }
        if ($basicAuth !== null) {
            $opts[CURLOPT_USERPWD] = $basicAuth;
        }
        curl_setopt_array($ch, $opts);
        $body = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err = curl_error($ch);
        curl_close($ch);

        if ($body === false) {
            throw new RuntimeException("Could not reach $url: $err");
        }
        $data = json_decode((string) $body, true);
        if ($status >= 400 || !is_array($data)) {
            throw new RuntimeException("$url answered HTTP $status");
        }
        return $data;
    }
}
