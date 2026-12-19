/**
 * Official Node.js client for the Fraudz API (https://fraudz.io/docs/).
 *
 * ```ts
 * import { Fraudz } from "fraudz";
 * const fraudz = new Fraudz(); // reads FRAUDZ_SECRET_KEY
 * const result = await fraudz.checkLead({ email: "jane@acme.com", sessionId });
 * ```
 */
export { Fraudz, DEFAULT_BASE_URL } from "./client.js";
export type { FraudzOptions } from "./client.js";
export {
  FraudzError,
  APIError,
  APIConnectionError,
  AuthenticationError,
  PlanLimitError,
  NotFoundError,
  ValidationError,
  RateLimitError,
  SignatureVerificationError,
} from "./errors.js";
export { verifyWebhook, DEFAULT_TOLERANCE } from "./webhooks.js";
export type { WebhookEvent } from "./webhooks.js";
export type * from "./types.js";
export { VERSION } from "./version.js";
export { Fraudz as default } from "./client.js";
