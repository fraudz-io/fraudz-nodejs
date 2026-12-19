# fraudz (Node.js)

[![npm](https://img.shields.io/npm/v/fraudz)](https://www.npmjs.com/package/fraudz)
[![Node](https://img.shields.io/node/v/fraudz)](https://www.npmjs.com/package/fraudz)
[![CI](https://github.com/fraudz-io/fraudz-nodejs/actions/workflows/ci.yml/badge.svg)](https://github.com/fraudz-io/fraudz-nodejs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/fraudz-io/fraudz-nodejs/blob/main/LICENSE)

The official Node.js client for [Fraudz](https://fraudz.io), which detects **AI bots, fake leads and click fraud**.
Score leads, IPs and visits from your server from 0 to 100 with a reason for every point, report which leads
were real, and verify Fraudz webhooks.

Typical uses: screening sign-up and contact forms, keeping fake leads out of your CRM, sending only real leads
to Google, Microsoft and Meta Ads, and spotting bot and AI-agent traffic.

```bash
npm install fraudz
```

Node.js 18+ (also Bun and Deno). TypeScript types included. No dependencies: it uses the built-in `fetch`.
ESM and CommonJS.

## Quick start

Find your site's **secret API key** (`fz_sk_...`) under **Settings** in the [Fraudz dashboard](https://fraudz.io/app/),
and keep it on your server only.

```ts
import { Fraudz } from "fraudz";      // or: const { Fraudz } = require("fraudz");

const fraudz = new Fraudz();          // reads FRAUDZ_SECRET_KEY from the environment

const result = await fraudz.checkLead({
  email: req.body.email,
  phone: req.body.phone,
  sessionId: req.body.fraudzSession,  // from Fraudz.sessionId() in the browser, if you use the tag
  ip: req.ip,                         // without a session, pass the visitor's IP and user agent
  userAgent: req.get("user-agent"),
  externalId: `signup-${formId}`,     // makes the call safe to repeat
});

console.log(result.score, result.decision);   // 0-100, allow | monitor | review | block
for (const reason of result.reasons) console.log(`+${reason.points} ${reason.label}`);

if (result.blocked) {
  // reject
} else if (result.needsReview) {
  // hold for review: result.leadId
} else {
  // accept
}
```

### `decision` and `action`

- **`decision`** is Fraudz's verdict from the score and your thresholds: `allow`, `monitor`, `review` or `block`.
- **`action`** is what your code should do, and depends on the site's mode. In **Monitor** mode (the default for
  new sites) it is always `allow`, so nothing is blocked while you check the results. In **Enforce** mode
  (plans from 100K visits) it follows the decision.

`blocked`, `needsReview` and `allowed` read `action`, so switching a site to Enforce in the dashboard starts
blocking without a code change.

## All methods

| Method | What it does |
|---|---|
| `checkLead({ email, phone, sessionId, ip, userAgent, externalId, value })` | Score a lead (form submission). Needs `email` or `phone`. |
| `checkIp(ip)` | Score an IP: hosting, Tor, VPN, country, network and your rules. `result.ip` has the details. |
| `checkSession(sessionId)` | The score of a visit recorded by the browser tag. |
| `trackEvent(type, { sessionId, properties })` | Record a custom event such as `"signup"` or `"purchase"`. |
| `reportOutcome(leadId, "genuine" \| "fraud")` | Tell Fraudz how a lead turned out. Genuine leads feed Google, Microsoft and Meta Ads conversions. |
| `getVisitor(visitorId)` | A browser's sessions, IPs, devices and recent scores on your site. |

All methods return promises. Every result keeps the full JSON response in `result.raw`.

## Errors

All errors extend `FraudzError`.

| Error | When |
|---|---|
| `AuthenticationError` | 401: missing or wrong secret key |
| `PlanLimitError` | 402: the plan's monthly visits are used up |
| `NotFoundError` | 404: unknown lead, session or visitor |
| `ValidationError` | 422: invalid input |
| `RateLimitError` | 429: too many requests |
| `APIError` | any other error status (`.status`, `.message`, `.body`) |
| `APIConnectionError` | Fraudz couldn't be reached (network error or timeout) |

Network errors and 502/503/504 responses are retried (2 retries by default, `maxRetries`). Errors returned by the
API itself are never retried, so a lead is never scored twice by accident.

**Fail open on your sign-up form.** A fraud check shouldn't stop real customers if the network has a problem:

```ts
import { APIConnectionError } from "fraudz";

let result = null;
try {
  result = await fraudz.checkLead({ email, ip });
} catch (err) {
  if (!(err instanceof APIConnectionError)) throw err;   // accept the lead, and check it later
}
```

## Webhooks

Fraudz sends `lead.scored` and `session.high_risk` events, signed with your site's webhook secret (`whsec_...`).
Verify them against the **raw** request body:

```ts
import express from "express";
import { verifyWebhook, SignatureVerificationError } from "fraudz";

app.post("/webhooks/fraudz", express.raw({ type: "application/json" }), (req, res) => {
  let event;
  try {
    event = verifyWebhook(req.body, req.get("Fraudz-Signature"), process.env.FRAUDZ_WEBHOOK_SECRET!);
  } catch (err) {
    if (err instanceof SignatureVerificationError) return res.sendStatus(400);
    throw err;
  }
  if (event.type === "lead.scored" && Number(event.data.score) >= 80) flagLead(event.data.lead_id);
  res.sendStatus(200);
});
```

Events older than 5 minutes are rejected (`{ tolerance }` to change), which stops replayed requests.

## Configuration

```ts
const fraudz = new Fraudz({
  secretKey: "fz_sk_...",          // default: FRAUDZ_SECRET_KEY
  baseUrl: "https://fraudz.io",    // default (or FRAUDZ_BASE_URL)
  timeout: 5000,                   // milliseconds per request
  maxRetries: 2,
  fetch: myFetch,                  // optional: your own fetch (proxies, tests)
});
```

Create one client and reuse it. More examples are in [`examples/`](examples).

## Links

- API reference: https://fraudz.io/docs/server-api/
- Other languages: [Python](https://github.com/fraudz-io/fraudz-python) · [PHP](https://github.com/fraudz-io/fraudz-php)
- AI assistants: [Fraudz MCP server](https://github.com/fraudz-io/fraudz-mcp) (https://fraudz.io/api/mcp)
- News: [@fraudz_io on X](https://x.com/fraudz_io)
- Support: hello@fraudz.io · Security reports: security@fraudz.io

## Development

```bash
npm install
npm test            # vitest
npm run typecheck
npm run build       # ESM + CommonJS + types into dist/
```

MIT licensed. Made by [Fraudz](https://fraudz.io).
