import type { IpCheckResult, IpInfo, Json, LeadResult, Reason, SessionResult, Visitor } from "./types.js";

const str = (d: Json, k: string): string => {
  const v = d[k];
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
};
const strOrNull = (d: Json, k: string): string | null => {
  const v = d[k];
  return typeof v === "string" || typeof v === "number" ? String(v) : null;
};
const num = (d: Json, k: string): number => {
  const v = Number(d[k]);
  return Number.isFinite(v) ? v : 0;
};
const numOrNull = (d: Json, k: string): number | null => {
  const v = d[k];
  return v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
};
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});

function reasons(items: unknown): Reason[] {
  return (Array.isArray(items) ? items : []).map(obj).map((r) => ({
    code: str(r, "code"),
    points: num(r, "points"),
    label: str(r, "label"),
    raw: r,
  }));
}

function verdict(d: Json) {
  const action = str(d, "action");
  return {
    score: num(d, "score"),
    decision: str(d, "decision"),
    action,
    reasons: reasons(d.reasons),
    blocked: action === "block",
    needsReview: action === "review",
    allowed: action === "allow",
    raw: d,
  };
}

export function leadResult(d: Json): LeadResult {
  return {
    ...verdict(d),
    leadId: str(d, "lead_id"),
    mode: str(d, "mode"),
    externalId: strOrNull(d, "external_id"),
    sessionId: strOrNull(d, "session_id"),
    email: strOrNull(d, "email"),
    phone: strOrNull(d, "phone"),
    ip: strOrNull(d, "ip"),
    country: strOrNull(d, "country"),
    gclid: strOrNull(d, "gclid"),
    msclkid: strOrNull(d, "msclkid"),
    fbclid: strOrNull(d, "fbclid"),
    source: strOrNull(d, "source"),
    createdAt: strOrNull(d, "created_at"),
    outcome: strOrNull(d, "outcome"),
  };
}

export function ipInfo(d: Json): IpInfo {
  return {
    ip: strOrNull(d, "ip"),
    country: strOrNull(d, "country"),
    asn: numOrNull(d, "asn"),
    asnOrg: strOrNull(d, "asn_org"),
    networkType: strOrNull(d, "network_type"),
    isTor: Boolean(d.is_tor),
    isHosting: Boolean(d.is_hosting),
    isVpn: d.is_vpn === null || d.is_vpn === undefined ? null : Boolean(d.is_vpn),
    vpnProvider: strOrNull(d, "vpn_provider"),
    raw: d,
  };
}

export function ipCheckResult(d: Json): IpCheckResult {
  return { ...verdict(d), mode: str(d, "mode"), ip: ipInfo(obj(d.ip)) };
}

export function sessionResult(d: Json): SessionResult {
  return {
    ...verdict(d),
    sessionId: str(d, "session_id"),
    mode: str(d, "mode"),
    visitorId: strOrNull(d, "visitor_id"),
    ip: strOrNull(d, "ip"),
    country: strOrNull(d, "country"),
    networkType: strOrNull(d, "network_type"),
    source: strOrNull(d, "source"),
    landingUrl: strOrNull(d, "landing_url"),
    startedAt: strOrNull(d, "started_at"),
  };
}

export function visitor(d: Json): Visitor {
  return {
    visitorId: str(d, "visitor_id"),
    sessions: num(d, "sessions"),
    ips: (Array.isArray(d.ips) ? d.ips : []).map(String),
    devices: Array.isArray(d.devices) ? d.devices : [],
    firstSeenAt: strOrNull(d, "first_seen_at"),
    lastSeenAt: strOrNull(d, "last_seen_at"),
    lastScore: numOrNull(d, "last_score"),
    recentSessions: (Array.isArray(d.recent_sessions) ? d.recent_sessions : []).map(obj).map((s) => ({
      sessionId: str(s, "session_id"),
      score: num(s, "score"),
      decision: str(s, "decision"),
      ip: strOrNull(s, "ip"),
      startedAt: strOrNull(s, "started_at"),
    })),
    raw: d,
  };
}
