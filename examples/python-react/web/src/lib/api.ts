export type Role = "admin" | "member";

export interface User {
  id: string;
  name: string;
  email: string;
  picture?: string;
}

export interface Me {
  user: User;
  role: Role;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** True when the 401 came with `signed_out: true` (the user clicked Sign out in this browser). */
    readonly signedOut = false,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let onUnauthorized: (() => void) | undefined;

/** Called on any 401 from a route outside /api/auth/, so the gate can re-check the session. */
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  onUnauthorized = handler;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: { Accept: "application/json", ...init?.headers },
  });
  const body: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const obj = (body ?? {}) as { error?: unknown; signed_out?: unknown };
    const message = typeof obj.error === "string" ? obj.error : `HTTP ${res.status}`;
    const err = new ApiError(res.status, message, obj.signed_out === true);
    if (res.status === 401 && !path.startsWith("/api/auth/")) onUnauthorized?.();
    throw err;
  }
  return body as T;
}

export const api = {
  me: () => request<Me>("/api/auth/me"),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),
  hello: () => request<unknown>("/api/hello"),
  adminStats: () => request<unknown>("/api/admin/stats"),
};
