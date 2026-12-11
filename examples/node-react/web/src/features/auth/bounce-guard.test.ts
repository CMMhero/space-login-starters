import { afterEach, describe, expect, it, vi } from "vitest";
import { BOUNCE_KEY, BOUNCE_WINDOW_MS, mayBounce } from "./bounce-guard";

describe("mayBounce", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("allows the first jump and records it", () => {
    expect(mayBounce(1_000_000)).toBe(true);
    expect(sessionStorage.getItem(BOUNCE_KEY)).toBe("1000000");
  });

  it("blocks a second jump inside the window", () => {
    mayBounce(1_000_000);
    expect(mayBounce(1_000_000 + BOUNCE_WINDOW_MS - 1)).toBe(false);
  });

  it("allows again once the window has passed", () => {
    mayBounce(1_000_000);
    expect(mayBounce(1_000_000 + BOUNCE_WINDOW_MS)).toBe(true);
  });

  it("does not move the timestamp when blocked", () => {
    mayBounce(1_000_000);
    mayBounce(1_005_000);
    expect(sessionStorage.getItem(BOUNCE_KEY)).toBe("1000000");
  });

  it("tolerates a throwing sessionStorage", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(mayBounce()).toBe(true);
    expect(mayBounce()).toBe(true);
  });
});
