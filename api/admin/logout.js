const { sendJson, sameOrigin } = require("../_lib/http");
const auth = require("../_lib/auth");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "Metode tidak diizinkan." });
  }
  if (!sameOrigin(req)) return sendJson(res, 403, { error: "Permintaan ditolak." });
  res.setHeader("Set-Cookie", auth.buildClearCookie(req));
  return sendJson(res, 200, { ok: true });
};
