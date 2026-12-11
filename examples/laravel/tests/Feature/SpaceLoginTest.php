<?php

namespace Tests\Feature;

use App\Services\SpaceOidc;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\MockSpace;
use Tests\TestCase;

/** Drives the whole flow through Laravel's test client; the provider is the real mock-space process. */
class SpaceLoginTest extends TestCase
{
    /** @var array<string,string> cookies the "browser" holds */
    private array $jar = [];

    public static function setUpBeforeClass(): void
    {
        parent::setUpBeforeClass();
        MockSpace::start();
    }

    public static function tearDownAfterClass(): void
    {
        MockSpace::stop();
        parent::tearDownAfterClass();
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->jar = [];
        config([
            'space.base_url' => 'http://localhost:8040',
            'space.issuer' => MockSpace::issuer(),
            'space.client_id' => 'demo-client',
            'space.client_secret' => 'demo-secret',
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    // ---- helpers ---------------------------------------------------------------------------------------------

    /** A request with the browser's cookies; stores what the response sets or deletes. */
    private function browse(string $method, string $uri, array $headers = []): TestResponse
    {
        $server = [];
        foreach ($headers as $k => $v) {
            $server['HTTP_'.strtoupper(str_replace('-', '_', $k))] = $v;
        }
        $res = $this->call($method, $uri, [], $this->jar, [], $server);
        foreach ($res->baseResponse->headers->getCookies() as $c) {
            if ($c->getExpiresTime() !== 0 && $c->getExpiresTime() < time()) {
                unset($this->jar[$c->getName()]);
            } else {
                $this->jar[$c->getName()] = (string) $c->getValue();
            }
        }

        return $res;
    }

    /** Starts a login and returns the provider's authorize URL (as the browser would be redirected to it). */
    private function startLogin(string $next = '/'): string
    {
        $res = $this->browse('GET', '/api/auth/login?next='.rawurlencode($next));
        $res->assertStatus(302);

        return $res->headers->get('Location');
    }

    /** Plays the provider step with the real mock and returns the callback's path+query. */
    private function providerRedirect(string $authorizeUrl, string $as): string
    {
        $r = Http::withoutRedirecting()->get($authorizeUrl.'&as='.$as);
        $this->assertSame(302, $r->status(), $r->body());
        $loc = parse_url($r->header('Location'));
        $this->assertSame('/api/auth/callback', $loc['path']);

        return $loc['path'].'?'.$loc['query'];
    }

    /** Full sign-in; returns the callback response. */
    private function signIn(string $as, string $next = '/')
    {
        $callback = $this->providerRedirect($this->startLogin($next), $as);

        return $this->browse('GET', $callback);
    }

    private function assertLoginError(string $code, $res): void
    {
        $res->assertStatus(302);
        $this->assertSame("http://localhost:8040/?login_error=$code", $res->headers->get('Location'));
        $this->browse('GET', '/api/auth/me')->assertStatus(401);
    }

    // ---- login redirect ----------------------------------------------------------------------------------------

    public function test_login_redirects_to_the_provider_with_pkce_state_and_nonce(): void
    {
        $url = $this->startLogin('/dash');
        $this->assertStringStartsWith(MockSpace::issuer().'/authorize/?', $url);
        parse_str(parse_url($url, PHP_URL_QUERY), $q);

        $this->assertSame('code', $q['response_type']);
        $this->assertSame('demo-client', $q['client_id']);
        $this->assertSame('http://localhost:8040/api/auth/callback', $q['redirect_uri']);
        $this->assertSame('openid profile email', $q['scope']);
        $this->assertSame('S256', $q['code_challenge_method']);
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9_-]{43}$/', $q['code_challenge']);
        $this->assertNotEmpty($q['state']);
        $this->assertNotEmpty($q['nonce']);
        $this->assertNotSame($q['state'], $q['nonce']);
    }

    // ---- sign-in ---------------------------------------------------------------------------------------------

    public function test_callback_signs_in_and_me_returns_user_and_role(): void
    {
        $this->browse('GET', '/api/auth/me')->assertStatus(401)->assertExactJson(['error' => 'unauthorized', 'signed_out' => false]);

        $before = $this->jar[config('session.cookie')];
        $res = $this->signIn('alice', '/dash?x=1');
        $res->assertStatus(302);
        $this->assertSame('http://localhost:8040/dash?x=1', $res->headers->get('Location'));
        $this->assertNotSame($before, $this->jar[config('session.cookie')], 'session id regenerated at login');

        $this->browse('GET', '/api/auth/me')->assertOk()->assertExactJson([
            'user' => ['id' => '11111111-1111-4111-8111-111111111111', 'name' => 'Alice Admin', 'email' => 'alice@example.com'],
            'role' => 'admin',
        ]);
    }

    public function test_roles_admin_route_200_for_alice_403_for_bob_and_carol_is_member(): void
    {
        $this->signIn('alice');
        $this->browse('GET', '/api/hello')->assertOk();
        $this->browse('GET', '/api/admin/stats')->assertOk();

        $this->jar = [];
        $this->signIn('bob');
        $this->browse('GET', '/api/hello')->assertOk();
        $this->browse('GET', '/api/admin/stats')->assertStatus(403)->assertExactJson(['error' => 'forbidden']);

        $this->jar = [];
        $this->signIn('carol'); // provider role "superuser" is unknown here
        $this->browse('GET', '/api/auth/me')->assertOk()->assertJsonPath('role', 'member');
        $this->browse('GET', '/api/admin/stats')->assertStatus(403);
    }

    public function test_protected_routes_answer_401_json_without_a_session(): void
    {
        $this->browse('GET', '/api/hello')->assertStatus(401)->assertExactJson(['error' => 'unauthorized']);
        $this->browse('GET', '/api/admin/stats')->assertStatus(401)->assertExactJson(['error' => 'unauthorized']);
        $this->browse('GET', '/api/health')->assertOk()->assertExactJson(['ok' => true]);
    }

    public function test_the_role_middleware_redirects_web_requests_to_login_and_403s_low_roles(): void
    {
        Route::middleware(['web', 'space.role:admin'])->get('/admin-page', fn () => 'secret');

        $res = $this->browse('GET', '/admin-page?tab=2');
        $res->assertStatus(302);
        $this->assertSame('http://localhost:8040/api/auth/login?next='.rawurlencode('/admin-page?tab=2'), $res->headers->get('Location'));

        $this->signIn('bob');
        $this->browse('GET', '/admin-page')->assertStatus(403);
        $this->jar = [];
        $this->signIn('alice');
        $this->browse('GET', '/admin-page')->assertOk()->assertSee('secret');
    }

    // ---- login_error ----------------------------------------------------------------------------------------

    public function test_replayed_callback_is_expired(): void
    {
        $callback = $this->providerRedirect($this->startLogin(), 'alice');
        $this->browse('GET', $callback)->assertStatus(302);
        $replay = $this->browse('GET', $callback);
        $this->assertSame('http://localhost:8040/?login_error=expired', $replay->headers->get('Location'));
    }

    public function test_callback_without_a_started_login_is_expired(): void
    {
        $this->assertLoginError('expired', $this->browse('GET', '/api/auth/callback?code=x&state=y'));
    }

    public function test_pending_login_older_than_ten_minutes_is_expired(): void
    {
        $callback = $this->providerRedirect($this->startLogin(), 'alice');
        Carbon::setTestNow(now()->addMinutes(11));
        $this->assertLoginError('expired', $this->browse('GET', $callback));
    }

    public function test_tampered_state_or_iss_is_a_state_error(): void
    {
        $callback = $this->providerRedirect($this->startLogin(), 'alice');
        $this->assertLoginError('state', $this->browse('GET', preg_replace('/state=[^&]+/', 'state=tampered', $callback)));

        $callback = $this->providerRedirect($this->startLogin(), 'alice');
        $this->assertLoginError('state', $this->browse('GET', preg_replace('/iss=[^&]+/', 'iss='.rawurlencode('https://evil.example/oidc'), $callback)));
    }

    public function test_pending_state_is_single_use_even_after_a_failure(): void
    {
        $callback = $this->providerRedirect($this->startLogin(), 'alice');
        $this->assertLoginError('state', $this->browse('GET', preg_replace('/state=[^&]+/', 'state=tampered', $callback)));
        $this->assertLoginError('expired', $this->browse('GET', $callback));
    }

    public function test_provider_error_is_denied(): void
    {
        $this->startLogin();
        $this->assertLoginError('denied', $this->browse('GET', '/api/auth/callback?error=access_denied'));
    }

    public function test_a_code_the_provider_refuses_is_upstream(): void
    {
        $callback = $this->providerRedirect($this->startLogin(), 'alice');
        $this->assertLoginError('upstream', $this->browse('GET', preg_replace('/code=[^&]+/', 'code=bogus', $callback)));
    }

    public function test_provider_unreachable_is_upstream_at_login(): void
    {
        config(['space.issuer' => 'http://127.0.0.1:1/auth/oidc']);
        $res = $this->browse('GET', '/api/auth/login');
        $this->assertSame('http://localhost:8040/?login_error=upstream', $res->headers->get('Location'));
    }

    public function test_a_nonce_that_does_not_match_is_a_token_error(): void
    {
        $callback = $this->providerRedirect($this->startLogin(), 'alice');
        $store = $this->app['session']->driver();
        $pending = $store->get('space.pending');
        $pending['nonce'] = 'not-the-one-in-the-token';
        $store->put('space.pending', $pending);
        $store->save();
        $this->assertLoginError('token', $this->browse('GET', $callback));
    }

    public function test_an_id_token_signed_by_another_key_is_a_token_error(): void
    {
        $this->seedJwks([$this->jwk('mock-1')]); // same kid, different key
        $this->assertLoginError('token', $this->signIn('alice'));
    }

    public function test_an_unknown_kid_refetches_the_key_set_once(): void
    {
        $this->seedJwks([$this->jwk('some-other-kid')]); // stale cache without the real key
        $this->signIn('alice')->assertStatus(302);
        $this->browse('GET', '/api/auth/me')->assertOk();
    }

    public function test_unconfigured_answers_503_and_a_config_error_on_callback(): void
    {
        config(['space.issuer' => '']);
        $this->browse('GET', '/api/auth/login')->assertStatus(503)->assertSee('not configured', false);
        $this->browse('GET', '/api/auth/me')->assertStatus(503)->assertExactJson(['error' => 'not_configured']);
        $this->assertSame('http://localhost:8040/?login_error=config', $this->browse('GET', '/api/auth/callback')->headers->get('Location'));

        foreach (['base_url', 'client_id', 'client_secret'] as $key) {
            config(['space.issuer' => MockSpace::issuer(), "space.$key" => null]);
            $this->browse('GET', '/api/auth/me')->assertStatus(503);
            config(["space.$key" => $key === 'base_url' ? 'http://localhost:8040' : 'demo-'.substr($key, 7)]);
        }
    }

    // ---- logout & session -------------------------------------------------------------------------------------

    public function test_logout_clears_the_session_and_sets_the_signed_out_cookie(): void
    {
        $this->signIn('alice');
        $res = $this->browse('POST', '/api/auth/logout', ['Accept' => '*/*']); // what fetch() sends by default
        $res->assertOk()->assertExactJson(['ok' => true]);
        $cookie = collect($res->baseResponse->headers->getCookies())->first(fn ($c) => $c->getName() === 'space_signed_out');
        $this->assertSame('1', $cookie->getValue());
        $this->assertSame(0, $cookie->getExpiresTime(), 'browser-session cookie');
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame('lax', $cookie->getSameSite());
        $this->assertSame('/', $cookie->getPath());

        $this->browse('GET', '/api/auth/me')->assertStatus(401)->assertExactJson(['error' => 'unauthorized', 'signed_out' => true]);
        $this->browse('GET', '/api/hello')->assertStatus(401);
        $this->browse('GET', '/')->assertRedirect('/signed-out');
    }

    public function test_a_browser_form_post_to_logout_lands_on_the_signed_out_page(): void
    {
        $this->signIn('bob');
        $this->browse('POST', '/api/auth/logout', ['Accept' => 'text/html'])->assertStatus(303)->assertRedirect('/signed-out');
        $this->browse('GET', '/signed-out')->assertOk()->assertSee("You're signed out");
    }

    public function test_signing_in_again_removes_the_signed_out_cookie(): void
    {
        $this->signIn('alice');
        $this->browse('POST', '/api/auth/logout');
        $this->assertArrayHasKey('space_signed_out', $this->jar);
        $this->signIn('bob');
        $this->assertArrayNotHasKey('space_signed_out', $this->jar);
        $this->browse('GET', '/api/auth/me')->assertOk()->assertJsonPath('role', 'member');
    }

    public function test_the_session_ends_after_one_hour(): void
    {
        $this->signIn('alice');
        Carbon::setTestNow(now()->addMinutes(59));
        $this->browse('GET', '/api/auth/me')->assertOk();
        Carbon::setTestNow(now()->addMinutes(2));
        $this->browse('GET', '/api/auth/me')->assertStatus(401);
    }

    // ---- pages -----------------------------------------------------------------------------------------------

    public function test_home_page_flow(): void
    {
        $this->browse('GET', '/')->assertRedirect('/api/auth/login?next=/');

        $this->browse('GET', '/?login_error=token')->assertOk()->assertSee('could not be verified')->assertSee('Sign in with Space');
        $this->browse('GET', '/?login_error=nonsense')->assertOk()->assertSee('banner', false);

        $this->signIn('alice');
        $this->browse('GET', '/')->assertOk()
            ->assertSee('Hello, Alice Admin')->assertSee('alice@example.com')->assertSee('badge-admin', false)
            ->assertSee('csrf-token', false)->assertSee('Sign out')->assertSee('/api/admin/stats');
    }

    // ---- next safety -----------------------------------------------------------------------------------------

    /** @return array<string,array{0:?string,1:string}> */
    public static function nextCases(): array
    {
        return [
            'plain path' => ['/dash', '/dash'],
            'path with query' => ['/a/b?x=1&y=2#frag', '/a/b?x=1&y=2#frag'],
            'root' => ['/', '/'],
            'null' => [null, '/'],
            'empty' => ['', '/'],
            'relative' => ['dash', '/'],
            'protocol relative' => ['//evil.example', '/'],
            'absolute url' => ['https://evil.example/x', '/'],
            'backslash' => ['/\\evil.example', '/'],
            'backslash later' => ['/a\\b', '/'],
            'newline' => ["/a\nb", '/'],
            'tab' => ["/a\tb", '/'],
            'nul' => ["/a\0b", '/'],
            'javascript scheme' => ['javascript:alert(1)', '/'],
            'slash then scheme' => ['/x:y', '/x:y'],
        ];
    }

    #[DataProvider('nextCases')]
    public function test_safe_next(?string $input, string $expected): void
    {
        $this->assertSame($expected, SpaceOidc::safeNext($input));
    }

    public function test_next_survives_the_round_trip_and_a_bad_next_falls_back_to_root(): void
    {
        $res = $this->signIn('bob', '//evil.example/steal');
        $this->assertSame('http://localhost:8040/', $res->headers->get('Location'));

        $this->jar = [];
        $res = $this->browse('GET', '/api/auth/login?next[]=/x');
        $callback = $this->providerRedirect($res->headers->get('Location'), 'bob');
        $this->assertSame('http://localhost:8040/', $this->browse('GET', $callback)->headers->get('Location'));
    }

    // ---- fixtures --------------------------------------------------------------------------------------------

    /** @return array<string,string> a throwaway RSA public JWK */
    private function jwk(string $kid): array
    {
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        $rsa = openssl_pkey_get_details($key)['rsa'];
        $b64 = fn (string $b) => rtrim(strtr(base64_encode($b), '+/', '-_'), '=');

        return ['kty' => 'RSA', 'use' => 'sig', 'alg' => 'RS256', 'kid' => $kid, 'n' => $b64($rsa['n']), 'e' => $b64($rsa['e'])];
    }

    /** @param list<array<string,string>> $keys */
    private function seedJwks(array $keys): void
    {
        Cache::put('space.jwks.'.md5(MockSpace::issuer().'/.well-known/jwks.json'), ['keys' => $keys], 3600);
    }
}
