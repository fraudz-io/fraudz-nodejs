# Changelog

## 0.1.0 (2026-12-19)

First release.

- `Fraudz` client for the server API: `checkLead`, `checkIp`, `checkSession`, `trackEvent`, `reportOutcome`,
  `getVisitor`. TypeScript types, ESM and CommonJS, no dependencies (built-in fetch).
- Results with `blocked`, `needsReview` and `allowed`; full JSON in `raw`.
- Errors per status (401, 402, 404, 422, 429), connection errors, safe retries (network errors and
  502/503/504 only).
- `verifyWebhook` for `Fraudz-Signature` headers, with replay protection.
