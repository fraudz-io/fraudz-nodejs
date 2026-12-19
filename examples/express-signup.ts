// Express: score a sign-up form, fail open if Fraudz can't be reached, and keep the lead id for later.
import express from "express";
import { APIConnectionError, Fraudz, type LeadResult } from "fraudz";

const app = express();
app.use(express.urlencoded({ extended: false }));
const fraudz = new Fraudz(); // FRAUDZ_SECRET_KEY in the environment; one client for the whole app

app.post("/signup", async (req, res) => {
  let result: LeadResult | null = null;
  try {
    result = await fraudz.checkLead({
      email: req.body.email,
      sessionId: req.body.fraudz_session, // hidden field filled with Fraudz.sessionId()
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });
  } catch (err) {
    if (!(err instanceof APIConnectionError)) throw err; // never lose a real customer to a network problem
  }

  if (result?.blocked) {
    res.status(400).send("We couldn't create your account. Contact support if this is a mistake.");
    return;
  }
  // ... create the account, storing result?.leadId to report the outcome later:
  //     await fraudz.reportOutcome(leadId, "genuine");  once the customer pays or sales qualifies them
  res.redirect("/welcome");
});

app.listen(3000);
