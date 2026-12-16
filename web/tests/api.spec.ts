// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_UNAUTHORIZED_EVENT, api, get } from "../src/lib/api";
import type { AxiosAdapter } from "axios";

afterEach(() => {
  api.defaults.adapter = undefined;
});

describe("API client", () => {
  it("uses credentials and unwraps successful response data", async () => {
    const adapter: AxiosAdapter = async (config) => ({
      config,
      data: { ok: true },
      headers: {},
      status: 200,
      statusText: "OK",
    });
    api.defaults.adapter = adapter;
    await expect(get<{ ok: boolean }>("/health")).resolves.toEqual({ ok: true });
    expect(api.defaults.withCredentials).toBe(true);
  });

  it("dispatches the unauthorized event for 401 responses and rejects the request", async () => {
    const unauthorized = vi.fn();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, unauthorized);
    const adapter: AxiosAdapter = async (config) => {
      const error = Object.assign(new Error("Unauthorized"), {
        config,
        response: { status: 401, data: {}, headers: {}, config },
      });
      throw error;
    };
    api.defaults.adapter = adapter;
    await expect(get("/private")).rejects.toThrow("Unauthorized");
    expect(unauthorized).toHaveBeenCalledOnce();
    window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, unauthorized);
  });
});
