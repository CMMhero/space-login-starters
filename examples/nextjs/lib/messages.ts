/** `?login_error=` codes from the contract, as text a person can read. Unknown codes get the generic line. */
const MESSAGES: Record<string, string> = {
  expired: "That sign-in took too long or did not start here. Please try again.",
  denied: "Space did not let you in. Ask an admin if you should have access.",
  state: "The sign-in response did not match the request. Please try again.",
  upstream: "Space could not be reached or refused the sign-in. Try again in a moment.",
  token: "Space sent a sign-in token this app could not verify. Please try again.",
  config: "Sign-in is not configured on this server yet.",
};

export const loginErrorMessage = (code: string | undefined): string | undefined =>
  code === undefined ? undefined : (Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : "Sign-in failed. Please try again.");
