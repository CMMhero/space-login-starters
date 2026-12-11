import { describe, expect, it } from "vitest";
import { readSession, roleOf, safeNext, sealSession, seal, readPending, sealPending } from "../src/lib/session.ts";

const SECRET = "s".repeat(40);

describe("safeNext", () => {
  it.each([
    ["//evil.com", "/"],
    ["https://evil.com", "/"],
    ["/\\evil.com", "/"],
    ["/ok\\path", "/"],
    ["/a\nb", "/"],
    ["/a\u0000b", "/"],
    ["/a\tb", "/"],
    ["evil", "/"],
    ["", "/"],
    [undefined, "/"],
    [42, "/"],
    ["/" + "a".repeat(400), "/"],
    ["/dashboard", "/dashboard"],
    ["/a/b?x=1&y=2", "/a/b?x=1&y=2"],
  ])("%j -> %j", (input, want) => expect(safeNext(input)).toBe(want));
});

describe("roles", () => {
  it("maps known keys and sends unknown ones to member", () => {
    expect(roleOf("admin")).toBe("admin");
    expect(roleOf("member")).toBe("member");
    expect(roleOf("superuser")).toBe("member");
    expect(roleOf("__proto__")).toBe("member");
    expect(roleOf(undefined)).toBe("member");
  });
});

describe("sealed cookies", () => {
  const person = { sub: "u1", name: "A", email: "a@example.com", role: "admin" as const };
  it("round-trips a session", () => {
    expect(readSession(SECRET, sealSession(SECRET, person))).toMatchObject(person);
  });
  it("rejects a wrong key, a tampered body and an expired session", () => {
    const token = sealSession(SECRET, person);
    expect(readSession("t".repeat(40), token)).toBeUndefined();
    const [body, sig] = token.split(".") as [string, string];
    const forged = Buffer.from(JSON.stringify({ ...person, role: "admin", sub: "u2", exp: 9e9 })).toString("base64url");
    expect(readSession(SECRET, `${forged}.${sig}`)).toBeUndefined();
    expect(readSession(SECRET, `${body}.${sig}.x`)).toBeUndefined();
    expect(readSession(SECRET, seal(SECRET, "session", { ...person, exp: 1 }))).toBeUndefined();
  });
  it("does not let a pending cookie pass as a session, or the reverse", () => {
    const pending = sealPending(SECRET, { state: "s", nonce: "n", verifier: "v", next: "/" });
    expect(readSession(SECRET, pending)).toBeUndefined();
    expect(readPending(SECRET, sealSession(SECRET, person))).toBeUndefined();
    expect(readPending(SECRET, pending)).toMatchObject({ state: "s" });
  });
});
