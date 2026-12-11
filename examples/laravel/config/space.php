<?php

/*
 | Sign in with Space. Everything comes from the environment; there is no default issuer,
 | so a missing value means "not configured" (503), never a silent fallback to someone else's provider.
 */
return [
    // Public origin of this app, no trailing slash. Redirect URI is "<base_url>/api/auth/callback".
    'base_url' => rtrim((string) env('APP_BASE_URL', ''), '/'),
    // e.g. https://space.example.com/auth/oidc
    'issuer' => rtrim((string) env('SPACE_OIDC_ISSUER', ''), '/'),
    'client_id' => env('SPACE_CLIENT_ID'),
    'client_secret' => env('SPACE_CLIENT_SECRET'),

    // One place that maps the provider's role key to this app's role. Unknown keys fall to `default_role`.
    'roles' => [
        'admin' => 'admin',
        'member' => 'member',
    ],
    // Lowest first. `space.role:x` lets in anyone at or above x.
    'role_order' => ['member', 'admin'],
    'default_role' => 'member',

    // App session length in seconds (the provider's token lifetime). After it, the browser goes through Space again.
    'session_ttl' => 3600,
    // How long a started login stays valid.
    'pending_ttl' => 600,
    'discovery_ttl' => 3600,
    'jwks_ttl' => 3600,
    'leeway' => 30,
];
