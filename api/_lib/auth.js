/* Admin session + password verification. Secrets come only from server env vars. */
const crypto = require("crypto");

const COOKIE_NAME = "ev_admin";
const DEFAULT_SESSION_HOURS = 8;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_FAILS = 8;
const RATE_LOCK_MS = 15 * 60 * 1000;

/* Best-effort in-memory rate limit per warm serverless instance. */
const failedAttempts = new Map();

function isConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD && String(process.env.ADMIN_PASSWORD).length > 0);
}

function sessionHours() {
  const n = Number(process.env.ADMIN_SESSION_HOURS);
  return Number.isFinite(n) && n > 0 && n <= 72 ? n : DEFAULT_SESSION_HOURS;
}

function getSecret() {
  const explicit = process.env.SESSION_SECRET;
  if (explicit && String(explicit).length >= 16) return String(explicit);
  const pw = process.env.ADMIN_PASSWORD;
  if (pw) return crypto.createHash("sha256").update("everlight-session:" + pw).digest("hex");
  return null;
}

function hash(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

function checkPassword(input) {
  if (!isConfigured() || typeof input !== "string") return false;
  return crypto.timingSafeEqual(hash(input), hash(process.env.ADMIN_PASSWORD));
}

function sign(exp) {
  const secret = getSecret();
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update(String(exp)).digest("base64url");
}

function createToken(now = Date.now()) {
  const exp = now + sessionHours() * 3600 * 1000;
  const sig = sign(exp);
  return sig ? `${exp}.${sig}` : null;
}

function verifyToken(token, now = Date.now()) {
  if (!token || typeof token !== "string") return false;
  const idx = token.lastIndexOf(".");
  if (idx <= 0 || idx === token.length - 1) return false;
  const expStr = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= now) return false;
  const expected = sign(expStr);
  if (!expected) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCookies(req) {
  const header = (req.headers && req.headers.cookie) || "";
  const out = {};
  for (const part of String(header).split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (!key) continue;
    let value = part.slice(i + 1).trim();
    try { value = decodeURIComponent(value); } catch { /* keep raw */ }
    out[key] = value;
  }
  return out;
}

function isAuthed(req) {
  return verifyToken(parseCookies(req)[COOKIE_NAME]);
}

function isHttps(req) {
  const proto = String((req.headers && req.headers["x-forwarded-proto"]) || "").split(",")[0].trim();
  if (proto) return proto === "https";
  return process.env.VERCEL === "1";
}

function buildSessionCookie(token, req) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${Math.round(sessionHours() * 3600)}`
  ];
  if (isHttps(req)) parts.push("Secure");
  return parts.join("; ");
}

function buildClearCookie(req) {
  const parts = [`${COOKIE_NAME}=`, "Path=/", "HttpOnly", "SameSite=Strict", "Max-Age=0"];
  if (isHttps(req)) parts.push("Secure");
  return parts.join("; ");
}

function rateLimit(ip, now = Date.now()) {
  const entry = failedAttempts.get(ip);
  if (!entry) return { blocked: false };
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return { blocked: true, retryAfter: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
  }
  if ((entry.lockedUntil && entry.lockedUntil <= now) || now - entry.first > RATE_WINDOW_MS) {
    failedAttempts.delete(ip);
  }
  return { blocked: false };
}

function recordFailure(ip, now = Date.now()) {
  let entry = failedAttempts.get(ip);
  if (!entry || now - entry.first > RATE_WINDOW_MS) entry = { count: 0, first: now, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= RATE_MAX_FAILS) {
    entry.lockedUntil = now + RATE_LOCK_MS;
    entry.count = 0;
    entry.first = now;
  }
  failedAttempts.set(ip, entry);
  if (failedAttempts.size > 5000) {
    for (const [key, value] of failedAttempts) {
      if (now - value.first > RATE_WINDOW_MS && (!value.lockedUntil || value.lockedUntil <= now)) failedAttempts.delete(key);
    }
  }
}

function recordSuccess(ip) {
  failedAttempts.delete(ip);
}

function resetRateLimits() {
  failedAttempts.clear();
}

module.exports = {
  COOKIE_NAME,
  isConfigured,
  sessionHours,
  checkPassword,
  createToken,
  verifyToken,
  isAuthed,
  buildSessionCookie,
  buildClearCookie,
  rateLimit,
  recordFailure,
  recordSuccess,
  resetRateLimits
};
