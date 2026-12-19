import { createHmac, timingSafeEqual } from "node:crypto";

import { SignatureVerificationError } from "./errors.js";
import type { Json } from "./types.js";

/** A verified webhook: `type` is "lead.scored" or "session.high_risk"; `data` is the lead or session. */
export interface WebhookEvent {
  id: string;
  type: string;
  created: number;
  data: Json;
  raw: Json;
}

export const DEFAULT_TOLERANCE = 300;

/**
 * Check a webhook's `Fraudz-Signature` header against the raw request body and return the parsed event.
 *
 *     Fraudz-Signature: t=<unix time>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">
 *
 * Always pass the raw body (string or Buffer) exactly as received, before any JSON parsing.
 * Throws SignatureVerificationError if the header is missing or malformed, the signature doesn't match,
 * or the timestamp is more than `tolerance` seconds from now (replay protection).
 */
export function verifyWebhook(
  payload: string | Uint8Array,
  signatureHeader: string | null | undefined,
  secret: string,
  options: { tolerance?: number; now?: number } = {},
): WebhookEvent {
  if (!secret) throw new SignatureVerificationError("No webhook secret given");
  if (!signatureHeader) throw new SignatureVerificationError("Missing Fraudz-Signature header");
  const body = typeof payload === "string" ? Buffer.from(payload, "utf8") : Buffer.from(payload);

  let timestamp: number | undefined;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const [key, value = ""] = part.trim().split("=", 2) as [string, string?];
    if (key === "t" && /^\d+$/.test(value)) timestamp = Number(value);
    else if (key === "v1" && value) signatures.push(value);
  }
  if (timestamp === undefined) throw new SignatureVerificationError("Malformed Fraudz-Signature header");
  if (signatures.length === 0) throw new SignatureVerificationError("No v1 signature in Fraudz-Signature header");
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > (options.tolerance ?? DEFAULT_TOLERANCE)) {
    throw new SignatureVerificationError("Webhook timestamp is outside the allowed tolerance");
  }

  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest();
  const valid = signatures.some((sig) => {
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!valid) throw new SignatureVerificationError("Webhook signature doesn't match");

  let event: unknown;
  try {
    event = JSON.parse(body.toString("utf8"));
  } catch {
    throw new SignatureVerificationError("Webhook body isn't valid JSON");
  }
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    throw new SignatureVerificationError("Webhook body isn't a JSON object");
  }
  const e = event as Json;
  const data = e.data && typeof e.data === "object" && !Array.isArray(e.data) ? (e.data as Json) : {};
  return { id: String(e.id ?? ""), type: String(e.type ?? ""), created: Number(e.created ?? 0), data, raw: e };
}
