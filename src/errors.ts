/** Base class for every error thrown by this library. */
export class FraudzError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Fraudz couldn't be reached (network error or timeout), after any retries. */
export class APIConnectionError extends FraudzError {}

/** The API answered with an error status. */
export class APIError extends FraudzError {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** 401: the secret API key is missing, malformed or revoked. */
export class AuthenticationError extends APIError {}
/** 402: the plan's monthly visits are used up. Upgrade under Billing in the dashboard. */
export class PlanLimitError extends APIError {}
/** 404: the lead, session or visitor doesn't exist for this site. */
export class NotFoundError extends APIError {}
/** 422: the request was rejected, for example a lead check without email or phone. */
export class ValidationError extends APIError {}
/** 429: too many requests. Slow down and try again later. */
export class RateLimitError extends APIError {}

/** A webhook's Fraudz-Signature header is missing, malformed, too old or doesn't match. */
export class SignatureVerificationError extends FraudzError {}

export function errorForStatus(status: number, message: string, body: unknown): APIError {
  switch (status) {
    case 401: return new AuthenticationError(message, status, body);
    case 402: return new PlanLimitError(message, status, body);
    case 404: return new NotFoundError(message, status, body);
    case 422: return new ValidationError(message, status, body);
    case 429: return new RateLimitError(message, status, body);
    default: return new APIError(message, status, body);
  }
}
