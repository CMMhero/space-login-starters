/** Environment, read on every call so tests (and a restart with a new .env) see current values. */

const MIN_SECRET_LENGTH = 32;

export interface Config {
  issuer: string;
  clientId: string;
  clientSecret: string;
  baseUrl: string;
  redirectUri: string;
  sessionSecret: string;
  /** Cookies get `Secure` when the public origin is https. */
  secure: boolean;
}

const env = (name: string) => process.env[name]?.trim() ?? "";

/** Undefined until every required value is set. No default issuer, on purpose. */
export function getConfig(): Config | undefined {
  const issuer = env("SPACE_OIDC_ISSUER").replace(/\/+$/, "");
  const clientId = env("SPACE_CLIENT_ID");
  const clientSecret = env("SPACE_CLIENT_SECRET");
  const baseUrl = env("APP_BASE_URL").replace(/\/+$/, "");
  const sessionSecret = env("SESSION_SECRET");
  if (!issuer || !clientId || !clientSecret || !baseUrl || sessionSecret.length < MIN_SECRET_LENGTH) return undefined;
  return {
    issuer,
    clientId,
    clientSecret,
    baseUrl,
    redirectUri: `${baseUrl}/api/auth/callback`,
    sessionSecret,
    secure: baseUrl.startsWith("https://"),
  };
}

export const port = () => Number(process.env.PORT) || 8030;
