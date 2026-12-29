/* Small helpers shared by the admin API functions. */

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  let body = req.body;
  if (Buffer.isBuffer(body)) body = body.toString("utf8");
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { return null; }
  }
  return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}

function methodNotAllowed(res, allow) {
  res.setHeader("Allow", allow.join(", "));
  sendJson(res, 405, { error: "Metode tidak diizinkan." });
}

function clientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  if (Array.isArray(xff) && xff.length) return String(xff[0]).split(",")[0].trim();
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

/* Reject cross-site state-changing requests (defense in depth on top of SameSite=Strict cookie). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // curl / server-to-server; no browser CSRF risk
  try {
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function sendError(res, err) {
  if (err && err.expose && Number.isInteger(err.status)) {
    return sendJson(res, err.status, { error: err.message });
  }
  console.error("[api] unexpected error:", err && err.message ? err.message : err);
  return sendJson(res, 500, { error: "Terjadi kesalahan pada server. Coba lagi beberapa saat lagi." });
}

module.exports = { sendJson, parseBody, methodNotAllowed, clientIp, sameOrigin, sendError };
