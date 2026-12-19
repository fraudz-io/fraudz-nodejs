import { APIConnectionError, AuthenticationError, FraudzError, errorForStatus } from "./errors.js";
import { ipCheckResult, leadResult, sessionResult, visitor } from "./parse.js";
import type {
  CheckLeadParams,
  IpCheckResult,
  Json,
  LeadResult,
  Outcome,
  SessionResult,
  TrackEventParams,
  Visitor,
} from "./types.js";
import { VERSION } from "./version.js";

export const DEFAULT_BASE_URL = "https://fraudz.io";
/** Retried statuses: the request didn't reach Fraudz's application, so retrying can't score a lead twice. */
const RETRY_STATUSES = new Set([502, 503, 504]);

export interface FraudzOptions {
  /** The site's secret API key (fz_sk_...). Defaults to the FRAUDZ_SECRET_KEY environment variable. */
  secretKey?: string;
  /** Defaults to https://fraudz.io (or FRAUDZ_BASE_URL). */
  baseUrl?: string;
  /** Milliseconds per request. The default (5000) keeps a slow network from holding up your sign-up form. */
  timeout?: number;
  /** Retries for network errors and 502/503/504 only, never for answers from the API. Default 2. */
  maxRetries?: number;
  /** Your own fetch implementation (proxies, tests). Defaults to the global fetch. */
  fetch?: typeof fetch;
}

const env = (name: string): string | undefined =>
  typeof process !== "undefined" ? process.env?.[name] || undefined : undefined;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const backoff = (attempt: number) => Math.min(2000, 250 * 2 ** attempt) + Math.random() * 100;

/**
 * Client for the Fraudz server API (https://fraudz.io/docs/#server-api).
 *
 * ```ts
 * const fraudz = new Fraudz(); // reads FRAUDZ_SECRET_KEY
 * const result = await fraudz.checkLead({ email: "jane@acme.com", sessionId });
 * if (result.blocked) { ... }
 * ```
 */
export class Fraudz {
  readonly baseUrl: string;
  readonly timeout: number;
  readonly maxRetries: number;
  readonly #secretKey: string;
  readonly #fetch: typeof fetch;

  constructor(options: FraudzOptions = {}) {
    const key = options.secretKey ?? env("FRAUDZ_SECRET_KEY");
    if (!key) {
      throw new AuthenticationError(
        "No secret API key: pass { secretKey } or set FRAUDZ_SECRET_KEY. Find it under your site's Settings in the Fraudz dashboard.",
        401,
      );
    }
    if (!key.startsWith("fz_sk_")) {
      throw new AuthenticationError("The secret API key starts with fz_sk_. Check you copied the secret key.", 401);
    }
    const f = options.fetch ?? globalThis.fetch;
    if (typeof f !== "function") {
      throw new FraudzError("No fetch available: use Node.js 18 or later, or pass { fetch }.");
    }
    this.#secretKey = key;
    this.#fetch = f;
    this.baseUrl = (options.baseUrl ?? env("FRAUDZ_BASE_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeout = options.timeout ?? 5000;
    this.maxRetries = Math.max(0, options.maxRetries ?? 2);
  }

  /** Never shows the secret key when logged. */
  toJSON() {
    return { baseUrl: this.baseUrl, secretKey: `${this.#secretKey.slice(0, 10)}…` };
  }

  [Symbol.for("nodejs.util.inspect.custom")]() {
    return `Fraudz ${JSON.stringify(this.toJSON())}`;
  }

  /**
   * Score a lead (form submission) from your server.
   *
   * Pass `sessionId` (from Fraudz.sessionId() in the browser) to combine the visit's behaviour with the lead's
   * details. Without it, pass the visitor's `ip` and `userAgent`. `externalId` makes the call idempotent.
   */
  async checkLead(params: CheckLeadParams): Promise<LeadResult> {
    if (!params.email && !params.phone) {
      throw new TypeError("checkLead needs an email or a phone number");
    }
    const body = clean({
      email: params.email,
      phone: params.phone,
      session_id: params.sessionId,
      ip: params.ip,
      user_agent: params.userAgent,
      external_id: params.externalId,
      value: params.value,
    });
    return leadResult(await this.#request("POST", "/check/lead", body));
  }

  /** Score an IP address: network type, Tor, hosting, VPN and your site's rules. */
  async checkIp(ip: string): Promise<IpCheckResult> {
    return ipCheckResult(await this.#request("POST", "/check/ip", { ip }));
  }

  /** Get the score of a visit recorded by the browser tag. */
  async checkSession(sessionId: string): Promise<SessionResult> {
    return sessionResult(await this.#request("POST", "/check/session", { session_id: sessionId }));
  }

  /** Record a custom event (e.g. "signup", "purchase") against a visit. Email and phone are never stored. */
  async trackEvent(type: string, params: TrackEventParams = {}): Promise<void> {
    await this.#request("POST", "/events", clean({ type, session_id: params.sessionId, properties: params.properties ?? {} }));
  }

  /** Tell Fraudz whether a lead turned out "genuine" or "fraud". Genuine leads feed ad platform conversions. */
  async reportOutcome(leadId: string, outcome: Outcome): Promise<LeadResult> {
    if (outcome !== "genuine" && outcome !== "fraud") {
      throw new TypeError("outcome must be 'genuine' or 'fraud'");
    }
    return leadResult(await this.#request("POST", `/leads/${encodeURIComponent(leadId)}/outcome`, { outcome }));
  }

  /** A browser's history on your site: sessions, IPs, devices and recent scores. */
  async getVisitor(visitorId: string): Promise<Visitor> {
    return visitor(await this.#request("GET", `/visitors/${encodeURIComponent(visitorId)}`));
  }

  async #request(method: string, path: string, body?: Json): Promise<Json> {
    const url = `${this.baseUrl}/api/v1${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#secretKey}`,
      Accept: "application/json",
      "User-Agent": `fraudz-node/${VERSION}`,
    };
    if (body) headers["Content-Type"] = "application/json";

    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await this.#fetch(url, {
          method,
          headers,
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: AbortSignal.timeout(this.timeout),
          redirect: "error",
        });
      } catch (err) {
        if (attempt < this.maxRetries) {
          await sleep(backoff(attempt));
          continue;
        }
        const reason = err instanceof Error ? err.message : String(err);
        throw new APIConnectionError(`Couldn't reach Fraudz: ${reason}`, { cause: err });
      }
      if (RETRY_STATUSES.has(response.status) && attempt < this.maxRetries) {
        await response.body?.cancel().catch(() => {});
        await sleep(backoff(attempt));
        continue;
      }
      return decode(response);
    }
  }
}

function clean(d: Record<string, unknown>): Json {
  return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== null));
}

async function decode(response: Response): Promise<Json> {
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (response.ok) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new FraudzError(`Unexpected response from Fraudz: ${text.slice(0, 100)}`);
    }
    return data as Json;
  }
  let message = response.statusText || "error";
  const detail = data && typeof data === "object" ? (data as Json).detail : undefined;
  if (Array.isArray(detail)) {
    message = detail.map((e) => (e && typeof e === "object" && "msg" in e ? String((e as Json).msg) : JSON.stringify(e))).join("; ");
  } else if (typeof detail === "string") {
    message = detail;
  } else if (text) {
    message = text.slice(0, 200);
  }
  throw errorForStatus(response.status, message, data ?? text);
}
