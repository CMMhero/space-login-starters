#!/usr/bin/env bash
# Walks the whole sign-in flow against the mock Space, with curl. Needs php + curl.
set -u
cd "$(dirname "$0")"
APP=http://127.0.0.1:8010
cp .env.demo .env
trap 'kill $P1 $P2 2>/dev/null; rm -f .env' EXIT
PHP_CLI_SERVER_WORKERS=4 php -S 127.0.0.1:8011 mock/index.php >/dev/null 2>&1 & P1=$!
PHP_CLI_SERVER_WORKERS=4 php -S 127.0.0.1:8010 -t public public/index.php >/dev/null 2>&1 & P2=$!
sleep 1
sign_in() { # $1 jar, $2 user -> prints the callback response
  local a cb
  a=$(curl -s -c "$1" -b "$1" -o /dev/null -w '%{redirect_url}' $APP/login)
  cb=$(curl -s -o /dev/null -w '%{redirect_url}' "$a&as=$2")
  CB=$cb; curl -s -c "$1" -b "$1" -o /dev/null -w '%{http_code} -> %{redirect_url}\n' "$cb"
}
J=$(mktemp)
echo "1. open / with no session";  curl -s -c $J -b $J -o /dev/null -w '   %{http_code} -> %{redirect_url}\n' $APP/
echo "2. /login redirects to Space (PKCE + state + nonce):"
A=$(curl -s -c $J -b $J -o /dev/null -w '%{redirect_url}' $APP/login); echo "   $A" | sed 's/&/\n     &/g'
echo "3. Space signs Alice in and calls back:"; CB=$(curl -s -o /dev/null -w '%{redirect_url}' "$A&as=alice"); echo "   $CB"
echo "4. app swaps the code, verifies the ID token, starts a session:"; curl -s -c $J -b $J -o /dev/null -w '   %{http_code} -> %{redirect_url}\n' "$CB"
echo "5. /me:";            echo "   $(curl -s -b $J $APP/me)"
echo "6. /admin as admin:"; curl -s -b $J -o /dev/null -w '   %{http_code}\n' $APP/admin
echo "7. replaying the same callback URL:"; curl -s -c $J -b $J -o /dev/null -w '   %{http_code} (refused)\n' "$CB"
echo "8. logout, then /me:"; curl -s -c $J -b $J -X POST -o /dev/null $APP/logout; echo "   $(curl -s -b $J $APP/me)"
echo "9. Bob (member): /me and /admin"; J2=$(mktemp); sign_in $J2 bob >/dev/null; echo "   $(curl -s -b $J2 $APP/me)"; curl -s -b $J2 -o /dev/null -w '   /admin -> %{http_code}\n' $APP/admin
echo "10. tampered state:"; J3=$(mktemp); A=$(curl -s -c $J3 -b $J3 -o /dev/null -w '%{redirect_url}' $APP/login); CB=$(curl -s -o /dev/null -w '%{redirect_url}' "$A&as=bob")
curl -s -b $J3 "${CB/state=/state=x}" | grep -o 'State mismatch\.'
