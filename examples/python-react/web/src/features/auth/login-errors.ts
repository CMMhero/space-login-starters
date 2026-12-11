const ERRORS: Record<string, string> = {
  expired: "The sign-in took too long or was started in another tab. Try again.",
  denied: "Space declined the sign-in request. Try again.",
  state: "The sign-in response did not match the request. Try again.",
  upstream: "Space could not be reached or refused the sign-in. Try again in a moment.",
  token: "Space returned a sign-in token that could not be verified. Try again.",
  config:
    "Sign-in is not configured on the server. Set SPACE_OIDC_ISSUER, SPACE_CLIENT_ID, SPACE_CLIENT_SECRET, APP_BASE_URL and SESSION_SECRET, then restart the backend.",
};

const FALLBACK = "Sign-in failed. Try again.";

/** Message for a `?login_error=` code, or undefined when there is no code. Unknown codes get a generic message. */
export const loginErrorMessage = (code: string | null): string | undefined =>
  code ? (Object.hasOwn(ERRORS, code) ? ERRORS[code] : FALLBACK) : undefined;
