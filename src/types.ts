/** Raw JSON object from the API. */
export type Json = Record<string, unknown>;

/** One reason behind a score, with the points it added. */
export interface Reason {
  code: string;
  points: number;
  label: string;
  raw: Json;
}

/** allow | monitor | review | block */
export type Decision = "allow" | "monitor" | "review" | "block" | (string & {});
/** What your code should do now: always "allow" in Monitor mode; follows the decision in Enforce mode. */
export type Action = "allow" | "review" | "block" | (string & {});

interface Verdict {
  score: number;
  decision: Decision;
  action: Action;
  reasons: Reason[];
  /** True when Fraudz says to block (only in Enforce mode; Monitor mode always allows). */
  blocked: boolean;
  /** True when Fraudz says to hold for review or a challenge. */
  needsReview: boolean;
  allowed: boolean;
  /** The full JSON response. */
  raw: Json;
}

/** The result of checkLead() or reportOutcome(). */
export interface LeadResult extends Verdict {
  leadId: string;
  mode: string;
  externalId: string | null;
  sessionId: string | null;
  email: string | null;
  phone: string | null;
  ip: string | null;
  country: string | null;
  gclid: string | null;
  msclkid: string | null;
  fbclid: string | null;
  source: string | null;
  createdAt: string | null;
  outcome: string | null;
}

/** What Fraudz knows about an IP address. */
export interface IpInfo {
  ip: string | null;
  country: string | null;
  asn: number | null;
  asnOrg: string | null;
  /** residential | hosting | tor | private | unknown */
  networkType: string | null;
  isTor: boolean;
  isHosting: boolean;
  /** null when no VPN/proxy data was available */
  isVpn: boolean | null;
  vpnProvider: string | null;
  raw: Json;
}

/** The result of checkIp(). */
export interface IpCheckResult extends Verdict {
  mode: string;
  ip: IpInfo;
}

/** The result of checkSession(): the visit scored by the browser tag. */
export interface SessionResult extends Verdict {
  sessionId: string;
  mode: string;
  visitorId: string | null;
  ip: string | null;
  country: string | null;
  networkType: string | null;
  source: string | null;
  landingUrl: string | null;
  startedAt: string | null;
}

export interface VisitorSession {
  sessionId: string;
  score: number;
  decision: Decision;
  ip: string | null;
  startedAt: string | null;
}

/** A browser's history on your site: sessions, IPs, devices and recent scores. */
export interface Visitor {
  visitorId: string;
  sessions: number;
  ips: string[];
  devices: unknown[];
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  lastScore: number | null;
  recentSessions: VisitorSession[];
  raw: Json;
}

export interface CheckLeadParams {
  email?: string;
  phone?: string;
  /** From Fraudz.sessionId() in the browser. */
  sessionId?: string;
  /** The visitor's IP, when there is no session. */
  ip?: string;
  userAgent?: string;
  /** Your id for the lead: repeating it returns the stored result instead of scoring again. */
  externalId?: string;
  value?: number;
}

export interface TrackEventParams {
  sessionId?: string;
  properties?: Record<string, unknown>;
}

export type Outcome = "genuine" | "fraud";
