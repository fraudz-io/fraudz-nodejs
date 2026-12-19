// Next.js App Router: app/api/webhooks/fraudz/route.ts (Node.js runtime).
import { SignatureVerificationError, verifyWebhook } from "fraudz";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.text(); // the raw body, exactly as sent
  try {
    const event = verifyWebhook(body, request.headers.get("fraudz-signature"), process.env.FRAUDZ_WEBHOOK_SECRET!);
    if (event.type === "session.high_risk") {
      console.log("high-risk visit", event.data.session_id, event.data.score);
    }
    return new Response(null, { status: 200 });
  } catch (err) {
    if (err instanceof SignatureVerificationError) return new Response("invalid signature", { status: 400 });
    throw err;
  }
}
