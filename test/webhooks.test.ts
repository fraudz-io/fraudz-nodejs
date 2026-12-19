import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { SignatureVerificationError, verifyWebhook } from "../src/index.js";

const SECRET = "whsec_test";
const BODY = '{"id":"evt_1","type":"lead.scored","created":1000,"data":{"lead_id":"ld_1","score":90}}';
const header = (ts: number, body = BODY, secret = SECRET) =>
  `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;

describe("verifyWebhook", () => {
  it("accepts a valid webhook (string or Buffer body)", () => {
    const e = verifyWebhook(BODY, header(1000), SECRET, { now: 1010 });
    expect(e.type).toBe("lead.scored");
    expect(e.data.score).toBe(90);
    expect(verifyWebhook(Buffer.from(BODY), header(1000), SECRET, { now: 1010 }).id).toBe("evt_1");
  });

  it.each([
    ["missing header", undefined, 1010, SECRET, BODY],
    ["malformed", "garbage", 1010, SECRET, BODY],
    ["no signature", "t=1000", 1010, SECRET, BODY],
    ["too old (replay)", "HEADER", 2000, SECRET, BODY],
    ["wrong secret", "HEADER", 1010, "whsec_other", BODY],
    ["body changed", "HEADER", 1010, SECRET, `${BODY} `],
    ["bad hex", "t=1000,v1=zz", 1010, SECRET, BODY],
  ])("rejects: %s", (_name, sig, now, secret, body) => {
    const h = sig === "HEADER" ? header(1000) : sig;
    expect(() => verifyWebhook(body, h, secret, { now })).toThrow(SignatureVerificationError);
  });

  it("matches the server signing (HMAC-SHA256 of '<t>.<raw body>')", () => {
    const ts = 1_700_000_000;
    expect(verifyWebhook(BODY, header(ts), SECRET, { now: ts }).type).toBe("lead.scored");
  });
});
