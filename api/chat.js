/* EverBot AI chat proxy. Keeps the AI API key on the server and rate limits per IP. */
const { sendJson, parseBody, methodNotAllowed, sameOrigin, clientIp } = require("./_lib/http");
const ebot = require("./_lib/everbot");

module.exports = async (req, res) => {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);
  if (!sameOrigin(req)) return sendJson(res, 403, { ok: false, fallback: true, error: "Permintaan ditolak." });

  if (!ebot.isConfigured()) {
    return sendJson(res, 503, {
      ok: false,
      configured: false,
      fallback: true,
      error: "EverBot AI belum diatur di server."
    });
  }

  const body = parseBody(req);
  const messages = ebot.normalizeMessages(body && body.messages);
  if (!messages) {
    return sendJson(res, 400, { ok: false, fallback: true, error: "Pertanyaan tidak valid." });
  }

  const quota = ebot.consumeChatQuota(clientIp(req));
  if (quota.blocked) {
    res.setHeader("Retry-After", String(quota.retryAfter));
    return sendJson(res, 429, {
      ok: false,
      fallback: true,
      error: "EverBot lagi banyak ditanya nih. Coba lagi beberapa menit lagi ya."
    });
  }

  try {
    const reply = await ebot.generateReply(messages);
    return sendJson(res, 200, { ok: true, reply });
  } catch (err) {
    const code = err && err.code ? err.code : "ERROR";
    console.error("[everbot] AI gagal:", code, err && err.upstreamStatus ? `(upstream ${err.upstreamStatus})` : "");
    const busy = code === "UPSTREAM_BUSY";
    return sendJson(res, err && err.status === 503 ? 503 : 502, {
      ok: false,
      fallback: true,
      error: busy
        ? "EverBot lagi banyak ditanya nih. Coba lagi beberapa menit lagi ya."
        : "EverBot AI sedang tidak bisa dihubungi. Coba lagi sebentar lagi ya."
    });
  }
};
