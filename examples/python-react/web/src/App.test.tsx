import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

type Reply = { status: number; body: unknown };
const json = ({ status, body }: Reply) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

const member = { user: { id: "u1", name: "Ada Lovelace", email: "ada@example.com" }, role: "member" };
const admin = { ...member, role: "admin" };

let routes: Record<string, Reply>;
let fetchMock: ReturnType<typeof vi.fn>;
let replace: ReturnType<typeof vi.fn>;

function setUrl(url: string) {
  window.history.replaceState({}, "", url);
}

beforeEach(() => {
  routes = {};
  fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${String(input)}`;
    const reply = routes[key];
    return reply ? json(reply) : json({ status: 404, body: { error: "not_found" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  replace = vi.fn();
  vi.stubGlobal("location", { ...window.location, replace, pathname: "/", search: "" });
  setUrl("/");
});

afterEach(() => vi.unstubAllGlobals());

const ME = "GET /api/auth/me";
const unauthorized = (signed_out?: boolean): Reply => ({
  status: 401,
  body: signed_out === undefined ? { error: "unauthorized" } : { error: "unauthorized", signed_out },
});

describe("AuthGate", () => {
  it("shows the app on 200", async () => {
    routes[ME] = { status: 200, body: member };
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the signed-out screen on 401 with signed_out", async () => {
    routes[ME] = unauthorized(true);
    render(<App />);
    expect(await screen.findByRole("heading", { name: "You're signed out" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in with Space" })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("redirects to the login route on a plain 401", async () => {
    routes[ME] = unauthorized(false);
    render(<App />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/api/auth/login?next=%2F"));
  });

  it("does not redirect twice within 15 s and shows the button page instead", async () => {
    routes[ME] = unauthorized(false);
    const first = render(<App />);
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<App />);
    expect(await screen.findByRole("link", { name: "Sign in with Space" })).toBeInTheDocument();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("shows the login_error message and the button without redirecting", async () => {
    routes[ME] = unauthorized(false);
    vi.stubGlobal("location", { ...window.location, replace, pathname: "/", search: "?login_error=denied" });
    setUrl("/?login_error=denied");
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/declined/i);
    expect(screen.getByRole("link", { name: "Sign in with Space" })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows a not-configured message on 503", async () => {
    routes[ME] = { status: 503, body: { error: "not_configured" } };
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/not configured/i);
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the admin button only for admins", async () => {
    routes[ME] = { status: 200, body: member };
    const first = render(<App />);
    await screen.findByRole("button", { name: "Call /api/hello" });
    expect(screen.queryByRole("button", { name: "Call /api/admin/stats" })).not.toBeInTheDocument();
    first.unmount();

    routes[ME] = { status: 200, body: admin };
    render(<App />);
    expect(await screen.findByRole("button", { name: "Call /api/admin/stats" })).toBeInTheDocument();
  });

  it("shows the JSON result and API errors", async () => {
    routes[ME] = { status: 200, body: admin };
    routes["GET /api/hello"] = { status: 200, body: { message: "hi" } };
    routes["GET /api/admin/stats"] = { status: 403, body: { error: "forbidden" } };
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Call /api/hello" }));
    expect(await screen.findByText(/"message": "hi"/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Call /api/admin/stats" }));
    expect(await screen.findByText("Error: forbidden")).toBeInTheDocument();
  });

  it("re-runs the check when a later API call returns 401", async () => {
    routes[ME] = { status: 200, body: member };
    routes["GET /api/hello"] = unauthorized(false);
    render(<App />);
    const button = await screen.findByRole("button", { name: "Call /api/hello" });
    routes[ME] = unauthorized(true);
    await userEvent.click(button);
    expect(await screen.findByRole("heading", { name: "You're signed out" })).toBeInTheDocument();
  });

  it("calls logout and shows the signed-out screen", async () => {
    routes[ME] = { status: 200, body: member };
    routes["POST /api/auth/logout"] = { status: 200, body: { ok: true } };
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "You're signed out" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({ method: "POST" }));
  });
});
