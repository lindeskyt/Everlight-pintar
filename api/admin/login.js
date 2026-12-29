const { sendJson, parseBody, sameOrigin, clientIp } = require("../_lib/http");
const auth = require("../_lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "Metode tidak diizinkan." });
  }
  if (!sameOrigin(req)) return sendJson(res, 403, { error: "Permintaan ditolak." });
  if (!auth.isConfigured()) {
    return sendJson(res, 500, { error: "Login belum bisa dipakai: ADMIN_PASSWORD belum diatur di Environment Variables Vercel." });
  }

  const ip = clientIp(req);
  const limit = auth.rateLimit(ip);
  if (limit.blocked) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return sendJson(res, 429, {
      error: `Terlalu banyak percobaan password salah. Coba lagi dalam ${Math.ceil(limit.retryAfter / 60)} menit.`
    });
  }

  const body = parseBody(req);
  const password = body && typeof body.password === "string" ? body.password : "";
  if (!password) return sendJson(res, 400, { error: "Password wajib diisi." });

  if (!auth.checkPassword(password)) {
    auth.recordFailure(ip);
    return sendJson(res, 401, { error: "Password salah." });
  }

  auth.recordSuccess(ip);
  const token = auth.createToken();
  if (!token) return sendJson(res, 500, { error: "Server belum diatur dengan benar." });
  res.setHeader("Set-Cookie", auth.buildSessionCookie(token, req));
  return sendJson(res, 200, { ok: true });
};
