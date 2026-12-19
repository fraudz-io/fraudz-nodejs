import { describe, expect, it } from "vitest";

import {
  APIConnectionError,
  APIError,
  AuthenticationError,
  Fraudz,
  NotFoundError,
  PlanLimitError,
  RateLimitError,
  ValidationError,
} from "../src/index.js";

const KEY = "fz_sk_test_1234567890";
const LEAD = {
  lead_id: "ld_1", external_id: "order-7", session_id: "s_1", email: "x@mailinator.com", phone: null,
  score: 85, decision: "block", action: "block", mode: "enforce",
  reasons: [
    { code: "disposable_email", points: 45, label: "Disposable email" },
    { code: "fast_submit", points: 30, label: "Form filled too fast" },
  ],
  ip: "3.5.140.50", country: "US", source: "api", created_at: "2026-12-18T10:00:00Z",
};

type Call = { url: string; init: RequestInit };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function client(handler: (url: string, init: RequestInit) => Response | Promise<Response>, maxRetries = 2) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof globalThis.fetch;
  return { fraudz: new Fraudz({ secretKey: KEY, baseUrl: "https://api.test/", maxRetries, fetch }), calls };
}

describe("Fraudz client", () => {
  it("checkLead sends auth and body and parses the result", async () => {
    const { fraudz, calls } = client(() => json(200, LEAD));
    const r = await fraudz.checkLead({ email: "x@mailinator.com", sessionId: "s_1", externalId: "order-7" });
    const call = calls[0]!;
    const headers = call.init.headers as Record<string, string>;
    expect(call.url).toBe("https://api.test/api/v1/check/lead");
    expect(headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(headers["User-Agent"]).toMatch(/^fraudz-node\//);
    expect(JSON.parse(call.init.body as string)).toEqual({ email: "x@mailinator.com", session_id: "s_1", external_id: "order-7" });
    expect(r.score).toBe(85);
    expect(r.blocked).toBe(true);
    expect(r.allowed).toBe(false);
    expect(r.reasons.map((x) => x.code)).toEqual(["disposable_email", "fast_submit"]);
    expect(r.reasons[0]!.points).toBe(45);
    expect(r.leadId).toBe("ld_1");
    expect(r.raw.source).toBe("api");
  });

  it("checkLead needs an email or phone", async () => {
    const { fraudz } = client(() => json(200, LEAD));
    await expect(fraudz.checkLead({ ip: "1.2.3.4" })).rejects.toThrow(TypeError);
  });

  it.each([
    [401, AuthenticationError], [402, PlanLimitError], [404, NotFoundError],
    [422, ValidationError], [429, RateLimitError], [500, APIError],
  ] as const)("status %i maps to its error", async (status, cls) => {
    const { fraudz } = client(() => json(status, { detail: "nope" }), 0);
    const err = await fraudz.checkIp("1.2.3.4").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(cls);
    expect((err as APIError).status).toBe(status);
    expect((err as APIError).message).toBe("nope");
  });

  it("makes validation detail lists readable", async () => {
    const detail = [{ loc: ["body", "ip"], msg: "String should have at most 45 characters" }];
    const { fraudz } = client(() => json(422, { detail }));
    await expect(fraudz.checkIp("x".repeat(50))).rejects.toThrow(/at most 45/);
  });

  it("retries gateway errors but never API errors", async () => {
    let n = 0;
    const ok = { score: 0, decision: "allow", action: "allow", reasons: [], ip: { ip: "1.1.1.1" }, mode: "monitor" };
    const a = client(() => (++n < 3 ? new Response("", { status: 503 }) : json(200, ok)));
    expect((await a.fraudz.checkIp("1.1.1.1")).allowed).toBe(true);
    expect(n).toBe(3);

    n = 0;
    const b = client(() => { n++; return json(500, { detail: "boom" }); });
    await expect(b.fraudz.checkIp("1.1.1.1")).rejects.toBeInstanceOf(APIError);
    expect(n).toBe(1); // a 500 came from the API itself: retrying could score twice
  }, 10_000);

  it("network errors become APIConnectionError", async () => {
    const { fraudz } = client(() => { throw new TypeError("fetch failed"); }, 0);
    await expect(fraudz.checkSession("s_1")).rejects.toBeInstanceOf(APIConnectionError);
  });

  it("requires a key and never logs it", () => {
    const saved = process.env.FRAUDZ_SECRET_KEY;
    delete process.env.FRAUDZ_SECRET_KEY;
    expect(() => new Fraudz()).toThrow(AuthenticationError);
    expect(() => new Fraudz({ secretKey: "pk_wrong" })).toThrow(AuthenticationError);
    process.env.FRAUDZ_SECRET_KEY = KEY;
    const f = new Fraudz();
    if (saved === undefined) delete process.env.FRAUDZ_SECRET_KEY; else process.env.FRAUDZ_SECRET_KEY = saved;
    expect(JSON.stringify(f)).not.toContain(KEY);
    expect(String((f as unknown as Record<symbol, () => string>)[Symbol.for("nodejs.util.inspect.custom")]!())).not.toContain(KEY);
    expect(f.baseUrl).toBe("https://fraudz.io");
  });

  it("outcome, visitor, event and ip", async () => {
    const { fraudz } = client((url, init) => {
      const path = new URL(url).pathname;
      if (path.endsWith("/outcome")) {
        expect(JSON.parse(init.body as string)).toEqual({ outcome: "genuine" });
        expect(url).toContain("ld%2F1");
        return json(200, { ...LEAD, outcome: "genuine" });
      }
      if (path.startsWith("/api/v1/visitors/")) {
        expect(init.method).toBe("GET");
        return json(200, { visitor_id: "v_1", sessions: 3, ips: ["1.1.1.1"], devices: [], last_score: 20,
          recent_sessions: [{ session_id: "s_1", score: 20, decision: "monitor", ip: "1.1.1.1" }] });
      }
      if (path === "/api/v1/events") {
        expect(JSON.parse(init.body as string)).toEqual({ type: "signup", session_id: "s_1", properties: { plan: "pro" } });
        return json(202, { ok: true });
      }
      if (path === "/api/v1/check/ip") {
        return json(200, { score: 35, decision: "monitor", action: "allow", mode: "monitor",
          reasons: [{ code: "hosting_ip", points: 35, label: "Hosting" }],
          ip: { ip: "3.5.140.50", country: "US", asn: 16509, asn_org: "AMAZON", network_type: "hosting",
            is_tor: false, is_hosting: true, is_vpn: null } });
      }
      return json(404, { detail: "not found" });
    });
    await expect(fraudz.reportOutcome("ld_1", "maybe" as never)).rejects.toThrow(TypeError);
    expect((await fraudz.reportOutcome("ld/1", "genuine")).outcome).toBe("genuine");
    const v = await fraudz.getVisitor("v_1");
    expect(v.sessions).toBe(3);
    expect(v.recentSessions[0]!.score).toBe(20);
    await fraudz.trackEvent("signup", { sessionId: "s_1", properties: { plan: "pro" } });
    const ip = await fraudz.checkIp("3.5.140.50");
    expect(ip.ip.isHosting).toBe(true);
    expect(ip.ip.asn).toBe(16509);
    expect(ip.ip.isVpn).toBeNull();
    expect(ip.allowed).toBe(true);
  });
});
